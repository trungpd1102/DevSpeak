import assert from 'node:assert/strict';
import type { Check } from '../../../dev-speak/src/shared/errorCodes.ts';
import { memoryStores, type MemoryStores } from '../adapters/memory/stores.ts';
import { makeHasher } from '../domain/password.ts';
import { newCode, sha256 } from '../domain/secrets.ts';
import { signup } from './auth.ts';
import type { Deps } from './common.ts';

/** Shared by the use case tests: memory stores, a clock tests move by hand, a fast hasher. */

export const START = new Date('2026-12-18T12:00:00.000Z');
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
export const PASSWORD = 'Correct-Horse-Battery-9';

export type World = Deps & { tables: MemoryStores['tables']; advance: (ms: number) => void };

export function world(): World {
  const time = { now: START };
  const stores = memoryStores();
  return {
    ...stores,
    clock: () => time.now,
    hasher: makeHasher({ logN: 10, r: 8, p: 1 }),
    advance: (ms) => {
      time.now = new Date(time.now.getTime() + ms);
    },
  };
}

export async function invite(deps: World, daysValid = 7): Promise<string> {
  const code = newCode();
  const expiresAt = Math.floor(deps.clock().getTime() / 1000) + daysValid * 24 * 60 * 60;
  await deps.invites.add(sha256(code), deps.clock().toISOString(), expiresAt);
  return code;
}

export const signupBody = (inviteCode: string, username = 'trung') => ({
  inviteCode,
  username,
  password: PASSWORD,
  displayName: 'Trung',
  deviceName: 'Pixel',
  lang: 'vi',
});

/** The value of a check that must have passed. */
export function valueOf<T>(check: Check<T>): T {
  assert.ok(check.ok, `expected success, got ${check.ok ? '' : check.error}`);
  return check.value;
}

export const errorOf = <T>(check: Check<T>): string | null => (check.ok ? null : check.error);

/** A signed-up account and its session token. */
export async function account(deps: World, username = 'trung'): Promise<string> {
  return valueOf(await signup(signupBody(await invite(deps), username), deps)).token;
}
