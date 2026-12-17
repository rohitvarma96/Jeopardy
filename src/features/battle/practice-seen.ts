import AsyncStorage from '@react-native-async-storage/async-storage';

import type { BattleState } from '../../game/battle';

/** The Practice questions this phone has asked, with when: Practice skips them while unseen ones fit. */
export const PRACTICE_SEEN_KEY = 'brain-brawl/practice-seen';
/** The whole Practice pack (640) fits; the oldest are forgotten beyond this. */
export const PRACTICE_SEEN_MAX = 800;

let seen: ReadonlyMap<string, number> = new Map();
let loading: Promise<void> | null = null;

function parse(saved: string | null): Map<string, number> {
  try {
    const value: unknown = JSON.parse(saved ?? 'null');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return new Map();
    return new Map(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number'));
  } catch {
    return new Map();
  }
}

/** Reads what this phone has seen (once; later calls wait for the same read). Never throws. */
export function loadPracticeSeen(): Promise<void> {
  loading ??= AsyncStorage.getItem(PRACTICE_SEEN_KEY).then((saved) => { seen = new Map([...parse(saved), ...seen]); }, () => undefined);
  return loading;
}

/** What Practice should avoid now: question id to the time it was seen. */
export const practiceSeen = (): ReadonlyMap<string, number> => seen;

/** Remembers the questions the player reached in a finished Practice match. Best effort. */
export function rememberPracticeQuestions(battle: BattleState, atMs: number): Promise<void> {
  const reached = battle.questions.slice(0, Math.min(battle.cursors.player.index + 1, battle.questions.length));
  const next = new Map(seen);
  for (const question of reached) {
    next.delete(question.id);
    next.set(question.id, atMs);
  }
  // A Map keeps insertion order, so the first entries are the ones seen longest ago.
  seen = new Map([...next].slice(-PRACTICE_SEEN_MAX));
  return AsyncStorage.setItem(PRACTICE_SEEN_KEY, JSON.stringify(Object.fromEntries(seen))).catch(() => undefined);
}

/** Tests only: forget everything in memory. */
export function resetPracticeSeenForTests() {
  seen = new Map();
  loading = null;
}
