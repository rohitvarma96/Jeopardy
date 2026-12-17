#!/usr/bin/env node
/**
 * Load test (online plan, Phase 12): many throwaway guests play live matches against a server at
 * once, the way the app does, and the script reports how the server held up.
 *
 *   node scripts/load-test.mjs --players 40            # against staging (default)
 *   node scripts/load-test.mjs --players 40 --base https://...  # another server
 *   node scripts/load-test.mjs --cleanup <guests file> # delete guests left by an interrupted run
 *
 * Half the players pair up through friend challenges, half search with Open challenge (they mostly
 * find each other; a lone one gets a bot). Everyone drafts, readies and answers every question
 * after a human-like 1-5 s (never fast enough to be flagged). Guests are created at most 25 a
 * minute, under the sign-in limit, and their tokens are written to a file first, so they are always
 * deleted at the end (DELETE /v1/me), even after an error.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, at, all) => {
  if (arg.startsWith('--')) pairs.push([arg.slice(2), all[at + 1]?.startsWith('--') || all[at + 1] === undefined ? 'true' : all[at + 1]]);
  return pairs;
}, []));
const BASE = (args.base ?? 'https://brain-brawlers-api-staging.brain-brawlers-server.workers.dev').replace(/\/$/, '');
const WS = BASE.replace(/^http/, 'ws');
const PLAYERS = Math.max(2, Math.floor(Number(args.players ?? 20) / 2) * 2);
const GUESTS_PER_MINUTE = 25;
const MATCH_TIMEOUT_MS = 6 * 60_000;
const guestsFile = args.cleanup ?? path.join(os.tmpdir(), `brain-brawlers-load-${Date.now()}.json`);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const random = (min, max) => min + Math.random() * (max - min);
const stats = { http: {}, errors: {}, connectMs: [], startMs: [], answerMs: [], matchMs: [], finished: 0, abandoned: 0, unexpectedCloses: 0 };
const count = (bucket, key) => { bucket[key] = (bucket[key] ?? 0) + 1; };

async function call(pathname, { method, body, token } = {}) {
  const response = await fetch(BASE + pathname, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  count(stats.http, response.status);
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (!response.ok) throw new Error(`${method ?? 'GET'} ${pathname} -> ${response.status} ${text.slice(0, 120)}`);
  return json;
}

async function cleanup(file) {
  const guests = JSON.parse(fs.readFileSync(file, 'utf8'));
  let deleted = 0;
  for (const guest of guests) {
    try {
      await call('/v1/me', { method: 'DELETE', token: guest.token });
      deleted++;
    } catch (error) {
      console.error('Could not delete', guest.id, String(error.message ?? error));
    }
  }
  console.log(`Deleted ${deleted} of ${guests.length} guests.`);
  if (deleted === guests.length) fs.rmSync(file);
}

/** One player's live match: connect, draft, ready, answer every question, until the result. */
function play(account, matchId, label) {
  return new Promise((resolve) => {
    const began = Date.now();
    let readyAt = null;
    let started = false;
    const answered = new Map();
    let settled = false;
    let socket;
    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (outcome === 'finished') { stats.finished++; stats.matchMs.push(Date.now() - began); } else stats.abandoned++;
      try { socket?.close(1000, 'done'); } catch { /* already closed */ }
      resolve(outcome);
    };
    const timer = setTimeout(() => finish('timeout'), MATCH_TIMEOUT_MS);
    (async () => {
      const { ticket } = await call(`/v1/matches/${matchId}/ticket`, { method: 'POST', token: account.token });
      socket = new WebSocket(`${WS}/ws/matches/${matchId}?ticket=${encodeURIComponent(ticket)}`);
      socket.addEventListener('open', () => stats.connectMs.push(Date.now() - began));
      socket.addEventListener('close', () => { if (!settled) { stats.unexpectedCloses++; finish('closed'); } });
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (message.type === 'error') { count(stats.errors, message.code); return; }
        if (message.type !== 'state') return;
        const state = message.state;
        if (state.status === 'draft' && state.draft) {
          const choice = state.draft.stage === 'ban' ? { type: 'draft.ban', categoryId: label === 'a' ? 'music' : 'sports' }
            : { type: 'draft.pick', categoryId: label === 'a' ? 'literature' : 'art' };
          if (!answered.has(`draft-${state.draft.stage}`)) { answered.set(`draft-${state.draft.stage}`, true); socket.send(JSON.stringify(choice)); }
        }
        if (state.status === 'vs' && readyAt === null) { readyAt = Date.now(); socket.send(JSON.stringify({ type: 'ready' })); }
        const question = state.battle?.question;
        if (question && !started && readyAt !== null) { started = true; stats.startMs.push(Date.now() - readyAt); }
        if (question?.status === 'answering' && !answered.has(question.key)) {
          answered.set(question.key, null);
          setTimeout(() => {
            if (settled) return;
            answered.set(question.key, Date.now());
            socket.send(JSON.stringify({ type: 'answer', questionKey: question.key, optionIndex: Math.floor(Math.random() * question.options.length) }));
          }, random(1_000, 5_000));
        }
        if (question?.status === 'answered' && typeof answered.get(question.key) === 'number') {
          stats.answerMs.push(Date.now() - answered.get(question.key));
          answered.set(question.key, true);
        }
        if (state.result?.recorded || state.status === 'cancelled') finish(state.status === 'cancelled' ? 'cancelled' : 'finished');
      });
    })().catch((error) => { count(stats.errors, String(error.message ?? error).slice(0, 60)); finish('error'); });
  });
}

async function friendMatch(host, guest) {
  const { challenge } = await call('/v1/challenges', { body: {}, token: host.token });
  const { matchId } = await call(`/v1/challenges/${challenge.code}/accept`, { method: 'POST', token: guest.token });
  return Promise.all([play(host, matchId, 'a'), play(guest, matchId, 'b')]);
}

async function openMatch(account, label) {
  for (let polls = 0; polls < 30; polls++) {
    const status = await call('/v1/queue', { method: 'POST', token: account.token });
    if (status.status === 'matched') return play(account, status.matchId, label);
    await sleep(2_000);
  }
  count(stats.errors, 'no-match-found');
  return 'unmatched';
}

const percentile = (values, p) => {
  if (!values.length) return null;
  const sorted = [...values].sort((x, y) => x - y);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]);
};

async function main() {
  if (args.cleanup) return cleanup(args.cleanup);
  console.log(`Load test: ${PLAYERS} players against ${BASE}. Guests file: ${guestsFile}`);
  const guests = [];
  try {
    for (let n = 0; n < PLAYERS; n++) {
      if (n > 0 && n % GUESTS_PER_MINUTE === 0) { console.log(`  ${n} guests made; waiting a minute (sign-in limit)`); await sleep(61_000); }
      const session = await call('/v1/auth/guest', { body: { installSecret: crypto.randomUUID() + crypto.randomUUID() } });
      guests.push({ id: session.user.id, token: session.accessToken });
      fs.writeFileSync(guestsFile, JSON.stringify(guests));
    }
    console.log(`  ${guests.length} guests ready; all matches start now`);
    const half = PLAYERS / 2 - ((PLAYERS / 2) % 2);
    const friends = guests.slice(0, half), open = guests.slice(half);
    const started = Date.now();
    await Promise.all([
      ...Array.from({ length: friends.length / 2 }, (_, n) => friendMatch(friends[2 * n], friends[2 * n + 1]).catch((error) => count(stats.errors, String(error.message).slice(0, 60)))),
      ...open.map((account, n) => openMatch(account, n % 2 ? 'b' : 'a').catch((error) => count(stats.errors, String(error.message).slice(0, 60)))),
    ]);
    const summary = {
      players: PLAYERS, wallSeconds: Math.round((Date.now() - started) / 1000),
      seatsFinished: stats.finished, seatsAbandoned: stats.abandoned, unexpectedCloses: stats.unexpectedCloses,
      connectMs: { p50: percentile(stats.connectMs, 50), p95: percentile(stats.connectMs, 95) },
      readyToFirstQuestionMs: { p50: percentile(stats.startMs, 50), p95: percentile(stats.startMs, 95) },
      answerRoundTripMs: { p50: percentile(stats.answerMs, 50), p95: percentile(stats.answerMs, 95), samples: stats.answerMs.length },
      matchSeconds: { p50: Math.round((percentile(stats.matchMs, 50) ?? 0) / 1000), p95: Math.round((percentile(stats.matchMs, 95) ?? 0) / 1000) },
      httpStatuses: stats.http, errors: stats.errors,
    };
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    if (guests.length) await cleanup(guestsFile);
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
