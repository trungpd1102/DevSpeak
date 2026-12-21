import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { sha256 } from '../src/domain/secrets.ts';
import { deleteAccount } from '../src/usecases/account.ts';
import { signup } from '../src/usecases/auth.ts';
import { putCard } from '../src/usecases/cards.ts';
import { getEvents, postEvents } from '../src/usecases/events.ts';
import { putReminder } from '../src/usecases/reminders.ts';
import { localWorld, type LocalWorld } from './local.ts';

const PASSWORD = 'Correct-Horse-Battery-9';

const practice = (deps: LocalWorld, id: string) => ({
  id,
  type: 'practice',
  version: 1,
  at: deps.clock().toISOString(),
  payload: { date: '2026-12-18', field: 'quiz', amount: 1 },
});

const batch = (deps: LocalWorld, batchId: string, deviceId = 'device-phone') => ({ batchId, deviceId, events: [practice(deps, `event-${batchId}`)] });

async function newAccount(deps: LocalWorld, username: string): Promise<string> {
  const code = 'ABCDEFGHJKMN';
  await deps.invites.add(sha256(code), deps.clock().toISOString(), Math.floor(deps.clock().getTime() / 1000) + 3600);
  const result = await signup({ inviteCode: code, username, password: PASSWORD, displayName: 'T', deviceName: 'Pixel', lang: 'vi' }, deps);
  assert.ok(result.ok);
  return result.value.token;
}

const seqOf = (result: Awaited<ReturnType<typeof postEvents>>): number => {
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result.value.seq;
};

describe('on DynamoDB Local: storing event batches', () => {
  const state: { deps?: LocalWorld } = {};
  before(async () => {
    state.deps = await localWorld('test-events');
  });
  after(() => state.deps?.dropTables());
  const deps = () => state.deps ?? assert.fail('no world');

  it('a_duplicate_batch_id_answers_already_received_with_its_number', async () => {
    // Given
    const token = await newAccount(deps(), 'dup');
    const first = await postEvents(token, batch(deps(), 'batch-0001'), deps());

    // When
    const again = await postEvents(token, batch(deps(), 'batch-0001'), deps());

    // Then
    assert.ok(again.ok);
    assert.deepEqual(again.value, { seq: seqOf(first), isNew: false });
  });

  it('two_writers_racing_get_consecutive_numbers_and_both_batches_are_kept', async () => {
    // Given
    const token = await newAccount(deps(), 'race');
    // Three at once: the store retries a lost race 3 times before answering busy, and a learner has about that many devices.
    const ids = Array.from({ length: 3 }, (_, index) => `batch-r${String(index).padStart(3, '0')}`);

    // When
    const results = await Promise.all(ids.map((id, index) => postEvents(token, batch(deps(), id, `device-${index}`), deps())));

    // Then
    const seqs = results.map(seqOf).toSorted((a, b) => a - b);
    assert.deepEqual(seqs, [1, 2, 3]);
    const download = await getEvents(token, '0', deps());
    assert.ok(download.ok);
    assert.deepEqual(download.value.batches.map((stored) => stored.seq), [1, 2, 3]);
  });

  it('a_download_reads_up_to_the_counter_and_no_further', async () => {
    // Given
    const token = await newAccount(deps(), 'down');
    await postEvents(token, batch(deps(), 'batch-d001'), deps());
    await postEvents(token, batch(deps(), 'batch-d002'), deps());
    await postEvents(token, batch(deps(), 'batch-d003'), deps());

    // When
    const result = await getEvents(token, '1', deps());

    // Then
    assert.ok(result.ok);
    assert.deepEqual(result.value.batches.map((stored) => [stored.seq, stored.batchId]), [[2, 'batch-d002'], [3, 'batch-d003']]);
    assert.equal(result.value.hasMore, false);
  });

  it('a_seed_batch_marker_has_no_expiry_and_an_ordinary_one_does', async () => {
    // Given
    const token = await newAccount(deps(), 'seed');
    const seedEvent = { id: 'event-seed-1', type: 'seed', version: 1, at: deps().clock().toISOString(), payload: { srs: {}, days: {}, paused: {} } };

    // When
    await postEvents(token, { batchId: 'seed-device-phone', deviceId: 'device-phone', events: [seedEvent] }, deps());
    await postEvents(token, batch(deps(), 'batch-s001'), deps());

    // Then
    const markers = await deps().db.send(new ScanCommand({ TableName: deps().tables.batches, FilterExpression: 'username = :u', ExpressionAttributeValues: { ':u': 'seed' } }));
    const byId = Object.fromEntries((markers.Items ?? []).map((item) => [item.batchId, item.expiresAt]));
    assert.equal(byId['seed-device-phone'], undefined);
    assert.equal(typeof byId['batch-s001'], 'number');
  });
});

describe('on DynamoDB Local: deleting an account', () => {
  const state: { deps?: LocalWorld } = {};
  before(async () => {
    state.deps = await localWorld('test-delete');
  });
  after(() => state.deps?.dropTables());
  const deps = () => state.deps ?? assert.fail('no world');

  const rowsFor = async (username: string): Promise<number> => {
    const counts = await Promise.all(
      Object.values(deps().tables).map(async (table) => {
        const result = await deps().db.send(new ScanCommand({ TableName: table }));
        return (result.Items ?? []).filter((item) => item.username === username || item.owner === username).length;
      }),
    );
    return counts.reduce((sum, count) => sum + count, 0);
  };

  it('leaves_nothing_for_that_username_in_any_table_and_keeps_others', async () => {
    // Given
    const fill = async (username: string) => {
      const token = await newAccount(deps(), username);
      const at = deps().clock().toISOString();
      await putCard(token, 'mine-c1', { id: 'mine-c1', topic: 'mine', vi: 'v', en: 'e', note: '', updatedAt: at }, deps());
      await postEvents(token, batch(deps(), `batch-${username}`), deps());
      await putReminder(token, { deviceId: 'device-01', endpoint: `https://fcm.googleapis.com/send/${username}`, p256dh: 'B'.repeat(87), auth: 'a'.repeat(22), remindAt: '21:00', utcOffsetMinutes: 420, lang: 'vi' }, deps());
      return token;
    };
    const token = await fill('gone');
    await fill('stays');
    const staysBefore = await rowsFor('stays');
    assert.ok((await rowsFor('gone')) >= 5);

    // When
    const result = await deleteAccount(token, { password: PASSWORD }, deps());

    // Then
    assert.ok(result.ok);
    assert.equal(await rowsFor('gone'), 0);
    assert.equal(await rowsFor('stays'), staysBefore);
  });
});
