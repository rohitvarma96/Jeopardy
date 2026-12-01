/**
 * Balance simulation for own-pace battles: AI vs AI through the real engine.
 *
 *   npm run simulate                    10,000 matches, all scenarios
 *   npm run simulate -- --matches 2000  fewer matches
 *
 * The opponent seat is the engine's own mock opponent. The player seat is driven by the same
 * planner (`planOpponentTurn`) with an independent seed, through the same validated actions.
 * Targets (docs/online/Plan.md, Phase 1): knockouts >= 75% and draws < 1%.
 */
import { BOOSTERS } from '../src/data/boosters';
import { CATEGORY_IDS } from '../src/data/categories';
import { FIGHTERS } from '../src/data/fighters';
import {
  BATTLE_RULES,
  createBattle,
  nextEventAt,
  planOpponentTurn,
  step,
  unusedBoosters,
  type AiStep,
  type BattleRules,
  type BattleSetup,
  type BattleState,
  type Combatant,
} from '../src/game/battle';
import { createRng, hashSeed, seededShuffle } from '../src/game/random';
import type { BoosterId, BoosterLoadout } from '../src/game/types/booster';

export const TARGETS = { minKnockoutRate: 0.75, maxDrawRate: 0.01 };

type Scenario = { name: string; levels: (random: () => number) => [number, number] };

export const SCENARIOS: Scenario[] = [
  { name: 'even (both level 3)', levels: () => [3, 3] },
  { name: 'mixed (levels 1-5)', levels: (random) => [1 + Math.floor(random() * 5), 1 + Math.floor(random() * 5)] },
  { name: 'weak (both level 1)', levels: () => [1, 1] },
];

const BATTLE_BOOSTERS = BOOSTERS.map((booster) => booster.id).filter((id): id is Exclude<BoosterId, 'second-chance'> => id !== 'second-chance');

function combatant(name: string, level: number, random: () => number, seed: number): Combatant {
  const fighter = FIGHTERS[Math.floor(random() * FIGHTERS.length)];
  const boosterIds = seededShuffle(BATTLE_BOOSTERS, hashSeed(seed, name, 'loadout')).slice(0, 3) as unknown as BoosterLoadout;
  return { name, fighterId: fighter.id, boosterIds, level };
}

type MatchResult = {
  reason: string;
  winner: string | null;
  decidedBy?: string;
  /** Highest question number either side reached. */
  questions: number;
  durationMs: number;
};

/** Plays one full match. The player seat mirrors the mock opponent's planner with its own seed. */
export function simulateMatch(seed: number, levels: [number, number], rules: BattleRules = BATTLE_RULES): MatchResult {
  const random = createRng(hashSeed(seed, 'sim-setup'));
  const setup: BattleSetup = {
    matchId: `sim-${seed}`,
    seed,
    player: combatant('Player bot', levels[0], random, seed),
    opponent: combatant('Opponent bot', levels[1], random, seed),
    categoryIds: seededShuffle(CATEGORY_IDS, hashSeed(seed, 'sim-categories')).slice(0, 5),
  };
  let state: BattleState = createBattle(setup, 0, { rules, control: 'ai' });
  let plan = null as { key: string; steps: AiStep[]; next: number } | null;
  const mirrorSeed = hashSeed(seed, 'player-seat');

  for (let guard = 0; state.phase === 'live'; guard++) {
    if (guard > 5_000) throw new Error(`Match ${seed} did not finish.`);
    const turn = state.cursors.player.turn;
    if (turn.status === 'answering' && plan?.key !== turn.key) {
      const fighter = state.fighters.player;
      plan = {
        key: turn.key,
        next: 0,
        steps: planOpponentTurn({
          rules, seed: mirrorSeed, questionKey: turn.key, questionNumber: state.cursors.player.index + 1,
          openedAtMs: turn.openedAtMs, timeMs: turn.timeMs, question: turn.question,
          level: fighter.level, hp: fighter.hp, combo: fighter.combo, available: unusedBoosters(fighter),
        }),
      };
    }
    const planned = turn.status === 'answering' && plan?.key === turn.key ? plan.steps[plan.next] : undefined;
    const engineAt = nextEventAt(state) ?? Infinity;
    if (planned && planned.atMs <= engineAt && planned.atMs >= state.nowMs) {
      plan!.next += 1;
      if (planned.type === 'booster') {
        state = step(state, { type: 'activateBooster', side: 'player', questionKey: turn.key, boosterId: planned.boosterId, atMs: planned.atMs }).state;
      } else {
        // The planner avoids the opponent seat's 50:50 removals; re-aim a guess at a visible option.
        const live = state.cursors.player.turn;
        const optionIndex = live.removed.includes(planned.optionIndex)
          ? live.question.options.findIndex((_, index) => !live.removed.includes(index))
          : planned.optionIndex;
        state = step(state, { type: 'answer', side: 'player', questionKey: turn.key, optionIndex, atMs: planned.atMs }).state;
      }
      continue;
    }
    if (planned && planned.atMs < state.nowMs) {
      plan!.next += 1;
      continue;
    }
    state = step(state, { type: 'tick', atMs: engineAt }).state;
  }

  return {
    reason: state.outcome!.reason,
    winner: state.outcome!.winner,
    decidedBy: state.outcome!.decidedBy,
    questions: Math.max(state.cursors.player.index, state.cursors.opponent.index) + 1,
    durationMs: state.outcome!.atMs - state.startedAtMs,
  };
}

export type ScenarioReport = {
  name: string;
  matches: number;
  knockoutRate: number;
  decisionRate: number;
  drawRate: number;
  decidedBy: Record<string, number>;
  playerWinRate: number;
  averageQuestions: number;
  averageKnockoutQuestion: number;
  /** Matches that reached the last damage tier (overdrive). */
  overdriveRate: number;
  averageSeconds: number;
};

export function runScenario(scenario: Scenario, matches: number, rules: BattleRules = BATTLE_RULES): ScenarioReport {
  const random = createRng(hashSeed('sim-levels', scenario.name));
  const results = Array.from({ length: matches }, (_, index) => simulateMatch(index + 1, scenario.levels(random), rules));
  const share = (predicate: (result: MatchResult) => boolean) => results.filter(predicate).length / matches;
  const mean = (values: number[]) => values.reduce((total, value) => total + value, 0) / Math.max(1, values.length);
  const decisions = results.filter((result) => result.reason === 'decision');
  return {
    name: scenario.name,
    matches,
    knockoutRate: share((result) => result.reason === 'knockout'),
    decisionRate: share((result) => result.reason === 'decision'),
    drawRate: share((result) => result.reason === 'draw'),
    decidedBy: Object.fromEntries(['hp', 'correct', 'speed'].map((step) => [step, decisions.filter((result) => result.decidedBy === step).length])),
    playerWinRate: share((result) => result.winner === 'player'),
    averageQuestions: mean(results.map((result) => result.questions)),
    averageKnockoutQuestion: mean(results.filter((result) => result.reason === 'knockout').map((result) => result.questions)),
    overdriveRate: share((result) => result.questions >= rules.damageTiers[rules.damageTiers.length - 1].fromQuestion),
    averageSeconds: mean(results.map((result) => result.durationMs / 1000)),
  };
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

function main() {
  const flag = process.argv.indexOf('--matches');
  const total = flag >= 0 ? Number(process.argv[flag + 1]) : 10_000;
  if (!Number.isSafeInteger(total) || total < SCENARIOS.length) throw new Error('Use --matches with a whole number of at least 3.');
  const tiers = BATTLE_RULES.damageTiers.map((tier) => `Q${tier.fromQuestion}+ ${tier.base}`).join(', ');
  console.log(`Own-pace balance: ${total} AI-vs-AI matches, ${BATTLE_RULES.questionCount} questions, tiers ${tiers}\n`);

  const reports = SCENARIOS.map((scenario, index) =>
    runScenario(scenario, Math.floor(total / SCENARIOS.length) + (index < total % SCENARIOS.length ? 1 : 0)));
  const rows = [
    ['Scenario', 'Matches', 'KO', 'Decision (hp/correct/speed)', 'Draw', 'P1 wins', 'Avg Qs', 'Avg KO Q', 'Overdrive', 'Avg length'],
    ...reports.map((report) => [
      report.name, String(report.matches), percent(report.knockoutRate),
      `${percent(report.decisionRate)} (${report.decidedBy.hp}/${report.decidedBy.correct}/${report.decidedBy.speed})`,
      percent(report.drawRate), percent(report.playerWinRate), report.averageQuestions.toFixed(1),
      report.averageKnockoutQuestion.toFixed(1), percent(report.overdriveRate), `${report.averageSeconds.toFixed(1)} s`,
    ]),
  ];
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  for (const row of rows) console.log(row.map((cell, column) => cell.padEnd(widths[column])).join('  '));

  const overall = {
    knockout: reports.reduce((sum, report) => sum + report.knockoutRate * report.matches, 0) / total,
    draw: reports.reduce((sum, report) => sum + report.drawRate * report.matches, 0) / total,
  };
  const passed = overall.knockout >= TARGETS.minKnockoutRate && overall.draw < TARGETS.maxDrawRate;
  console.log(`\nOverall: KO ${percent(overall.knockout)} (target >= ${percent(TARGETS.minKnockoutRate)}), ` +
    `draws ${percent(overall.draw)} (target < ${percent(TARGETS.maxDrawRate)}) -> ${passed ? 'PASS' : 'FAIL'}`);
  if (!passed) process.exitCode = 1;
}

// Run only as the bundled CLI (`npm run simulate`), never when a test imports this module.
if (/simulate-matches\.c?js$/.test(process.argv[1] ?? '')) main();
