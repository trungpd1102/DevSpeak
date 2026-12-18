/** Recognition questions. They never change the review schedule; only speaking does. */

/** `gap` and `gapAudio` arrive with the gap phrases in M4. */
export type QuizKind = 'choose' | 'listen';

export type QuizCard = { id: string; topic: string; vi: string; en: string };
export type QuizOption = { cardId: string; text: string };

/**
 * `choose`: read the Vietnamese situation, pick the English sentence.
 * `listen`: hear the English sentence, pick the Vietnamese situation.
 */
export type QuizQuestion = { cardId: string; kind: QuizKind; prompt: string; options: QuizOption[] };

const OPTION_COUNT = 4;
const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

/** FNV-1a: the same text always gives the same number, so a seed fixes the order. */
const hash = (text: string): number =>
  Array.from(text).reduce((value, char) => Math.imul(value ^ char.charCodeAt(0), FNV_PRIME) >>> 0, FNV_OFFSET);

export function seededOrder<T>(items: readonly T[], seed: number, keyOf: (item: T) => string): T[] {
  const ranked = items.map((item) => ({ item, rank: hash(`${seed}:${keyOf(item)}`) }));
  // Spread then sort, not toSorted: Hermes in Expo Go does not have toSorted.
  return [...ranked].sort((a, b) => a.rank - b.rank).map(({ item }) => item);
}

const promptOf = (card: QuizCard, kind: QuizKind): string => (kind === 'choose' ? card.vi : card.en);
const answerOf = (card: QuizCard, kind: QuizKind): string => (kind === 'choose' ? card.en : card.vi);

const firstOfEachText = (options: QuizOption[]): QuizOption[] =>
  options.filter((option, index) => options.findIndex((other) => other.text === option.text) === index);

/** Wrong answers from other topics first, so two answers are less likely to both fit. */
function wrongOptions(card: QuizCard, kind: QuizKind, deck: readonly QuizCard[], seed: number): QuizOption[] {
  const answer = answerOf(card, kind);
  const others = deck.filter((other) => other.id !== card.id && answerOf(other, kind) !== answer);
  const shuffled = seededOrder(others, seed, (other) => other.id);
  const ordered = [
    ...shuffled.filter((other) => other.topic !== card.topic),
    ...shuffled.filter((other) => other.topic === card.topic),
  ];
  const options = ordered.map((other) => ({ cardId: other.id, text: answerOf(other, kind) }));
  return firstOfEachText(options).slice(0, OPTION_COUNT - 1);
}

export function buildQuestion(card: QuizCard, kind: QuizKind, deck: readonly QuizCard[], seed: number): QuizQuestion {
  const right = { cardId: card.id, text: answerOf(card, kind) };
  const options = seededOrder([right, ...wrongOptions(card, kind, deck, seed)], seed, (option) => option.cardId);
  return { cardId: card.id, kind, prompt: promptOf(card, kind), options };
}
