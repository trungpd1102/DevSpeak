import { en } from './en.ts';
import { vi, type Dict } from './vi.ts';

export type Lang = 'vi' | 'en';

export const LANGS: readonly Lang[] = ['vi', 'en'];

export const DICTS: Record<Lang, Dict> = { vi, en };

export const isLang = (value: unknown): value is Lang => value === 'vi' || value === 'en';

/** The phone's first language decides: Vietnamese gives Vietnamese, anything else English. */
export function startLang(localeTags: readonly string[]): Lang {
  const [first] = localeTags;
  return first?.toLowerCase().startsWith('vi') ? 'vi' : 'en';
}
