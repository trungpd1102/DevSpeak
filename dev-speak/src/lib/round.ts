import type { QuizKind } from './quiz.ts';
import { freshCards, seenCards, waitingCards, type SrsMap } from './srs.ts';

/** Rules from "Key decisions" in replica/architecture.en.md. Nothing here changes the review schedule. */

export type RoundMode = 'mixed' | 'quizOnly';
export type RoundSize = 5 | 10 | 20 | 50;
export const ROUND_SIZES: readonly RoundSize[] = [5, 10, 20, 50];
export const DEFAULT_ROUND_SIZE: RoundSize = 20;
export const QUIZ_ONLY_SIZE = 10;
/** A card graded Again or Hard gets another quiz and another try at most this often in one round. */
export const MAX_RELEARN = 2;
/** Other steps between a card's quiz and its speaking step. */
const SPACING = 2;

export type RoundStep = { type: 'quiz'; cardId: string; kind: QuizKind } | { type: 'say'; cardId: string };
export type StepResult = { cardId: string; type: RoundStep['type']; isRecalled: boolean };
export type Round = { mode: RoundMode; canListen: boolean; steps: RoundStep[]; position: number; results: StepResult[] };

type Card = { id: string; topic: string };

export type RoundInput = {
  deck: readonly Card[];
  srs: SrsMap;
  now: Date;
  mode: RoundMode;
  size: number;
  /** New cards still allowed today. */
  newLeft: number;
  /** False when the device has no English voice: no `listen` questions. */
  canListen: boolean;
};

/** New cards alternate between reading and listening, when listening is possible. */
const firstKind = (index: number, canListen: boolean): QuizKind => (canListen && index % 2 === 1 ? 'listen' : 'choose');

const quizStep = (cardId: string, kind: QuizKind): RoundStep => ({ type: 'quiz', cardId, kind });
const sayStep = (cardId: string): RoundStep => ({ type: 'say', cardId });

/**
 * Due cards are spoken straight away. A new card is quizzed first and spoken a few steps later:
 * each speaking step follows the quiz two cards on, so `SPACING` other steps sit between.
 */
function arrangeMixed(dueIds: string[], newIds: string[], canListen: boolean): RoundStep[] {
  const newQuiz = (cardId: string, index: number) => quizStep(cardId, firstKind(index, canListen));
  const dueSays = dueIds.map(sayStep);

  // Too few new cards to space among themselves: the due cards fill the gap.
  if (newIds.length <= SPACING) return [...newIds.map(newQuiz), ...dueSays, ...newIds.map(sayStep)];

  const spaced = newIds.flatMap((cardId, index) => [
    newQuiz(cardId, index),
    ...(index >= SPACING ? [sayStep(newIds[index - SPACING])] : []),
  ]);
  return [...dueSays, ...spaced, ...newIds.slice(-SPACING).map(sayStep)];
}

const uniqueById = <T extends Card>(cards: T[]): T[] =>
  cards.filter((card, index) => cards.findIndex((other) => other.id === card.id) === index);

function quizOnlySteps({ deck, srs, now, canListen }: RoundInput): RoundStep[] {
  const cards = uniqueById([...waitingCards(deck, srs, now), ...freshCards(deck, srs), ...seenCards(deck, srs)]);
  return cards.slice(0, QUIZ_ONLY_SIZE).map((card, index) => quizStep(card.id, firstKind(index, canListen)));
}

/** Cards waiting to be spoken go in first; new cards fill the space left, up to today's limit. */
export function buildRound(input: RoundInput): Round {
  const { deck, srs, now, mode, size, newLeft, canListen } = input;
  const base = { mode, canListen, position: 0, results: [] };
  if (mode === 'quizOnly') return { ...base, steps: quizOnlySteps(input) };

  const due = waitingCards(deck, srs, now).slice(0, size);
  const fresh = freshCards(deck, srs).slice(0, Math.max(0, Math.min(size - due.length, newLeft)));
  return { ...base, steps: arrangeMixed(due.map((card) => card.id), fresh.map((card) => card.id), canListen) };
}

export const currentStep = (round: Round): RoundStep | null => round.steps[round.position] ?? null;

export const isRoundDone = (round: Round): boolean => round.position >= round.steps.length;

// Reverse a copy and find, not findLast: Hermes in Expo Go may not have findLast.
const lastMatch = <T>(items: readonly T[], isMatch: (item: T) => boolean): T | undefined => [...items].reverse().find(isMatch);

const insertAt = <T>(items: readonly T[], index: number, item: T): T[] => [...items.slice(0, index), item, ...items.slice(index)];

const sayCount = (steps: readonly RoundStep[], cardId: string): number =>
  steps.filter((step) => step.type === 'say' && step.cardId === cardId).length;

/** Relearn by another route: the other quiz form than last time. */
function relearnKind(round: Round, cardId: string): QuizKind {
  const lastQuiz = lastMatch(round.steps, (step) => step.type === 'quiz' && step.cardId === cardId);
  const lastKind = lastQuiz?.type === 'quiz' ? lastQuiz.kind : 'listen';
  return lastKind === 'choose' && round.canListen ? 'listen' : 'choose';
}

/** A quiz after `SPACING` other steps, then another try at speaking `SPACING` steps after that. */
function withRelearn(round: Round, cardId: string): RoundStep[] {
  const quizAt = Math.min(round.position + 1 + SPACING, round.steps.length);
  const withQuiz = insertAt(round.steps, quizAt, quizStep(cardId, relearnKind(round, cardId)));
  const sayAt = Math.min(quizAt + 1 + SPACING, withQuiz.length);
  return insertAt(withQuiz, sayAt, sayStep(cardId));
}

function needsRelearn(round: Round, step: RoundStep, isRecalled: boolean): boolean {
  if (isRecalled || step.type !== 'say' || round.mode !== 'mixed') return false;
  return sayCount(round.steps, step.cardId) <= MAX_RELEARN;
}

/**
 * Records the current step and moves on. For a speaking step, `isRecalled` is false for Again and Hard,
 * which adds a relearning quiz and another speaking step.
 */
export function nextSteps(round: Round, isRecalled: boolean): Round {
  const step = currentStep(round);
  if (step === null) return round;

  const steps = needsRelearn(round, step, isRecalled) ? withRelearn(round, step.cardId) : round.steps;
  const result: StepResult = { cardId: step.cardId, type: step.type, isRecalled };
  return { ...round, steps, position: round.position + 1, results: [...round.results, result] };
}

export type RoundSummary = {
  /** Cards picked out right in at least one quiz. */
  recognized: number;
  quizzed: number;
  /** Cards spoken at least once. */
  spoken: number;
  /** Cards whose last speaking step was Again or Hard. */
  sayAgain: string[];
};

const uniqueIds = (ids: string[]): string[] => [...new Set(ids)];

const lastSayResult = (results: readonly StepResult[], cardId: string): StepResult | undefined =>
  lastMatch(results, (result) => result.type === 'say' && result.cardId === cardId);

export function roundSummary(round: Round): RoundSummary {
  const quizResults = round.results.filter((result) => result.type === 'quiz');
  const spokenIds = uniqueIds(round.results.filter((result) => result.type === 'say').map((result) => result.cardId));
  return {
    recognized: uniqueIds(quizResults.filter((result) => result.isRecalled).map((result) => result.cardId)).length,
    quizzed: uniqueIds(quizResults.map((result) => result.cardId)).length,
    spoken: spokenIds.length,
    sayAgain: spokenIds.filter((cardId) => lastSayResult(round.results, cardId)?.isRecalled === false),
  };
}
