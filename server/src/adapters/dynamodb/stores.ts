import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { Card, EventBatch } from '../../../../dev-speak/src/shared/types.ts';
import type {
  AppendResult,
  CreateResult,
  OwnerStore,
  SessionRow,
  UserSummary,
  StoredBatch,
  Stores,
  UserRow,
} from '../../ports/stores.ts';
import type { Db } from './client.ts';
import type { TableNames } from './tables.ts';

/**
 * The stores on DynamoDB: one function per access pattern in replica/dynamodb.md.
 * Only this folder builds DynamoDB commands. Values always go through expression
 * attribute values, never into an expression string.
 */

const BATCH_WRITE_SIZE = 25;
const APPEND_TRIES = 3;
const DAY_S = 24 * 60 * 60;
const TOMBSTONE_DAYS = 30;
const BATCH_MARKER_DAYS = 30;
/** DynamoDB pages at 1 MB; a partition this big (about 1,000 pages) would be a bug, not a learner. */
const MAX_PAGES = 1000;

type Key = Record<string, string | number>;

const unixSeconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

const chunks = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

const isConditionFailure = (error: unknown): boolean =>
  error instanceof Error && error.name === 'ConditionalCheckFailedException';

/** Which items of a cancelled transaction failed their condition, by position. */
const cancelledItems = (error: unknown): number[] =>
  error instanceof TransactionCanceledException
    ? (error.CancellationReasons ?? []).flatMap((reason, index) => (reason.Code === 'ConditionalCheckFailed' ? [index] : []))
    : [];

/** The stored user row, as the rest of the code reads it: null never missing, booleans never absent. */
type UserItem = Omit<UserRow, 'lockedUntil' | 'lastStudyAt' | 'resetCodeHash' | 'resetExpiresAt' | 'deleting'> &
  Partial<Pick<UserRow, 'lockedUntil' | 'lastStudyAt' | 'resetCodeHash' | 'resetExpiresAt' | 'deleting'>>;

const readUser = (item: Record<string, unknown> | undefined): UserRow | null => {
  if (item === undefined) return null;
  // The row was written by `create` below from a UserRow; attributes an older version never wrote read as absent.
  const stored = item as UserItem;
  return {
    ...stored,
    lockedUntil: stored.lockedUntil ?? null,
    lastStudyAt: stored.lastStudyAt ?? null,
    resetCodeHash: stored.resetCodeHash ?? null,
    resetExpiresAt: stored.resetExpiresAt ?? null,
    deleting: stored.deleting ?? false,
  };
};

/** Null attributes are left out of the row: DynamoDB stores NULL as a value, which TTL and `attribute_exists` would see. */
const withoutNulls = <T extends object>(row: T): Partial<T> =>
  Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)) as Partial<T>;

async function deleteAllOf(db: Db, table: string, keys: readonly Key[]): Promise<void> {
  const writes = chunks(keys, BATCH_WRITE_SIZE).map(
    (chunk) => new BatchWriteCommand({ RequestItems: { [table]: chunk.map((key) => ({ DeleteRequest: { Key: key } })) } }),
  );
  await writes.reduce<Promise<unknown>>(async (previous, command) => {
    await previous;
    return db.send(command);
  }, Promise.resolve());
}

type Page = { Items?: Record<string, unknown>[]; LastEvaluatedKey?: Record<string, unknown> };

/**
 * Every item a paged read returns. The recursion walks pages, one call per 1 MB page,
 * never per item; MAX_PAGES bounds it.
 */
async function allPages(fetchPage: (start: Key | undefined) => Promise<Page>, what: string): Promise<Record<string, unknown>[]> {
  const page = async (start: Key | undefined, found: Record<string, unknown>[], pagesLeft: number): Promise<Record<string, unknown>[]> => {
    if (pagesLeft === 0) throw new Error(`${what} has too many pages`);
    const result = await fetchPage(start);
    const items = [...found, ...(result.Items ?? [])];
    return result.LastEvaluatedKey === undefined ? items : page(result.LastEvaluatedKey as Key, items, pagesLeft - 1);
  };
  return page(undefined, [], MAX_PAGES);
}

/** Every key in one partition. */
async function keysOf(db: Db, table: string, partitionName: string, partitionValue: string, projection: string[]): Promise<Key[]> {
  const items = await allPages(
    (start) =>
      db.send(
        new QueryCommand({
          TableName: table,
          KeyConditionExpression: '#pk = :pk',
          ExpressionAttributeNames: { '#pk': partitionName, ...Object.fromEntries(projection.map((name) => [`#${name}`, name])) },
          ExpressionAttributeValues: { ':pk': partitionValue },
          ProjectionExpression: projection.map((name) => `#${name}`).join(', '),
          ExclusiveStartKey: start,
          ConsistentRead: true,
        }),
      ),
    `Partition ${partitionValue} of ${table}`,
  );
  return (items as Key[]).map((key) => ({ [partitionName]: partitionValue, ...key }));
}

export function dynamoStores(db: Db, t: TableNames): Stores {
  const sessionItem = (session: SessionRow) => ({ TableName: t.sessions, Item: session });

  const users: Stores['users'] = {
    get: async (username) => {
      const result = await db.send(new GetCommand({ TableName: t.users, Key: { username }, ConsistentRead: true }));
      return readUser(result.Item);
    },
    create: async (user, session, inviteHash, now): Promise<CreateResult> => {
      try {
        await db.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                Delete: {
                  TableName: t.invites,
                  Key: { codeHash: inviteHash },
                  ConditionExpression: 'attribute_exists(codeHash) AND expiresAt > :now',
                  ExpressionAttributeValues: { ':now': Math.floor(now.getTime() / 1000) },
                },
              },
              { Put: { TableName: t.users, Item: withoutNulls(user), ConditionExpression: 'attribute_not_exists(username)' } },
              { Put: sessionItem(session) },
            ],
          }),
        );
        return 'created';
      } catch (error) {
        const failed = cancelledItems(error);
        if (failed.includes(0)) return 'badInvite';
        if (failed.includes(1)) return 'usernameTaken';
        throw error;
      }
    },
    setFailures: async (username, failedCount, lockedUntil) => {
      await db.send(
        new UpdateCommand({
          TableName: t.users,
          Key: { username },
          UpdateExpression: lockedUntil === null ? 'SET failedCount = :count REMOVE lockedUntil' : 'SET failedCount = :count, lockedUntil = :until',
          ExpressionAttributeValues: lockedUntil === null ? { ':count': failedCount } : { ':count': failedCount, ':until': lockedUntil },
          ConditionExpression: 'attribute_exists(username)',
        }),
      );
    },
    logIn: async (username, session, { at, passwordHash }) => {
      const hashPart = passwordHash === undefined ? '' : ', passwordHash = :hash';
      const removals = passwordHash === undefined ? 'REMOVE lockedUntil' : 'REMOVE lockedUntil, resetCodeHash, resetExpiresAt';
      await db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: t.users,
                Key: { username },
                UpdateExpression: `SET failedCount = :zero, lastLoginAt = :at${hashPart} ${removals}`,
                ExpressionAttributeValues: { ':zero': 0, ':at': at, ...(passwordHash === undefined ? {} : { ':hash': passwordHash }) },
                ConditionExpression: 'attribute_exists(username)',
              },
            },
            { Put: sessionItem(session) },
          ],
        }),
      );
    },
    setResetCode: async (username, codeHash, expiresAt) => {
      try {
        await db.send(
          new UpdateCommand({
            TableName: t.users,
            Key: { username },
            UpdateExpression: 'SET resetCodeHash = :hash, resetExpiresAt = :expires',
            ExpressionAttributeValues: { ':hash': codeHash, ':expires': expiresAt },
            ConditionExpression: 'attribute_exists(username)',
          }),
        );
        return true;
      } catch (error) {
        if (isConditionFailure(error)) return false;
        throw error;
      }
    },
    putProfile: async (username, profile) => {
      try {
        await db.send(
          new UpdateCommand({
            TableName: t.users,
            Key: { username },
            UpdateExpression: 'SET profile = :profile',
            ExpressionAttributeValues: { ':profile': profile, ':at': profile.updatedAt },
            ConditionExpression: 'attribute_exists(username) AND profile.updatedAt < :at',
          }),
        );
      } catch (error) {
        if (!isConditionFailure(error)) throw error;
      }
      const stored = await users.get(username);
      return stored?.profile ?? profile;
    },
    setDeleting: async (username) => {
      await db.send(
        new UpdateCommand({
          TableName: t.users,
          Key: { username },
          UpdateExpression: 'SET deleting = :yes',
          ExpressionAttributeValues: { ':yes': true },
          ConditionExpression: 'attribute_exists(username)',
        }),
      );
    },
    remove: async (username) => {
      await db.send(new DeleteCommand({ TableName: t.users, Key: { username } }));
    },
  };

  const sessions: Stores['sessions'] = {
    get: async (username, tokenHash) => {
      const result = await db.send(new GetCommand({ TableName: t.sessions, Key: { username, tokenHash }, ConsistentRead: true }));
      // Rows here are written only by `create` and `logIn` from a SessionRow.
      return (result.Item as SessionRow | undefined) ?? null;
    },
    touch: async (username, tokenHash, at, expiresAt) => {
      await db.send(
        new UpdateCommand({
          TableName: t.sessions,
          Key: { username, tokenHash },
          UpdateExpression: 'SET lastUsedAt = :at, expiresAt = :expires',
          ExpressionAttributeValues: { ':at': at.toISOString(), ':expires': expiresAt },
          ConditionExpression: 'attribute_exists(tokenHash)',
        }),
      );
    },
    remove: async (username, tokenHash) => {
      await db.send(new DeleteCommand({ TableName: t.sessions, Key: { username, tokenHash } }));
    },
    removeAll: async (username, keepTokenHash) => {
      const keys = await keysOf(db, t.sessions, 'username', username, ['tokenHash']);
      await deleteAllOf(db, t.sessions, keys.filter((key) => key.tokenHash !== keepTokenHash));
    },
  };

  type CardItem = Omit<Card, 'id'> & { cardId: string; expiresAt?: number };
  const toItem = ({ id, ...card }: Card): CardItem => ({ ...card, cardId: id });
  const fromItem = ({ cardId, expiresAt: _ttl, ...card }: CardItem): Card => ({ ...card, id: cardId });

  const cards: Stores['cards'] = {
    list: async (owner, since) => {
      const items = await allPages(
        (start) =>
          db.send(
            new QueryCommand({
              TableName: t.cards,
              KeyConditionExpression: '#owner = :owner',
              FilterExpression: since === null ? undefined : 'updatedAt > :since',
              ExpressionAttributeNames: { '#owner': 'owner' },
              ExpressionAttributeValues: since === null ? { ':owner': owner } : { ':owner': owner, ':since': since },
              ExclusiveStartKey: start,
            }),
          ),
        `Cards of ${owner}`,
      );
      // Rows in this table are written only by `put` and `remove` below from a Card.
      return (items as CardItem[]).map(fromItem);
    },
    get: async (owner, cardId) => {
      const result = await db.send(new GetCommand({ TableName: t.cards, Key: { owner, cardId }, ConsistentRead: true }));
      return result.Item === undefined ? null : fromItem(result.Item as CardItem);
    },
    count: async (owner) => {
      const result = await db.send(
        new QueryCommand({
          TableName: t.cards,
          KeyConditionExpression: '#owner = :owner',
          ExpressionAttributeNames: { '#owner': 'owner' },
          ExpressionAttributeValues: { ':owner': owner },
          Select: 'COUNT',
          ConsistentRead: true,
        }),
      );
      return result.Count ?? 0;
    },
    put: async (card) => {
      try {
        await db.send(
          new PutCommand({
            TableName: t.cards,
            Item: toItem(card),
            ConditionExpression: 'attribute_not_exists(updatedAt) OR updatedAt < :at',
            ExpressionAttributeValues: { ':at': card.updatedAt },
          }),
        );
      } catch (error) {
        if (!isConditionFailure(error)) throw error;
      }
      return (await cards.get(card.owner, card.id)) ?? card;
    },
    remove: async (owner, cardId, at) => {
      try {
        await db.send(
          new UpdateCommand({
            TableName: t.cards,
            Key: { owner, cardId },
            UpdateExpression: 'SET deleted = :yes, updatedAt = :at, expiresAt = :ttl',
            ExpressionAttributeValues: { ':yes': true, ':at': at, ':ttl': unixSeconds(at) + TOMBSTONE_DAYS * DAY_S },
            ConditionExpression: 'attribute_exists(cardId)',
          }),
        );
        return true;
      } catch (error) {
        if (isConditionFailure(error)) return false;
        throw error;
      }
    },
    removeAll: async (owner) => {
      await deleteAllOf(db, t.cards, await keysOf(db, t.cards, 'owner', owner, ['cardId']));
    },
  };

  const appendOnce = async (username: string, batch: EventBatch, receivedAt: Date, isStudy: boolean): Promise<AppendResult | 'retry'> => {
    const user = await users.get(username);
    if (user === null) return 'busy';
    const seq = user.seq + 1;
    const at = receivedAt.toISOString();
    const isSeed = batch.batchId === `seed-${batch.deviceId}`;
    const stored: StoredBatch = { ...batch, seq, receivedAt: at };
    try {
      await db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: t.users,
                Key: { username },
                UpdateExpression: isStudy ? 'SET seq = :next, lastStudyAt = :at' : 'SET seq = :next',
                ConditionExpression: 'seq = :current',
                ExpressionAttributeValues: { ':next': seq, ':current': user.seq, ...(isStudy ? { ':at': at } : {}) },
              },
            },
            { Put: { TableName: t.events, Item: { username, ...stored } } },
            {
              Put: {
                TableName: t.batches,
                Item: { username, batchId: batch.batchId, seq, ...(isSeed ? {} : { expiresAt: unixSeconds(at) + BATCH_MARKER_DAYS * DAY_S }) },
                ConditionExpression: 'attribute_not_exists(batchId)',
              },
            },
          ],
        }),
      );
      return { seq, isNew: true };
    } catch (error) {
      const failed = cancelledItems(error);
      if (failed.includes(2)) {
        const marker = await db.send(new GetCommand({ TableName: t.batches, Key: { username, batchId: batch.batchId }, ConsistentRead: true }));
        const storedSeq = marker.Item?.seq;
        return typeof storedSeq === 'number' ? { seq: storedSeq, isNew: false } : 'retry';
      }
      if (failed.includes(0)) return 'retry';
      throw error;
    }
  };

  const events: Stores['events'] = {
    append: async (username, batch, receivedAt, isStudy) => {
      const attempt = async (triesLeft: number): Promise<AppendResult> => {
        if (triesLeft === 0) return 'busy';
        const result = await appendOnce(username, batch, receivedAt, isStudy);
        return result === 'retry' ? attempt(triesLeft - 1) : result;
      };
      return attempt(APPEND_TRIES);
    },
    listAfter: async (username, after, limit) => {
      const result = await db.send(
        new QueryCommand({
          TableName: t.events,
          KeyConditionExpression: 'username = :user AND seq > :after',
          ExpressionAttributeValues: { ':user': username, ':after': after },
          Limit: limit + 1,
          ConsistentRead: true,
        }),
      );
      // Rows here are written only by `appendOnce` from a StoredBatch plus the username.
      const batches = ((result.Items ?? []) as (StoredBatch & { username: string })[]).map(({ username: _owner, ...batch }) => batch);
      return { batches: batches.slice(0, limit), hasMore: batches.length > limit };
    },
    removeAll: async (username) => {
      const [eventKeys, markerKeys] = await Promise.all([
        keysOf(db, t.events, 'username', username, ['seq']),
        keysOf(db, t.batches, 'username', username, ['batchId']),
      ]);
      await Promise.all([deleteAllOf(db, t.events, eventKeys), deleteAllOf(db, t.batches, markerKeys)]);
    },
  };

  const reminders: Stores['reminders'] = {
    put: async (reminder) => {
      await db.send(new PutCommand({ TableName: t.reminders, Item: reminder }));
    },
    remove: async (username, endpointHash) => {
      try {
        await db.send(
          new DeleteCommand({
            TableName: t.reminders,
            Key: { endpointHash },
            ConditionExpression: 'username = :user',
            ExpressionAttributeValues: { ':user': username },
          }),
        );
      } catch (error) {
        if (!isConditionFailure(error)) throw error;
      }
    },
    removeAll: async (username) => {
      // Rare (account deletion), and the table has one row per device, so a filtered scan is fine.
      const result = await db.send(
        new ScanCommand({
          TableName: t.reminders,
          FilterExpression: 'username = :user',
          ExpressionAttributeValues: { ':user': username },
          ProjectionExpression: 'endpointHash',
        }),
      );
      await deleteAllOf(db, t.reminders, (result.Items ?? []) as Key[]);
    },
  };

  const invites: Stores['invites'] = {
    add: async (codeHash, createdAt, expiresAt) => {
      await db.send(new PutCommand({ TableName: t.invites, Item: { codeHash, createdAt, expiresAt } }));
    },
  };

  return { users, sessions, cards, events, reminders, invites };
}

/** Owner commands only: a scan of users is fine for a table of a few dozen rows. */
export function ownerStores(db: Db, t: TableNames): OwnerStore {
  const listUsers = async (): Promise<UserSummary[]> => {
    const items = await allPages(
      (start) =>
        db.send(
          new ScanCommand({
            TableName: t.users,
            ProjectionExpression: 'username, profile.displayName, createdAt, lastLoginAt, lastStudyAt',
            ExclusiveStartKey: start,
          }),
        ),
      'users',
    );
    // Projected, so `profile` holds only the name; readUser fills the optional fields.
    return items.flatMap((item) => {
      const user = readUser(item);
      return user === null ? [] : [{ username: user.username, displayName: user.profile?.displayName ?? '', createdAt: user.createdAt, lastLoginAt: user.lastLoginAt, lastStudyAt: user.lastStudyAt }];
    });
  };

  const putSharedCards = async (cards: readonly Card[]): Promise<number> => {
    // A single card's "later wins" check needs a condition, which BatchWriteItem has none of;
    // the shared set is small, so each card is one conditional put, 25 in flight at a time.
    const stores = dynamoStores(db, t);
    const results = await chunks(cards, BATCH_WRITE_SIZE).reduce<Promise<Card[]>>(async (previous, chunk) => {
      const done = await previous;
      const written = await Promise.all(chunk.map((card) => stores.cards.put({ ...card, owner: 'shared' })));
      return [...done, ...written];
    }, Promise.resolve([]));
    return results.length;
  };

  return { listUsers, putSharedCards };
}

