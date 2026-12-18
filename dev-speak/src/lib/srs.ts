import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from 'ts-fsrs';

export type StoredCard = Omit<Card, 'due' | 'last_review'> & { due: string; last_review?: string };
export type SrsMap = Record<string, StoredCard | undefined>;
export type GradeOption = { grade: Grade; due: Date; next: StoredCard };
type Schedulable = { id: string; topic: string };
type Scheduled<T> = { card: T; stored: StoredCard };

const LEARN_AHEAD_MS = 20 * 60_000;
const GRADES: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

const scheduler = fsrs(generatorParameters({ request_retention: 0.9, enable_fuzz: true }));

const revive = (stored: StoredCard): Card => ({
  ...stored,
  due: new Date(stored.due),
  last_review: stored.last_review ? new Date(stored.last_review) : undefined,
});

const toStored = (card: Card): StoredCard => ({
  ...card,
  due: card.due.toISOString(),
  last_review: card.last_review?.toISOString(),
});

/** The four outcomes for a card right now. Save the chosen one, so it matches the interval on the button. */
export function gradeOptions(stored: StoredCard | undefined, now: Date): GradeOption[] {
  const outcomes = scheduler.repeat(stored ? revive(stored) : createEmptyCard(now), now);
  return GRADES.map((grade) => ({
    grade,
    due: outcomes[grade].card.due,
    next: toStored(outcomes[grade].card),
  }));
}

const isFresh = (srs: SrsMap) => (card: Schedulable) => srs[card.id] === undefined;

/** Cards seen before, soonest due first. ISO strings sort in time order. */
function scheduledCards<T extends Schedulable>(deck: readonly T[], srs: SrsMap): Scheduled<T>[] {
  const scheduled = deck.flatMap((card) => {
    const stored = srs[card.id];
    return stored ? [{ card, stored }] : [];
  });
  return [...scheduled].sort((a, b) => a.stored.due.localeCompare(b.stored.due));
}

const isDueBy = (time: number) => (item: Scheduled<unknown>) => new Date(item.stored.due).getTime() <= time;

const isLearning = ({ stored }: Scheduled<unknown>) =>
  stored.state === State.Learning || stored.state === State.Relearning;

const isWaitingToday = (now: Date) => {
  const isDueNow = isDueBy(now.getTime());
  const isDueSoon = isDueBy(now.getTime() + LEARN_AHEAD_MS);
  return (item: Scheduled<unknown>) => isDueNow(item) || (isLearning(item) && isDueSoon(item));
};

/** Cards to speak today, soonest due first. */
export function waitingCards<T extends Schedulable>(deck: readonly T[], srs: SrsMap, now: Date): T[] {
  return scheduledCards(deck, srs).filter(isWaitingToday(now)).map((item) => item.card);
}

/** Cards never graded, in deck order. */
export function freshCards<T extends Schedulable>(deck: readonly T[], srs: SrsMap): T[] {
  return deck.filter(isFresh(srs));
}

/** Cards graded before, soonest due first. */
export function seenCards<T extends Schedulable>(deck: readonly T[], srs: SrsMap): T[] {
  return scheduledCards(deck, srs).map((item) => item.card);
}

export function countWaiting(deck: readonly Schedulable[], srs: SrsMap, now: Date): number {
  return waitingCards(deck, srs, now).length;
}

export function countFresh(deck: readonly Schedulable[], srs: SrsMap): number {
  return freshCards(deck, srs).length;
}
