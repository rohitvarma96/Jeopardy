import { BOOSTERS, FIGHTERS, isBattleBoosterId, PLAYER_AVATARS, type BoosterLoadout, type PlayerCard } from '../match/shared';

/**
 * Names a bot may play under: half look like a new player's automatic name (as most guests'
 * do), half like a name someone chose.
 */
const HANDLES = [
  'QuizWolf', 'NovaByte', 'mindmelt', 'TriviaTitan22', 'quietstorm', 'Kestrel', 'FactHunter', 'PixelSage', 'brainy_bee',
  'LateNightQuiz', 'Orbit7', 'Juniper', 'ZeroHour', 'MossyRook', 'CaptainCurious', 'velvetfox', 'SableKnight', 'Hexa',
  'Lumen', 'RiddleMe', 'atlas_ace', 'Bramble', 'Cobalt', 'DuskRunner', 'EchoFive', 'FableFox', 'GlimmerJack', 'HaloQuest',
  'IronOwl', 'JollyRoger9', 'KiteRider', 'LoneSpark', 'MapleMind', 'NeonNomad', 'OnyxPaw', 'Pepperjack', 'QuasarKid',
  'RustyRiddler', 'SolarSnap', 'TangoTen',
] as const;

const BATTLE_BOOSTERS = BOOSTERS.map((booster) => booster.id).filter(isBattleBoosterId);

/**
 * A bot rival for an open challenge (online plan, Phase 9): a plausible name, avatar, Brawler and
 * loadout, and a level within one of the player's. The level is also how well the engine's AI
 * answers (see `knowProbability`), so the bot is about as strong as a player at that level.
 */
export function botCard(rival: PlayerCard, random: () => number = Math.random): PlayerCard {
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  let name: string = rival.name;
  while (name === rival.name) name = random() < 0.5 ? `Brawler${1000 + Math.floor(random() * 9000)}` : pick(HANDLES);
  const boosters = [...BATTLE_BOOSTERS];
  for (let index = boosters.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [boosters[index], boosters[swap]] = [boosters[swap], boosters[index]];
  }
  return {
    userId: crypto.randomUUID(), name, avatarId: pick(PLAYER_AVATARS).id,
    level: Math.max(1, rival.level + Math.floor(random() * 3) - 1),
    fighterId: pick(FIGHTERS).id, boosterIds: boosters.slice(0, 3) as unknown as BoosterLoadout,
  };
}
