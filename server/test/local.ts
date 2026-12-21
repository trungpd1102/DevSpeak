import { CreateTableCommand, DeleteTableCommand, UpdateTimeToLiveCommand, type KeySchemaElement } from '@aws-sdk/client-dynamodb';
import { makeDb, type Db } from '../src/adapters/dynamodb/client.ts';
import { dynamoStores } from '../src/adapters/dynamodb/stores.ts';
import { TABLE_NAMES, TABLES, tableNames, type TableName, type TableSpec } from '../src/adapters/dynamodb/tables.ts';
import { makeHasher } from '../src/domain/password.ts';
import type { Deps } from '../src/usecases/common.ts';

/**
 * DynamoDB Local in Docker (`npm run db:start`). Each test file gets its own stage,
 * so its tables don't collide with another file's.
 */

const ENDPOINT = process.env.DYNAMODB_LOCAL ?? 'http://localhost:8000';

const keySchema = (spec: TableSpec): KeySchemaElement[] => [
  { AttributeName: spec.partition.name, KeyType: 'HASH' },
  ...(spec.sort ? [{ AttributeName: spec.sort.name, KeyType: 'RANGE' as const }] : []),
];

const attributes = (spec: TableSpec) =>
  [spec.partition, ...(spec.sort ? [spec.sort] : [])].map((part) => ({ AttributeName: part.name, AttributeType: part.type }));

async function createTable(db: Db, name: string, spec: TableSpec): Promise<void> {
  await db.send(new CreateTableCommand({ TableName: name, KeySchema: keySchema(spec), AttributeDefinitions: attributes(spec), BillingMode: 'PAY_PER_REQUEST' }));
  if (spec.ttl) {
    await db.send(new UpdateTimeToLiveCommand({ TableName: name, TimeToLiveSpecification: { AttributeName: spec.ttl, Enabled: true } }));
  }
}

export type LocalWorld = Deps & { stage: string; db: Db; tables: Record<TableName, string>; advance: (ms: number) => void; dropTables: () => Promise<void> };

/** Fresh tables for one test file; call `dropTables` when done. */
export async function localWorld(stage: string, start = new Date('2026-12-18T12:00:00.000Z')): Promise<LocalWorld> {
  const db = makeDb(ENDPOINT);
  const tables = tableNames(stage);
  await Promise.all(TABLE_NAMES.map((table) => createTable(db, tables[table], TABLES[table])));
  const time = { now: start };
  return {
    ...dynamoStores(db, tables),
    stage,
    db,
    tables,
    clock: () => time.now,
    hasher: makeHasher({ logN: 10, r: 8, p: 1 }),
    advance: (ms) => {
      time.now = new Date(time.now.getTime() + ms);
    },
    dropTables: async () => {
      await Promise.all(TABLE_NAMES.map((table) => db.send(new DeleteTableCommand({ TableName: tables[table] }))));
      db.destroy();
    },
  };
}
