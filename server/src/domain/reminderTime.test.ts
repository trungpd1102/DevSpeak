import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextReminderAt } from './reminderTime.ts';

const HANOI = 420;

describe('given a reminder at 21:00 in Hanoi', () => {
  it('in_the_afternoon_it_is_due_tonight', () => {
    const next = nextReminderAt('21:00', HANOI, new Date('2026-12-18T08:00:00.000Z'));

    assert.equal(next.toISOString(), '2026-12-18T14:00:00.000Z');
  });

  it('after_21_00_it_is_due_tomorrow_night', () => {
    const next = nextReminderAt('21:00', HANOI, new Date('2026-12-18T14:30:00.000Z'));

    assert.equal(next.toISOString(), '2026-12-19T14:00:00.000Z');
  });

  it('at_exactly_21_00_it_is_due_tomorrow', () => {
    const next = nextReminderAt('21:00', HANOI, new Date('2026-12-18T14:00:00.000Z'));

    assert.equal(next.toISOString(), '2026-12-19T14:00:00.000Z');
  });
});

describe('given a reminder at 07:30 in Hanoi', () => {
  it('just_after_midnight_utc_it_is_due_that_local_morning', () => {
    // 23:30 UTC on the 18th is already 06:30 on the 19th in Hanoi.
    const next = nextReminderAt('07:30', HANOI, new Date('2026-12-18T23:30:00.000Z'));

    assert.equal(next.toISOString(), '2026-12-19T00:30:00.000Z');
  });
});

describe('given a learner west of UTC', () => {
  it('the_offset_moves_the_time_later_in_utc', () => {
    const next = nextReminderAt('21:00', -300, new Date('2026-12-18T20:00:00.000Z'));

    assert.equal(next.toISOString(), '2026-12-19T02:00:00.000Z');
  });
});
