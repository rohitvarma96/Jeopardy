/**
 * Tunable combat values (CTX-04, CTX-05). Interpretations are documented in
 * docs/GAMEPLAY_DECISIONS.md; the engine reads only these values.
 */
export type DamageTier = {
  /** First question number (1-based) this tier applies to. */
  fromQuestion: number;
  /** Base damage of a correct answer, before Double Damage, speed bonus and passives. */
  base: number;
};

export type BattleRules = {
  startingHp: number;
  /** Both players get the same questions in the same order; the match is decided after the last one. */
  questionCount: number;
  questionTimeMs: number;
  /** Gap between a side's answer (or timeout) and its next question opening. */
  nextQuestionDelayMs: number;
  /** Ordered by `fromQuestion`. The attacker's own question number picks the tier. */
  damageTiers: readonly DamageTier[];
  speedBonusMax: number;
  extraTimeMs: number;
  doubleDamageMultiplier: number;
  fiftyFiftyRemoves: number;
  passivesEnabled: boolean;
};

export const BATTLE_RULES: BattleRules = {
  startingHp: 100,
  questionCount: 15,
  questionTimeMs: 12_000,
  nextQuestionDelayMs: 400,
  damageTiers: [
    { fromQuestion: 1, base: 10 },
    { fromQuestion: 6, base: 12 },
    { fromQuestion: 11, base: 15 },
  ],
  speedBonusMax: 3,
  extraTimeMs: 5_000,
  doubleDamageMultiplier: 2,
  fiftyFiftyRemoves: 2,
  passivesEnabled: true,
};

/** Index into `rules.damageTiers` for a 1-based question number. */
export function damageTierIndex(rules: BattleRules, questionNumber: number): number {
  let index = 0;
  rules.damageTiers.forEach((tier, tierIndex) => {
    if (questionNumber >= tier.fromQuestion) index = tierIndex;
  });
  return index;
}

/** Base damage of a correct answer on the attacker's own question `questionNumber` (1-based). */
export function baseDamageFor(rules: BattleRules, questionNumber: number): number {
  return rules.damageTiers[damageTierIndex(rules, questionNumber)]?.base ?? 0;
}

/** The final, highest tier is "overdrive" (question 11 onward with the default rules). */
export function isOverdrive(rules: BattleRules, questionNumber: number): boolean {
  return rules.damageTiers.length > 1 && damageTierIndex(rules, questionNumber) === rules.damageTiers.length - 1;
}
