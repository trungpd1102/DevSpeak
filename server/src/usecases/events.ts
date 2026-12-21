import { passed, refused, type Check } from '../../../dev-speak/src/shared/errorCodes.ts';
import type { AppEvent } from '../../../dev-speak/src/shared/types.ts';
import { checkBatch } from '../../../dev-speak/src/shared/validate.ts';
import type { StoredBatch } from '../ports/stores.ts';
import { authenticate, type Deps } from './common.ts';

export const DOWNLOAD_LIMIT = 50;

/** `isNew` false means "already received": the device resent a batch whose answer it missed. */
export type PostResult = { seq: number; isNew: boolean };
export type Download = { batches: StoredBatch[]; hasMore: boolean };

/** Studying today, for reminders. A seed is old progress, not today's study. */
const isStudy = (change: AppEvent): boolean => change.type === 'grade' || change.type === 'practice';

export async function postEvents(token: unknown, body: unknown, deps: Deps): Promise<Check<PostResult>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  const now = deps.clock();
  const batch = checkBatch(body, now);
  if (!batch.ok) return batch;
  const result = await deps.events.append(caller.value.username, batch.value, now, batch.value.events.some(isStudy));
  return result === 'busy' ? refused('busy') : passed(result);
}

/** `after` is the last number this device downloaded, from the query string. */
export async function getEvents(token: unknown, after: unknown, deps: Deps): Promise<Check<Download>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  const from = typeof after === 'string' && /^\d{1,15}$/.test(after) ? Number(after) : null;
  if (from === null) return refused('badRequest');
  return passed(await deps.events.listAfter(caller.value.username, from, DOWNLOAD_LIMIT));
}
