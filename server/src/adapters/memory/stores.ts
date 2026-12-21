import type { Card, Profile } from '../../../../dev-speak/src/shared/types.ts';
import type {
  AppendResult,
  CreateResult,
  ReminderRow,
  SessionRow,
  StoredBatch,
  Stores,
  UserRow,
} from '../../ports/stores.ts';

/**
 * The stores in memory, behaving like the DynamoDB adapter: same conditions, same
 * answers. Use case tests run against these; `test/` runs the real adapter.
 */

type Tables = {
  users: Map<string, UserRow>;
  sessions: Map<string, SessionRow>;
  cards: Map<string, Card>;
  events: Map<string, StoredBatch[]>;
  batches: Map<string, number>;
  reminders: Map<string, ReminderRow>;
  invites: Map<string, number>;
};

export type MemoryStores = Stores & { tables: Tables };

const pair = (first: string, second: string): string => `${first}\u0000${second}`;

const isNewer = (incoming: { updatedAt: string }, stored: { updatedAt: string } | undefined): boolean =>
  stored === undefined || incoming.updatedAt > stored.updatedAt;

const removeWhere = <V>(map: Map<string, V>, isMatch: (value: V) => boolean): void => {
  [...map.entries()].filter(([, value]) => isMatch(value)).forEach(([key]) => map.delete(key));
};

export function memoryStores(): MemoryStores {
  const tables: Tables = {
    users: new Map(),
    sessions: new Map(),
    cards: new Map(),
    events: new Map(),
    batches: new Map(),
    reminders: new Map(),
    invites: new Map(),
  };

  const updateUser = (username: string, change: (user: UserRow) => UserRow): void => {
    const user = tables.users.get(username);
    if (user) tables.users.set(username, change(user));
  };

  const users: Stores['users'] = {
    get: async (username) => tables.users.get(username) ?? null,
    create: async (user, session, inviteHash, now): Promise<CreateResult> => {
      const inviteExpiresAt = tables.invites.get(inviteHash);
      if (inviteExpiresAt === undefined || inviteExpiresAt * 1000 <= now.getTime()) return 'badInvite';
      if (tables.users.has(user.username)) return 'usernameTaken';
      tables.invites.delete(inviteHash);
      tables.users.set(user.username, user);
      tables.sessions.set(pair(session.username, session.tokenHash), session);
      return 'created';
    },
    setFailures: async (username, failedCount, lockedUntil) => {
      updateUser(username, (user) => ({ ...user, failedCount, lockedUntil }));
    },
    logIn: async (username, session, { at, passwordHash }) => {
      const withHash = (user: UserRow): UserRow =>
        passwordHash === undefined ? user : { ...user, passwordHash, resetCodeHash: null, resetExpiresAt: null };
      updateUser(username, (user) => withHash({ ...user, failedCount: 0, lockedUntil: null, lastLoginAt: at }));
      tables.sessions.set(pair(session.username, session.tokenHash), session);
    },
    setResetCode: async (username, codeHash, expiresAt) => {
      updateUser(username, (user) => ({ ...user, resetCodeHash: codeHash, resetExpiresAt: expiresAt }));
      return tables.users.has(username);
    },
    putProfile: async (username, profile): Promise<Profile> => {
      updateUser(username, (user) => (isNewer(profile, user.profile) ? { ...user, profile } : user));
      return tables.users.get(username)?.profile ?? profile;
    },
    setDeleting: async (username) => {
      updateUser(username, (user) => ({ ...user, deleting: true }));
    },
    remove: async (username) => {
      tables.users.delete(username);
    },
  };

  const sessions: Stores['sessions'] = {
    get: async (username, tokenHash) => tables.sessions.get(pair(username, tokenHash)) ?? null,
    touch: async (username, tokenHash, at, expiresAt) => {
      const key = pair(username, tokenHash);
      const session = tables.sessions.get(key);
      if (session) tables.sessions.set(key, { ...session, lastUsedAt: at.toISOString(), expiresAt });
    },
    remove: async (username, tokenHash) => {
      tables.sessions.delete(pair(username, tokenHash));
    },
    removeAll: async (username, keepTokenHash) => {
      removeWhere(tables.sessions, (session) => session.username === username && session.tokenHash !== keepTokenHash);
    },
  };

  const cards: Stores['cards'] = {
    list: async (owner, since) =>
      [...tables.cards.values()].filter((card) => card.owner === owner && (since === null || card.updatedAt > since)),
    get: async (owner, cardId) => tables.cards.get(pair(owner, cardId)) ?? null,
    count: async (owner) => [...tables.cards.values()].filter((card) => card.owner === owner).length,
    put: async (card) => {
      const key = pair(card.owner, card.id);
      if (isNewer(card, tables.cards.get(key))) tables.cards.set(key, card);
      return tables.cards.get(key) ?? card;
    },
    remove: async (owner, cardId, at) => {
      const key = pair(owner, cardId);
      const card = tables.cards.get(key);
      if (card === undefined) return false;
      tables.cards.set(key, { ...card, deleted: true, updatedAt: at });
      return true;
    },
    removeAll: async (owner) => {
      removeWhere(tables.cards, (card) => card.owner === owner);
    },
  };

  const events: Stores['events'] = {
    append: async (username, batch, receivedAt, isStudy): Promise<AppendResult> => {
      const user = tables.users.get(username);
      if (user === undefined) return 'busy';
      const storedSeq = tables.batches.get(pair(username, batch.batchId));
      if (storedSeq !== undefined) return { seq: storedSeq, isNew: false };

      const seq = user.seq + 1;
      const at = receivedAt.toISOString();
      tables.users.set(username, { ...user, seq, lastStudyAt: isStudy ? at : user.lastStudyAt });
      tables.events.set(username, [...(tables.events.get(username) ?? []), { ...batch, seq, receivedAt: at }]);
      tables.batches.set(pair(username, batch.batchId), seq);
      return { seq, isNew: true };
    },
    listAfter: async (username, after, limit) => {
      const newer = (tables.events.get(username) ?? []).filter((batch) => batch.seq > after);
      return { batches: newer.slice(0, limit), hasMore: newer.length > limit };
    },
    removeAll: async (username) => {
      tables.events.delete(username);
      [...tables.batches.keys()].filter((key) => key.startsWith(pair(username, ''))).forEach((key) => tables.batches.delete(key));
    },
  };

  const reminders: Stores['reminders'] = {
    put: async (reminder) => {
      tables.reminders.set(reminder.endpointHash, reminder);
    },
    remove: async (username, endpointHash) => {
      if (tables.reminders.get(endpointHash)?.username === username) tables.reminders.delete(endpointHash);
    },
    removeAll: async (username) => {
      removeWhere(tables.reminders, (reminder) => reminder.username === username);
    },
  };

  const invites: Stores['invites'] = {
    add: async (codeHash, _createdAt, expiresAt) => {
      tables.invites.set(codeHash, expiresAt);
    },
  };

  return { users, sessions, cards, events, reminders, invites, tables };
}
