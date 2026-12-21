import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * Passwords are hashed, never encrypted: nobody, the owner included, can turn a hash
 * back into the password. Settings are OWASP's minimum for scrypt and are stored with
 * each hash, so they can be raised later; an older hash is redone at the next login.
 */

export type ScryptCost = { logN: number; r: number; p: number };

/** N = 2^17, about 128 MiB of memory per hash. */
export const CURRENT_COST: ScryptCost = { logN: 17, r: 8, p: 1 };

const SALT_BYTES = 16;
const KEY_BYTES = 32;
/** Node refuses more than 32 MiB by default; N = 2^17 needs 128 MiB. */
const MAX_MEMORY = 256 * 1024 * 1024;
const STORED = /^scrypt\$(\d{1,2})\$(\d{1,2})\$(\d{1,2})\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/;

type StoredHash = { cost: ScryptCost; salt: Buffer; key: Buffer };

export type PasswordCheck = { isMatch: boolean; needsRehash: boolean };

export type Hasher = {
  hash: (password: string) => Promise<string>;
  /** `stored` is null for an unknown username: a hash still runs, so both cases take the same time. */
  verify: (password: string, stored: string | null) => Promise<PasswordCheck>;
};

function derive(password: string, salt: Buffer, cost: ScryptCost): Promise<Buffer> {
  const options = { N: 2 ** cost.logN, r: cost.r, p: cost.p, maxmem: MAX_MEMORY };
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, KEY_BYTES, options, (error, key) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

const format = (cost: ScryptCost, salt: Buffer, key: Buffer): string =>
  `scrypt$${cost.logN}$${cost.r}$${cost.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;

export function parseStoredHash(stored: string): StoredHash | null {
  const match = STORED.exec(stored);
  if (match === null) return null;
  const [, logN, r, p, salt, key] = match;
  return {
    cost: { logN: Number(logN), r: Number(r), p: Number(p) },
    salt: Buffer.from(salt ?? '', 'base64url'),
    key: Buffer.from(key ?? '', 'base64url'),
  };
}

const isOlderThan = (cost: ScryptCost, current: ScryptCost): boolean =>
  cost.logN < current.logN || cost.r < current.r || cost.p < current.p;

/** `cost` is lower only in tests, where a full-strength hash would make every test slow. */
export function makeHasher(cost: ScryptCost = CURRENT_COST): Hasher {
  const dummy: StoredHash = { cost, salt: Buffer.alloc(SALT_BYTES), key: Buffer.alloc(KEY_BYTES) };

  const hash = async (password: string): Promise<string> => {
    const salt = randomBytes(SALT_BYTES);
    return format(cost, salt, await derive(password, salt, cost));
  };

  const verify = async (password: string, stored: string | null): Promise<PasswordCheck> => {
    const parsed = stored === null ? null : parseStoredHash(stored);
    const target = parsed ?? dummy;
    const key = await derive(password, target.salt, target.cost);
    const isMatch = parsed !== null && timingSafeEqual(key, target.key);
    return { isMatch, needsRehash: isMatch && isOlderThan(target.cost, cost) };
  };

  return { hash, verify };
}
