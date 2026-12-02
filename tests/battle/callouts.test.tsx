import { describe, expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import type { SharedValue } from 'react-native-reanimated';

import type { CombatCue } from '../../src/components/battle/combatFeedback';
import { FinisherCallout, fitWord, ImpactWord } from '../../src/components/battle/ImpactWord';
import { SIGNATURE_NAMES } from '../../src/components/battle/moves';
import { FIGHTERS } from '../../src/data/fighters';

const elapsed = { value: 0 } as SharedValue<number>;
const cue = (patch: Partial<CombatCue>): CombatCue => ({
  key: 'c', attacker: 'player', target: 'opponent', damage: 9, blocked: false, finishing: false, move: 'punch',
  delayMs: 0, contactMs: 300, hitStopMs: 60, bodyEndMs: 720, fxEndMs: 720, ...patch,
});
const word = (patch: Partial<CombatCue>, name = 'Thorn Volley') => render(
  <ImpactWord cue={cue(patch)} elapsed={elapsed} motionEnabled height={250} width={366} top={60} name={name} />);

describe('attack callouts', () => {
  test('a signature calls its name; punches and kicks STRIKE; a shield BLOCK; the finishing blow KO', async () => {
    await word({ move: 'signature' });
    expect(screen.getByText('THORN VOLLEY!', { includeHiddenElements: true })).toBeTruthy();
    for (const move of ['punch', 'kick'] as const) {
      await word({ move });
      expect(screen.getByText('STRIKE', { includeHiddenElements: true })).toBeTruthy();
    }
    await word({ move: 'signature', blocked: true, damage: 0 });
    expect(screen.getByText('BLOCK', { includeHiddenElements: true })).toBeTruthy();
    await word({ move: 'finisher', finishing: true });
    expect(screen.getByText('KO', { includeHiddenElements: true })).toBeTruthy();
  });

  test('a finisher calls its name as it begins', async () => {
    await render(<FinisherCallout cue={cue({ move: 'finisher', finishing: true, contactMs: 2350 })} elapsed={elapsed}
      motionEnabled height={250} width={366} top={8} name={SIGNATURE_NAMES.shadow} />);
    expect(screen.getByText('CRESCENT STORM!', { includeHiddenElements: true })).toBeTruthy();
    // Reduced motion: no callout, the KO stamp alone says it.
    await render(<FinisherCallout cue={cue({ move: 'finisher', finishing: true })} elapsed={elapsed}
      motionEnabled={false} height={250} width={366} top={8} name={SIGNATURE_NAMES.shadow} />);
    expect(screen.queryByText('CRESCENT STORM!', { includeHiddenElements: true })).toBeNull();
  });

  test('every signature name fits on one line in the smallest arena', () => {
    for (const fighter of FIGHTERS) {
      const text = `${SIGNATURE_NAMES[fighter.id].toUpperCase()}!`, size = fitWord(text, 52, 336);
      expect(size).toBeGreaterThanOrEqual(14);
      expect(text.length * size * .42 + size * .65).toBeLessThanOrEqual(336 * .92 + .001);
    }
    // Short words keep their full size.
    expect(fitWord('KO', 52, 336)).toBe(52);
    expect(fitWord('STRIKE', 52, 336)).toBe(52);
  });
});
