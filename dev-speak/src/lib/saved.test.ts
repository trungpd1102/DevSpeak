import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readSave } from './saved.ts';

/** What M1 wrote: own cards in `custom`, no owner or update time, no pauses, no queue. */
const m1Save = {
  srs: { 'client-1': { due: '2026-12-19T08:00:00.000Z', reps: 1 } },
  custom: [{ id: 'mine-1734500000000', topic: 'mine', vi: 'Xin review', en: 'Could you review my PR?', note: '' }],
  days: { '2026-12-18': { cards: 3, newCards: 3, dictation: 1, pairs: 0, speakSec: 0, quiz: 2 } },
  recordings: [],
  settings: { lang: 'vi', roundSize: 10, reminderAt: null, appearance: 'dark', theme: 'ocean' },
};

describe('given a save from M1', () => {
  it('its_own_cards_become_cards_owned_by_this_device', () => {
    const state = readSave(m1Save, 'en');

    assert.deepEqual(state?.cards, [
      {
        id: 'mine-1734500000000',
        topic: 'mine',
        vi: 'Xin review',
        en: 'Could you review my PR?',
        note: '',
        owner: 'me',
        updatedAt: '2026-12-18T00:00:00.000Z',
      },
    ]);
  });

  it('its_progress_and_settings_are_kept', () => {
    const state = readSave(m1Save, 'en');

    assert.deepEqual(state?.srs, m1Save.srs);
    assert.deepEqual(state?.days, m1Save.days);
    assert.equal(state?.settings.theme, 'ocean');
  });

  it('nothing_is_paused_queued_or_logged_in', () => {
    const state = readSave(m1Save, 'en');

    assert.deepEqual(state?.paused, {});
    assert.deepEqual(state?.outbox, []);
    assert.equal(state?.account, null);
  });
});

describe('given a save from M2', () => {
  it('a_deleted_card_stays_deleted', () => {
    // Given
    const tombstone = { id: 'mine-a', topic: 'mine', vi: 'a', en: 'b', note: '', owner: 'me', updatedAt: '2026-12-18T12:00:00.000Z', deleted: true };

    // When
    const state = readSave({ ...m1Save, custom: undefined, cards: [tombstone] }, 'en');

    // Then
    assert.equal(state?.cards[0]?.deleted, true);
  });

  it('a_damaged_pause_mark_is_dropped_and_the_rest_kept', () => {
    // Given
    const paused = { 'client-1': { isPaused: true, at: '2026-12-18T12:00:00.000Z' }, 'client-2': 'yes' };

    // When
    const state = readSave({ ...m1Save, paused }, 'en');

    // Then
    assert.deepEqual(Object.keys(state?.paused ?? {}), ['client-1']);
  });
});

describe('given a save whose core is unreadable', () => {
  it('nothing_is_read', () => {
    assert.equal(readSave({ ...m1Save, srs: 'broken' }, 'en'), null);
  });
});

describe('given a save from before accounts could sync', () => {
  it('sync_starts_from_the_beginning_and_there_is_no_profile', () => {
    const state = readSave({ ...m1Save, account: { username: 'trung', deviceId: 'device-1' } }, 'en');

    assert.deepEqual(state?.sync, { lastSeq: 0, cardsSince: null, pushedCardsAt: null, lastSyncAt: null, isSessionEnded: false });
    assert.equal(state?.profile, null);
  });
});

describe('given a save with sync progress', () => {
  it('the_batch_number_and_times_are_kept', () => {
    // Given
    const sync = { lastSeq: 12, cardsSince: '2026-12-19T00:00:00.000Z', pushedCardsAt: null, lastSyncAt: '2026-12-19T01:00:00.000Z', isSessionEnded: true };
    const profile = { displayName: 'Trung', goal: 'interview', lang: 'vi', newPerDay: 8, roundSize: 20, updatedAt: '2026-12-18T12:00:00.000Z' };

    // When
    const state = readSave({ ...m1Save, sync, profile }, 'en');

    // Then
    assert.deepEqual(state?.sync, sync);
    assert.deepEqual(state?.profile, profile);
  });
});
