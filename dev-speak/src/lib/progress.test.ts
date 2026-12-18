import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addPractice, dayLog, isActive, type DayMap } from './progress.ts';

const NOW = new Date('2026-12-18T20:00:00');

/** A day exactly as the app saved it before quizzes existed. */
const OLD_SAVE: DayMap = JSON.parse('{"2026-12-18":{"cards":4,"newCards":2,"dictation":1,"pairs":0,"speakSec":30}}');

describe('dayLog', () => {
  describe('given a day saved before quizzes existed', () => {
    it('reads_the_quiz_count_as_zero', () => {
      assert.deepEqual(dayLog(OLD_SAVE, NOW), { cards: 4, newCards: 2, dictation: 1, pairs: 0, speakSec: 30, quiz: 0 });
    });
  });

  describe('given a day with no record', () => {
    it('is_empty', () => {
      assert.equal(isActive(dayLog({}, NOW)), false);
    });
  });
});

describe('addPractice', () => {
  describe('given a day saved before quizzes existed', () => {
    it('adds_quiz_answers_and_keeps_the_rest', () => {
      const days = addPractice(OLD_SAVE, NOW, { quiz: 3 });

      assert.deepEqual(dayLog(days, NOW), { cards: 4, newCards: 2, dictation: 1, pairs: 0, speakSec: 30, quiz: 3 });
    });
  });

  describe('given a day with only quiz answers', () => {
    it('counts_as_a_day_studied', () => {
      const days = addPractice({}, NOW, { quiz: 1 });

      assert.equal(isActive(dayLog(days, NOW)), true);
    });
  });
});
