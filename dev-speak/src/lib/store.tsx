import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as NativeAppState, Platform } from 'react-native';
import { DECK, type CardItem } from '../data/cards';
import { startLang, type Lang } from '../i18n/lang';
import type { Card, PracticeField, Profile } from '../shared/types';
import {
  changePassword as changePasswordCall, deleteAccount as deleteAccountCall, logout as logoutCall, logoutAll as logoutAllCall,
  makeApi, type Api, type ApiError, type ApiResult, type SessionResult,
} from './api';
import { accountOf, deviceNameOf, profileWithSettings, settingsFromProfile, type PasswordForm } from './auth';
import { deckOf, makeOwnCard, mergeCards, ownCards, tombstone, type NewCard } from './cards';
import { dateKey } from './dates';
import { applyEvent, gradeEvent, practiceEvent, queueEvent, seedEvent, type LocalEvent, type Stamp } from './events';
import { newId } from './ids';
import { emptyState, progressOf, readSave, type AppState, type Recording } from './saved';
import { readToken, writeToken } from './session';
import type { DeviceSettings } from './settings';
import type { StoredCard } from './srs';
import { EMPTY_SYNC, retryDelayMs, runSync } from './sync';

export type { AppState, Recording };

const STORAGE_KEY = 'devspeak.v1';
const BROKEN_KEY = 'devspeak.v1.broken';

/** Where the server is. Set EXPO_PUBLIC_API_URL for a build; a development start talks to the local server. */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? 'http://localhost:3000' : '');

export const api: Api = makeApi(API_URL, (url, init) => fetch(url, init));

export const deviceName = deviceNameOf(Platform.OS);

export type SyncStatus = 'idle' | 'syncing' | 'failed';

/** How many changes would be lost by logging out now; 0 means logged out. */
export type LogoutResult = { unsent: number };

type Store = AppState & {
  /** Cards to study: own cards first, then the shared set; deleted and paused cards left out. */
  deck: CardItem[];
  /** The learner's own cards, for the My cards screen. */
  myCards: CardItem[];
  syncStatus: SyncStatus;
  syncError: ApiError | null;
  gradeCard: (cardId: string, next: StoredCard) => void;
  logPractice: (field: PracticeField, amount: number) => void;
  addCard: (card: NewCard) => void;
  editCard: (cardId: string, fields: NewCard) => void;
  removeCard: (cardId: string) => void;
  addRecording: (recording: Recording) => void;
  removeRecording: (recordingId: string) => void;
  updateSettings: (changes: Partial<DeviceSettings>) => void;
  updateProfile: (changes: Partial<Omit<Profile, 'updatedAt'>>) => void;
  /** After a successful sign-up, login or reset: keeps the token and starts syncing. */
  logIn: (username: string, session: SessionResult) => Promise<void>;
  /** Sends what is waiting first; with unsent changes and `force` false, nothing is logged out. */
  logOut: (force: boolean) => Promise<LogoutResult>;
  logOutEverywhere: (force: boolean) => Promise<LogoutResult>;
  changePassword: (form: PasswordForm) => Promise<ApiResult<unknown>>;
  deleteAccount: (password: string) => Promise<ApiResult<unknown>>;
  syncNow: () => void;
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

const ownCard = (state: AppState, cardId: string): Card | undefined => ownCards(state.cards).find((candidate) => candidate.id === cardId);

function withoutOwnCard(state: AppState, cardId: string, at: string): AppState {
  const card = ownCard(state, cardId);
  if (card === undefined) return state;
  return { ...state, cards: mergeCards(state.cards, [tombstone(card, at)]) };
}

function withEditedCard(state: AppState, cardId: string, fields: NewCard, at: string): AppState {
  const card = ownCard(state, cardId);
  if (card === undefined) return state;
  return { ...state, cards: mergeCards(state.cards, [{ ...card, ...fields, updatedAt: at }]) };
}

const hasProgress = (state: AppState): boolean => Object.keys(state.srs).length > 0 || Object.keys(state.days).length > 0;

/**
 * The same person again after the server forgot the session: everything stays, syncing
 * resumes. Anyone else: this device's progress becomes the account's seed, sent once.
 */
function loggedIn(state: AppState, username: string, profile: Profile, now: Date): AppState {
  const settings = settingsFromProfile(state.settings, profile);
  if (state.account?.username === username) {
    return { ...state, profile, settings, sync: { ...state.sync, isSessionEnded: false } };
  }
  const base = state.account === null ? state : emptyState(state.settings.lang);
  const seed = hasProgress(base) ? [seedEvent({ id: `seed-${now.getTime()}`, at: now.toISOString() }, progressOf(base))] : [];
  return { ...base, account: accountOf(username, newId(now)), profile, settings, outbox: seed, sync: EMPTY_SYNC };
}

/** Study data and the account go; the look, language and reminder time stay with the device. */
const loggedOut = (state: AppState): AppState => ({ ...emptyState(state.settings.lang), settings: state.settings });

const withProfileChanges = (state: AppState, changes: Partial<Omit<Profile, 'updatedAt'>>, now: Date): AppState => {
  if (state.profile === null) return state;
  const profile = { ...state.profile, ...changes, updatedAt: now.toISOString() };
  return { ...state, profile, settings: settingsFromProfile(state.settings, profile) };
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [hasStorageError, setHasStorageError] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<ApiError | null>(null);
  const stateRef = useRef<AppState | null>(null);
  const tokenRef = useRef<string | null>(null);
  const syncRef = useRef({ isRunning: false, failures: 0, timer: null as ReturnType<typeof setTimeout> | null });
  const isLoaded = state !== null;

  useEffect(() => {
    Promise.all([loadState(), readToken().catch(() => null)]).then(
      ([loaded, token]) => {
        tokenRef.current = token;
        setState(loaded);
      },
      () => {
        setHasStorageError(true);
        setState(emptyState(deviceLang()));
      },
    );
  }, []);

  useEffect(() => {
    stateRef.current = state;
    // After a failed read, saving could replace good data with an empty state.
    if (state === null || hasStorageError) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => setHasStorageError(true));
  }, [state, hasStorageError]);

  const update = useCallback((change: (current: AppState) => AppState) => {
    setState((current) => (current ? change(current) : current));
  }, []);

  const syncNow = useCallback(() => {
    const current = stateRef.current;
    const token = tokenRef.current;
    const tracker = syncRef.current;
    if (current === null || current.account === null || token === null || current.sync.isSessionEnded || tracker.isRunning) return;
    if (tracker.timer !== null) clearTimeout(tracker.timer);
    tracker.timer = null;
    tracker.isRunning = true;
    setSyncStatus('syncing');
    const read = () => stateRef.current ?? current;
    runSync({ api, token, now: () => new Date(), read, apply: update }).then((outcome) => {
      tracker.isRunning = false;
      if (outcome.ok) {
        tracker.failures = 0;
        setSyncStatus('idle');
        setSyncError(null);
        return;
      }
      tracker.failures += 1;
      setSyncStatus('failed');
      setSyncError(outcome.error);
      if (outcome.error === 'badSession') return;
      tracker.timer = setTimeout(syncNow, retryDelayMs(tracker.failures));
    });
  }, [update]);

  // On open, once both the save and the token are read, and whenever the app comes back to the front.
  useEffect(() => {
    if (!isLoaded) return;
    syncNow();
    const subscription = NativeAppState.addEventListener('change', (status) => {
      if (status === 'active') syncNow();
    });
    const tracker = syncRef.current;
    return () => {
      subscription.remove();
      if (tracker.timer !== null) clearTimeout(tracker.timer);
    };
  }, [isLoaded, syncNow]);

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

  const editCard = useCallback((cardId: string, fields: NewCard) => {
    const at = new Date().toISOString();
    update((current) => withEditedCard(current, cardId, fields, at));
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

  /** Language and round size belong to the profile once logged in, so they follow the account. */
  const updateSettings = useCallback(
    (changes: Partial<DeviceSettings>) => {
      const at = new Date().toISOString();
      const touchesProfile = changes.lang !== undefined || changes.roundSize !== undefined;
      update((current) => ({
        ...current,
        settings: { ...current.settings, ...changes },
        profile: current.profile !== null && touchesProfile ? profileWithSettings(current.profile, changes, at) : current.profile,
      }));
    },
    [update],
  );

  const updateProfile = useCallback(
    (changes: Partial<Omit<Profile, 'updatedAt'>>) => {
      const now = new Date();
      update((current) => withProfileChanges(current, changes, now));
    },
    [update],
  );

  const logIn = useCallback(async (username: string, session: SessionResult) => {
    await writeToken(session.token);
    tokenRef.current = session.token;
    syncRef.current.failures = 0;
    setSyncError(null);
    setSyncStatus('idle');
    const now = new Date();
    const next = loggedIn(stateRef.current ?? emptyState(deviceLang()), username, session.profile, now);
    stateRef.current = next;
    setState(next);
    syncNow();
  }, [syncNow]);

  /** Everything unsent goes first; the server call is best effort, since the token is gone either way. */
  const finishLogout = useCallback(async (force: boolean, endSessions: (token: string) => Promise<unknown>): Promise<LogoutResult> => {
    const token = tokenRef.current;
    const current = stateRef.current;
    if (token !== null && current !== null && !current.sync.isSessionEnded && !force) {
      await runSync({ api, token, now: () => new Date(), read: () => stateRef.current ?? current, apply: update });
    }
    const unsent = stateRef.current?.outbox.length ?? 0;
    if (unsent > 0 && !force) return { unsent };
    if (token !== null) await endSessions(token).catch(() => undefined);
    await writeToken(null);
    tokenRef.current = null;
    update(loggedOut);
    return { unsent: 0 };
  }, [update]);

  const logOut = useCallback((force: boolean) => finishLogout(force, (token) => logoutCall(api, token)), [finishLogout]);
  const logOutEverywhere = useCallback((force: boolean) => finishLogout(force, (token) => logoutAllCall(api, token)), [finishLogout]);

  const changePassword = useCallback(async (form: PasswordForm): Promise<ApiResult<unknown>> => {
    const token = tokenRef.current;
    if (token === null) return { ok: false, error: 'badSession' };
    const result = await changePasswordCall(api, token, { currentPassword: form.currentPassword, newPassword: form.password, deviceName });
    if (!result.ok) return result;
    await writeToken(result.value.token);
    tokenRef.current = result.value.token;
    return result;
  }, []);

  const deleteAccount = useCallback(async (password: string): Promise<ApiResult<unknown>> => {
    const token = tokenRef.current;
    if (token === null) return { ok: false, error: 'badSession' };
    const result = await deleteAccountCall(api, token, password);
    if (!result.ok) return result;
    await writeToken(null);
    tokenRef.current = null;
    update(loggedOut);
    return result;
  }, [update]);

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
      syncStatus,
      syncError,
      gradeCard,
      logPractice,
      addCard,
      editCard,
      removeCard,
      addRecording,
      removeRecording,
      updateSettings,
      updateProfile,
      logIn,
      logOut,
      logOutEverywhere,
      changePassword,
      deleteAccount,
      syncNow,
    };
  }, [
    state, deck, myCards, syncStatus, syncError, gradeCard, logPractice, addCard, editCard, removeCard, addRecording, removeRecording,
    updateSettings, updateProfile, logIn, logOut, logOutEverywhere, changePassword, deleteAccount, syncNow,
  ]);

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
