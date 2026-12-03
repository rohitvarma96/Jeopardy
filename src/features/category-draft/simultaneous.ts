import { CATEGORY_IDS } from '../../data/categories';
import { otherSide, type Side } from '../../game/battle/types';
import { hashSeed, seededShuffle } from '../../game/random';
import { MATCH_RULES } from '../../game/rules';
import type { CategoryId, DraftCategory } from '../../game/types/match';

/**
 * The online category draft (online plan, Phase 7). Both players ban at the same time, then pick at
 * the same time; a stage closes when both have chosen or its timer runs out, and the server chooses
 * for anyone who did not. A category both players ban or pick counts once. The system then fills the
 * mix to five from what is left. Pure: the Match Durable Object runs it, the app only shows it.
 */
export const DRAFT_STAGE_MS = 10_000;

export type DraftSource = Side | 'both' | 'system';
/** A category in the final mix. `source` is an engine seat ('player' = the first seat), not a perspective. */
export type SeatDraftCategory = { categoryId: CategoryId; source: DraftSource };

export type SimultaneousDraft = {
  stage: 'ban' | 'pick' | 'complete';
  /** When the open stage closes (server time). */
  endsAt: number;
  bans: Record<Side, CategoryId | null>;
  picks: Record<Side, CategoryId | null>;
  /** The final mix, once complete. */
  categories: SeatDraftCategory[];
};

export type DraftChoiceError = 'draft-closed' | 'already-chosen' | 'category-unavailable';

export function createSimultaneousDraft(now: number): SimultaneousDraft {
  return { stage: 'ban', endsAt: now + DRAFT_STAGE_MS, bans: { player: null, opponent: null }, picks: { player: null, opponent: null }, categories: [] };
}

const banned = (draft: SimultaneousDraft) => [...new Set([draft.bans.player, draft.bans.opponent].filter((id): id is CategoryId => id !== null))];

/** What a seat may choose in the open stage: any category to ban; anything not banned to pick. */
export function draftOptions(draft: SimultaneousDraft): CategoryId[] {
  if (draft.stage === 'ban') return [...CATEGORY_IDS];
  if (draft.stage === 'pick') return CATEGORY_IDS.filter((id) => !banned(draft).includes(id));
  return [];
}

function close(draft: SimultaneousDraft, now: number, seed: number): SimultaneousDraft {
  if (draft.stage === 'ban') return { ...draft, stage: 'pick', endsAt: now + DRAFT_STAGE_MS };
  const picks = [draft.picks.player, draft.picks.opponent].filter((id): id is CategoryId => id !== null);
  const chosen: SeatDraftCategory[] = draft.picks.player !== null && draft.picks.player === draft.picks.opponent
    ? [{ categoryId: draft.picks.player, source: 'both' }]
    : (['player', 'opponent'] as const).flatMap((side) => draft.picks[side] ? [{ categoryId: draft.picks[side]!, source: side }] : []);
  const rest = seededShuffle(CATEGORY_IDS.filter((id) => !banned(draft).includes(id) && !picks.includes(id)), hashSeed(seed, 'draft-system'));
  const system = rest.slice(0, MATCH_RULES.categoryCount - chosen.length).map((categoryId): SeatDraftCategory => ({ categoryId, source: 'system' }));
  return { ...draft, stage: 'complete', endsAt: now, categories: [...chosen, ...system] };
}

/** One seat's ban or pick. The stage closes as soon as both seats have chosen. */
export function chooseCategory(draft: SimultaneousDraft, side: Side, categoryId: CategoryId, now: number, seed: number):
  { ok: true; draft: SimultaneousDraft } | { ok: false; error: DraftChoiceError } {
  if (draft.stage === 'complete') return { ok: false, error: 'draft-closed' };
  const slot = draft.stage === 'ban' ? 'bans' : 'picks';
  if (draft[slot][side] !== null) return { ok: false, error: 'already-chosen' };
  if (!draftOptions(draft).includes(categoryId)) return { ok: false, error: 'category-unavailable' };
  const next = { ...draft, [slot]: { ...draft[slot], [side]: categoryId } };
  return { ok: true, draft: next[slot].player !== null && next[slot].opponent !== null ? close(next, now, seed) : next };
}

/** Closes a stage whose timer ran out, choosing (seeded) for each seat that did not. */
export function settleDraft(draft: SimultaneousDraft, now: number, seed: number): SimultaneousDraft {
  if (draft.stage === 'complete' || now < draft.endsAt) return draft;
  const slot = draft.stage === 'ban' ? 'bans' : 'picks';
  const options = draftOptions(draft);
  const filled = { ...draft[slot] };
  for (const side of ['player', 'opponent'] as const) {
    filled[side] ??= seededShuffle(options, hashSeed(seed, 'draft-auto', draft.stage, side))[0];
  }
  return close({ ...draft, [slot]: filled }, now, seed);
}

export const draftCategoryIds = (draft: SimultaneousDraft) => draft.categories.map((entry) => entry.categoryId);

/** The draft as one seat sees it: the rival's choice stays hidden until its stage has closed. */
export type DraftView = {
  stage: SimultaneousDraft['stage'];
  endsAt: number;
  options: CategoryId[];
  myBan: CategoryId | null;
  rivalBan: CategoryId | null;
  myPick: CategoryId | null;
  rivalPick: CategoryId | null;
  /** Whether the rival has locked a choice in the open stage (never which one). */
  rivalLocked: boolean;
  /** Perspective sources: 'player' is the viewer. A shared pick shows as the viewer's. */
  categories: DraftCategory[];
};

export function draftView(draft: SimultaneousDraft, me: Side): DraftView {
  const rival = otherSide(me);
  const slot = draft.stage === 'ban' ? 'bans' : 'picks';
  return {
    stage: draft.stage,
    endsAt: draft.endsAt,
    options: draftOptions(draft),
    myBan: draft.bans[me],
    rivalBan: draft.stage === 'ban' ? null : draft.bans[rival],
    myPick: draft.picks[me],
    rivalPick: draft.stage === 'complete' ? draft.picks[rival] : null,
    rivalLocked: draft.stage !== 'complete' && draft[slot][rival] !== null,
    categories: draft.categories.map((entry) => ({
      categoryId: entry.categoryId,
      source: entry.source === 'system' ? 'system' : entry.source === rival ? 'opponent' : 'player',
    })),
  };
}
