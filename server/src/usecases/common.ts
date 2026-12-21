import { passed, refused, type Check } from '../../../dev-speak/src/shared/errorCodes.ts';
import type { Hasher } from '../domain/password.ts';
import { newToken, readToken } from '../domain/secrets.ts';
import type { Clock, SessionRow, Stores, UserRow } from '../ports/stores.ts';

/** What every use case gets: the stores, the clock and the password hasher. Tests pass memory stores. */
export type Deps = Stores & { clock: Clock; hasher: Hasher };

/** The account a request acts for. Comes only from a live session, never from the request body. */
export type Caller = { username: string; tokenHash: string };

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
export const LOCK_AFTER_FAILURES = 5;
export const LOCK_MS = 15 * MINUTE_MS;
export const SESSION_DAYS = 180;

type Values<T extends readonly Check<unknown>[]> = { [K in keyof T]: T[K] extends Check<infer V> ? V : never };

/** Every field checked; the first refusal wins. One bad field rejects the whole request. */
export function all<T extends readonly Check<unknown>[]>(checks: readonly [...T]): Check<Values<T>> {
  const failure = checks.find((check) => !check.ok);
  if (failure !== undefined && !failure.ok) return refused(failure.error);
  // `map` can't keep the tuple's element types; every check passed, so each value has its own type.
  return passed(checks.map((check) => (check.ok ? check.value : undefined)) as Values<T>);
}

const expiryFrom = (now: Date): number => Math.floor(now.getTime() / 1000) + SESSION_DAYS * 24 * 60 * 60;

export function startSession(username: string, deviceName: string, now: Date): { token: string; row: SessionRow } {
  const { token, tokenHash } = newToken(username);
  const at = now.toISOString();
  return { token, row: { username, tokenHash, deviceName, createdAt: at, lastUsedAt: at, expiresAt: expiryFrom(now) } };
}

/** Checks the token against its session row; moves "last used" forward at most once a day, to save writes. */
export async function authenticate(token: unknown, deps: Deps): Promise<Check<Caller>> {
  const parts = readToken(token);
  if (parts === null) return refused('badSession');
  const session = await deps.sessions.get(parts.username, parts.tokenHash);
  const now = deps.clock();
  if (session === null || session.expiresAt * 1000 <= now.getTime()) return refused('badSession');
  if (now.getTime() - Date.parse(session.lastUsedAt) >= DAY_MS) {
    await deps.sessions.touch(parts.username, parts.tokenHash, now, expiryFrom(now));
  }
  return passed(parts);
}

export const isLocked = (user: UserRow, now: Date): boolean => user.lockedUntil !== null && Date.parse(user.lockedUntil) > now.getTime();

/** A wrong password or code. Counting starts again once an earlier lock has run out. */
export async function recordFailure(user: UserRow, now: Date, deps: Deps): Promise<void> {
  const hasLockEnded = user.lockedUntil !== null && !isLocked(user, now);
  const failedCount = (hasLockEnded ? 0 : user.failedCount) + 1;
  const lockedUntil = failedCount >= LOCK_AFTER_FAILURES ? new Date(now.getTime() + LOCK_MS).toISOString() : null;
  await deps.users.setFailures(user.username, failedCount, lockedUntil);
}
