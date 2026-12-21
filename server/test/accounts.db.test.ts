import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { sha256 } from '../src/domain/secrets.ts';
import { getProfile, putProfile } from '../src/usecases/account.ts';
import { changePassword, login, logoutAll, reset, signup } from '../src/usecases/auth.ts';
import { deleteCard, getCards, putCard } from '../src/usecases/cards.ts';
import { localWorld, type LocalWorld } from './local.ts';

const PASSWORD = 'Correct-Horse-Battery-9';
const MINUTE = 60_000;
const errorOf = (check: { ok: true } | { ok: false; error: string }) => (check.ok ? null : check.error);

async function addInvite(deps: LocalWorld, code: string, secondsValid = 3600): Promise<void> {
  await deps.invites.add(sha256(code), deps.clock().toISOString(), Math.floor(deps.clock().getTime() / 1000) + secondsValid);
}

const signupBody = (inviteCode: string, username: string) => ({ inviteCode, username, password: PASSWORD, displayName: 'T', deviceName: 'Pixel', lang: 'vi' });

const tokenOf = (result: { ok: true; value: { token: string } } | { ok: false; error: string }): string => {
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result.value.token;
};

describe('on DynamoDB Local: accounts', () => {
  const state: { deps?: LocalWorld } = {};
  before(async () => {
    state.deps = await localWorld('test-accounts');
  });
  after(() => state.deps?.dropTables());
  const deps = () => state.deps ?? assert.fail('no world');

  it('an_invite_code_creates_one_account_only', async () => {
    // Given
    await addInvite(deps(), 'AAAAAAAAAAAA');
    await signup(signupBody('AAAAAAAAAAAA', 'first'), deps());

    // When
    const second = await signup(signupBody('AAAAAAAAAAAA', 'second'), deps());

    // Then
    assert.equal(errorOf(second), 'badInvite');
  });

  it('a_taken_username_is_refused_and_the_invite_survives', async () => {
    // Given
    await addInvite(deps(), 'BBBBBBBBBBBB');
    await addInvite(deps(), 'CCCCCCCCCCCC');
    await signup(signupBody('BBBBBBBBBBBB', 'taken'), deps());

    // When
    const clash = await signup(signupBody('CCCCCCCCCCCC', 'taken'), deps());
    const retry = await signup(signupBody('CCCCCCCCCCCC', 'taken2'), deps());

    // Then
    assert.equal(errorOf(clash), 'usernameTaken');
    assert.equal(retry.ok, true);
  });

  it('an_expired_invite_is_refused_even_before_ttl_removes_it', async () => {
    // Given
    await addInvite(deps(), 'DDDDDDDDDDDD', -1);

    // When
    const result = await signup(signupBody('DDDDDDDDDDDD', 'late'), deps());

    // Then
    assert.equal(errorOf(result), 'badInvite');
  });

  it('five_wrong_passwords_lock_and_the_lock_is_stored', async () => {
    // Given
    await addInvite(deps(), 'EEEEEEEEEEEE');
    await signup(signupBody('EEEEEEEEEEEE', 'locked'), deps());
    const wrong = { username: 'locked', password: 'nope nope nope', deviceName: 'Laptop' };
    await [1, 2, 3, 4, 5].reduce<Promise<unknown>>(async (previous) => {
      await previous;
      return login(wrong, deps());
    }, Promise.resolve());

    // When
    const result = await login({ ...wrong, password: PASSWORD }, deps());

    // Then
    assert.equal(errorOf(result), 'locked');
    const user = await deps().users.get('locked');
    assert.equal(user?.failedCount, 5);
    assert.notEqual(user?.lockedUntil, null);
  });

  it('a_login_clears_failures_and_a_password_change_ends_other_sessions', async () => {
    // Given
    await addInvite(deps(), 'FFFFFFFFFFFF');
    const phone = tokenOf(await signup(signupBody('FFFFFFFFFFFF', 'changer'), deps()));
    await login({ username: 'changer', password: 'wrong wrong wrong', deviceName: 'Laptop' }, deps());
    const laptop = tokenOf(await login({ username: 'changer', password: PASSWORD, deviceName: 'Laptop' }, deps()));
    assert.equal((await deps().users.get('changer'))?.failedCount, 0);

    // When
    const changed = await changePassword(laptop, { currentPassword: PASSWORD, newPassword: 'A-Brand-New-Secret-7', deviceName: 'Laptop' }, deps());

    // Then
    assert.equal((await getProfile(tokenOf(changed), deps())).ok, true);
    assert.equal(errorOf(await getProfile(phone, deps())), 'badSession');
  });

  it('a_reset_code_works_once_and_is_removed_from_the_row', async () => {
    // Given
    await addInvite(deps(), 'GGGGGGGGGGGG');
    await signup(signupBody('GGGGGGGGGGGG', 'forgot'), deps());
    await deps().users.setResetCode('forgot', sha256('HHHHHHHHHHHH'), new Date(deps().clock().getTime() + 60 * MINUTE).toISOString());
    const body = { username: 'forgot', code: 'HHHHHHHHHHHH', newPassword: 'Another-New-Secret-7', deviceName: 'Laptop' };

    // When
    const first = await reset(body, deps());
    const second = await reset(body, deps());

    // Then
    assert.equal(first.ok, true);
    assert.equal(errorOf(second), 'badCode');
    assert.equal((await deps().users.get('forgot'))?.resetCodeHash, null);
  });

  it('logging_out_everywhere_ends_every_session', async () => {
    // Given
    await addInvite(deps(), 'JJJJJJJJJJJJ');
    const phone = tokenOf(await signup(signupBody('JJJJJJJJJJJJ', 'everywhere'), deps()));
    const laptop = tokenOf(await login({ username: 'everywhere', password: PASSWORD, deviceName: 'Laptop' }, deps()));

    // When
    await logoutAll(phone, deps());

    // Then
    assert.equal(errorOf(await getProfile(phone, deps())), 'badSession');
    assert.equal(errorOf(await getProfile(laptop, deps())), 'badSession');
  });

  it('the_later_profile_edit_wins', async () => {
    // Given
    await addInvite(deps(), 'KKKKKKKKKKKK');
    const token = tokenOf(await signup(signupBody('KKKKKKKKKKKK', 'profile'), deps()));
    const edit = (minutes: number, displayName: string) => ({ displayName, goal: 'interview', lang: 'en', newPerDay: 5, roundSize: 5, updatedAt: new Date(deps().clock().getTime() + minutes * MINUTE).toISOString() });
    await putProfile(token, edit(2, 'Newer'), deps());

    // When
    const stored = await putProfile(token, edit(1, 'Older'), deps());

    // Then
    assert.ok(stored.ok);
    assert.equal(stored.value.displayName, 'Newer');
  });
});

describe('on DynamoDB Local: cards', () => {
  const state: { deps?: LocalWorld } = {};
  before(async () => {
    state.deps = await localWorld('test-cards');
  });
  after(() => state.deps?.dropTables());
  const deps = () => state.deps ?? assert.fail('no world');

  const card = (id: string, en: string, minutes = 0) => ({ id, topic: 'mine', vi: 'v', en, note: '', updatedAt: new Date(deps().clock().getTime() + minutes * MINUTE).toISOString() });

  it('each_person_sees_shared_cards_and_their_own_only', async () => {
    // Given
    await deps().cards.put({ id: 'client-1', topic: 'client', vi: 'v', en: 'Shared', note: '', owner: 'shared', updatedAt: deps().clock().toISOString() });
    await addInvite(deps(), 'PPPPPPPPPPPP');
    await addInvite(deps(), 'MMMMMMMMMMMM');
    const a = tokenOf(await signup(signupBody('PPPPPPPPPPPP', 'cards_a'), deps()));
    const b = tokenOf(await signup(signupBody('MMMMMMMMMMMM', 'cards_b'), deps()));
    await putCard(a, 'mine-a1', card('mine-a1', 'A card'), deps());
    await putCard(b, 'mine-b1', card('mine-b1', 'B card'), deps());

    // When
    const result = await getCards(a, null, deps());

    // Then
    assert.ok(result.ok);
    assert.deepEqual(result.value.cards.map((item) => item.en).toSorted(), ['A card', 'Shared']);
  });

  it('an_older_edit_loses_and_a_deletion_leaves_a_tombstone_with_a_ttl', async () => {
    // Given
    await addInvite(deps(), 'NNNNNNNNNNNN');
    const token = tokenOf(await signup(signupBody('NNNNNNNNNNNN', 'editor'), deps()));
    await putCard(token, 'mine-e1', card('mine-e1', 'Newer', 2), deps());
    const older = await putCard(token, 'mine-e1', card('mine-e1', 'Older', 1), deps());
    assert.ok(older.ok);
    assert.equal(older.value.en, 'Newer');
    const since = deps().clock().toISOString();
    deps().advance(5 * MINUTE);

    // When
    await deleteCard(token, 'mine-e1', deps());

    // Then
    const changed = await getCards(token, since, deps());
    assert.ok(changed.ok);
    assert.deepEqual(changed.value.cards.map((item) => [item.id, item.deleted]), [['mine-e1', true]]);
  });
});
