import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Rating } from 'ts-fsrs';
import {
  applyEvent,
  applyEvents,
  EMPTY_PROGRESS,
  gradeEvent,
  pauseEvent,
  practiceEvent,
  seedEvent,
  type LocalEvent,
} from './events.ts';
import { gradeOptions, type StoredCard } from './srs.ts';

const MORNING = new Date('2026-12-18T08:00:00Z');
const EVENING = new Date('2026-12-18T20:00:00Z');
const DAY = '2026-12-18';

function schedule(at: Date, grade: Rating): StoredCard {
  const option = gradeOptions(undefined, at).find((candidate) => candidate.grade === grade);
  assert.ok(option);
  return option.next;
}

const stamp = (id: string, at: Date) => ({ id: `event-${id}`, at: at.toISOString() });

const grade = (id: string, cardId: string, at: Date, rating: Rating = Rating.Good) =>
  gradeEvent(stamp(id, at), { cardId, card: schedule(at, rating), date: DAY, isNew: true });

/** Every order of the items: 5 items give 120 orders. */
const permutations = <T>(items: readonly T[]): T[][] =>
  items.reduce<T[][]>(
    (orders, item) =>
      orders.flatMap((order) =>
        Array.from({ length: order.length + 1 }, (_, index) => [...order.slice(0, index), item, ...order.slice(index)]),
      ),
    [[]],
  );

describe('given events from a phone and a PC', () => {
  const events: LocalEvent[] = [
    grade('phone-1', 'client-1', MORNING, Rating.Again),
    grade('pc-1', 'client-1', EVENING, Rating.Easy),
    practiceEvent(stamp('phone-2', MORNING), DAY, 'dictation', 2),
    pauseEvent(stamp('pc-2', EVENING), 'standup-1', true),
    seedEvent(stamp('phone-seed', MORNING), {
      srs: { 'review-1': schedule(MORNING, Rating.Hard) },
      days: { '2026-12-17': { cards: 3, newCards: 3, dictation: 0, pairs: 0, speakSec: 0, quiz: 4 } },
      paused: {},
    }),
  ];

  it('every_order_of_arrival_gives_the_same_progress', () => {
    // Given
    const expected = applyEvents(EMPTY_PROGRESS, events);

    // When
    const results = permutations(events).map((order) => applyEvents(EMPTY_PROGRESS, order));

    // Then
    results.forEach((result) => assert.deepEqual(result, expected));
  });
});

describe('given one card graded on two devices', () => {
  const morning = grade('phone', 'client-1', MORNING, Rating.Again);
  const evening = grade('pc', 'client-1', EVENING, Rating.Easy);

  it('the_later_grade_wins_even_when_it_arrives_first', () => {
    const progress = applyEvents(EMPTY_PROGRESS, [evening, morning]);

    assert.deepEqual(progress.srs['client-1'], evening.payload.card);
  });

  it('both_grades_count_for_the_day', () => {
    const progress = applyEvents(EMPTY_PROGRESS, [morning, evening]);

    assert.equal(progress.days[DAY]?.cards, 2);
  });
});

describe('given practice on two devices on one day', () => {
  it('the_counts_add_up', () => {
    // Given
    const phone = practiceEvent(stamp('phone', MORNING), DAY, 'speakSec', 90);
    const pc = practiceEvent(stamp('pc', EVENING), DAY, 'speakSec', 45);

    // When
    const progress = applyEvents(EMPTY_PROGRESS, [phone, pc]);

    // Then
    assert.equal(progress.days[DAY]?.speakSec, 135);
  });

  it('a_new_card_counts_once_as_new', () => {
    const progress = applyEvent(EMPTY_PROGRESS, grade('phone', 'client-1', MORNING));

    assert.deepEqual(progress.days[DAY], { cards: 1, newCards: 1, dictation: 0, pairs: 0, speakSec: 0, quiz: 0 });
  });
});

describe('given progress from before the first login', () => {
  it('the_seed_adds_its_counts_to_what_the_account_has', () => {
    // Given
    const fromAccount = applyEvent(EMPTY_PROGRESS, practiceEvent(stamp('pc', EVENING), DAY, 'quiz', 5));
    const seed = seedEvent(stamp('seed', MORNING), {
      srs: {},
      days: { [DAY]: { cards: 2, newCards: 1, dictation: 0, pairs: 0, speakSec: 0, quiz: 3 } },
      paused: {},
    });

    // When
    const progress = applyEvent(fromAccount, seed);

    // Then
    assert.deepEqual(progress.days[DAY], { cards: 2, newCards: 1, dictation: 0, pairs: 0, speakSec: 0, quiz: 8 });
  });

  it('a_later_grade_on_the_account_beats_the_older_seed_schedule', () => {
    // Given
    const later = grade('pc', 'client-1', EVENING, Rating.Easy);
    const seed = seedEvent(stamp('seed', MORNING), {
      srs: { 'client-1': schedule(MORNING, Rating.Again) },
      days: {},
      paused: {},
    });

    // When
    const progress = applyEvents(EMPTY_PROGRESS, [later, seed]);

    // Then
    assert.deepEqual(progress.srs['client-1'], later.payload.card);
  });
});

describe('given a card paused on one device and resumed on another', () => {
  it('the_later_change_wins', () => {
    // Given
    const resumedLater = pauseEvent(stamp('pc', EVENING), 'client-1', false);
    const pausedEarlier = pauseEvent(stamp('phone', MORNING), 'client-1', true);

    // When
    const progress = applyEvents(EMPTY_PROGRESS, [resumedLater, pausedEarlier]);

    // Then
    assert.equal(progress.paused['client-1']?.isPaused, false);
  });

  it('at_the_same_moment_paused_wins', () => {
    // Given
    const resumed = pauseEvent(stamp('pc', EVENING), 'client-1', false);
    const paused = pauseEvent(stamp('phone', EVENING), 'client-1', true);

    // When
    const progress = applyEvents(EMPTY_PROGRESS, [paused, resumed]);

    // Then
    assert.equal(progress.paused['client-1']?.isPaused, true);
  });
});
