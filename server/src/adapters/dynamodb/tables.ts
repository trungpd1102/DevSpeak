/**
 * The seven tables from replica/dynamodb.md. One place for their keys, so the
 * adapter, the local test setup and the SAM template can't disagree.
 */

export type TableName = 'users' | 'sessions' | 'events' | 'cards' | 'batches' | 'reminders' | 'invites';

export type KeyPart = { name: string; type: 'S' | 'N' };

export type TableSpec = {
  partition: KeyPart;
  sort?: KeyPart;
  /** The attribute DynamoDB's TTL reads, Unix seconds. */
  ttl?: string;
};

export const TABLES: Record<TableName, TableSpec> = {
  users: { partition: { name: 'username', type: 'S' } },
  sessions: { partition: { name: 'username', type: 'S' }, sort: { name: 'tokenHash', type: 'S' }, ttl: 'expiresAt' },
  events: { partition: { name: 'username', type: 'S' }, sort: { name: 'seq', type: 'N' } },
  cards: { partition: { name: 'owner', type: 'S' }, sort: { name: 'cardId', type: 'S' }, ttl: 'expiresAt' },
  batches: { partition: { name: 'username', type: 'S' }, sort: { name: 'batchId', type: 'S' }, ttl: 'expiresAt' },
  reminders: { partition: { name: 'endpointHash', type: 'S' } },
  invites: { partition: { name: 'codeHash', type: 'S' }, ttl: 'expiresAt' },
};

export const TABLE_NAMES = Object.keys(TABLES) as TableName[];

/** `devspeak-<stage>-<table>`: one set per stage. */
export const tableName = (stage: string, table: TableName): string => `devspeak-${stage}-${table}`;

/** The tables of one stage, by their short name. */
export type TableNames = Record<TableName, string>;

export const tableNames = (stage: string): TableNames =>
  Object.fromEntries(TABLE_NAMES.map((table) => [table, tableName(stage, table)])) as TableNames;
