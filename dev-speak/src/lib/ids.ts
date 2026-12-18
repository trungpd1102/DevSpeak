/**
 * An id for events, cards, batches and devices: time first, so ids made later sort later,
 * then random letters. 16 to 20 characters of [a-z0-9]. Not for secrets: the server makes tokens.
 */
export const newId = (now: Date = new Date()): string =>
  `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
