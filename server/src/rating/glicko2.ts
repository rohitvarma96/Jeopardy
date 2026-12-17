/**
 * Glicko-2 (Mark Glickman, "Example of the Glicko-2 system", 2013): a rating, how sure the system is
 * of it (RD, rating deviation) and how erratic the player is (volatility). The online plan rates one
 * match per rating period (docs/online/Plan.md, Phase 9).
 */
export type Rating = { rating: number; rd: number; volatility: number };
/** A game in the period: the opponent's rating before it, and the score (1 win, 0.5 draw, 0 loss). */
export type RatedGame = { opponent: Pick<Rating, 'rating' | 'rd'>; score: number };

export const START_RATING: Rating = { rating: 1500, rd: 350, volatility: 0.06 };
/** How much volatility may change per period (Glickman suggests 0.3-1.2; smaller is steadier). */
export const TAU = 0.5;
/** RD never grows past a new player's. */
export const MAX_RD = 350;

const SCALE = 173.7178;
const EPSILON = 0.000001;
const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const expected = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));

/** The rating after one period with these games (none: only the RD grows). */
export function updateRating(player: Rating, games: readonly RatedGame[], tau = TAU): Rating {
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.rd / SCALE;
  const sigma = player.volatility;
  if (games.length === 0) {
    return { ...player, rd: Math.min(MAX_RD, Math.sqrt(phi * phi + sigma * sigma) * SCALE) };
  }

  const scaled = games.map((game) => {
    const muJ = (game.opponent.rating - 1500) / SCALE;
    const phiJ = game.opponent.rd / SCALE;
    return { gJ: g(phiJ), e: expected(mu, muJ, phiJ), score: game.score };
  });
  const v = 1 / scaled.reduce((sum, { gJ, e }) => sum + gJ * gJ * e * (1 - e), 0);
  const improvement = scaled.reduce((sum, { gJ, e, score }) => sum + gJ * (score - e), 0);
  const delta = v * improvement;

  // The new volatility: the root of f, by the Illinois algorithm (step 5 of the paper).
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (tau * tau);
  };
  let lower = a;
  let upper: number;
  if (delta * delta > phi * phi + v) {
    upper = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0) k++;
    upper = a - k * tau;
  }
  let fLower = f(lower);
  let fUpper = f(upper);
  while (Math.abs(upper - lower) > EPSILON) {
    const c = lower + ((lower - upper) * fLower) / (fUpper - fLower);
    const fC = f(c);
    if (fC * fUpper <= 0) {
      lower = upper;
      fLower = fUpper;
    } else {
      fLower /= 2;
    }
    upper = c;
    fUpper = fC;
  }
  const newSigma = Math.exp(lower / 2);

  const phiStar = Math.sqrt(phi * phi + newSigma * newSigma);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * improvement;
  return { rating: SCALE * newMu + 1500, rd: Math.min(MAX_RD, SCALE * newPhi), volatility: newSigma };
}
