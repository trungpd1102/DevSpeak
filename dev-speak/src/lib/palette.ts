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

export type ActivityId = 'cards' | 'dictation' | 'pairs' | 'speak';

/** `text` is the activity colour used for words on `bg` or `card`. */
export type ActivityColors = { fill: string; onFill: string; edge: string; text: string };

const pink = { fill: '#FF8FD0', onFill: '#3D0A2B', edge: '#C4579A' };
const sky = { fill: '#6FDBFA', onFill: '#06303F', edge: '#3499BA' };
const amber = { fill: '#FFC06A', onFill: '#3D2204', edge: '#C98330' };

const cardsActivity = (colors: Colors): ActivityColors => ({
  fill: colors.primary,
  onFill: colors.onPrimary,
  edge: colors.primaryEdge,
  text: colors.primaryText,
});

export const ACTIVITIES: Record<'light' | 'dark', Record<ActivityId, ActivityColors>> = {
  light: {
    cards: cardsActivity(LIGHT),
    dictation: { ...pink, text: '#9C1F6B' },
    pairs: { ...sky, text: '#0B5C7C' },
    speak: { ...amber, text: '#7F4A05' },
  },
  dark: {
    cards: cardsActivity(DARK),
    dictation: { ...pink, text: '#FFA6DC' },
    pairs: { ...sky, text: '#86E4FF' },
    speak: { ...amber, text: '#FFCF8A' },
  },
};

/** The pink planet with a ring, the same in both themes. */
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
