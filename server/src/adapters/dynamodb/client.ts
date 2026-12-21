import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export type Db = DynamoDBDocumentClient;

/**
 * On Lambda the region and credentials come from the environment, never from code.
 * With `endpoint` set, the client talks to DynamoDB Local, which accepts any credentials.
 */
export function makeDb(endpoint: string | undefined): Db {
  const local = endpoint === undefined ? {} : { endpoint, region: 'local', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } };
  const client = new DynamoDBClient(local);
  // Absent optional attributes are left out of the row instead of failing the write.
  return DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
}
