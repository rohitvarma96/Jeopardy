import { DurableObject } from 'cloudflare:workers';

import type { Env } from '../env';
import { playerHub } from '../realtime/objects';
import { recordMatch, type FinishedMatch, type SeatResult } from '../progression/rewards';
import { pickMatchQuestions, recordSeenQuestions } from '../questions/picker';
import {
  AWAY_FORFEIT_MS, buildMatchQuestions, chooseCategory, createBattle, createSimultaneousDraft, DRAFT_STAGE_MS, draftCategoryIds,
  draftOptions, draftView, LATENCY_ALLOWANCE_MS, nextEventAt, NO_SHOW_MS, otherSide, selectBattleView, settleDraft, SIDES, step,
  VS_MAX_MS,
  type BattleState, type CancelReason, type ClientMessage, type MatchMode, type PlayerCard, type Question, type RoomStatus,
  type SeatSnapshot, type ServerMessage, type Side, type SimultaneousDraft,
} from './shared';

/** The rules version recorded with each match (Engine v2: own pace, 15 questions). */
const RULES_VERSION = 2;
/** A failed result write is retried this often, this many times. */
const RECORD_RETRY_MS = 5_000;
const RECORD_ATTEMPTS = 12;
/** A finished or cancelled room keeps its state this long (late reconnects still see the result), then clears it. */
const KEEP_MS = 60 * 60_000;
/** A correct answer back sooner than this after its question was sent is flagged (online plan, Phase 12). */
export const FAST_ANSWER_MS = 300;
/** A bot takes this long (random within the range) over each draft choice, like a person would. */
const BOT_THINK_MS = { min: 1_500, max: 5_000 } as const;

type Cancelled = { reason: 'expired' | 'declined' | 'cancelled' | 'left' | 'invalid-loadout'; by: Side | null };

export type Room = {
  matchId: string;
  mode: MatchMode;
  seed: number;
  createdAt: number;
  status: RoomStatus;
  code: string | null;
  /** A direct challenge's invited player (name shown in the waiting room; id for the invite banner). */
  invitee: string | null;
  inviteeId: string | null;
  challengeId: string | null;
  /** The challenge row and the invite banner were closed after the room stopped waiting unanswered. */
  challengeClosed: boolean;
  /** While waiting: when the invite runs out. */
  expiresAt: number | null;
  seats: { player: PlayerCard; opponent: PlayerCard | null };
  draft: SimultaneousDraft | null;
  vs: { startsBy: number; ready: Record<Side, boolean> } | null;
  /**
   * The match's 15 questions, picked from the database once the draft is over (during the VS
   * screen). The battle starts only once they are here. Never sent to the players.
   */
  questions?: Question[] | null;
  battle: BattleState | null;
  /** When each seat's last connection dropped (or it has not connected since the match started). */
  away: Record<Side, number | null>;
  /** Each seat's latest measured round trip (ms), for the answer-time allowance. */
  rtt: Record<Side, number>;
  recorded: boolean;
  /** The players' accounts no longer point at this match (it finished and was saved, or was called off). */
  released: boolean;
  recordAttempts: number;
  retryAt: number | null;
  endedAt: number | null;
  cancelled: Cancelled | null;
  /** Open challenges: the seat a bot plays, or null. The engine's AI always plays 'opponent'. */
  bot?: Side | null;
  /** When the bot makes its next draft choice. */
  botActAt?: number | null;
  /** Whether each seat has connected at least once (rooms made before Phase 9 do not track it). */
  arrived?: Record<Side, boolean>;
  /** The question each seat was last sent, and when (wall clock), for checkAnswerSpeed. */
  questionSentAt?: Record<Side, { key: string; at: number } | null>;
  /** Correct answers each seat gave faster than FAST_ANSWER_MS. */
  fastAnswers?: Record<Side, number>;
};

export type OpenRoom = {
  matchId: string; host: PlayerCard; code: string | null; invitee?: string | null; inviteeId?: string | null;
  challengeId: string | null; expiresAt: number | null;
};
export type JoinResult = { ok: true } | { ok: false; reason: 'not-found' | 'not-waiting' | 'own-match' };
/** An open challenge the matchmaker paired: both seats are known at once; the opponent may be a bot. */
export type PairRoom = { matchId: string; player: PlayerCard; opponent: PlayerCard; bot: boolean };

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

const send = (socket: WebSocket, message: ServerMessage) => {
  try { socket.send(JSON.stringify(message)); } catch { /* the socket is closing */ }
};

/**
 * One live match (online plan, Phases 7-9): the authoritative referee for two players.
 *
 * A friendly match (Friend Challenge) opens waiting for the invited player; an open challenge
 * (matchmaking) opens with both seats filled, and its opponent may be a bot: the engine's AI answers
 * for it, and the room makes its draft choices and says it is ready.
 *
 * Lifecycle: waiting (for the invited player) → draft (simultaneous ban, then pick) → vs (both load
 * the arena and say ready, 10 s at most) → battle (the shared engine in manual control, every
 * message a timestamped step) → finished (the result is written to D1 once, with retries).
 *
 * Players connect over hibernatable WebSockets tagged with their seat. After every change each seat
 * gets its own snapshot. One alarm covers every timer: the draft and VS limits, the battle's next
 * deadline or question opening, a disconnected player's 30 s forfeit, result retries and cleanup.
 * Timers run LATENCY_ALLOWANCE_MS behind the clock so an answer sent just before a deadline still counts.
 */
export class MatchRoom extends DurableObject<Env> {
  private room: Room | null = null;
  private loaded = false;
  /** A result write in flight: concurrent events wait for it rather than writing again. */
  private recording: Promise<void> | null = null;
  private picking: Promise<void> | null = null;
  /** Development only: how far tests have moved this room's clock ahead (see `advanceClock`). */
  private skew = 0;

  private now() {
    return Date.now() + this.skew;
  }

  /** Development only (tests): moves this room's clock forward and runs whatever came due. */
  async advanceClock(ms: number) {
    if (this.env.ENVIRONMENT !== 'development') throw new Error('The test clock is for development only.');
    this.skew += ms;
    await this.alarm();
  }

  private async load() {
    if (!this.loaded) {
      this.room = (await this.ctx.storage.get<Room>('room')) ?? null;
      this.loaded = true;
    }
    return this.room;
  }

  private async save() {
    if (this.room) await this.ctx.storage.put('room', this.room);
  }

  /** Sockets still open for a seat (a closing socket is not a connection). */
  private sockets(seat?: Side, except?: WebSocket) {
    return this.ctx.getWebSockets(seat).filter((socket) => socket !== except && socket.readyState === WebSocket.OPEN);
  }

  private connected(seat: Side, except?: WebSocket) {
    return this.sockets(seat, except).length > 0;
  }

  // ---- Called by the Worker (RPC) --------------------------------------------------------------

  /** Creates the room with its host in the first seat. Opening the same match again changes nothing. */
  async open(init: OpenRoom, now = this.now()) {
    if (await this.load()) return;
    this.room = {
      matchId: init.matchId, mode: 'friendly', seed: newSeed(), createdAt: now,
      status: 'waiting', code: init.code, invitee: init.invitee ?? null, inviteeId: init.inviteeId ?? null,
      challengeId: init.challengeId, challengeClosed: false, expiresAt: init.expiresAt,
      seats: { player: init.host, opponent: null }, draft: null, vs: null, battle: null,
      away: { player: null, opponent: null }, rtt: { player: 0, opponent: 0 },
      recorded: false, released: false, recordAttempts: 0, retryAt: null, endedAt: null, cancelled: null,
      bot: null, botActAt: null, arrived: { player: false, opponent: false },
    };
    await this.commit(now);
  }

  /**
   * An open challenge (Phase 9): the matchmaker paired two players, or a player and a bot. The draft
   * opens at once. Each person has NO_SHOW_MS to connect, or the match is called off.
   */
  async pair(init: PairRoom, now = this.now()) {
    if (await this.load()) return;
    const bot: Side | null = init.bot ? 'opponent' : null;
    this.room = {
      matchId: init.matchId, mode: 'open', seed: newSeed(), createdAt: now,
      status: 'draft', code: null, invitee: null, inviteeId: null, challengeId: null, challengeClosed: false, expiresAt: null,
      seats: { player: init.player, opponent: init.opponent }, draft: createSimultaneousDraft(now), vs: null, battle: null,
      away: { player: now, opponent: bot ? null : now }, rtt: { player: 0, opponent: 0 },
      recorded: false, released: false, recordAttempts: 0, retryAt: null, endedAt: null, cancelled: null,
      bot, botActAt: null, arrived: { player: false, opponent: bot !== null },
    };
    await this.setActiveMatch(init.matchId);
    await this.commit(now);
  }

  /** The invited player takes the second seat and the draft opens. */
  async join(guest: PlayerCard, now = this.now()): Promise<JoinResult> {
    const room = await this.load();
    if (!room) return { ok: false, reason: 'not-found' };
    if (room.seats.opponent?.userId === guest.userId && room.status !== 'cancelled') return { ok: true };
    if (room.seats.player.userId === guest.userId) return { ok: false, reason: 'own-match' };
    this.advance(now);
    if (room.status !== 'waiting') return { ok: false, reason: 'not-waiting' };
    room.seats.opponent = guest;
    room.status = 'draft';
    room.draft = createSimultaneousDraft(now);
    room.code = null;
    room.expiresAt = null;
    // A seat with no open connection starts its away clock now: it has 30 s to arrive.
    for (const seat of SIDES) room.away[seat] = this.connected(seat) ? null : now;
    await this.setActiveMatch(room.matchId);
    await this.commit(now);
    return { ok: true };
  }

  /** The challenge was declined or withdrawn before anyone joined. */
  async cancel(reason: 'declined' | 'cancelled', now = this.now()) {
    const room = await this.load();
    if (!room || room.status !== 'waiting') return false;
    this.end({ reason, by: null }, now);
    await this.commit(now);
    return true;
  }

  /** The room's state for one seat (tests and diagnostics). */
  async snapshotFor(seat: Side, now = this.now()) {
    const room = await this.load();
    return room && this.snapshot(room, seat, now);
  }

  // ---- WebSockets ------------------------------------------------------------------------------

  async fetch(request: Request) {
    const userId = request.headers.get('X-User-Id');
    const room = await this.load();
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket.', { status: 426 });
    const seat = room && userId ? SIDES.find((side) => room.seats[side]?.userId === userId) : undefined;
    if (!room || !seat) return new Response('Not a player in this match.', { status: 403 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [seat]);
    const now = this.now();
    room.away[seat] = null;
    if (room.arrived && !room.arrived[seat]) {
      room.arrived[seat] = true;
      // A player's first connection: the ban stage gives them its full time, however long they took to arrive.
      if (room.status === 'draft' && room.draft?.stage === 'ban') room.draft = { ...room.draft, endsAt: Math.max(room.draft.endsAt, now + DRAFT_STAGE_MS) };
    }
    await this.commit(now);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer) {
    const room = await this.load();
    const seat = this.ctx.getTags(socket)[0] as Side | undefined;
    if (!room || (seat !== 'player' && seat !== 'opponent')) return;
    let message: ClientMessage;
    try {
      message = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)) as ClientMessage;
    } catch {
      send(socket, { type: 'error', code: 'invalid-message', message: 'Messages must be JSON.' });
      return;
    }
    const now = this.now();
    if (message.type === 'ping') {
      if (typeof message.rtt === 'number' && Number.isFinite(message.rtt)) room.rtt[seat] = Math.min(2_000, Math.max(0, message.rtt));
      send(socket, { type: 'pong', t: message.t, serverNow: now });
      return;
    }
    const problem = this.handle(room, seat, message, now);
    if (problem) send(socket, { type: 'error', ...problem });
    await this.commit(now);
  }

  async webSocketClose(socket: WebSocket) {
    await this.dropped(socket);
  }

  async webSocketError(socket: WebSocket) {
    await this.dropped(socket);
  }

  private async dropped(socket: WebSocket) {
    const room = await this.load();
    const seat = this.ctx.getTags(socket)[0] as Side | undefined;
    if (!room || (seat !== 'player' && seat !== 'opponent')) return;
    const now = this.now();
    if (!this.connected(seat, socket) && room.away[seat] === null) room.away[seat] = now;
    await this.commit(now, socket);
  }

  async alarm() {
    const room = await this.load();
    if (!room) return;
    const now = this.now();
    if ((room.status === 'finished' || room.status === 'cancelled') && room.endedAt !== null && now >= room.endedAt + KEEP_MS
      && (room.recorded || room.status === 'cancelled')) {
      for (const socket of this.ctx.getWebSockets()) socket.close(1000, 'Match closed.');
      await this.ctx.storage.deleteAll();
      this.room = null;
      return;
    }
    await this.commit(now);
  }

  // ---- Rules -----------------------------------------------------------------------------------

  private handle(room: Room, seat: Side, message: ClientMessage, now: number): { code: string; message: string } | null {
    switch (message.type) {
      case 'draft.ban':
      case 'draft.pick': {
        this.advance(now);
        if (room.status !== 'draft' || !room.draft) return { code: 'not-drafting', message: 'The draft is over.' };
        if ((message.type === 'draft.ban') !== (room.draft.stage === 'ban')) return { code: 'wrong-stage', message: 'That choice is for another stage.' };
        const result = chooseCategory(room.draft, seat, message.categoryId, now, room.seed);
        if (!result.ok) return { code: result.error, message: result.error === 'already-chosen' ? 'Your choice is locked.' : 'That category is not available.' };
        room.draft = result.draft;
        this.advance(now);
        return null;
      }
      case 'ready':
        this.advance(now);
        if (room.status !== 'vs' || !room.vs) return null;
        room.vs.ready[seat] = true;
        this.advance(now);
        return null;
      case 'answer':
      case 'booster': {
        if (room.status !== 'battle' || !room.battle) return { code: 'not-in-battle', message: 'The battle is not running.' };
        if (typeof message.questionKey !== 'string') return { code: 'invalid-message', message: 'Missing question.' };
        // The answer counts from when it was sent: half the measured round trip earlier, capped, and
        // never before the engine's present (the timers trail the clock by the same allowance).
        const atMs = Math.max(room.battle.nowMs, now - Math.min(room.rtt[seat] / 2, LATENCY_ALLOWANCE_MS));
        const result = step(room.battle, message.type === 'answer'
          ? { type: 'answer', side: seat, questionKey: message.questionKey, optionIndex: message.optionIndex, atMs }
          : { type: 'activateBooster', side: seat, questionKey: message.questionKey, boosterId: message.boosterId, atMs });
        if (result.ok && message.type === 'answer') this.checkAnswerSpeed(seat, message.questionKey, result.state, now);
        room.battle = result.state;
        this.advance(now);
        return result.ok ? null : result.error;
      }
      case 'forfeit':
      case 'leave':
        this.advance(now);
        if (room.status === 'waiting' && seat === 'player') this.end({ reason: 'cancelled', by: seat }, now);
        else if (room.status === 'draft' || room.status === 'vs') this.end({ reason: 'left', by: seat }, now);
        else if (room.status === 'battle' && room.battle) {
          room.battle = step(room.battle, { type: 'forfeit', side: seat, atMs: Math.max(room.battle.nowMs, now) }).state;
          this.advance(now);
        }
        return null;
      default:
        return { code: 'invalid-message', message: 'Unknown message.' };
    }
  }

  /**
   * Flags a correct answer that came back sooner than FAST_ANSWER_MS after the question was sent:
   * network time included, so nobody could have read the question that fast. Flags are recorded
   * with the match for review (match_players.fast_answers); nothing is decided automatically.
   */
  private checkAnswerSpeed(seat: Side, questionKey: string, battle: BattleState, now: number) {
    const room = this.room!;
    const sent = room.questionSentAt?.[seat];
    if (!sent || sent.key !== questionKey || now - sent.at >= FAST_ANSWER_MS) return;
    const turn = battle.cursors[seat].turn;
    if (turn.key !== questionKey || turn.outcome !== 'correct') return;
    room.fastAnswers = { player: 0, opponent: 0, ...room.fastAnswers, [seat]: (room.fastAnswers?.[seat] ?? 0) + 1 };
    console.warn('Implausibly fast correct answer', { matchId: room.matchId, userId: room.seats[seat]?.userId, ms: now - sent.at });
  }

  /** Runs every timer due by `now` (minus the allowance): expiry, draft stages, VS, the battle, forfeits. */
  private advance(now: number) {
    const room = this.room;
    if (!room) return;
    const t = now - LATENCY_ALLOWANCE_MS;
    if (room.status === 'waiting' && room.expiresAt !== null && t >= room.expiresAt) this.end({ reason: 'expired', by: null }, now);
    if (room.status === 'draft' || room.status === 'vs') {
      const gone = SIDES.find((side) => room.away[side] !== null && now >= room.away[side]! + AWAY_FORFEIT_MS);
      // An open challenge does not wait long for a player who never showed up: the other can search again.
      const noShow = room.mode === 'open' && room.arrived && now >= room.createdAt + NO_SHOW_MS
        ? SIDES.find((side) => !room.arrived![side]) : undefined;
      if (gone ?? noShow) this.end({ reason: 'left', by: (gone ?? noShow)! }, now);
    }
    if (room.status === 'draft' && room.draft) {
      this.botDraft(room, now, t);
      const stage = room.draft.stage;
      room.draft = settleDraft(room.draft, t, room.seed);
      if (room.draft.stage !== stage) {
        // The clock closed the stage: the bot's next choice belongs to the stage that just opened.
        room.botActAt = null;
        this.botDraft(room, now, t);
      }
      if (room.draft.stage === 'complete') {
        room.status = 'vs';
        room.vs = { startsBy: now + VS_MAX_MS, ready: { player: false, opponent: false } };
        if (room.bot) room.vs.ready[room.bot] = true;
        room.botActAt = null;
      }
    }
    if (room.status === 'vs' && room.vs && ((room.vs.ready.player && room.vs.ready.opponent) || t >= room.vs.startsBy)) this.startBattle(now);
    if (room.status === 'battle' && room.battle) {
      // A player away too long forfeits at the moment their 30 s ran out.
      for (const side of SIDES) {
        const away = room.away[side];
        if (away === null || now < away + AWAY_FORFEIT_MS || room.battle.phase === 'finished') continue;
        const at = Math.max(room.battle.nowMs, away + AWAY_FORFEIT_MS);
        room.battle = step(room.battle, { type: 'tick', atMs: at }).state;
        if (room.battle.phase !== 'finished') room.battle = step(room.battle, { type: 'forfeit', side, atMs: at }).state;
      }
      if (t > room.battle.nowMs) room.battle = step(room.battle, { type: 'tick', atMs: t }).state;
      if (room.battle.phase === 'finished') {
        room.status = 'finished';
        room.endedAt = now;
      }
    }
  }

  /** The bot's ban or pick: a random open category, a few seconds into each stage. */
  private botDraft(room: Room, now: number, t: number) {
    const bot = room.bot;
    if (!bot || !room.draft) return;
    const chosen = (draft: SimultaneousDraft) => draft.stage === 'complete' || (draft.stage === 'ban' ? draft.bans : draft.picks)[bot] !== null;
    if (!chosen(room.draft) && room.botActAt != null && t >= room.botActAt) {
      const options = draftOptions(room.draft);
      const result = chooseCategory(room.draft, bot, options[Math.floor(Math.random() * options.length)], now, room.seed);
      if (result.ok) room.draft = result.draft;
      room.botActAt = null;
    }
    // The next stage may already be open (the person had chosen): plan the bot's next choice now.
    room.botActAt = chosen(room.draft) ? null : room.botActAt ?? now + BOT_THINK_MS.min + Math.random() * (BOT_THINK_MS.max - BOT_THINK_MS.min);
  }

  /**
   * Picks the match's questions from the database (docs/GAME_SCORING_AND_LEVELLING.md): unseen by
   * either human, on the difficulty ramp. Any failure falls back to the built-in questions, so a
   * match never waits on this for long.
   */
  private async pickQuestions() {
    const room = this.room!;
    if (!room.draft || !room.seats.opponent || room.questions) return;
    const categoryIds = draftCategoryIds(room.draft);
    const humans = SIDES.filter((side) => side !== room.bot).map((side) => room.seats[side]!.userId);
    try {
      room.questions = await pickMatchQuestions(this.env, room.seed, categoryIds, humans);
    } catch (error) {
      console.error('Could not pick questions', room.matchId, error);
      room.questions = [...buildMatchQuestions(room.seed, categoryIds)];
    }
  }

  private startBattle(now: number) {
    const room = this.room!;
    const { player, opponent } = room.seats;
    // The questions arrive during the VS screen (commit picks them); the battle waits for them.
    if (!opponent || !room.draft || !room.questions) return;
    const combatant = (card: PlayerCard) => ({ name: card.name, fighterId: card.fighterId, boosterIds: card.boosterIds, level: card.level });
    try {
      room.battle = createBattle({
        matchId: room.matchId, seed: room.seed, player: combatant(player), opponent: combatant(opponent),
        categoryIds: draftCategoryIds(room.draft),
      }, now, { control: room.bot ? 'ai' : 'manual', questions: room.questions });
      room.status = 'battle';
    } catch (error) {
      console.error('Match could not start', room.matchId, error);
      this.end({ reason: 'invalid-loadout', by: null }, now);
    }
  }

  private end(cancelled: Cancelled, now: number) {
    const room = this.room!;
    room.status = 'cancelled';
    room.cancelled = cancelled;
    room.endedAt = now;
    room.code = null;
  }

  // ---- After every change: save, record, tell both seats, schedule the next timer --------------

  private async commit(now: number, closing?: WebSocket) {
    const room = this.room;
    if (!room) return;
    this.advance(now);
    if (room.status === 'vs' && !room.questions) {
      this.picking ??= this.pickQuestions().finally(() => { this.picking = null; });
      await this.picking;
      // Both players may already be ready: the battle can start now.
      this.advance(now);
    }
    if (room.status === 'finished' && !room.recorded && (room.retryAt === null || now >= room.retryAt)) {
      this.recording ??= this.record(now).finally(() => { this.recording = null; });
      await this.recording;
    }
    if (room.status === 'cancelled' && room.seats.opponent === null && room.challengeId && !room.challengeClosed) {
      await this.closeChallenge(now).catch((error: unknown) => console.error('Could not close the challenge', room.matchId, error));
      room.challengeClosed = true;
    }
    if (!room.released && (room.status === 'cancelled' || (room.status === 'finished' && room.recorded))) {
      await this.clearActiveMatch().catch((error: unknown) => console.error('Could not clear the active match', room.matchId, error));
      room.released = true;
    }
    const snapshots = SIDES.map((seat) => (room.seats[seat] ? this.snapshot(room, seat, now) : null));
    // When each seat was first sent its current question, to spot answers faster than reading it.
    SIDES.forEach((seat, n) => {
      const key = snapshots[n]?.battle?.question?.key;
      if (key && room.questionSentAt?.[seat]?.key !== key) room.questionSentAt = { player: null, opponent: null, ...room.questionSentAt, [seat]: { key, at: now } };
    });
    await this.save();
    SIDES.forEach((seat, n) => {
      const snapshot = snapshots[n];
      if (snapshot) for (const socket of this.sockets(seat, closing)) send(socket, { type: 'state', serverNow: now, state: snapshot });
    });
    const wake = this.nextWake(room);
    if (wake === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(wake, now + 1));
  }

  /** Writes the result to D1 and grants each player's rewards; idempotent, retried by alarm. */
  private async record(now: number) {
    const room = this.room!;
    const battle = room.battle;
    if (!battle?.outcome || !room.seats.opponent) return;
    room.recordAttempts += 1;
    const seat = (side: Side): SeatResult => {
      const fighter = battle.fighters[side];
      return {
        userId: side === room.bot ? null : room.seats[side]!.userId, isBot: side === room.bot, name: fighter.name, fighterId: fighter.fighterId,
        boosterIds: fighter.boosterIds, hp: fighter.hp, stats: { ...fighter.stats }, bestCombo: fighter.bestCombo,
        boostersUsed: fighter.boostersUsed.map((use) => use.boosterId), fastAnswers: room.fastAnswers?.[side] ?? 0,
      };
    };
    const match: FinishedMatch = {
      matchId: room.matchId, mode: room.mode, seed: room.seed, rulesVersion: RULES_VERSION,
      startedAt: battle.startedAtMs, endedAt: battle.outcome.atMs, startingHp: battle.rules.startingHp,
      outcome: battle.outcome, seats: { player: seat('player'), opponent: seat('opponent') },
    };
    try {
      await recordMatch(this.env, match, now);
      room.recorded = true;
      room.retryAt = null;
      // Each human saw the questions up to the one they reached (best effort; never throws).
      await recordSeenQuestions(this.env, SIDES.filter((side) => side !== room.bot).map((side) => ({
        userId: room.seats[side]!.userId,
        questionIds: battle.questions.slice(0, Math.min(battle.cursors[side].index + 1, battle.questions.length)).map((question) => question.id),
      })), now);
    } catch (error) {
      console.error('Recording the match failed', room.matchId, room.recordAttempts, error);
      room.retryAt = room.recordAttempts < RECORD_ATTEMPTS ? now + RECORD_RETRY_MS : null;
    }
  }

  private nextWake(room: Room): number | null {
    const times: number[] = [];
    const lag = (time: number) => time + LATENCY_ALLOWANCE_MS;
    if (room.status === 'waiting' && room.expiresAt !== null) times.push(lag(room.expiresAt));
    if (room.status === 'draft' && room.draft) times.push(lag(room.draft.endsAt));
    if (room.status === 'draft' && room.botActAt != null) times.push(lag(room.botActAt));
    if ((room.status === 'draft' || room.status === 'vs') && room.mode === 'open' && room.arrived && SIDES.some((side) => !room.arrived![side])) {
      times.push(room.createdAt + NO_SHOW_MS);
    }
    if (room.status === 'vs' && room.vs) times.push(lag(room.vs.startsBy));
    if (room.status === 'battle' && room.battle) {
      const next = nextEventAt(room.battle);
      if (next !== null) times.push(lag(next));
    }
    if (room.status === 'draft' || room.status === 'vs' || room.status === 'battle') {
      for (const side of SIDES) if (room.away[side] !== null) times.push(room.away[side]! + AWAY_FORFEIT_MS);
    }
    if (room.status === 'finished' && !room.recorded && room.retryAt !== null) times.push(room.retryAt);
    if ((room.status === 'finished' || room.status === 'cancelled') && room.endedAt !== null) times.push(room.endedAt + KEEP_MS);
    return times.length ? Math.min(...times) : null;
  }

  private snapshot(room: Room, seat: Side, now: number): SeatSnapshot {
    const rival = otherSide(seat);
    const reason: CancelReason | null = !room.cancelled ? null
      : room.cancelled.reason === 'left' ? room.cancelled.by === seat ? 'left' : 'rival-left'
        : room.cancelled.reason;
    return {
      matchId: room.matchId, mode: room.mode, status: room.status, seat,
      code: room.status === 'waiting' ? room.code : null,
      invitee: room.status === 'waiting' ? room.invitee : null,
      expiresAt: room.status === 'waiting' ? room.expiresAt : null,
      me: room.seats[seat]!, rival: room.seats[rival],
      rivalConnected: room.seats[rival] !== null && (rival === room.bot || this.connected(rival)),
      rivalAwaySince: room.status === 'waiting' ? null : room.away[rival],
      draft: room.draft && room.status === 'draft' ? draftView(room.draft, seat) : null,
      vs: room.status === 'vs' && room.vs && room.draft ? {
        categories: draftView(room.draft, seat).categories, startsBy: room.vs.startsBy,
        meReady: room.vs.ready[seat], rivalReady: room.vs.ready[rival],
      } : null,
      battle: room.battle ? selectBattleView(room.battle, Math.max(now, room.battle.nowMs), seat) : null,
      result: room.status === 'finished' ? { recorded: room.recorded } : null,
      cancelReason: reason,
    };
  }

  /**
   * The invite ended unanswered (it ran out, or the host walked away): mark the challenge and take
   * the invite banner off the invited player's screen. Declines and withdrawals were already marked.
   */
  private async closeChallenge(now: number) {
    const room = this.room!;
    const status = room.cancelled?.reason === 'expired' ? 'expired' : room.cancelled?.reason === 'declined' ? 'declined' : 'cancelled';
    await this.env.DB.prepare("UPDATE challenges SET status = ?, responded_at = ? WHERE id = ? AND status = 'pending'")
      .bind(status, now, room.challengeId).run();
    if (room.inviteeId && room.challengeId) await playerHub(this.env, room.inviteeId).revoke(room.challengeId);
  }

  /** The accounts of the people in this match (never a bot's). */
  private people() {
    const room = this.room!;
    return SIDES.filter((side) => side !== room.bot).map((side) => room.seats[side]?.userId).filter((id): id is string => !!id);
  }

  /** While a match runs, each player's account points at it, so the app can offer to rejoin after a restart. */
  private async setActiveMatch(matchId: string) {
    const ids = this.people();
    await this.env.DB.batch(ids.map((id) => this.env.DB.prepare('UPDATE users SET active_match_id = ? WHERE id = ?').bind(matchId, id)));
  }

  private async clearActiveMatch() {
    const room = this.room!;
    const ids = this.people();
    await this.env.DB.batch(ids.map((id) => this.env.DB.prepare('UPDATE users SET active_match_id = NULL WHERE id = ? AND active_match_id = ?')
      .bind(id, room.matchId)));
  }
}
