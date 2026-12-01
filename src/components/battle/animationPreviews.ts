import type { BattleView, Hit, Resolution, Side } from '../../game/battle';

const fighter = (side: Side): BattleView['player'] => ({
  side, fighterId: side === 'player' ? 'arcane' : 'shadow', name: side === 'player' ? 'You' : 'Nightblade',
  level: 3, hp: 100, maxHp: 100, combo: 0, bestCombo: 0,
  stats: { correct: 0, wrong: 0, timeouts: 0, damageDealt: 0, attacksBlocked: 0, correctTimeMs: 0 },
  boosterIds: ['50-50', 'extra-time', 'mind-shield'], usedBoosterIds: [],
  armed: { doubleDamage: false, mindShield: false, streakSaver: false },
  progress: { questionNumber: 1, answered: 0, done: false },
});

const base: BattleView = {
  phase: 'live', questionCount: 15, questionNumber: 1, categoryId: 'science',
  player: fighter('player'), opponent: fighter('opponent'),
  question: {
    key: 'preview', number: 1, categoryId: 'science', difficulty: 'easy',
    prompt: 'Animation preview only', options: [], timeMs: 12000, totalMs: 12000, remainingMs: 12000,
    status: 'answering', outcome: null, correctIndex: null, boosterUsed: null, baseDamage: 10, overdrive: false,
  },
  waiting: false, events: [], boosters: [], outcome: null,
};

const hit: Hit = {
  attacker: 'player', base: 10, doubled: false, speedBonus: 2, passiveBonus: 0, raw: 12,
  blocked: false, bulwarkReduction: 0, damage: 12, targetHp: 88,
};
const strike = (key: string, overrides: Partial<Hit> = {}, comboAfter = 3): Resolution => {
  const attacker = overrides.attacker ?? 'player';
  return {
    key, side: attacker, atMs: 1000,
    result: { outcome: 'correct', comboAfter, comboSaved: false, boosterId: null },
    hit: { ...hit, ...overrides, attacker },
  };
};

const combat: BattleView = { ...base, opponent: { ...base.opponent, hp: 88 }, events: [strike('preview-hit')] };
const shield: BattleView = {
  ...base, events: [strike('preview-shield', { blocked: true, damage: 0, targetHp: 100 })],
};
const victory: BattleView = {
  ...base, phase: 'finished', question: null, opponent: { ...base.opponent, hp: 0 },
  events: [strike('preview-finisher', { damage: 12, targetHp: 0 })],
  outcome: { winner: 'player', reason: 'knockout', atMs: 1 },
};
const defeat: BattleView = {
  ...base, phase: 'finished', question: null, player: { ...base.player, hp: 0 },
  events: [strike('preview-defeat', { attacker: 'opponent', targetHp: 0 })],
  outcome: { winner: 'opponent', reason: 'knockout', atMs: 2 },
};

/** Synthetic public views, isolated from the live store and engine. No preview can dispatch gameplay. */
export const ANIMATION_PREVIEWS: { label: string; view: BattleView }[] = [
  { label: 'Entrance / idle', view: base },
  { label: 'Attack / hit / answers / combo', view: combat },
  { label: 'Two-way exchange', view: {
    ...combat, player: { ...base.player, hp: 88 },
    events: [strike('preview-exchange'), strike('preview-exchange', { attacker: 'opponent' }, 1)],
  } },
  { label: 'Shield impact', view: shield },
  { label: 'Booster activation', view: { ...base, question: { ...base.question!, boosterUsed: 'extra-time' } } },
  { label: 'Next question', view: { ...base, questionNumber: 2, question: { ...base.question!, key: 'preview-next', number: 2 } } },
  { label: 'Finisher / victory', view: victory },
  { label: 'Finisher / defeat', view: defeat },
];
