import { timingSafeEqual } from 'node:crypto';
import { passed, refused, type Check } from '../../../dev-speak/src/shared/errorCodes.ts';
import type { Profile } from '../../../dev-speak/src/shared/types.ts';
import { checkCode, checkLang, checkName, checkPassword, checkUsername, isRecord } from '../../../dev-speak/src/shared/validate.ts';
import { sha256 } from '../domain/secrets.ts';
import type { UserRow } from '../ports/stores.ts';
import { all, authenticate, isLocked, recordFailure, startSession, type Deps } from './common.ts';

/** What the app keeps after signing up, logging in or setting a password. */
export type SessionResult = { token: string; profile: Profile };
export type Done = Record<string, never>;

const DONE: Done = {};
/** Long enough for any real password; stops a huge body from tying up the hasher. */
const MAX_LOGIN_PASSWORD = 1024;
const DEFAULT_GOAL: Profile['goal'] = 'standupReview';

const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;

/** Invite-only: the code is used up in the same transaction that creates the account. */
export async function signup(body: unknown, deps: Deps): Promise<Check<SessionResult>> {
  if (!isRecord(body)) return refused('badRequest');
  const input = all([
    checkCode(body.inviteCode),
    checkUsername(body.username),
    checkPassword(body.password, typeof body.username === 'string' ? body.username : ''),
    checkName(body.displayName),
    checkName(body.deviceName),
    checkLang(body.lang),
  ]);
  if (!input.ok) return input;
  const [code, username, password, displayName, deviceName, lang] = input.value;

  const now = deps.clock();
  const at = now.toISOString();
  const profile: Profile = { displayName, goal: DEFAULT_GOAL, lang, newPerDay: 8, roundSize: 20, updatedAt: at };
  const user: UserRow = {
    username,
    passwordHash: await deps.hasher.hash(password),
    failedCount: 0,
    lockedUntil: null,
    profile,
    seq: 0,
    lastStudyAt: null,
    resetCodeHash: null,
    resetExpiresAt: null,
    deleting: false,
    createdAt: at,
    lastLoginAt: at,
  };
  const { token, row } = startSession(username, deviceName, now);
  const result = await deps.users.create(user, row, sha256(code), now);
  if (result !== 'created') return refused(result);
  return passed({ token, profile });
}

/**
 * One answer, `badLogin`, for an unknown username and a wrong password; an unknown
 * username still runs a hash, so the two take the same time.
 */
export async function login(body: unknown, deps: Deps): Promise<Check<SessionResult>> {
  if (!isRecord(body)) return refused('badRequest');
  const username = checkUsername(body.username);
  const deviceName = checkName(body.deviceName);
  if (!deviceName.ok) return deviceName;
  if (!username.ok || !isText(body.password, MAX_LOGIN_PASSWORD)) return refused('badLogin');

  const now = deps.clock();
  const user = await deps.users.get(username.value);
  if (user !== null && isLocked(user, now)) return refused('locked');
  const canLogIn = user !== null && !user.deleting;
  const check = await deps.hasher.verify(body.password, canLogIn ? user.passwordHash : null);
  if (!canLogIn) return refused('badLogin');
  if (!check.isMatch) {
    await recordFailure(user, now, deps);
    return refused('badLogin');
  }

  const passwordHash = check.needsRehash ? await deps.hasher.hash(body.password) : undefined;
  const { token, row } = startSession(user.username, deviceName.value, now);
  await deps.users.logIn(user.username, row, { at: now.toISOString(), passwordHash });
  return passed({ token, profile: user.profile });
}

export async function logout(token: unknown, deps: Deps): Promise<Check<Done>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  await deps.sessions.remove(caller.value.username, caller.value.tokenHash);
  return passed(DONE);
}

export async function logoutAll(token: unknown, deps: Deps): Promise<Check<Done>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  await deps.sessions.removeAll(caller.value.username, null);
  return passed(DONE);
}

/** A new password, then a new session for this device; every other session ends. */
async function replacePassword(user: UserRow, password: string, deviceName: string, deps: Deps): Promise<SessionResult> {
  const now = deps.clock();
  const { token, row } = startSession(user.username, deviceName, now);
  await deps.users.logIn(user.username, row, { at: now.toISOString(), passwordHash: await deps.hasher.hash(password) });
  await deps.sessions.removeAll(user.username, row.tokenHash);
  return { token, profile: user.profile };
}

/** Needs the current password; a wrong one counts as a failed login, so a stolen session can't guess it. */
export async function changePassword(token: unknown, body: unknown, deps: Deps): Promise<Check<SessionResult>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  if (!isRecord(body)) return refused('badRequest');
  const input = all([checkPassword(body.newPassword, caller.value.username), checkName(body.deviceName)]);
  if (!input.ok) return input;
  if (!isText(body.currentPassword, MAX_LOGIN_PASSWORD)) return refused('badLogin');
  const [newPassword, deviceName] = input.value;

  const now = deps.clock();
  const user = await deps.users.get(caller.value.username);
  if (user === null) return refused('badSession');
  if (isLocked(user, now)) return refused('locked');
  const check = await deps.hasher.verify(body.currentPassword, user.passwordHash);
  if (!check.isMatch) {
    await recordFailure(user, now, deps);
    return refused('badLogin');
  }
  return passed(await replacePassword(user, newPassword, deviceName, deps));
}

const isSameHash = (given: string, stored: string): boolean => {
  const [a, b] = [Buffer.from(given), Buffer.from(stored)];
  return a.length === b.length && timingSafeEqual(a, b);
};

const hasLiveCode = (user: UserRow, codeHash: string, now: Date): boolean =>
  user.resetCodeHash !== null &&
  user.resetExpiresAt !== null &&
  Date.parse(user.resetExpiresAt) > now.getTime() &&
  isSameHash(codeHash, user.resetCodeHash);

/** With a code from the owner. Wrong codes count as failed logins; the code works once. */
export async function reset(body: unknown, deps: Deps): Promise<Check<SessionResult>> {
  if (!isRecord(body)) return refused('badRequest');
  const input = all([checkPassword(body.newPassword, typeof body.username === 'string' ? body.username : ''), checkName(body.deviceName)]);
  if (!input.ok) return input;
  const username = checkUsername(body.username);
  const code = checkCode(body.code);
  if (!username.ok || !code.ok) return refused('badCode');
  const [newPassword, deviceName] = input.value;

  const now = deps.clock();
  const user = await deps.users.get(username.value);
  if (user === null || user.deleting) return refused('badCode');
  if (isLocked(user, now)) return refused('locked');
  if (!hasLiveCode(user, sha256(code.value), now)) {
    await recordFailure(user, now, deps);
    return refused('badCode');
  }
  return passed(await replacePassword(user, newPassword, deviceName, deps));
}
