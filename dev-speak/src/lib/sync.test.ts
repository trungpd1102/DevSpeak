import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Rating } from 'ts-fsrs';
import { memoryStores } from '../../../server/src/adapters/memory/stores.ts';
import { makeHasher } from '../../../server/src/domain/password.ts';
import { newCode, sha256 } from '../../../server/src/domain/secrets.ts';
import { handle } from '../../../server/src/entry/http/router.ts';
import type { Deps } from '../../../server/src/usecases/common.ts';
import { signup, type Api } from './api.ts';
import { makeOwnCard, tombstone } from './cards.ts';
import { gradeEvent, seedEvent, type LocalEvent } from './events.ts';
import { emptyState, type AppState } from './saved.ts';
import { gradeOptions, type StoredCard } from './srs.ts';
import { applyBatches, cardsToPush, outboxBatches, retryDelayMs, runSync } from './sync.ts';

/**
 * The real server, in memory: the router and use cases from `server/`, with no HTTP
 * in between. Two "devices" are two app states talking to the same server.
 */

const START = new Date('2026-12-18T12:00:00.000Z');

function serverWorld(): Deps {
  return { ...memoryStores(), clock: () => new Date(), hasher: makeHasher({ logN: 10, r: 8, p: 1 }) };
}

const directApi = (deps: Deps): Api => ({
  request: async (method, path, body, token) => {
    const [pathname, query = ''] = path.split('?');
    const response = await handle(
      {
        method,
        path: pathname ?? '/',
        query: Object.fromEntries(new URLSearchParams(query).entries()),
        headers: token === null ? {} : { authorization: `Bearer ${token}` },
        body: body === undefined ? null : JSON.stringify(body),
      },
      deps,
    );
    if (response.status >= 200 && response.status < 300) return { ok: true, value: response.body };
    // The router only ever answers with a known code.
    return { ok: false, error: response.body.error as 'busy' };
  },
});

async function inviteCode(deps: Deps): Promise<string> {
  const code = newCode();
  await deps.invites.add(sha256(code), new Date().toISOString(), Math.floor(Date.now() / 1000) + 7 * 24 * 3600);
  return code;
}

/** An app state on one device, logged in, with a sync runner that keeps the state current. */
type Device = { read: () => AppState; sync: () => ReturnType<typeof runSync>; token: string };

async function device(api: Api, deps: Deps, username: string, deviceId: string, start: AppState = emptyState('en')): Promise<Device> {
  const isNew = (await deps.users.get(username)) === null;
  const body = { username, password: 'Correct-Horse-Battery-9', deviceName: 'Test device' };
  const session = isNew
    ? await signup(api, { ...body, inviteCode: await inviteCode(deps), displayName: 'Trung', lang: 'en' })
    : await import('./api.ts').then(({ login }) => login(api, body));
  assert.ok(session.ok);
  const box: { state: AppState } = { state: { ...start, account: { username, deviceId }, profile: start.profile ?? session.value.profile } };
  const read = () => box.state;
  const apply = (change: (state: AppState) => AppState) => {
    box.state = change(box.state);
  };
  return { read, token: session.value.token, sync: () => runSync({ api, token: session.value.token, now: () => new Date(), read, apply }) };
}

function schedule(at: Date, rating: Rating): StoredCard {
  const option = gradeOptions(undefined, at).find((candidate) => candidate.grade === rating);
  assert.ok(option);
  return option.next;
}

const grade = (id: string, cardId: string, at: Date): LocalEvent =>
  gradeEvent({ id: `event-${id.padStart(6, '0')}`, at: at.toISOString() }, { cardId, card: schedule(at, Rating.Good), date: '2026-12-18', isNew: true });

const withOutbox = (state: AppState, events: LocalEvent[]): AppState => ({ ...state, outbox: [...state.outbox, ...events] });

describe('given events waiting in the outbox', () => {
  it('a_seed_goes_alone_in_its_own_batch_and_the_rest_in_batches_of_100', () => {
    // Given
    const seed = seedEvent({ id: 'seed-device-1', at: START.toISOString() }, { srs: {}, days: {}, paused: {} });
    const grades = Array.from({ length: 150 }, (_, index) => grade(String(index).padStart(3, '0'), 'client-1', START));

    // When
    const batches = outboxBatches([...grades.slice(0, 10), seed, ...grades.slice(10)], 'device-1');

    // Then
    assert.deepEqual(batches.map((batch) => [batch.batchId, batch.events.length]), [
      ['seed-device-1', 1],
      ['b-event-000000-event-000099', 100],
      ['b-event-000100-event-000149', 50],
    ]);
  });
});

describe('given a download that includes this device\'s own batch', () => {
  it('only_the_other_devices_events_change_progress', () => {
    // Given
    const mine = { batchId: 'b-1', deviceId: 'device-1', seq: 1, receivedAt: START.toISOString(), events: [grade('1', 'client-1', START)] };
    const theirs = { batchId: 'b-2', deviceId: 'device-2', seq: 2, receivedAt: START.toISOString(), events: [grade('2', 'client-2', START)] };

    // When
    const progress = applyBatches({ srs: {}, days: {}, paused: {} }, [mine, theirs], 'device-1');

    // Then
    assert.deepEqual(Object.keys(progress.srs), ['client-2']);
    assert.equal(progress.days['2026-12-18']?.cards, 1);
  });
});

describe('given own cards and a time of the last push', () => {
  it('cards_from_before_login_and_later_edits_are_sent_and_shared_cards_never', () => {
    const old = makeOwnCard({ vi: 'a', en: 'b', note: '' }, '1', '2026-12-10T00:00:00.000Z');
    const edited = makeOwnCard({ vi: 'c', en: 'd', note: '' }, '2', '2026-12-19T00:00:00.000Z');
    const shared = { ...old, id: 'client-1', owner: 'shared', updatedAt: '2026-12-19T00:00:00.000Z' };

    const pending = cardsToPush([old, edited, shared], '2026-12-18T00:00:00.000Z');

    assert.deepEqual(pending.map((card) => card.id), ['mine-2']);
  });
});

describe('given failures in a row', () => {
  it('the_wait_doubles_from_5_seconds_and_stops_at_10_minutes', () => {
    assert.deepEqual([1, 2, 3, 20].map(retryDelayMs), [5_000, 10_000, 20_000, 600_000]);
  });
});

describe('given two devices on one account', () => {
  it('a_grade_on_one_device_reaches_the_other_and_is_not_counted_twice_at_home', async () => {
    // Given
    const deps = serverWorld();
    const api = directApi(deps);
    const phone = await device(api, deps, 'trung', 'phone-00001', withOutbox(emptyState('en'), [grade('1', 'client-1', START)]));
    const pc = await device(api, deps, 'trung', 'pc-00000001');

    // When
    assert.deepEqual(await phone.sync(), { ok: true });
    assert.deepEqual(await pc.sync(), { ok: true });
    assert.deepEqual(await phone.sync(), { ok: true });

    // Then
    assert.deepEqual(Object.keys(pc.read().srs), ['client-1']);
    assert.equal(pc.read().sync.lastSeq, 1);
    assert.deepEqual(phone.read().outbox, []);
    assert.equal(phone.read().days['2026-12-18']?.cards, undefined, 'the phone never applied its own batch');
  });

  it('a_card_made_before_login_is_sent_owned_and_downloaded_by_the_other_device', async () => {
    // Given
    const deps = serverWorld();
    const api = directApi(deps);
    const card = makeOwnCard({ vi: 'Nhờ xem PR', en: 'Could you review my PR?', note: '' }, '1', '2026-12-10T00:00:00.000Z');
    const phone = await device(api, deps, 'trung', 'phone-00001', { ...emptyState('en'), cards: [card] });
    const pc = await device(api, deps, 'trung', 'pc-00000001');

    // When
    await phone.sync();
    await pc.sync();

    // Then
    assert.equal(phone.read().cards[0]?.owner, 'trung');
    assert.deepEqual(pc.read().cards.map((item) => [item.id, item.owner]), [['mine-1', 'trung']]);
  });

  it('a_deletion_on_one_device_removes_the_card_on_the_other', async () => {
    // Given
    const deps = serverWorld();
    const api = directApi(deps);
    const card = makeOwnCard({ vi: 'a', en: 'b', note: '' }, '1', '2026-12-10T00:00:00.000Z');
    const phone = await device(api, deps, 'trung', 'phone-00001', { ...emptyState('en'), cards: [card] });
    const pc = await device(api, deps, 'trung', 'pc-00000001');
    await phone.sync();
    await pc.sync();
    const gone = tombstone(card, new Date().toISOString());
    const pcDeleting = await device(api, deps, 'trung', 'pc-00000001', { ...pc.read(), cards: [gone] });

    // When
    await pcDeleting.sync();
    await phone.sync();

    // Then
    assert.equal(phone.read().cards[0]?.deleted, true);
  });

  it('the_later_profile_edit_wins_on_both_devices', async () => {
    // Given
    const deps = serverWorld();
    const api = directApi(deps);
    const phone = await device(api, deps, 'trung', 'phone-00001');
    const pc = await device(api, deps, 'trung', 'pc-00000001');
    const profile = phone.read().profile;
    assert.ok(profile);
    const edited = { ...profile, displayName: 'Trung P.', roundSize: 5 as const, updatedAt: new Date().toISOString() };
    const phoneEdited = await device(api, deps, 'trung', 'phone-00001', { ...phone.read(), profile: edited });

    // When
    await phoneEdited.sync();
    await pc.sync();

    // Then
    assert.equal(pc.read().profile?.displayName, 'Trung P.');
    assert.equal(pc.read().settings.roundSize, 5);
  });
});

describe('given a session the server has forgotten', () => {
  it('the_sync_fails_and_the_state_remembers_the_session_ended', async () => {
    // Given
    const deps = serverWorld();
    const api = directApi(deps);
    const phone = await device(api, deps, 'trung', 'phone-00001');
    await deps.sessions.removeAll('trung', null);

    // When
    const outcome = await phone.sync();

    // Then
    assert.deepEqual(outcome, { ok: false, error: 'badSession' });
    assert.equal(phone.read().sync.isSessionEnded, true);
  });
});
