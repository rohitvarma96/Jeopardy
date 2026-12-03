import { describe, expect, test } from '@jest/globals';

import { CATEGORY_IDS } from '../src/data/categories';
import {
  chooseCategory, createSimultaneousDraft, DRAFT_STAGE_MS, draftView, settleDraft, type SimultaneousDraft,
} from '../src/features/category-draft/simultaneous';

const SEED = 4242;
const choose = (draft: SimultaneousDraft, side: 'player' | 'opponent', id: (typeof CATEGORY_IDS)[number], now = 0) => {
  const result = chooseCategory(draft, side, id, now, SEED);
  if (!result.ok) throw new Error(result.error);
  return result.draft;
};

describe('simultaneous draft (Phase 7)', () => {
  test('each stage closes the moment both players have chosen; the mix is both picks plus three system choices', () => {
    let draft = createSimultaneousDraft(0);
    draft = choose(draft, 'player', 'music');
    expect(draft.stage).toBe('ban');
    draft = choose(draft, 'opponent', 'sports', 1_000);
    expect(draft).toMatchObject({ stage: 'pick', endsAt: 1_000 + DRAFT_STAGE_MS });
    draft = choose(draft, 'player', 'science');
    draft = choose(draft, 'opponent', 'history');
    expect(draft.stage).toBe('complete');
    const ids = draft.categories.map((entry) => entry.categoryId);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    expect(ids.slice(0, 2)).toEqual(['science', 'history']);
    expect(ids).not.toContain('music');
    expect(ids).not.toContain('sports');
    expect(draft.categories.filter((entry) => entry.source === 'system')).toHaveLength(3);
  });

  test('a ban or pick both players make counts once', () => {
    let draft = createSimultaneousDraft(0);
    draft = choose(choose(draft, 'player', 'music'), 'opponent', 'music');
    expect(draftView(draft, 'player').options).toHaveLength(CATEGORY_IDS.length - 1);
    draft = choose(choose(draft, 'player', 'space'), 'opponent', 'space');
    expect(draft.categories[0]).toEqual({ categoryId: 'space', source: 'both' });
    expect(draft.categories.filter((entry) => entry.source === 'system')).toHaveLength(4);
  });

  test('refuses banned, repeated and late choices', () => {
    let draft = choose(choose(createSimultaneousDraft(0), 'player', 'music'), 'opponent', 'sports');
    expect(chooseCategory(draft, 'player', 'music', 0, SEED)).toEqual({ ok: false, error: 'category-unavailable' });
    draft = choose(draft, 'player', 'science');
    expect(chooseCategory(draft, 'player', 'history', 0, SEED)).toEqual({ ok: false, error: 'already-chosen' });
    draft = choose(draft, 'opponent', 'history');
    expect(chooseCategory(draft, 'player', 'space', 0, SEED)).toEqual({ ok: false, error: 'draft-closed' });
  });

  test('when the clock runs out the server chooses for whoever did not, the same way every time', () => {
    const start = choose(createSimultaneousDraft(0), 'player', 'music');
    expect(settleDraft(start, DRAFT_STAGE_MS - 1, SEED)).toBe(start);
    const settled = settleDraft(start, DRAFT_STAGE_MS, SEED);
    expect(settled.stage).toBe('pick');
    expect(settled.bans.player).toBe('music');
    expect(settled.bans.opponent).not.toBeNull();
    expect(settleDraft(start, DRAFT_STAGE_MS, SEED)).toEqual(settled);
    const done = settleDraft(settled, settled.endsAt, SEED);
    expect(done.stage).toBe('complete');
    expect(done.categories).toHaveLength(5);
  });

  test("each player sees their own choices, and the rival's only once the stage has closed", () => {
    let draft = choose(createSimultaneousDraft(0), 'player', 'music');
    expect(draftView(draft, 'opponent')).toMatchObject({ myBan: null, rivalBan: null, rivalLocked: true });
    expect(draftView(draft, 'player')).toMatchObject({ myBan: 'music', rivalLocked: false });
    draft = choose(draft, 'opponent', 'sports');
    expect(draftView(draft, 'opponent')).toMatchObject({ myBan: 'sports', rivalBan: 'music', rivalLocked: false });
    draft = choose(draft, 'opponent', 'history');
    expect(draftView(draft, 'player').rivalPick).toBeNull();
    draft = choose(draft, 'player', 'science');
    const view = draftView(draft, 'opponent');
    expect(view.rivalPick).toBe('science');
    expect(view.categories.slice(0, 2)).toEqual([{ categoryId: 'science', source: 'opponent' }, { categoryId: 'history', source: 'player' }]);
  });
});
