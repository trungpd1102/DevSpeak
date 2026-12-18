import { addDays, dateKey } from './dates.ts';
import { countFresh, countWaiting, type SrsMap } from './srs.ts';

/** `quiz`: quiz questions answered. Saves from before quizzes existed have no such field. */
export type DayLog = { cards: number; newCards: number; dictation: number; pairs: number; speakSec: number; quiz: number };
export type DayMap = Record<string, DayLog | undefined>;
export type TaskId = 'cards' | 'dictation' | 'pairs' | 'speak';
export type Task = { id: TaskId; minutes: number; done: number; total: number; isDone: boolean };

export const NEW_PER_DAY = 8;
export const DICTATION_TARGET = 5;
export const PAIRS_TARGET = 10;
export const SPEAK_TARGET_SEC = 120;
const STREAK_WINDOW_DAYS = 366;

export const EMPTY_DAY: DayLog = { cards: 0, newCards: 0, dictation: 0, pairs: 0, speakSec: 0, quiz: 0 };

/** Fields missing from older saves read as 0. */
export const dayLog = (days: DayMap, date: Date): DayLog => ({ ...EMPTY_DAY, ...days[dateKey(date)] });

export const isActive = (log: DayLog): boolean =>
  log.cards > 0 || log.dictation > 0 || log.pairs > 0 || log.speakSec > 0 || log.quiz > 0;

const DAY_FIELDS: (keyof DayLog)[] = ['cards', 'newCards', 'dictation', 'pairs', 'speakSec', 'quiz'];

/** Adds `changes` to the log of the calendar day of `now`. */
export function addPractice(days: DayMap, now: Date, changes: Partial<DayLog>): DayMap {
  const log = dayLog(days, now);
  const next = Object.fromEntries(DAY_FIELDS.map((field) => [field, log[field] + (changes[field] ?? 0)]));
  return { ...days, [dateKey(now)]: { ...EMPTY_DAY, ...next } };
}

export const newCardsLeft = (log: DayLog): number => Math.max(0, NEW_PER_DAY - log.newCards);

const countTask = (id: TaskId, minutes: number, done: number, total: number): Task => ({
  id,
  minutes,
  done: Math.min(done, total),
  total,
  isDone: done >= total,
});

export function tasksFor(
  days: DayMap,
  srs: SrsMap,
  deck: readonly { id: string; topic: string }[],
  now: Date,
): Task[] {
  const log = dayLog(days, now);
  const cardsLeft = countWaiting(deck, srs, now) + Math.min(newCardsLeft(log), countFresh(deck, srs));
  return [
    countTask('cards', 10, log.cards, log.cards + cardsLeft),
    countTask('dictation', 7, log.dictation, DICTATION_TARGET),
    countTask('pairs', 3, log.pairs, PAIRS_TARGET),
    countTask('speak', 10, Math.round(log.speakSec), SPEAK_TARGET_SEC),
  ];
}

/** Consecutive active days. Today only adds to the count, so it never shows as broken before tonight's session. */
export function streakDays(days: DayMap, now: Date): number {
  const today = isActive(dayLog(days, now)) ? 1 : 0;
  const earlier = Array.from({ length: STREAK_WINDOW_DAYS }, (_, index) =>
    isActive(dayLog(days, addDays(now, -index - 1))),
  );
  const firstGap = earlier.indexOf(false);
  return today + (firstGap === -1 ? STREAK_WINDOW_DAYS : firstGap);
}
