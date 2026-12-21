import { SHARED_OWNER, type Card } from '../../../../dev-speak/src/shared/types.ts';
import { checkCard, checkUsername } from '../../../../dev-speak/src/shared/validate.ts';
import { formatCode, newCode, sha256 } from '../../domain/secrets.ts';
import type { OwnerStore, Stores } from '../../ports/stores.ts';

/**
 * What each owner command does, as plain functions: the entry file reads argv and
 * prints. Output lines are returned, not printed, so tests can read them.
 */

const DAY_S = 24 * 60 * 60;
const INVITE_DAYS = 7;
const RESET_HOURS = 24;

export type OwnerDeps = { stores: Stores; owner: OwnerStore; clock: () => Date };

/** One invite: single use, valid 7 days. The code is shown once and stored only as a hash. */
export async function invite({ stores, clock }: OwnerDeps): Promise<string[]> {
  const code = newCode();
  const now = clock();
  await stores.invites.add(sha256(code), now.toISOString(), Math.floor(now.getTime() / 1000) + INVITE_DAYS * DAY_S);
  return [`Invite code (valid ${INVITE_DAYS} days, one use): ${formatCode(code)}`];
}

/** A reset code for one user: single use, valid 24 hours, replaces any earlier one. */
export async function reset({ stores, clock }: OwnerDeps, rawUsername: string | undefined): Promise<string[]> {
  const username = checkUsername(rawUsername);
  if (!username.ok) return ['Usage: npm run reset -- <username> --stage <dev|prod>'];
  const code = newCode();
  const expiresAt = new Date(clock().getTime() + RESET_HOURS * 60 * 60 * 1000).toISOString();
  const isSet = await stores.users.setResetCode(username.value, sha256(code), expiresAt);
  if (!isSet) return [`No user called ${username.value}.`];
  return [`Reset code for ${username.value} (valid ${RESET_HOURS} hours, one use): ${formatCode(code)}`];
}

const day = (iso: string | null): string => (iso === null ? 'never' : iso.slice(0, 10));

export async function users({ owner }: OwnerDeps): Promise<string[]> {
  const rows = await owner.listUsers();
  const sorted = [...rows].sort((a, b) => a.username.localeCompare(b.username));
  const header = 'username                       created     last login  last study';
  return [header, ...sorted.map((row) => `${row.username.padEnd(30)} ${day(row.createdAt)}  ${day(row.lastLoginAt)}  ${day(row.lastStudyAt)}`)];
}

export type CardImport = { cards: Card[]; refused: number };

/** The cards of an import file, checked one by one; a bad card is reported, not written. */
export function readCardFile(parsed: unknown, now: Date): CardImport {
  const items = Array.isArray(parsed) ? parsed : [];
  const checks = items.map((item) => checkCard(item, SHARED_OWNER, now));
  const cards = checks.flatMap((check) => (check.ok ? [check.value] : []));
  return { cards, refused: checks.length - cards.length };
}

export async function importCards({ owner, clock }: OwnerDeps, parsed: unknown): Promise<string[]> {
  const { cards, refused } = readCardFile(parsed, clock());
  const written = cards.length === 0 ? 0 : await owner.putSharedCards(cards);
  return [`Wrote ${written} shared cards.`, ...(refused > 0 ? [`Refused ${refused} cards that broke a rule.`] : [])];
}

export async function exportCards({ stores }: OwnerDeps): Promise<string[]> {
  const cards = await stores.cards.list(SHARED_OWNER, null);
  const live = cards.filter((card) => card.deleted !== true).map(({ owner: _owner, ...card }) => card);
  return [JSON.stringify(live, null, 2)];
}
