import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Rating } from 'ts-fsrs';
import { buildRound, currentStep, isRoundDone, nextSteps, roundSummary, type Round, type RoundInput, type RoundStep } from './round.ts';
import { gradeOptions, type SrsMap, type StoredCard } from './srs.ts';

const NOW = new Date('2026-12-18T20:00:00');
const YESTERDAY = new Date('2026-12-17T08:00:00');

const cards = (count: number, prefix = 'c') =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}`, topic: `t${index % 3}` }));

/** A card graded Again yesterday, so it is due now. */
function dueCard(): StoredCard {
  const option = gradeOptions(undefined, YESTERDAY).find(({ grade }) => grade === Rating.Again);
  assert.ok(option);
  return option.next;
}

const dueMap = (ids: string[]): SrsMap => Object.fromEntries(ids.map((id) => [id, dueCard()]));

const input = (overrides: Partial<RoundInput>): RoundInput => ({
  deck: [], srs: {}, now: NOW, mode: 'mixed', size: 20, newLeft: 8, canListen: true, ...overrides,
});

const stepIndex = (steps: RoundStep[], type: RoundStep['type'], cardId: string): number =>
  steps.findIndex((step) => step.type === type && step.cardId === cardId);

const cardIds = (round: Round): string[] => [...new Set(round.steps.map((step) => step.cardId))];

/** Answers every step until the round ends, using `isRecalled` for each one. */
const playThrough = (round: Round, isRecalled: (step: RoundStep) => boolean): Round =>
  Array.from({ length: 200 }).reduce<Round>((current) => {
    const step = currentStep(current);
    return step ? nextSteps(current, isRecalled(step)) : current;
  }, round);

describe('buildRound', () => {
  describe('given more due cards than the round holds', () => {
    it('takes_only_due_cards', () => {
      const deck = [...cards(6, 'd'), ...cards(4, 'n')];
      const srs = dueMap(cards(6, 'd').map((card) => card.id));

      const round = buildRound(input({ deck, srs, size: 5 }));

      assert.deepEqual(cardIds(round).toSorted(), ['d0', 'd1', 'd2', 'd3', 'd4']);
    });
  });

  describe('given two due cards and room for more', () => {
    it('fills_the_rest_with_new_cards_up_to_the_daily_limit', () => {
      const deck = [...cards(2, 'd'), ...cards(10, 'n')];
      const srs = dueMap(['d0', 'd1']);

      const round = buildRound(input({ deck, srs, size: 20, newLeft: 3 }));

      assert.deepEqual(cardIds(round).toSorted(), ['d0', 'd1', 'n0', 'n1', 'n2']);
    });
  });

  describe('given no new cards left today', () => {
    it('adds_no_new_cards', () => {
      const round = buildRound(input({ deck: cards(5), newLeft: 0 }));

      assert.deepEqual(round.steps, []);
    });
  });

  describe('given a due card', () => {
    it('is_spoken_without_a_quiz_first', () => {
      const round = buildRound(input({ deck: cards(1, 'd'), srs: dueMap(['d0']) }));

      assert.deepEqual(round.steps, [{ type: 'say', cardId: 'd0' }]);
    });
  });

  describe('given five new cards', () => {
    const round = buildRound(input({ deck: cards(5), newLeft: 5 }));

    it('quizzes_each_new_card_before_it_is_spoken', () => {
      const isQuizFirst = cardIds(round).every((id) => stepIndex(round.steps, 'quiz', id) < stepIndex(round.steps, 'say', id));

      assert.equal(isQuizFirst, true);
    });

    it('puts_at_least_two_other_steps_between_quiz_and_speaking', () => {
      const gaps = cardIds(round).map((id) => stepIndex(round.steps, 'say', id) - stepIndex(round.steps, 'quiz', id) - 1);

      assert.ok(gaps.every((gap) => gap >= 2), gaps.join());
    });
  });

  describe('given one new card and two due cards', () => {
    it('uses_the_due_cards_to_space_the_new_one', () => {
      const deck = [...cards(2, 'd'), ...cards(1, 'n')];

      const round = buildRound(input({ deck, srs: dueMap(['d0', 'd1']) }));

      assert.equal(stepIndex(round.steps, 'say', 'n0') - stepIndex(round.steps, 'quiz', 'n0') - 1, 2);
    });
  });

  describe('given a device with no english voice', () => {
    it('asks_no_listening_questions', () => {
      const round = buildRound(input({ deck: cards(6), newLeft: 6, canListen: false }));

      assert.equal(round.steps.some((step) => step.type === 'quiz' && step.kind === 'listen'), false);
    });
  });

  describe('given quiz-only mode', () => {
    const deck = [...cards(3, 'd'), ...cards(20, 'n')];
    const round = buildRound(input({ deck, srs: dueMap(['d0', 'd1', 'd2']), mode: 'quizOnly', newLeft: 0 }));

    it('has_ten_questions_and_no_speaking', () => {
      assert.deepEqual([round.steps.length, round.steps.every((step) => step.type === 'quiz')], [10, true]);
    });

    it('quizzes_the_waiting_cards_first', () => {
      assert.deepEqual(round.steps.slice(0, 3).map((step) => step.cardId).toSorted(), ['d0', 'd1', 'd2']);
    });
  });
});

describe('nextSteps', () => {
  describe('given a due card graded Good', () => {
    it('finishes_the_card', () => {
      const round = buildRound(input({ deck: cards(1, 'd'), srs: dueMap(['d0']) }));

      const next = nextSteps(round, true);

      assert.equal(isRoundDone(next), true);
    });
  });

  describe('given a due card graded Again or Hard', () => {
    it('adds_a_quiz_then_another_speaking_step', () => {
      const round = buildRound(input({ deck: cards(1, 'd'), srs: dueMap(['d0']) }));

      const next = nextSteps(round, false);

      assert.deepEqual(next.steps.slice(next.position), [
        { type: 'quiz', cardId: 'd0', kind: 'choose' },
        { type: 'say', cardId: 'd0' },
      ]);
    });
  });

  describe('given a card that is never recalled', () => {
    it('is_relearned_two_times_at_most', () => {
      const round = buildRound(input({ deck: cards(1, 'd'), srs: dueMap(['d0']) }));

      const finished = playThrough(round, (step) => step.type === 'quiz');

      assert.equal(finished.results.filter((result) => result.type === 'say').length, 3);
    });
  });

  describe('given a new card quizzed by reading and then graded Again', () => {
    it('relearns_it_by_listening', () => {
      const round = buildRound(input({ deck: cards(1), newLeft: 1 }));
      const spoken = nextSteps(nextSteps(round, true), false);

      const relearnQuiz = spoken.steps.slice(spoken.position).find((step) => step.type === 'quiz');

      assert.deepEqual(relearnQuiz, { type: 'quiz', cardId: 'c0', kind: 'listen' });
    });
  });

  describe('given a wrong quiz answer', () => {
    it('adds_no_steps', () => {
      const round = buildRound(input({ deck: cards(3), newLeft: 3 }));

      const next = nextSteps(round, false);

      assert.equal(next.steps.length, round.steps.length);
    });
  });

  describe('given a quiz-only round answered all wrong', () => {
    it('never_asks_to_speak', () => {
      const round = buildRound(input({ deck: cards(12), mode: 'quizOnly' }));

      const finished = playThrough(round, () => false);

      assert.deepEqual([finished.results.length, finished.results.every((result) => result.type === 'quiz')], [10, true]);
    });
  });

  describe('given a finished round', () => {
    it('stays_the_same', () => {
      const done = nextSteps(buildRound(input({ deck: cards(1, 'd'), srs: dueMap(['d0']) })), true);

      assert.equal(nextSteps(done, true), done);
    });
  });
});

describe('roundSummary', () => {
  describe('given a round where one card stayed hard to say', () => {
    it('counts_recognized_and_spoken_cards_and_lists_the_one_to_say_again', () => {
      const deck = [...cards(1, 'd'), ...cards(1, 'e')];
      const round = buildRound(input({ deck, srs: dueMap(['d0', 'e0']) }));

      const finished = playThrough(round, (step) => step.type === 'quiz' || step.cardId === 'e0');

      assert.deepEqual(roundSummary(finished), { recognized: 1, quizzed: 1, spoken: 2, sayAgain: ['d0'] });
    });
  });
});
