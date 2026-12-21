import { passed, refused, type Check } from '../../../dev-speak/src/shared/errorCodes.ts';
import { SHARED_OWNER, type Card } from '../../../dev-speak/src/shared/types.ts';
import { checkCard, isCardId, isTime } from '../../../dev-speak/src/shared/validate.ts';
import type { Done } from './auth.ts';
import { authenticate, type Deps } from './common.ts';

export const MAX_OWN_CARDS = 2000;

/**
 * The shared set and the caller's own cards changed after `since`, tombstones included.
 * Only those two partitions: nobody reads another person's cards.
 */
export async function getCards(token: unknown, since: unknown, deps: Deps): Promise<Check<{ cards: Card[] }>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  if (since !== null && !isTime(since)) return refused('badRequest');
  const [shared, own] = await Promise.all([
    deps.cards.list(SHARED_OWNER, since),
    deps.cards.list(caller.value.username, since),
  ]);
  return passed({ cards: [...shared, ...own] });
}

/** Adds or edits one of the caller's cards. The owner is the caller, whatever the body says; the later edit wins. */
export async function putCard(token: unknown, cardId: unknown, body: unknown, deps: Deps): Promise<Check<Card>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  const { username } = caller.value;
  const card = checkCard(body, username, deps.clock());
  if (!card.ok) return card;
  if (card.value.id !== cardId) return refused('badCard');

  const existing = await deps.cards.get(username, card.value.id);
  if (existing === null && (await deps.cards.count(username)) >= MAX_OWN_CARDS) return refused('tooManyCards');
  return passed(await deps.cards.put(card.value));
}

/** Leaves a tombstone so other devices drop the card too. Deleting a card that isn't there is not an error: a resend after a lost answer must succeed. */
export async function deleteCard(token: unknown, cardId: unknown, deps: Deps): Promise<Check<Done>> {
  const caller = await authenticate(token, deps);
  if (!caller.ok) return caller;
  if (!isCardId(cardId)) return refused('badCard');
  await deps.cards.remove(caller.value.username, cardId, deps.clock().toISOString());
  return passed({});
}
