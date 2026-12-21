import { passed, refused, type Check } from '../../../dev-speak/src/shared/errorCodes.ts';
import type { Profile } from '../../../dev-speak/src/shared/types.ts';
import { checkProfile, isRecord } from '../../../dev-speak/src/shared/validate.ts';
import type { Done } from './auth.ts';
import { authenticate, isLocked, recordFailure, type Deps } from './common.ts';

const MAX_PASSWORD = 1024;

export async function getProfile(token: unknown, deps: Deps): Promise<Check<Profile>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  const user = await deps.users.get(caller.value.username);
  return user === null ? refused('badSession') : passed(user.profile);
}

/** The later edit wins: an older profile from an offline device doesn't overwrite a newer one. */
export async function putProfile(token: unknown, body: unknown, deps: Deps): Promise<Check<Profile>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  const profile = checkProfile(body, deps.clock());
  if (!profile.ok) return profile;
  return passed(await deps.users.putProfile(caller.value.username, profile.value));
}

/**
 * Needs the password. Marks the account first, so a login during the deletion is refused,
 * then removes everything stored for the username, the account row last.
 */
export async function deleteAccount(token: unknown, body: unknown, deps: Deps): Promise<Check<Done>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  if (!isRecord(body) || typeof body.password !== 'string' || body.password.length > MAX_PASSWORD) return refused('badLogin');

  const { username } = caller.value;
  const now = deps.clock();
  const user = await deps.users.get(username);
  if (user === null) return refused('badSession');
  if (isLocked(user, now)) return refused('locked');
  const check = await deps.hasher.verify(body.password, user.passwordHash);
  if (!check.isMatch) {
    await recordFailure(user, now, deps);
    return refused('badLogin');
  }

  await deps.users.setDeleting(username);
  await Promise.all([
    deps.sessions.removeAll(username, null),
    deps.reminders.removeAll(username),
    deps.cards.removeAll(username),
    deps.events.removeAll(username),
  ]);
  await deps.users.remove(username);
  return passed({});
}
