import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from 'ts-fsrs';

export type StoredCard = Omit<Card, 'due' | 'last_review'> & { due: string; last_review?: string };
export type SrsMap = Record<string, StoredCard | undefined>;
export type GradeOption = { grade: Grade; due: Date; next: StoredCard };
type Schedulable = { id: string; topic: string };
type Scheduled<T> = { card: T; stored: StoredCard };

const LEARN_AHEAD_MS = 20 * 60_000;
const TOPIC_LOOKAHEAD = 6;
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

/** Cards `pickNext` would still show today, new ones aside. */
export function countWaiting(deck: readonly Schedulable[], srs: SrsMap, now: Date): number {
  return scheduledCards(deck, srs).filter(isWaitingToday(now)).length;
}

export function countFresh(deck: readonly Schedulable[], srs: SrsMap): number {
  return deck.filter(isFresh(srs)).length;
}

const otherTopicFirst = <T extends Schedulable>(cards: T[], lastTopic?: string): T | undefined =>
  cards.slice(0, TOPIC_LOOKAHEAD).find((card) => card.topic !== lastTopic) ?? cards[0];

/** Due reviews, then new cards, then cards still in their learning steps. */
export function pickNext<T extends Schedulable>(
  deck: readonly T[],
  srs: SrsMap,
  now: Date,
  newLeft: number,
  lastTopic?: string,
): T | null {
  const scheduled = scheduledCards(deck, srs);

  const due = scheduled.filter(isDueBy(now.getTime())).map((item) => item.card);
  if (due.length > 0) return otherTopicFirst(due, lastTopic) ?? null;

  const fresh = newLeft > 0 ? otherTopicFirst(deck.filter(isFresh(srs)), lastTopic) : undefined;
  if (fresh) return fresh;

  const learning = scheduled.filter(isLearning).find(isDueBy(now.getTime() + LEARN_AHEAD_MS));
  return learning?.card ?? null;
}
