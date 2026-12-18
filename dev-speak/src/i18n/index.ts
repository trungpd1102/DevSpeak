import { useStore } from '../lib/store';
import { intervalBetween } from '../lib/dates';
import { DICTS, type Lang } from './lang';
import type { Dict } from './vi';

export { LANGS, startLang, type Lang } from './lang';
export type { Dict } from './vi';

export const useLang = (): Lang => useStore().settings.lang;

/** The dictionary of the chosen language: `t.cards.flip`, `t.myCards.saved(3)`. */
export const useT = (): Dict => DICTS[useLang()];

export const formatDate = (t: Dict, date: Date, options: Intl.DateTimeFormatOptions): string =>
  date.toLocaleDateString(t.locale, options);

export function formatInterval(t: Dict, from: Date, to: Date): string {
  const { unit, value } = intervalBetween(from, to);
  return t.interval[unit](value);
}
