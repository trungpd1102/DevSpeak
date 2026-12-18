import { OWN_CARD_PREFIX, SHARED_OWNER, type Card, type PauseMap } from '../shared/types.ts';

/**
 * Own cards made before the first login have this owner. Usernames have at least
 * 3 characters, so no account is called this.
 */
export const LOCAL_OWNER = 'me';

export type NewCard = Pick<Card, 'vi' | 'en' | 'note'>;

export const isShared = (card: Card): boolean => card.owner === SHARED_OWNER;

const isLive = (card: Card): boolean => card.deleted !== true;

/** Every card that isn't shared belongs to whoever uses this device, whether its owner says `me` or a username. */
const cardKey = (card: Card): string => `${isShared(card) ? SHARED_OWNER : 'own'}/${card.id}`;

/** On equal times the incoming copy wins: downloads come from the server, which has the final say. */
const newer = (current: Card, incoming: Card | undefined): Card =>
  incoming !== undefined && incoming.updatedAt >= current.updatedAt ? incoming : current;

/**
 * Cards from both sides, one per card: the later `updatedAt` wins. Tombstones are
 * kept, so a deletion beats an older edit that arrives after it. Local order stays;
 * cards new to this device go at the end.
 */
export function mergeCards(local: readonly Card[], incoming: readonly Card[]): Card[] {
  const incomingByKey = new Map(incoming.map((card) => [cardKey(card), card]));
  const localKeys = new Set(local.map(cardKey));
  const updated = local.map((card) => newer(card, incomingByKey.get(cardKey(card))));
  return [...updated, ...incoming.filter((card) => !localKeys.has(cardKey(card)))];
}

/**
 * The cards to study: built-in cards updated by what this device stored, own cards first.
 * Deleted and paused cards are left out.
 */
export function deckOf(builtIn: readonly Card[], stored: readonly Card[], paused: PauseMap = {}): Card[] {
  const isStudied = (card: Card) => isLive(card) && paused[card.id]?.isPaused !== true;
  const live = mergeCards(builtIn, stored).filter(isStudied);
  return [...live.filter((card) => !isShared(card)), ...live.filter(isShared)];
}

export const ownCards = (stored: readonly Card[]): Card[] => stored.filter((card) => !isShared(card) && isLive(card));

export const makeOwnCard = (fields: NewCard, id: string, at: string): Card => ({
  ...fields,
  id: `${OWN_CARD_PREFIX}${id}`,
  topic: 'mine',
  owner: LOCAL_OWNER,
  updatedAt: at,
});

export const tombstone = (card: Card, at: string): Card => ({ ...card, deleted: true, updatedAt: at });
