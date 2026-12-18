import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DECK, type CardItem } from '../data/cards';
import { startLang, type Lang } from '../i18n/lang';
import type { PracticeField } from '../shared/types';
import { deckOf, makeOwnCard, mergeCards, ownCards, tombstone, type NewCard } from './cards';
import { dateKey } from './dates';
import { applyEvent, gradeEvent, practiceEvent, queueEvent, type LocalEvent, type Stamp } from './events';
import { newId } from './ids';
import { emptyState, progressOf, readSave, type AppState, type Recording } from './saved';
import type { DeviceSettings } from './settings';
import type { StoredCard } from './srs';

export type { AppState, Recording };

const STORAGE_KEY = 'devspeak.v1';
const BROKEN_KEY = 'devspeak.v1.broken';

type Store = AppState & {
  /** Cards to study: own cards first, then the shared set; deleted and paused cards left out. */
  deck: CardItem[];
  /** The learner's own cards, for the My cards screen. */
  myCards: CardItem[];
  gradeCard: (cardId: string, next: StoredCard) => void;
  logPractice: (field: PracticeField, amount: number) => void;
  addCard: (card: NewCard) => void;
  removeCard: (cardId: string) => void;
  addRecording: (recording: Recording) => void;
  removeRecording: (recordingId: string) => void;
  updateSettings: (changes: Partial<DeviceSettings>) => void;
};

const deviceLang = (): Lang => startLang(getLocales().map(({ languageTag }) => languageTag));

const StoreContext = createContext<Store | null>(null);

function parseState(raw: string): AppState | null {
  try {
    return readSave(JSON.parse(raw), deviceLang());
  } catch {
    return null;
  }
}

async function loadState(): Promise<AppState> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (raw === null) return emptyState(deviceLang());

  const state = parseState(raw);
  if (state) return state;

  // Keep the unreadable copy, because the next save overwrites the main key.
  await AsyncStorage.setItem(BROKEN_KEY, raw);
  return emptyState(deviceLang());
}

const stampNow = (now: Date): Stamp => ({ id: newId(now), at: now.toISOString() });

/** Progress changes only through events: applied here at once, and queued for other devices once logged in. */
const withEvent = (state: AppState, change: LocalEvent): AppState => ({
  ...state,
  ...applyEvent(progressOf(state), change),
  outbox: queueEvent(state.outbox, change, state.account !== null),
});

function withoutOwnCard(state: AppState, cardId: string, at: string): AppState {
  const card = ownCards(state.cards).find((candidate) => candidate.id === cardId);
  if (card === undefined) return state;
  return { ...state, cards: mergeCards(state.cards, [tombstone(card, at)]) };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [hasStorageError, setHasStorageError] = useState(false);

  useEffect(() => {
    loadState().then(setState, () => {
      setHasStorageError(true);
      setState(emptyState(deviceLang()));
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

  const gradeCard = useCallback((cardId: string, next: StoredCard) => {
    const now = new Date();
    const stamp = stampNow(now);
    update((current) =>
      withEvent(current, gradeEvent(stamp, { cardId, card: next, date: dateKey(now), isNew: current.srs[cardId] === undefined })),
    );
  }, [update]);

  const logPractice = useCallback((field: PracticeField, amount: number) => {
    const now = new Date();
    const change = practiceEvent(stampNow(now), dateKey(now), field, amount);
    update((current) => withEvent(current, change));
  }, [update]);

  const addCard = useCallback((fields: NewCard) => {
    const now = new Date();
    const card = makeOwnCard(fields, newId(now), now.toISOString());
    update((current) => ({ ...current, cards: mergeCards(current.cards, [card]) }));
  }, [update]);

  const removeCard = useCallback((cardId: string) => {
    const at = new Date().toISOString();
    update((current) => withoutOwnCard(current, cardId, at));
  }, [update]);

  const addRecording = useCallback(
    (recording: Recording) => update((current) => ({ ...current, recordings: [...current.recordings, recording] })),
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

  const cards = state?.cards;
  const paused = state?.paused;
  const deck = useMemo(() => (cards && paused ? deckOf(DECK, cards, paused) : []), [cards, paused]);
  const myCards = useMemo(() => (cards ? ownCards(cards) : []), [cards]);

  const store = useMemo<Store | null>(() => {
    if (state === null) return null;
    return {
      ...state,
      deck,
      myCards,
      gradeCard,
      logPractice,
      addCard,
      removeCard,
      addRecording,
      removeRecording,
      updateSettings,
    };
  }, [state, deck, myCards, gradeCard, logPractice, addCard, removeCard, addRecording, removeRecording, updateSettings]);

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
