import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DECK, type CardItem } from '../data/cards';
import { isLang, startLang, type Lang } from '../i18n/lang';
import { addPractice, type DayLog, type DayMap } from './progress';
import { DEFAULT_ROUND_SIZE, ROUND_SIZES, type RoundSize } from './round';
import type { SrsMap, StoredCard } from './srs';

const STORAGE_KEY = 'devspeak.v1';
const BROKEN_KEY = 'devspeak.v1.broken';

export type Recording = {
  id: string;
  topicId: string;
  at: string;
  seconds: number;
  targetSeconds: number;
};

/**
 * Settings of this device. `roundSize` moves into the profile at first login (M2).
 * `reminderAt` is 'HH:MM' or null for off; reminders arrive in M3.
 */
export type DeviceSettings = { lang: Lang; roundSize: RoundSize; reminderAt: string | null };


/** Everything the app keeps on this device; also the content of the export file. */
export type AppState = { srs: SrsMap; custom: CardItem[]; days: DayMap; recordings: Recording[]; settings: DeviceSettings };

/** Saves from before settings existed have none. */
type SavedState = Omit<AppState, 'settings'> & { settings?: unknown };

type Store = AppState & {
  deck: CardItem[];
  gradeCard: (cardId: string, next: StoredCard) => void;
  logPractice: (field: keyof DayLog, amount: number) => void;
  addCard: (card: Pick<CardItem, 'vi' | 'en' | 'note'>) => void;
  removeCard: (cardId: string) => void;
  addRecording: (recording: Recording) => void;
  removeRecording: (recordingId: string) => void;
  updateSettings: (changes: Partial<DeviceSettings>) => void;
};

const deviceLang = (): Lang => startLang(getLocales().map(({ languageTag }) => languageTag));

const defaultSettings = (): DeviceSettings => ({ lang: deviceLang(), roundSize: DEFAULT_ROUND_SIZE, reminderAt: null });

const emptyState = (): AppState => ({ srs: {}, custom: [], days: {}, recordings: [], settings: defaultSettings() });

const StoreContext = createContext<Store | null>(null);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isSavedState = (value: unknown): value is SavedState =>
  isRecord(value) &&
  isRecord(value.srs) &&
  isRecord(value.days) &&
  Array.isArray(value.custom) &&
  Array.isArray(value.recordings);

const isRoundSize = (value: unknown): value is RoundSize => ROUND_SIZES.some((size) => size === value);

export const isReminderTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Each setting is checked on its own, so one bad value does not reset the others. */
function readSettings(saved: unknown): DeviceSettings {
  const fallback = defaultSettings();
  if (!isRecord(saved)) return fallback;
  return {
    lang: isLang(saved.lang) ? saved.lang : fallback.lang,
    roundSize: isRoundSize(saved.roundSize) ? saved.roundSize : fallback.roundSize,
    reminderAt: isReminderTime(saved.reminderAt) ? saved.reminderAt : null,
  };
}

const withSettings = (saved: SavedState): AppState => ({ ...saved, settings: readSettings(saved.settings) });

function parseState(raw: string): AppState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isSavedState(parsed) ? withSettings(parsed) : null;
  } catch {
    return null;
  }
}

async function loadState(): Promise<AppState> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (raw === null) return emptyState();

  const state = parseState(raw);
  if (state) return state;

  // Keep the unreadable copy, because the next save overwrites the main key.
  await AsyncStorage.setItem(BROKEN_KEY, raw);
  return emptyState();
}

function withPractice(state: AppState, changes: Partial<DayLog>): AppState {
  return { ...state, days: addPractice(state.days, new Date(), changes) };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [hasStorageError, setHasStorageError] = useState(false);

  useEffect(() => {
    loadState().then(setState, () => {
      setHasStorageError(true);
      setState(emptyState());
    });
  }, []);

  useEffect(() => {
    // After a failed read, saving could replace good data with an empty state.
    if (state === null || hasStorageError) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => setHasStorageError(true));
  }, [state, hasStorageError]);

  const update = useCallback((change: (current: AppState) => AppState) => {
    setState((current) => (current ? change(current) : current));
  }, []);

  const gradeCard = useCallback(
    (cardId: string, next: StoredCard) =>
      update((current) => {
        const isNew = current.srs[cardId] === undefined;
        const graded = { ...current, srs: { ...current.srs, [cardId]: next } };
        return withPractice(graded, { cards: 1, newCards: isNew ? 1 : 0 });
      }),
    [update],
  );

  const logPractice = useCallback(
    (field: keyof DayLog, amount: number) => update((current) => withPractice(current, { [field]: amount })),
    [update],
  );

  const addCard = useCallback(
    (card: Pick<CardItem, 'vi' | 'en' | 'note'>) =>
      update((current) => ({
        ...current,
        custom: [...current.custom, { ...card, id: `mine-${Date.now()}`, topic: 'mine' }],
      })),
    [update],
  );

  const removeCard = useCallback(
    (cardId: string) =>
      update((current) => {
        const { [cardId]: _removed, ...srs } = current.srs;
        return { ...current, srs, custom: current.custom.filter((card) => card.id !== cardId) };
      }),
    [update],
  );

  const addRecording = useCallback(
    (recording: Recording) =>
      update((current) => ({ ...current, recordings: [...current.recordings, recording] })),
    [update],
  );

  const removeRecording = useCallback(
    (recordingId: string) =>
      update((current) => ({
        ...current,
        recordings: current.recordings.filter((recording) => recording.id !== recordingId),
      })),
    [update],
  );

  const updateSettings = useCallback(
    (changes: Partial<DeviceSettings>) => update((current) => ({ ...current, settings: { ...current.settings, ...changes } })),
    [update],
  );

  const store = useMemo<Store | null>(() => {
    if (state === null) return null;
    return {
      ...state,
      // The learner's own cards come first: sentences they met today matter most.
      deck: [...state.custom, ...DECK],
      gradeCard,
      logPractice,
      addCard,
      removeCard,
      addRecording,
      removeRecording,
      updateSettings,
    };
  }, [state, gradeCard, logPractice, addCard, removeCard, addRecording, removeRecording, updateSettings]);

  if (store === null) return null;
  return (
    <StorageErrorContext value={hasStorageError}>
      <StoreContext value={store}>{children}</StoreContext>
    </StorageErrorContext>
  );
}

const StorageErrorContext = createContext(false);

export const useStorageError = (): boolean => use(StorageErrorContext);

export function useStore(): Store {
  const store = use(StoreContext);
  if (store === null) throw new Error('useStore must be used inside StoreProvider');
  return store;
}
