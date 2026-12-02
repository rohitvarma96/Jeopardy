import type { BOOSTERS } from '../../data/boosters';
import type { CATEGORIES } from '../../data/categories';
import type { FIGHTERS } from '../../data/fighters';
import type { GAME_MODES } from '../../data/modes';
import type { IconName } from './IconSlot';

/**
 * The shared data (src/data) is also read by the server, so it cannot import UI types. This checks
 * at compile time, from the UI side, that every icon it names is an Ionicons glyph.
 */
type DataIcon =
  | (typeof FIGHTERS)[number]['icon'] | (typeof BOOSTERS)[number]['icon']
  | (typeof CATEGORIES)[number]['icon'] | (typeof GAME_MODES)[number]['icon'];
export type DataIconsAreGlyphs = [DataIcon] extends [IconName] ? true : never;
export const DATA_ICONS_ARE_GLYPHS: DataIconsAreGlyphs = true;
