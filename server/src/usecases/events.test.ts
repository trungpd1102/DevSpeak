import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DOWNLOAD_LIMIT, getEvents, postEvents } from './events.ts';
import { account, errorOf, valueOf, world, type World } from './fixtures.ts';

const practice = (deps: World, id: string) => ({
  id,
  type: 'practice',
  version: 1,
  at: deps.clock().toISOString(),
  payload: { date: '2026-12-18', field: 'quiz', amount: 1 },
});

const batch = (deps: World, batchId: string, deviceId = 'device-phone') => ({
  batchId,
  deviceId,
  events: [practice(deps, `event-${batchId}`)],
});

const seedBatch = (deps: World, deviceId: string) => ({
  batchId: `seed-${deviceId}`,
  deviceId,
  events: [{ id: 'event-seed', type: 'seed', version: 1, at: deps.clock().toISOString(), payload: { srs: {}, days: {}, paused: {} } }],
});

describe('given batches sent from two devices', () => {
  it('they_get_consecutive_numbers', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    const phone = await postEvents(token, batch(deps, 'batch-0001', 'device-phone'), deps);
    const laptop = await postEvents(token, batch(deps, 'batch-0002', 'device-laptop'), deps);

    // Then
    assert.deepEqual([valueOf(phone).seq, valueOf(laptop).seq], [1, 2]);
  });

  it('a_resent_batch_is_already_received_at_its_number', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    await postEvents(token, batch(deps, 'batch-0001'), deps);
    await postEvents(token, batch(deps, 'batch-0002'), deps);

    // When
    const resent = await postEvents(token, batch(deps, 'batch-0001'), deps);

    // Then
    assert.deepEqual(valueOf(resent), { seq: 1, isNew: false });
    assert.equal(deps.tables.events.get('trung')?.length, 2);
  });

  it('a_device_downloads_only_what_came_after_its_last_number', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    await postEvents(token, batch(deps, 'batch-0001'), deps);
    await postEvents(token, batch(deps, 'batch-0002'), deps);

    // When
    const result = await getEvents(token, '1', deps);

    // Then
    assert.deepEqual(valueOf(result).batches.map((stored) => stored.batchId), ['batch-0002']);
    assert.equal(valueOf(result).hasMore, false);
  });

  it('a_long_backlog_comes_down_in_pages', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    const ids = Array.from({ length: DOWNLOAD_LIMIT + 1 }, (_, index) => `batch-${String(index).padStart(4, '0')}`);
    await ids.reduce<Promise<unknown>>(async (previous, id) => {
      await previous;
      return postEvents(token, batch(deps, id), deps);
    }, Promise.resolve());

    // When
    const first = await getEvents(token, '0', deps);

    // Then
    assert.equal(valueOf(first).batches.length, DOWNLOAD_LIMIT);
    assert.equal(valueOf(first).hasMore, true);
  });

  it('studying_marks_the_account_as_studied_for_reminders', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    await postEvents(token, batch(deps, 'batch-0001'), deps);

    // Then
    assert.equal(deps.tables.users.get('trung')?.lastStudyAt, deps.clock().toISOString());
  });

  it('a_seed_of_old_progress_does_not_count_as_studying_today', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    await postEvents(token, seedBatch(deps, 'device-phone'), deps);

    // Then
    assert.equal(deps.tables.users.get('trung')?.lastStudyAt, null);
  });
});

describe('given a broken request', () => {
  it('an_event_of_an_unknown_type_rejects_the_batch_and_stores_nothing', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    const broken = { ...batch(deps, 'batch-0001'), events: [{ ...practice(deps, 'event-0001'), type: 'removeCard' }] };

    // When
    const result = await postEvents(token, broken, deps);

    // Then
    assert.equal(errorOf(result), 'badEvent');
    assert.equal(deps.tables.events.size, 0);
  });

  it('a_download_from_a_non_number_is_refused', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    const result = await getEvents(token, '1; drop', deps);

    // Then
    assert.equal(errorOf(result), 'badRequest');
  });
});
