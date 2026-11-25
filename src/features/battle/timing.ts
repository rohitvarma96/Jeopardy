/**
 * After the arena zooms in on a resolution, attacks wait this long so the player can take in the
 * matchup before the first strike. Exchanges without an attack keep the original reveal length.
 */
export const ATTACK_HOLD_MS = 1000;

/** Extra reveal time a resolution needs: the hold applies only when an attack will be animated. */
export function attackHoldMs(resolution: { hits: readonly { void: boolean }[] } | undefined) {
  return resolution?.hits.some((hit) => !hit.void) ? ATTACK_HOLD_MS : 0;
}
