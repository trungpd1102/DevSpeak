import {
  EVENT_VERSION,
  type AppEvent,
  type EventPayloads,
  type EventType,
  type PauseMap,
  type PauseMark,
  type PracticeField,
  type Progress,
} from '../shared/types.ts';
import { addToDay, type DayMap } from './progress.ts';
import type { SrsMap, StoredCard } from './srs.ts';

/**
 * Progress changes only through events, so devices can swap them and agree.
 * Every rule here gives the same result in any order: schedules and pause marks
 * keep the later one, day counts add up.
 */

export type LocalProgress = Progress<StoredCard>;
export type LocalEvent<K extends EventType = EventType> = AppEvent<K, StoredCard>;
/** An id and a time, made by the caller so this file stays pure. */
export type Stamp = { id: string; at: string };

export const EMPTY_PROGRESS: LocalProgress = { srs: {}, days: {}, paused: {} };

const event = <K extends EventType>(type: K, stamp: Stamp) => ({ id: stamp.id, type, version: EVENT_VERSION, at: stamp.at });

export const gradeEvent = (stamp: Stamp, payload: EventPayloads<StoredCard>['grade']): LocalEvent<'grade'> => ({
  ...event('grade', stamp),
  payload,
});

export const practiceEvent = (stamp: Stamp, date: string, field: PracticeField, amount: number): LocalEvent<'practice'> => ({
  ...event('practice', stamp),
  payload: { date, field, amount },
});

export const pauseEvent = (stamp: Stamp, cardId: string, isPaused: boolean): LocalEvent<'pauseCard'> => ({
  ...event('pauseCard', stamp),
  payload: { cardId, isPaused },
});

/** Everything this device learned before its first login, sent once. */
export const seedEvent = (stamp: Stamp, progress: LocalProgress): LocalEvent<'seed'> => ({
  ...event('seed', stamp),
  payload: progress,
});

/** Ties are practically impossible (two devices grading one card in the same millisecond); `due`, then `reps`, still pick one. */
const scheduleKey = (card: StoredCard): string => `${card.last_review ?? ''}|${card.due}|${String(card.reps).padStart(6, '0')}`;

const laterSchedule = (current: StoredCard | undefined, incoming: StoredCard): StoredCard =>
  current !== undefined && scheduleKey(current) >= scheduleKey(incoming) ? current : incoming;

const withSchedule = (srs: SrsMap, cardId: string, incoming: StoredCard): SrsMap => ({
  ...srs,
  [cardId]: laterSchedule(srs[cardId], incoming),
});

/** On a tie, paused wins: hiding a card by mistake is easier to notice than one that keeps coming back. */
function laterMark(current: PauseMark | undefined, incoming: PauseMark): PauseMark {
  if (current === undefined || incoming.at > current.at) return incoming;
  if (incoming.at < current.at) return current;
  return incoming.isPaused ? incoming : current;
}

const withMark = (paused: PauseMap, cardId: string, incoming: PauseMark): PauseMap => ({
  ...paused,
  [cardId]: laterMark(paused[cardId], incoming),
});

const mergeSrs = (srs: SrsMap, incoming: SrsMap): SrsMap =>
  Object.entries(incoming).reduce(
    (merged, [cardId, card]) => (card === undefined ? merged : withSchedule(merged, cardId, card)),
    srs,
  );

const mergeDays = (days: DayMap, incoming: DayMap): DayMap =>
  Object.entries(incoming).reduce((merged, [date, log]) => addToDay(merged, date, log ?? {}), days);

const mergePaused = (paused: PauseMap, incoming: PauseMap): PauseMap =>
  Object.entries(incoming).reduce(
    (merged, [cardId, mark]) => (mark === undefined ? merged : withMark(merged, cardId, mark)),
    paused,
  );

type Handlers = {
  [K in EventType]: (progress: LocalProgress, payload: EventPayloads<StoredCard>[K], at: string) => LocalProgress;
};

const HANDLERS: Handlers = {
  grade: (progress, { cardId, card, date, isNew }) => ({
    ...progress,
    srs: withSchedule(progress.srs, cardId, card),
    days: addToDay(progress.days, date, { cards: 1, newCards: isNew ? 1 : 0 }),
  }),
  practice: (progress, { date, field, amount }) => ({
    ...progress,
    days: addToDay(progress.days, date, { [field]: amount }),
  }),
  pauseCard: (progress, { cardId, isPaused }, at) => ({
    ...progress,
    paused: withMark(progress.paused, cardId, { isPaused, at }),
  }),
  seed: (progress, seed) => ({
    srs: mergeSrs(progress.srs, seed.srs),
    days: mergeDays(progress.days, seed.days),
    paused: mergePaused(progress.paused, seed.paused),
  }),
};

export function applyEvent<K extends EventType>(progress: LocalProgress, change: LocalEvent<K>): LocalProgress {
  return HANDLERS[change.type](progress, change.payload, change.at);
}

export const applyEvents = (progress: LocalProgress, changes: readonly LocalEvent[]): LocalProgress =>
  changes.reduce((current, change) => applyEvent(current, change), progress);

/** Events wait to be sent only while someone is logged in; before that there is nowhere to send them. */
export const queueEvent = (outbox: readonly LocalEvent[], change: LocalEvent, isLoggedIn: boolean): LocalEvent[] =>
  isLoggedIn ? [...outbox, change] : [...outbox];
