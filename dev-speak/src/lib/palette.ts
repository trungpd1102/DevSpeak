/** Colours from "Visual style" in replica/architecture.en.md. No React here, so node tests can read it. */

export const LIGHT = {
  bg: '#F3F0FF',
  card: '#FFFFFF',
  text: '#1F1845',
  muted: '#5A5282',
  line: '#D6CCF7',
  control: '#8572CC',
  primary: '#6A48D7',
  onPrimary: '#FFFFFF',
  primaryText: '#5F3FCB',
  primaryEdge: '#43289C',
  edge: '#CFC3F5',
  tint: '#E9E2FF',
  onTint: '#4B2FA8',
  accent: '#FFB4A2',
  onAccent: '#5A1A12',
  accentEdge: '#CF7460',
  good: '#0F6A50',
  goodBg: '#D3F5E8',
  onGood: '#FFFFFF',
  goodEdge: '#084534',
  bad: '#B3234B',
  badBg: '#FFE3EA',
  onBad: '#FFFFFF',
  badEdge: '#7A1432',
  micRingOuter: '#FFE9E3',
  micRingInner: '#FFD3C8',
};

export type Colors = typeof LIGHT;
export type ColorName = keyof Colors;

export const DARK: Colors = {
  bg: '#0F0B26',
  card: '#1F1947',
  text: '#F1EDFF',
  muted: '#B9B0DE',
  line: '#3B3273',
  control: '#8577C9',
  primary: '#B8A1FF',
  onPrimary: '#1D1147',
  primaryText: '#CDBBFF',
  primaryEdge: '#6C52C4',
  edge: '#070416',
  tint: '#33296B',
  onTint: '#D9CCFF',
  accent: '#FFB4A2',
  onAccent: '#5A1A12',
  accentEdge: '#CF7460',
  good: '#7DE8C3',
  goodBg: '#153F45',
  onGood: '#05291D',
  goodEdge: '#3FA985',
  bad: '#FF9DB0',
  badBg: '#4C1B3F',
  onBad: '#3D0A1A',
  badEdge: '#C9637A',
  micRingOuter: '#3A1D38',
  micRingInner: '#57264A',
};

export type Mode = 'light' | 'dark';

/** What the user picks: follow the phone, or always light, or always dark. */
export type Appearance = 'system' | Mode;
export const APPEARANCES: Appearance[] = ['system', 'light', 'dark'];

export type ThemeId = 'galaxy' | 'ocean' | 'forest' | 'sunset';
export const THEME_IDS: ThemeId[] = ['galaxy', 'ocean', 'forest', 'sunset'];

export const isThemeId = (value: unknown): value is ThemeId => THEME_IDS.some((id) => id === value);
export const isAppearance = (value: unknown): value is Appearance => APPEARANCES.some((appearance) => appearance === value);

export function resolveMode(appearance: Appearance, phoneScheme: string | null | undefined): Mode {
  const phoneMode: Mode = phoneScheme === 'dark' ? 'dark' : 'light';
  return appearance === 'system' ? phoneMode : appearance;
}

/** The colours a theme changes. Accent, right and wrong stay the same in every theme, so they keep their meaning. */
type Brand = Pick<
  Colors,
  'bg' | 'card' | 'text' | 'muted' | 'line' | 'control' | 'primary' | 'onPrimary' | 'primaryText' | 'primaryEdge' | 'edge' | 'tint' | 'onTint'
>;

const themed = (light: Brand, dark: Brand): Record<Mode, Colors> => ({ light: { ...LIGHT, ...light }, dark: { ...DARK, ...dark } });

/**
 * Galaxy is the original. The others are Galaxy turned to another hue with each colour kept at the same
 * luminance, so every pair keeps Galaxy's contrast; `palette.test.ts` checks them all anyway.
 */
export const THEMES: Record<ThemeId, Record<Mode, Colors>> = {
  galaxy: { light: LIGHT, dark: DARK },
  ocean: themed(
    { bg: '#E7F4FD', card: '#FFFFFF', text: '#12212B', muted: '#475B69', line: '#B5D6EE', control: '#4B85AF', primary: '#2B6894', onPrimary: '#FFFFFF', primaryText: '#2D5F82', primaryEdge: '#1F435D', edge: '#A9CFEA', tint: '#D0E9FB', onTint: '#244B66' },
    { bg: '#081016', card: '#13222C', text: '#E2F2FD', muted: '#9CBACF', line: '#273E4F', control: '#5188AF', primary: '#63B7F2', onPrimary: '#0D1D29', primaryText: '#91CCF6', primaryEdge: '#3A6A8D', edge: '#03070A', tint: '#1F3646', onTint: '#ADD9F8' },
  ),
  forest: themed(
    { bg: '#E7F5EE', card: '#FFFFFF', text: '#16221C', muted: '#4C5C54', line: '#B8D9C9', control: '#5C8972', primary: '#3F6D56', onPrimary: '#FFFFFF', primaryText: '#3C624F', primaryEdge: '#2A4638', edge: '#ACD2BF', tint: '#D1ECDF', onTint: '#304D3F' },
    { bg: '#0A100D', card: '#17221D', text: '#E2F3EB', muted: '#A0BCAE', line: '#2D3F36', control: '#618B76', primary: '#66C193', onPrimary: '#121E18', primaryText: '#92D3B2', primaryEdge: '#486E5B', edge: '#040705', tint: '#26372E', onTint: '#AEDEC6' },
  ),
  sunset: themed(
    { bg: '#FEEFE9', card: '#FFFFFF', text: '#2F1A12', muted: '#6D5248', line: '#F1C9BB', control: '#B86C50', primary: '#A04A2B', onPrimary: '#FFFFFF', primaryText: '#8D472D', primaryEdge: '#65321F', edge: '#EEC0AF', tint: '#FDE0D5', onTint: '#6F3824' },
    { bg: '#180C08', card: '#301B13', text: '#FEECE5', muted: '#D3AEA0', line: '#543428', control: '#B57158', primary: '#F89672', onPrimary: '#2C150D', primaryText: '#FAB59C', primaryEdge: '#98533B', edge: '#0C0503', tint: '#4B2B20', onTint: '#FBC8B5' },
  ),
};

export type ActivityId = 'cards' | 'dictation' | 'pairs' | 'speak';

/** `text` is the activity colour used for words on `bg` or `card`. */
export type ActivityColors = { fill: string; onFill: string; edge: string; text: string };

const pink = { fill: '#FF8FD0', onFill: '#3D0A2B', edge: '#C4579A' };
const sky = { fill: '#6FDBFA', onFill: '#06303F', edge: '#3499BA' };
const amber = { fill: '#FFC06A', onFill: '#3D2204', edge: '#C98330' };

const ACTIVITY_TEXT: Record<Mode, Record<'dictation' | 'pairs' | 'speak', string>> = {
  light: { dictation: '#9C1F6B', pairs: '#0B5C7C', speak: '#7F4A05' },
  dark: { dictation: '#FFA6DC', pairs: '#86E4FF', speak: '#FFCF8A' },
};

/** Cards take the theme's own colour; the other activities keep theirs in every theme. */
export const activitiesFor = (colors: Colors, mode: Mode): Record<ActivityId, ActivityColors> => ({
  cards: { fill: colors.primary, onFill: colors.onPrimary, edge: colors.primaryEdge, text: colors.primaryText },
  dictation: { ...pink, text: ACTIVITY_TEXT[mode].dictation },
  pairs: { ...sky, text: ACTIVITY_TEXT[mode].pairs },
  speak: { ...amber, text: ACTIVITY_TEXT[mode].speak },
});

/** The pink planet with a ring, the same in every theme. */
export const PLANET = { body: '#FF8FD0', shade: '#C4579A', glow: '#FFD1EC', ring: '#FFC06A', ringShade: '#C98330' };

const channel = (hex: string, start: number): number => {
  const value = parseInt(hex.slice(start, start + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string): number =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

/** WCAG contrast ratio of two `#RRGGBB` colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [first, second] = [luminance(a), luminance(b)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
