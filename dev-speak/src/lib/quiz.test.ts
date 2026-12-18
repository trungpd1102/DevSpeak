import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DECK } from '../data/cards.ts';
import { buildQuestion, type QuizCard } from './quiz.ts';

const card = (id: string, topic: string): QuizCard => ({ id, topic, vi: `vi ${id}`, en: `en ${id}` });

describe('buildQuestion', () => {
  describe('given the built-in deck', () => {
    const [first] = DECK;

    it('has_four_different_answers', () => {
      const question = buildQuestion(first, 'choose', DECK, 7);

      assert.equal(new Set(question.options.map((option) => option.text)).size, 4);
    });

    it('includes_the_right_answer_once', () => {
      const question = buildQuestion(first, 'choose', DECK, 7);

      assert.deepEqual(question.options.filter((option) => option.cardId === first.id).map((option) => option.text), [first.en]);
    });

    it('is_the_same_for_the_same_seed', () => {
      assert.deepEqual(buildQuestion(first, 'listen', DECK, 42), buildQuestion(first, 'listen', DECK, 42));
    });

    it('changes_answer_order_with_the_seed', () => {
      const orders = [1, 2, 3, 4, 5, 6].map((seed) => buildQuestion(first, 'choose', DECK, seed).options.map((option) => option.cardId).join());

      assert.ok(new Set(orders).size > 1);
    });
  });

  describe('given a choose question', () => {
    it('asks_with_the_situation_and_answers_in_english', () => {
      const deck = [card('a', 'x'), card('b', 'y')];

      const question = buildQuestion(deck[0], 'choose', deck, 1);

      assert.equal(question.prompt, 'vi a');
      assert.deepEqual(question.options.map((option) => option.text).toSorted(), ['en a', 'en b']);
    });
  });

  describe('given a listen question', () => {
    it('plays_the_english_and_answers_with_situations', () => {
      const deck = [card('a', 'x'), card('b', 'y')];

      const question = buildQuestion(deck[0], 'listen', deck, 1);

      assert.equal(question.prompt, 'en a');
      assert.deepEqual(question.options.map((option) => option.text).toSorted(), ['vi a', 'vi b']);
    });
  });

  describe('given three cards from other topics and three from the same topic', () => {
    it('takes_wrong_answers_from_other_topics', () => {
      const deck = [card('a', 'x'), card('b', 'x'), card('c', 'x'), card('d', 'x'), card('e', 'y'), card('f', 'z'), card('g', 'w')];

      const question = buildQuestion(deck[0], 'choose', deck, 3);

      assert.deepEqual(question.options.filter((option) => option.cardId !== 'a').map((option) => option.cardId).toSorted(), ['e', 'f', 'g']);
    });
  });

  describe('given two cards with the same english sentence', () => {
    it('never_offers_the_same_sentence_twice', () => {
      const twin = { ...card('b', 'y'), en: 'en a' };
      const deck = [card('a', 'x'), twin, card('c', 'z')];

      const question = buildQuestion(deck[0], 'choose', deck, 1);

      assert.deepEqual(question.options.map((option) => option.text).toSorted(), ['en a', 'en c']);
    });
  });
});
