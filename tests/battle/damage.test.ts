import { describe, expect, test } from '@jest/globals';

import {
  applyComboResult,
  BATTLE_RULES,
  calculateAttack,
  speedBonus,
  type AttackInput,
} from '../../src/game/battle';
import { NO_PASSIVES } from './helpers';

const attack = (overrides: Partial<AttackInput> = {}) =>
  calculateAttack({
    rules: NO_PASSIVES,
    baseDamage: 10,
    elapsedMs: 1_000,
    timeMs: 12_000,
    attacker: { fighterId: 'arcane', passiveUsed: false, doubleDamageArmed: false },
    defender: { fighterId: 'shadow', passiveUsed: false, shieldArmed: false, hp: 100 },
    ...overrides,
  });

describe('speed bonus', () => {
  test.each([
    [0, 3],
    [2_999, 3],
    [3_000, 2],
    [5_999, 2],
    [6_000, 1],
    [8_999, 1],
    [9_000, 0],
    [11_999, 0],
    [16_000, 0],
    [-50, 3],
  ])('%i ms -> +%i', (elapsed, bonus) => {
    expect(speedBonus(elapsed, 12_000, BATTLE_RULES.speedBonusMax)).toBe(bonus);
  });
});

describe('attack damage', () => {
  test('tier base plus speed bonus', () => {
    expect(attack()).toMatchObject({ base: 10, doubled: false, speedBonus: 3, raw: 13, damage: 13, blocked: false });
    expect(attack({ baseDamage: 12, elapsedMs: 4_000 })).toMatchObject({ base: 12, speedBonus: 2, damage: 14 });
    expect(attack({ baseDamage: 15, elapsedMs: 10_000 })).toMatchObject({ base: 15, speedBonus: 0, damage: 15 });
  });

  test('Double Damage doubles the base only and is consumed', () => {
    const hit = attack({ attacker: { fighterId: 'arcane', passiveUsed: false, doubleDamageArmed: true } });
    expect(hit).toMatchObject({ base: 20, doubled: true, speedBonus: 3, raw: 23, damage: 23 });
    expect(hit.consumes.doubleDamage).toBe(true);
  });

  test('Mind Shield blocks the whole event, including the doubled base, and is consumed', () => {
    const hit = attack({
      attacker: { fighterId: 'arcane', passiveUsed: false, doubleDamageArmed: true },
      defender: { fighterId: 'titan', passiveUsed: false, shieldArmed: true, hp: 100 },
      rules: BATTLE_RULES,
    });
    expect(hit).toMatchObject({ raw: 26, blocked: true, damage: 0, bulwarkReduction: 0 });
    // Shield, Double Damage and the attacker's passive are spent; Titan's Bulwark is not.
    expect(hit.consumes).toEqual({ doubleDamage: true, attackerPassive: true, shield: true, defenderPassive: false });
  });

  test('damage never takes HP below 0', () => {
    expect(attack({ defender: { fighterId: 'shadow', passiveUsed: false, shieldArmed: false, hp: 4 } })).toMatchObject({
      raw: 13,
      damage: 4,
    });
    expect(attack({ defender: { fighterId: 'shadow', passiveUsed: false, shieldArmed: false, hp: 0 } }).damage).toBe(0);
  });

  test('Bulwark reduces the first unblocked hit by 3', () => {
    const hit = attack({ rules: BATTLE_RULES, attacker: { fighterId: 'sylva', passiveUsed: true, doubleDamageArmed: false }, defender: { fighterId: 'titan', passiveUsed: false, shieldArmed: false, hp: 100 } });
    expect(hit).toMatchObject({ raw: 13, bulwarkReduction: 3, damage: 10 });
    expect(hit.consumes.defenderPassive).toBe(true);
    const later = attack({ rules: BATTLE_RULES, attacker: { fighterId: 'sylva', passiveUsed: true, doubleDamageArmed: false }, defender: { fighterId: 'titan', passiveUsed: true, shieldArmed: false, hp: 100 } });
    expect(later).toMatchObject({ bulwarkReduction: 0, damage: 13 });
  });

  test.each([
    ['arcane', 11_000, 3],
    ['shadow', 5_999, 3],
    ['shadow', 6_000, 0],
    ['sylva', 1_000, 3],
    ['sylva', 11_000, 3],
    ['titan', 1_000, 0],
  ] as const)('%s offensive passive on an answer after %i ms: +%i', (fighterId, elapsedMs, bonus) => {
    const hit = attack({
      rules: BATTLE_RULES,
      elapsedMs,
      attacker: { fighterId, passiveUsed: false, doubleDamageArmed: false },
    });
    expect(hit.passiveBonus).toBe(bonus);
    expect(hit.consumes.attackerPassive).toBe(bonus > 0);
  });

  test('passives do nothing once used or when disabled', () => {
    const titan = { fighterId: 'titan', passiveUsed: false, shieldArmed: false, hp: 100 } as const;
    expect(attack({ rules: BATTLE_RULES, attacker: { fighterId: 'arcane', passiveUsed: true, doubleDamageArmed: false } }).passiveBonus).toBe(0);
    expect(attack({ rules: NO_PASSIVES }).passiveBonus).toBe(0);
    expect(attack({ rules: NO_PASSIVES, defender: titan }).bulwarkReduction).toBe(0);
  });
});

describe('combo', () => {
  test('correct answers extend the combo and track the best', () => {
    expect(applyComboResult({ combo: 2, bestCombo: 2, streakSaverArmed: false }, true)).toEqual({
      combo: 3,
      bestCombo: 3,
      streakSaverArmed: false,
      saved: false,
    });
    expect(applyComboResult({ combo: 0, bestCombo: 4, streakSaverArmed: true }, true)).toEqual({
      combo: 1,
      bestCombo: 4,
      streakSaverArmed: true,
      saved: false,
    });
  });

  test('a miss resets the combo unless Streak Saver is armed, which is then spent', () => {
    expect(applyComboResult({ combo: 3, bestCombo: 3, streakSaverArmed: false }, false)).toEqual({
      combo: 0,
      bestCombo: 3,
      streakSaverArmed: false,
      saved: false,
    });
    expect(applyComboResult({ combo: 3, bestCombo: 3, streakSaverArmed: true }, false)).toEqual({
      combo: 3,
      bestCombo: 3,
      streakSaverArmed: false,
      saved: true,
    });
  });
});
