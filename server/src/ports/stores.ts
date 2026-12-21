import type { Card, EventBatch, Lang, Profile } from '../../../dev-speak/src/shared/types.ts';

/**
 * What the use cases need from storage, one method per access pattern in
 * replica/dynamodb.md. The DynamoDB adapter does each in one call or one
 * transaction; the memory adapter does the same for tests.
 */

export type UserRow = {
  username: string;
  passwordHash: string;
  /** Wrong passwords or reset codes in a row. */
  failedCount: number;
  lockedUntil: string | null;
  profile: Profile;
  /** Number of the last stored event batch; 0 before the first. */
  seq: number;
  lastStudyAt: string | null;
  resetCodeHash: string | null;
  resetExpiresAt: string | null;
  /** Set while the account is being deleted; login refuses it. */
  deleting: boolean;
  createdAt: string;
  lastLoginAt: string;
};

export type SessionRow = {
  username: string;
  tokenHash: string;
  deviceName: string;
  createdAt: string;
  lastUsedAt: string;
  /** Unix seconds; DynamoDB's TTL removes the row some time after. Checked against the clock too. */
  expiresAt: number;
};

export type StoredBatch = EventBatch & { seq: number; receivedAt: string };

export type ReminderRow = {
  endpointHash: string;
  username: string;
  deviceId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  remindAt: string;
  utcOffsetMinutes: number;
  lang: Lang;
  nextAt: string;
};

export type CreateResult = 'created' | 'badInvite' | 'usernameTaken';

/** A login, sign-up, reset or password change: failures cleared, a session started, maybe a new hash. */
export type LoginChange = { at: string; passwordHash?: string };

export type UserStore = {
  get: (username: string) => Promise<UserRow | null>;
  /** One transaction: uses up the invite (must exist, not expired), creates the user and the first session. */
  create: (user: UserRow, session: SessionRow, inviteHash: string, now: Date) => Promise<CreateResult>;
  setFailures: (username: string, failedCount: number, lockedUntil: string | null) => Promise<void>;
  /** One transaction: failures cleared, `lastLoginAt` set, the session added; a new hash also drops any reset code. */
  logIn: (username: string, session: SessionRow, change: LoginChange) => Promise<void>;
  setResetCode: (username: string, codeHash: string, expiresAt: string) => Promise<boolean>;
  /** Keeps the incoming profile only if it is newer; answers with the profile as stored. */
  putProfile: (username: string, profile: Profile) => Promise<Profile>;
  setDeleting: (username: string) => Promise<void>;
  remove: (username: string) => Promise<void>;
};

export type SessionStore = {
  get: (username: string, tokenHash: string) => Promise<SessionRow | null>;
  /** Moves "last used" and the expiry forward. Called at most once a day per session. */
  touch: (username: string, tokenHash: string, at: Date, expiresAt: number) => Promise<void>;
  remove: (username: string, tokenHash: string) => Promise<void>;
  /** Ends every session of the account except `keepTokenHash`. */
  removeAll: (username: string, keepTokenHash: string | null) => Promise<void>;
};

export type CardStore = {
  /** Cards of one owner changed after `since`, tombstones included; all of them when `since` is null. */
  list: (owner: string, since: string | null) => Promise<Card[]>;
  get: (owner: string, cardId: string) => Promise<Card | null>;
  count: (owner: string) => Promise<number>;
  /** Keeps the incoming card only if it is newer; answers with the card as stored. */
  put: (card: Card) => Promise<Card>;
  /** Leaves a tombstone; false when there was no such card. */
  remove: (owner: string, cardId: string, at: string) => Promise<boolean>;
  removeAll: (owner: string) => Promise<void>;
};

/** `isNew` false: the batch was stored before, at `seq`. */
export type AppendResult = { seq: number; isNew: boolean } | 'busy';

export type EventStore = {
  /** One transaction: the next number, the batch, and its "received" marker. Retries a few times if another device took the number. */
  append: (username: string, batch: EventBatch, receivedAt: Date, isStudy: boolean) => Promise<AppendResult>;
  /** Batches after `after`, up to `limit`, and whether more are waiting. */
  listAfter: (username: string, after: number, limit: number) => Promise<{ batches: StoredBatch[]; hasMore: boolean }>;
  /** Every batch and marker of the account. */
  removeAll: (username: string) => Promise<void>;
};

export type ReminderStore = {
  put: (reminder: ReminderRow) => Promise<void>;
  /** Removes the reminder only if it belongs to `username`. */
  remove: (username: string, endpointHash: string) => Promise<void>;
  removeAll: (username: string) => Promise<void>;
};

export type InviteStore = {
  add: (codeHash: string, createdAt: string, expiresAt: number) => Promise<void>;
};

/** What the owner sees in `npm run users`: no hashes, no profile text beyond the name. */
export type UserSummary = { username: string; displayName: string; createdAt: string; lastLoginAt: string; lastStudyAt: string | null };

/** Owner-only access, used by the commands in entry/cli, never by the API. */
export type OwnerStore = {
  listUsers: () => Promise<UserSummary[]>;
  /** Writes every card given, 25 at a time, as the shared set. The later `updatedAt` still wins. */
  putSharedCards: (cards: readonly Card[]) => Promise<number>;
};

export type Clock = () => Date;

export type Stores = {
  users: UserStore;
  sessions: SessionStore;
  cards: CardStore;
  events: EventStore;
  reminders: ReminderStore;
  invites: InviteStore;
};
