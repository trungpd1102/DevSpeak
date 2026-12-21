import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deleteAccount, getProfile, putProfile } from './account.ts';
import { login } from './auth.ts';
import { putCard } from './cards.ts';
import { postEvents } from './events.ts';
import { account, errorOf, MINUTE, PASSWORD, valueOf, world, type World } from './fixtures.ts';
import { putReminder } from './reminders.ts';

/** An edit made `minutesAfterSignup` after the account was created; sign-up stamps the profile with that time. */
const profileAt = (deps: World, minutesAfterSignup: number, displayName: string) => ({
  displayName,
  goal: 'interview',
  lang: 'en',
  newPerDay: 10,
  roundSize: 10,
  updatedAt: new Date(deps.clock().getTime() + minutesAfterSignup * MINUTE).toISOString(),
});

describe('given a profile edited on two devices', () => {
  it('the_later_edit_is_kept', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    await putProfile(token, profileAt(deps, 2, 'From the PC'), deps);

    // When
    const stored = await putProfile(token, profileAt(deps, 1, 'From the phone, older'), deps);

    // Then
    assert.equal(valueOf(stored).displayName, 'From the PC');
    assert.equal(valueOf(await getProfile(token, deps)).displayName, 'From the PC');
  });

  it('a_profile_breaking_a_rule_is_refused', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    const result = await putProfile(token, { ...profileAt(deps, 1, 'Trung'), newPerDay: 99 }, deps);

    // Then
    assert.equal(errorOf(result), 'badProfile');
  });
});

/** Everything an account can leave behind, for one user. */
async function fillAccount(deps: World, username: string): Promise<string> {
  const token = await account(deps, username);
  const at = deps.clock().toISOString();
  await putCard(token, 'mine-card-1', { id: 'mine-card-1', topic: 'mine', vi: 'Tình huống', en: 'A sentence', note: '', updatedAt: at }, deps);
  await postEvents(token, {
    batchId: `batch-${username}`,
    deviceId: 'device-01',
    events: [{ id: 'event-0001', type: 'practice', version: 1, at, payload: { date: '2026-12-18', field: 'quiz', amount: 1 } }],
  }, deps);
  await putReminder(token, {
    deviceId: 'device-01',
    endpoint: `https://fcm.googleapis.com/fcm/send/${username}`,
    p256dh: 'B'.repeat(87),
    auth: 'a'.repeat(22),
    remindAt: '21:00',
    utcOffsetMinutes: 420,
    lang: 'vi',
  }, deps);
  return token;
}

const rowsOf = (deps: World, username: string): number =>
  [
    deps.tables.users.has(username) ? 1 : 0,
    [...deps.tables.sessions.values()].filter((row) => row.username === username).length,
    [...deps.tables.cards.values()].filter((row) => row.owner === username).length,
    deps.tables.events.get(username)?.length ?? 0,
    [...deps.tables.batches.keys()].filter((key) => key.startsWith(`${username}\u0000`)).length,
    [...deps.tables.reminders.values()].filter((row) => row.username === username).length,
  ].reduce((sum, count) => sum + count, 0);

describe('given an account with cards, events and a reminder', () => {
  it('deleting_it_leaves_nothing_for_that_username', async () => {
    // Given
    const deps = world();
    const token = await fillAccount(deps, 'trung');

    // When
    await deleteAccount(token, { password: PASSWORD }, deps);

    // Then
    assert.equal(rowsOf(deps, 'trung'), 0);
  });

  it('deleting_it_leaves_another_account_untouched', async () => {
    // Given
    const deps = world();
    const token = await fillAccount(deps, 'trung');
    await fillAccount(deps, 'linh');
    const before = rowsOf(deps, 'linh');

    // When
    await deleteAccount(token, { password: PASSWORD }, deps);

    // Then
    assert.equal(rowsOf(deps, 'linh'), before);
  });

  it('a_wrong_password_deletes_nothing', async () => {
    // Given
    const deps = world();
    const token = await fillAccount(deps, 'trung');
    const before = rowsOf(deps, 'trung');

    // When
    const result = await deleteAccount(token, { password: 'not the password' }, deps);

    // Then
    assert.equal(errorOf(result), 'badLogin');
    assert.equal(rowsOf(deps, 'trung'), before);
  });

  it('after_deletion_the_old_password_logs_nobody_in', async () => {
    // Given
    const deps = world();
    const token = await fillAccount(deps, 'trung');
    await deleteAccount(token, { password: PASSWORD }, deps);

    // When
    const result = await login({ username: 'trung', password: PASSWORD, deviceName: 'Pixel' }, deps);

    // Then
    assert.equal(errorOf(result), 'badLogin');
  });
});
