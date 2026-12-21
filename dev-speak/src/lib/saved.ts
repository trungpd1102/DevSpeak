import type { Lang } from '../i18n/lang.ts';
import { EVENT_TYPES, TOPIC_IDS, type Card, type PauseMap, type PauseMark, type Profile, type TopicId } from '../shared/types.ts';
import { isRecord } from '../shared/validate.ts';
import { isProfile } from './api.ts';
import { LOCAL_OWNER } from './cards.ts';
import type { LocalEvent, LocalProgress } from './events.ts';
import type { DayMap } from './progress.ts';
import { defaultSettings, readSettings, type DeviceSettings } from './settings.ts';
import type { SrsMap } from './srs.ts';

export type Recording = {
  id: string;
  topicId: string;
  at: string;
  seconds: number;
  targetSeconds: number;
};

/** Who uses this device's account; null until the first login. The session token lives in secure storage, not here. */
export type Account = { username: string; deviceId: string };

export type SyncState = {
  /** Number of the last event batch downloaded; 0 before the first. */
  lastSeq: number;
  /** Cards changed after this time are still to be downloaded. */
  cardsSince: string | null;
  /** Own cards changed after this time are still to be sent. */
  pushedCardsAt: string | null;
  lastSyncAt: string | null;
  /** The server no longer knows this session: studying goes on, sync waits for a new login. */
  isSessionEnded: boolean;
};

export const EMPTY_SYNC: SyncState = { lastSeq: 0, cardsSince: null, pushedCardsAt: null, lastSyncAt: null, isSessionEnded: false };

/** Everything the app keeps on this device. */
export type AppState = {
  srs: SrsMap;
  days: DayMap;
  paused: PauseMap;
  /** Own cards, and shared cards newer than the built-in copy; deleted ones stay as tombstones. */
  cards: Card[];
  /** Events waiting to be sent. Stays empty while nobody is logged in. */
  outbox: LocalEvent[];
  account: Account | null;
  /** The account's profile, a copy of the server's; null until the first login. */
  profile: Profile | null;
  sync: SyncState;
  recordings: Recording[];
  settings: DeviceSettings;
};

export const emptyState = (lang: Lang): AppState => ({
  srs: {},
  days: {},
  paused: {},
  cards: [],
  outbox: [],
  account: null,
  profile: null,
  sync: EMPTY_SYNC,
  recordings: [],
  settings: defaultSettings(lang),
});

export const progressOf = ({ srs, days, paused }: AppState): LocalProgress => ({ srs, days, paused });

/** Own cards from before M2 had no update time; any old time works, since every later edit beats it. */
const OLD_CARD_AT = '2026-12-18T00:00:00.000Z';

const isTopic = (value: unknown): value is TopicId => TOPIC_IDS.some((topic) => topic === value);

const withTombstone = (card: Card, isDeleted: boolean): Card => (isDeleted ? { ...card, deleted: true } : card);

/** Saves from before M2 keep own cards in `custom`, without an owner or an update time. */
function readCard(value: unknown): Card | null {
  if (!isRecord(value)) return null;
  const { id, topic, vi, en, note, owner, updatedAt, deleted } = value;
  if (typeof id !== 'string' || typeof vi !== 'string' || typeof en !== 'string') return null;
  const card: Card = {
    id,
    topic: isTopic(topic) ? topic : 'mine',
    vi,
    en,
    note: typeof note === 'string' ? note : '',
    owner: typeof owner === 'string' ? owner : LOCAL_OWNER,
    updatedAt: typeof updatedAt === 'string' ? updatedAt : OLD_CARD_AT,
  };
  return withTombstone(card, deleted === true);
}

const readCards = (value: unknown): Card[] =>
  Array.isArray(value) ? value.map(readCard).filter((card): card is Card => card !== null) : [];

const isPauseMark = (value: unknown): value is PauseMark =>
  isRecord(value) && typeof value.isPaused === 'boolean' && typeof value.at === 'string';

const isMarkEntry = (entry: [string, unknown]): entry is [string, PauseMark] => isPauseMark(entry[1]);

const readPaused = (value: unknown): PauseMap => (isRecord(value) ? Object.fromEntries(Object.entries(value).filter(isMarkEntry)) : {});

/** This app wrote the queue; the light check only catches a damaged save. The server checks every field. */
const isQueuedEvent = (value: unknown): value is LocalEvent =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.at === 'string' &&
  EVENT_TYPES.some((type) => type === value.type) &&
  isRecord(value.payload);

const readOutbox = (value: unknown): LocalEvent[] => (Array.isArray(value) ? value.filter(isQueuedEvent) : []);

const readAccount = (value: unknown): Account | null =>
  isRecord(value) && typeof value.username === 'string' && typeof value.deviceId === 'string'
    ? { username: value.username, deviceId: value.deviceId }
    : null;

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isTimeOrNull = (value: unknown): value is string | null => value === null || typeof value === 'string';

/** Each field on its own, so a save from before sync existed starts from the beginning. */
function readSync(value: unknown): SyncState {
  if (!isRecord(value)) return EMPTY_SYNC;
  return {
    lastSeq: isCount(value.lastSeq) ? value.lastSeq : EMPTY_SYNC.lastSeq,
    cardsSince: isTimeOrNull(value.cardsSince) ? value.cardsSince : EMPTY_SYNC.cardsSince,
    pushedCardsAt: isTimeOrNull(value.pushedCardsAt) ? value.pushedCardsAt : EMPTY_SYNC.pushedCardsAt,
    lastSyncAt: isTimeOrNull(value.lastSyncAt) ? value.lastSyncAt : EMPTY_SYNC.lastSyncAt,
    isSessionEnded: value.isSessionEnded === true,
  };
}

type SavedCore = { srs: SrsMap; days: DayMap; recordings: Recording[] } & Record<string, unknown>;

/**
 * Schedules, day logs and recordings were written by this app and are read as they are,
 * as before M2. Day logs from before quizzes lack fields; `dayLog` fills them in.
 */
const isSavedCore = (value: unknown): value is SavedCore =>
  isRecord(value) && isRecord(value.srs) && isRecord(value.days) && Array.isArray(value.recordings);

/**
 * A save from any version of the app, or null when its core is unreadable.
 * Parts added later read as empty, so an old save keeps its progress.
 */
export function readSave(value: unknown, deviceLang: Lang): AppState | null {
  if (!isSavedCore(value)) return null;
  return {
    srs: value.srs,
    days: value.days,
    paused: readPaused(value.paused),
    cards: readCards(value.cards ?? value.custom),
    outbox: readOutbox(value.outbox),
    account: readAccount(value.account),
    profile: isProfile(value.profile) ? value.profile : null,
    sync: readSync(value.sync),
    recordings: value.recordings,
    settings: readSettings(value.settings, deviceLang),
  };
}
