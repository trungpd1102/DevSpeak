import { isLang, type Lang } from '../i18n/lang.ts';
import { isAppearance, isThemeId, type Appearance, type ThemeId } from './palette.ts';
import { DEFAULT_ROUND_SIZE, ROUND_SIZES, type RoundSize } from './round.ts';

/**
 * Settings of this device. `roundSize` moves into the profile at first login (M2).
 * `reminderAt` is 'HH:MM' or null for off; reminders arrive in M3.
 * `appearance` and `theme` stay per device: a phone and a PC can look different.
 */
export type DeviceSettings = {
  lang: Lang;
  roundSize: RoundSize;
  reminderAt: string | null;
  appearance: Appearance;
  theme: ThemeId;
};

export const defaultSettings = (lang: Lang): DeviceSettings => ({
  lang,
  roundSize: DEFAULT_ROUND_SIZE,
  reminderAt: null,
  appearance: 'system',
  theme: 'galaxy',
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isRoundSize = (value: unknown): value is RoundSize => ROUND_SIZES.some((size) => size === value);

export const isReminderTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Each setting is checked on its own, so one bad or missing value does not reset the others. */
export function readSettings(saved: unknown, deviceLang: Lang): DeviceSettings {
  const fallback = defaultSettings(deviceLang);
  if (!isRecord(saved)) return fallback;
  return {
    lang: isLang(saved.lang) ? saved.lang : fallback.lang,
    roundSize: isRoundSize(saved.roundSize) ? saved.roundSize : fallback.roundSize,
    reminderAt: isReminderTime(saved.reminderAt) ? saved.reminderAt : fallback.reminderAt,
    appearance: isAppearance(saved.appearance) ? saved.appearance : fallback.appearance,
    theme: isThemeId(saved.theme) ? saved.theme : fallback.theme,
  };
}
