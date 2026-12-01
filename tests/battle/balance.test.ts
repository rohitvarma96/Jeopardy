import { expect, test } from '@jest/globals';

import { runScenario, SCENARIOS, simulateMatch, TARGETS } from '../../scripts/simulate-matches';

// A small slice of `npm run simulate` (10,000 matches), so a rules change cannot silently break balance.
test.each(SCENARIOS.map((scenario) => [scenario.name, scenario] as const))('%s: knockouts and draws stay on target', (_name, scenario) => {
  const report = runScenario(scenario, 120);
  expect(report.knockoutRate).toBeGreaterThanOrEqual(TARGETS.minKnockoutRate);
  expect(report.drawRate).toBeLessThan(TARGETS.maxDrawRate);
  expect(report.averageQuestions).toBeGreaterThan(5);
});

test('a simulated match is deterministic per seed', () => {
  expect(simulateMatch(42, [3, 3])).toEqual(simulateMatch(42, [3, 3]));
});
