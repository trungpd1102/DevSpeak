import { createHash, randomBytes } from 'node:crypto';
import { CODE_ALPHABET, checkUsername } from '../../../dev-speak/src/shared/validate.ts';

/**
 * Session tokens and one-time codes. The server stores only SHA-256 hashes of them,
 * so a copy of the database gives no working token or code.
 */

const SECRET_BYTES = 32;
const SECRET = /^[A-Za-z0-9_-]{43}$/;
const CODE_LENGTH = 12;

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('base64url');

export type NewToken = { token: string; tokenHash: string };
export type TokenParts = { username: string; tokenHash: string };

/** `<username>.<secret>`: the username finds the session row; only the secret's hash is stored. */
export function newToken(username: string): NewToken {
  const secret = randomBytes(SECRET_BYTES).toString('base64url');
  return { token: `${username}.${secret}`, tokenHash: sha256(secret) };
}

/**
 * The parts of a token from a request, or null when it can't be one. The username is
 * not trusted until its session row is found.
 */
export function readToken(token: unknown): TokenParts | null {
  if (typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  const username = token.slice(0, dot);
  const secret = token.slice(dot + 1);
  const check = checkUsername(username);
  if (dot < 0 || !check.ok || check.value !== username || !SECRET.test(secret)) return null;
  return { username, tokenHash: sha256(secret) };
}

/** 32 letters, so each random byte's low 5 bits pick one with no bias. */
export const newCode = (): string =>
  [...randomBytes(CODE_LENGTH)].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');

/** For reading aloud or typing: ABCD-EFGH-JKMN. */
export const formatCode = (code: string): string => code.match(/.{1,4}/g)?.join('-') ?? code;
