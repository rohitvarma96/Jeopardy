import { cutline } from './cutline';

export const colors = {
  background: cutline.ink,
  surface: cutline.panel,
  primary: cutline.lime,
  primaryAction: cutline.lime,
  gold: cutline.lime,
  success: cutline.confirm,
  damage: cutline.warning,
  text: cutline.white,
  textSecondary: cutline.muted,
  onPrimary: cutline.ink,
  muted: cutline.muted,
  border: cutline.rule,
  track: '#101210',
  transparent: 'transparent',
} as const;
