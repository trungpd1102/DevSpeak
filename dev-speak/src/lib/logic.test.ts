import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rating } from 'ts-fsrs';
import { DECK } from '../data/cards.ts';
import { addDays, dateKey, formatClock, intervalBetween, weekOf } from './dates.ts';
import { diffWords } from './diff.ts';
import { EMPTY_DAY, streakDays, tasksFor } from './progress.ts';
import { gradeOptions, pickNext, type SrsMap, type StoredCard } from './srs.ts';

const NOW = new Date('2026-12-17T20:00:00');

function choose(stored: StoredCard | undefined, grade: Rating, at: Date): StoredCard {
  const option = gradeOptions(stored, at).find((candidate) => candidate.grade === grade);
  assert.ok(option);
  return option.next;
}

test('deck ids are unique and the first round covers every topic', () => {
  assert.equal(new Set(DECK.map((card) => card.id)).size, DECK.length);
  assert.equal(new Set(DECK.slice(0, 8).map((card) => card.topic)).size, 8);
});

test('a missed word does not mark later words wrong', () => {
  const result = diffWords('Can you take a look at it?', 'can you take look at it');
  assert.deepEqual(result.words.filter((word) => !word.ok).map((word) => word.text), ['a']);
  assert.deepEqual(result.extra, []);
});

test('diff ignores case, punctuation and apostrophes, and reports extra words', () => {
  assert.equal(diffWords("I'm gonna push a fix.", 'i’m gonna push a fix').score, 1);
  assert.equal(diffWords("I'm done.", 'im done').score, 1);
  assert.deepEqual(diffWords('ship it', 'ship the it now').extra, ['the', 'now']);
  assert.equal(diffWords('ship it', '').score, 0);
});

test('easier grades never come back sooner', () => {
  const dues = gradeOptions(undefined, NOW).map((option) => option.due.getTime());
  assert.deepEqual(dues, [...dues].sort((a, b) => a - b));
});

test('a stored card survives JSON and its interval grows', () => {
  type Step = { stored: StoredCard | undefined; at: Date; gaps: number[] };
  const { gaps } = Array.from({ length: 5 }).reduce<Step>(
    ({ stored, at, gaps: previous }) => {
      const next: StoredCard = JSON.parse(JSON.stringify(choose(stored, Rating.Good, at)));
      const due = new Date(next.due);
      return { stored: next, at: due, gaps: [...previous, due.getTime() - at.getTime()] };
    },
    { stored: undefined, at: NOW, gaps: [] },
  );
  assert.ok(gaps[4] > gaps[2] && gaps[2] > gaps[0], gaps.join());
});

test('queue: due first, then new up to the limit, then learning cards, then done', () => {
  const deck = [{ id: 'a', topic: 'x' }, { id: 'b', topic: 'y' }];
  assert.equal(pickNext(deck, {}, NOW, 1)?.id, 'a');
  assert.equal(pickNext(deck, {}, NOW, 1, 'x')?.id, 'b');
  assert.equal(pickNext(deck, {}, NOW, 0), null);

  const learning: SrsMap = { a: choose(undefined, Rating.Again, NOW) };
  assert.equal(pickNext(deck, learning, NOW, 1)?.id, 'b');
  assert.equal(pickNext(deck, learning, NOW, 0)?.id, 'a');
  assert.equal(pickNext(deck, learning, addDays(NOW, 1), 1)?.id, 'a');

  const known: SrsMap = { a: choose(undefined, Rating.Easy, NOW) };
  assert.equal(pickNext(deck, known, NOW, 0), null);
});

test('today has work at first, and the card task is done when nothing is left', () => {
  const deck = [{ id: 'a', topic: 'x' }];
  assert.equal(tasksFor({}, {}, deck, NOW).some((task) => task.isDone), false);

  const srs: SrsMap = { a: choose(undefined, Rating.Easy, NOW) };
  const days = { [dateKey(NOW)]: { ...EMPTY_DAY, cards: 1, newCards: 1 } };
  assert.equal(tasksFor(days, srs, deck, NOW)[0].isDone, true);
});

test('a card in its learning steps still counts as work today', () => {
  const deck = [{ id: 'a', topic: 'x' }];
  const srs: SrsMap = { a: choose(undefined, Rating.Good, NOW) };
  const days = { [dateKey(NOW)]: { ...EMPTY_DAY, cards: 1, newCards: 1 } };
  const [cards] = tasksFor(days, srs, deck, NOW);
  assert.equal(cards.isDone, false);
  assert.equal(cards.total - cards.done, 1);
});

test('streak keeps yesterday alive until tonight and stops at a gap', () => {
  const active = { ...EMPTY_DAY, speakSec: 60 };
  const yesterday = { [dateKey(addDays(NOW, -1))]: active, [dateKey(addDays(NOW, -2))]: active };
  assert.equal(streakDays({}, NOW), 0);
  assert.equal(streakDays(yesterday, NOW), 2);
  assert.equal(streakDays({ ...yesterday, [dateKey(NOW)]: active }, NOW), 3);
  assert.equal(streakDays({ [dateKey(addDays(NOW, -2))]: active }, NOW), 0);
});

test('dates use the local day and weeks start on Monday', () => {
  assert.equal(dateKey(new Date(2026, 11, 17, 23, 59)), '2026-12-17');
  assert.equal(dateKey(weekOf(new Date(2026, 11, 20))[0]), '2026-12-14');
  assert.equal(formatClock(120), '2:00');
  assert.equal(formatClock(59.2), '1:00');
  assert.deepEqual(intervalBetween(NOW, new Date(NOW.getTime() + 600_000)), { value: 10, unit: 'minute' });
});
