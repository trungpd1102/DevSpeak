import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sha256 } from '../domain/secrets.ts';
import { account, errorOf, world } from './fixtures.ts';
import { deleteReminder, putReminder } from './reminders.ts';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc123';

const reminder = {
  deviceId: 'device-01',
  endpoint: ENDPOINT,
  p256dh: 'B'.repeat(87),
  auth: 'a'.repeat(22),
  remindAt: '21:00',
  utcOffsetMinutes: 420,
  lang: 'vi',
};

describe('given a reminder turned on at 21:00 in Hanoi at noon UTC', () => {
  it('it_is_stored_for_the_caller_and_due_at_14_00_utc', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    await putReminder(token, reminder, deps);

    // Then
    const stored = deps.tables.reminders.get(sha256(ENDPOINT));
    assert.equal(stored?.username, 'trung');
    assert.equal(stored?.nextAt, '2026-12-18T14:00:00.000Z');
  });

  it('an_address_outside_the_push_services_is_refused', async () => {
    // Given
    const deps = world();
    const token = await account(deps);

    // When
    const result = await putReminder(token, { ...reminder, endpoint: 'https://169.254.169.254/latest' }, deps);

    // Then
    assert.equal(errorOf(result), 'badReminder');
    assert.equal(deps.tables.reminders.size, 0);
  });

  it('another_person_cannot_turn_it_off', async () => {
    // Given
    const deps = world();
    const owner = await account(deps, 'trung');
    const other = await account(deps, 'linh');
    await putReminder(owner, reminder, deps);

    // When
    await deleteReminder(other, { endpoint: ENDPOINT }, deps);

    // Then
    assert.equal(deps.tables.reminders.size, 1);
  });

  it('its_owner_can_turn_it_off', async () => {
    // Given
    const deps = world();
    const token = await account(deps);
    await putReminder(token, reminder, deps);

    // When
    await deleteReminder(token, { endpoint: ENDPOINT }, deps);

    // Then
    assert.equal(deps.tables.reminders.size, 0);
  });
});
