import type { ImageSourcePropType } from 'react-native';

import type { BoosterId } from '../game/types/booster';
import type { CategoryId } from '../game/types/match';

export type RelayUnitArtwork = {
  accent: string;
  mark: ImageSourcePropType;
  dormant: ImageSourcePropType;
  field: ImageSourcePropType;
};

export const categoryCrests = {
  science: {
    accent: '#B7EF63', mark: require('../../assets/images/relay-units/science.png'),
    dormant: require('../../assets/images/relay-units/science-cold.png'), field: require('../../assets/images/relay-units/science-field.png'),
  },
  sports: {
    accent: '#FFB845', mark: require('../../assets/images/relay-units/sports.png'),
    dormant: require('../../assets/images/relay-units/sports-cold.png'), field: require('../../assets/images/relay-units/sports-field.png'),
  },
  history: {
    accent: '#D9954A', mark: require('../../assets/images/relay-units/history.png'),
    dormant: require('../../assets/images/relay-units/history-cold.png'), field: require('../../assets/images/relay-units/history-field.png'),
  },
  'movies-tv': {
    accent: '#FF8269', mark: require('../../assets/images/relay-units/movies-tv.png'),
    dormant: require('../../assets/images/relay-units/movies-tv-cold.png'), field: require('../../assets/images/relay-units/movies-tv-field.png'),
  },
  space: {
    accent: '#B9B6FF', mark: require('../../assets/images/relay-units/space.png'),
    dormant: require('../../assets/images/relay-units/space-cold.png'), field: require('../../assets/images/relay-units/space-field.png'),
  },
  technology: {
    accent: '#69DAFF', mark: require('../../assets/images/relay-units/technology.png'),
    dormant: require('../../assets/images/relay-units/technology-cold.png'), field: require('../../assets/images/relay-units/technology-field.png'),
  },
  geography: {
    accent: '#72D6B5', mark: require('../../assets/images/relay-units/geography.png'),
    dormant: require('../../assets/images/relay-units/geography-cold.png'), field: require('../../assets/images/relay-units/geography-field.png'),
  },
  music: {
    accent: '#FE9CD4', mark: require('../../assets/images/relay-units/music.png'),
    dormant: require('../../assets/images/relay-units/music-cold.png'), field: require('../../assets/images/relay-units/music-field.png'),
  },
  // Placeholder crests (scripts/build-relay-units.cjs) until design draws these two.
  literature: {
    accent: '#F5D76E', mark: require('../../assets/images/relay-units/literature.png'),
    dormant: require('../../assets/images/relay-units/literature-cold.png'), field: require('../../assets/images/relay-units/literature-field.png'),
  },
  art: {
    accent: '#D08BFF', mark: require('../../assets/images/relay-units/art.png'),
    dormant: require('../../assets/images/relay-units/art-cold.png'), field: require('../../assets/images/relay-units/art-field.png'),
  },
} satisfies Record<CategoryId, RelayUnitArtwork>;

export const powerDevices = {
  '50-50': {
    accent: '#FFC83D', mark: require('../../assets/images/relay-units/50-50.png'),
    dormant: require('../../assets/images/relay-units/50-50-cold.png'), field: require('../../assets/images/relay-units/50-50-field.png'),
    schematic: require('../../assets/images/relay-units/50-50-schematic.png'),
  },
  'extra-time': {
    accent: '#43E2FF', mark: require('../../assets/images/relay-units/extra-time.png'),
    dormant: require('../../assets/images/relay-units/extra-time-cold.png'), field: require('../../assets/images/relay-units/extra-time-field.png'),
    schematic: require('../../assets/images/relay-units/extra-time-schematic.png'),
  },
  'second-chance': {
    accent: '#A1ACC8', mark: require('../../assets/images/relay-units/second-chance.png'),
    dormant: require('../../assets/images/relay-units/second-chance-cold.png'), field: require('../../assets/images/relay-units/second-chance-field.png'),
    schematic: require('../../assets/images/relay-units/second-chance-schematic.png'),
  },
  'double-damage': {
    accent: '#FFA26B', mark: require('../../assets/images/relay-units/double-damage.png'),
    dormant: require('../../assets/images/relay-units/double-damage-cold.png'), field: require('../../assets/images/relay-units/double-damage-field.png'),
    schematic: require('../../assets/images/relay-units/double-damage-schematic.png'),
  },
  'mind-shield': {
    accent: '#C291FF', mark: require('../../assets/images/relay-units/mind-shield.png'),
    dormant: require('../../assets/images/relay-units/mind-shield-cold.png'), field: require('../../assets/images/relay-units/mind-shield-field.png'),
    schematic: require('../../assets/images/relay-units/mind-shield-schematic.png'),
  },
  'streak-saver': {
    accent: '#59D7AC', mark: require('../../assets/images/relay-units/streak-saver.png'),
    dormant: require('../../assets/images/relay-units/streak-saver-cold.png'), field: require('../../assets/images/relay-units/streak-saver-field.png'),
    schematic: require('../../assets/images/relay-units/streak-saver-schematic.png'),
  },
} satisfies Record<BoosterId, RelayUnitArtwork & { schematic: ImageSourcePropType }>;
