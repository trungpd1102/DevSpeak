import { CreateTableCommand, ListTablesCommand, UpdateTimeToLiveCommand, type KeySchemaElement } from '@aws-sdk/client-dynamodb';
import type { Db } from './client.ts';
import { TABLE_NAMES, TABLES, type TableName, type TableSpec } from './tables.ts';

/**
 * Table creation for DynamoDB Local only. In AWS the SAM template makes the tables;
 * nothing here runs there.
 */

const keySchema = (spec: TableSpec): KeySchemaElement[] => [
  { AttributeName: spec.partition.name, KeyType: 'HASH' },
  ...(spec.sort ? [{ AttributeName: spec.sort.name, KeyType: 'RANGE' as const }] : []),
];

const attributes = (spec: TableSpec) =>
  [spec.partition, ...(spec.sort ? [spec.sort] : [])].map((part) => ({ AttributeName: part.name, AttributeType: part.type }));

export async function createTable(db: Db, name: string, spec: TableSpec): Promise<void> {
  await db.send(new CreateTableCommand({ TableName: name, KeySchema: keySchema(spec), AttributeDefinitions: attributes(spec), BillingMode: 'PAY_PER_REQUEST' }));
  if (spec.ttl) {
    await db.send(new UpdateTimeToLiveCommand({ TableName: name, TimeToLiveSpecification: { AttributeName: spec.ttl, Enabled: true } }));
  }
}

/** Creates the tables of a stage that don't exist yet; the ones that do are left as they are. */
export async function ensureTables(db: Db, tables: Record<TableName, string>): Promise<TableName[]> {
  const existing = new Set((await db.send(new ListTablesCommand({}))).TableNames ?? []);
  const missing = TABLE_NAMES.filter((table) => !existing.has(tables[table]));
  await Promise.all(missing.map((table) => createTable(db, tables[table], TABLES[table])));
  return missing;
}
