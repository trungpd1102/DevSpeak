import { passed, refused, type Check } from '../../../dev-speak/src/shared/errorCodes.ts';
import { checkReminder, isRecord } from '../../../dev-speak/src/shared/validate.ts';
import { nextReminderAt } from '../domain/reminderTime.ts';
import { sha256 } from '../domain/secrets.ts';
import type { Done } from './auth.ts';
import { authenticate, type Deps } from './common.ts';

/** One row per push address: turning reminders on again, or on another account, replaces it. */
export async function putReminder(token: unknown, body: unknown, deps: Deps): Promise<Check<Done>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  const reminder = checkReminder(body);
  if (!reminder.ok) return reminder;

  const { remindAt, utcOffsetMinutes, endpoint } = reminder.value;
  const nextAt = nextReminderAt(remindAt, utcOffsetMinutes, deps.clock()).toISOString();
  await deps.reminders.put({ ...reminder.value, endpointHash: sha256(endpoint), username: caller.value.username, nextAt });
  return passed({});
}

/** Removes the reminder only if it is the caller's. */
export async function deleteReminder(token: unknown, body: unknown, deps: Deps): Promise<Check<Done>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  if (!isRecord(body) || typeof body.endpoint !== 'string' || body.endpoint.length > 1000) return refused('badReminder');
  await deps.reminders.remove(caller.value.username, sha256(body.endpoint));
  return passed({});
}
