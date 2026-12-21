/**
 * Types shared by the app and the server. No React, Expo, AWS or ts-fsrs here:
 * the server imports this folder as it is.
 */

export type Lang = 'vi' | 'en';
export const LANGS: readonly Lang[] = ['vi', 'en'];

export type TopicId = 'client' | 'standup' | 'review' | 'explain' | 'fintech' | 'casual' | 'daily' | 'interview' | 'mine';
export const TOPIC_IDS: readonly TopicId[] = ['client', 'standup', 'review', 'explain', 'fintech', 'casual', 'daily', 'interview', 'mine'];

export type RoundSize = 5 | 10 | 20 | 50;
export const ROUND_SIZES: readonly RoundSize[] = [5, 10, 20, 50];

export type LearningGoal = 'interview' | 'clientCalls' | 'standupReview' | 'dailyChat';
export const LEARNING_GOALS: readonly LearningGoal[] = ['interview', 'clientCalls', 'standupReview', 'dailyChat'];

/** Kept on the server, copied to each device. `updatedAt`: ISO time in UTC; the later edit wins. */
export type Profile = {
  displayName: string;
  goal: LearningGoal;
  lang: Lang;
  newPerDay: number;
  roundSize: RoundSize;
  updatedAt: string;
};

/** `shared` for the built-in set; otherwise the card belongs to the person who owns the account. */
export const SHARED_OWNER = 'shared';
/** Own cards start with this, so they never share an id with a built-in card. */
export const OWN_CARD_PREFIX = 'mine-';

export type Card = {
  id: string;
  topic: TopicId;
  /** Situation in Vietnamese. The learner says the English out loud before flipping. */
  vi: string;
  en: string;
  note: string;
  owner: string;
  /** ISO time in UTC; the later write wins, on the device and on the server. */
  updatedAt: string;
  /** Tombstone: the card was deleted; it stays until every device has heard. */
  deleted?: true;
};

/** One card's review schedule as plain data. The app's FSRS card fits this shape. */
export type Schedule = {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  /** 0 new, 1 learning, 2 review, 3 relearning. */
  state: number;
  last_review?: string;
};

/** `quiz`: quiz questions answered. Saves from before quizzes existed have no such field. */
export type DayLog = { cards: number; newCards: number; dictation: number; pairs: number; speakSec: number; quiz: number };
export const DAY_FIELDS: readonly (keyof DayLog)[] = ['cards', 'newCards', 'dictation', 'pairs', 'speakSec', 'quiz'];
/** Keyed by local calendar day, `YYYY-MM-DD`. */
export type DayMap = Record<string, DayLog | undefined>;

/** Practice that is not a graded card; `cards` and `newCards` come only from grades. */
export type PracticeField = 'dictation' | 'pairs' | 'speakSec' | 'quiz';
export const PRACTICE_FIELDS: readonly PracticeField[] = ['dictation', 'pairs', 'speakSec', 'quiz'];

/** When a card was paused or resumed. Keeping the time lets the later change win in any order. */
export type PauseMark = { isPaused: boolean; at: string };
export type PauseMap = Record<string, PauseMark | undefined>;

/** Progress is the part of a save that devices share through events. */
export type Progress<C extends Schedule = Schedule> = {
  srs: Record<string, C | undefined>;
  days: DayMap;
  paused: PauseMap;
};

/**
 * `date` is the learner's local calendar day, decided on the device:
 * the server can't tell which evening 15:30 UTC belongs to.
 */
export type EventPayloads<C extends Schedule = Schedule> = {
  grade: { cardId: string; card: C; date: string; isNew: boolean };
  practice: { date: string; field: PracticeField; amount: number };
  pauseCard: { cardId: string; isPaused: boolean };
  seed: Progress<C>;
};

export type EventType = keyof EventPayloads;
export const EVENT_TYPES: readonly EventType[] = ['seed', 'grade', 'practice', 'pauseCard'];
export const EVENT_VERSION = 1;

export type AppEvent<K extends EventType = EventType, C extends Schedule = Schedule> = {
  [T in K]: { id: string; type: T; version: number; at: string; payload: EventPayloads<C>[T] };
}[K];

export type EventBatch = { batchId: string; deviceId: string; events: AppEvent[] };

/** One device's Web Push subscription and when to remind it. `remindAt` is local `HH:MM`. */
export type ReminderInput = {
  deviceId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  remindAt: string;
  utcOffsetMinutes: number;
  lang: Lang;
};
