import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { makeDb } from '../../adapters/dynamodb/client.ts';
import { ensureTables } from '../../adapters/dynamodb/createTables.ts';
import { dynamoStores } from '../../adapters/dynamodb/stores.ts';
import { tableNames } from '../../adapters/dynamodb/tables.ts';
import { makeHasher } from '../../domain/password.ts';
import { makeHandler, type FunctionUrlEvent } from '../http/lambda.ts';

/**
 * The same handler as the Lambda, served on localhost over DynamoDB Local
 * (`npm run db:start`), so the app and its end-to-end tests can log in and sync
 * without an AWS account. Never used in AWS.
 */

const PORT = Number(process.env.PORT ?? 3000);
const STAGE = 'local';
const ENDPOINT = process.env.DYNAMODB_ENDPOINT ?? 'http://localhost:8000';
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:8081';

const readBody = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });

const headersOf = (request: IncomingMessage): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, Array.isArray(value) ? value.join(', ') : value]));

async function toEvent(request: IncomingMessage, requestId: string): Promise<FunctionUrlEvent> {
  const url = new URL(request.url ?? '/', `http://localhost:${PORT}`);
  const body = await readBody(request);
  return {
    rawPath: url.pathname,
    rawQueryString: url.search.slice(1),
    headers: headersOf(request),
    body: body === '' ? undefined : body,
    isBase64Encoded: false,
    requestContext: { http: { method: request.method ?? 'GET' }, requestId },
  };
}

async function main(): Promise<void> {
  process.env.WEB_ORIGIN = WEB_ORIGIN;
  const db = makeDb(ENDPOINT);
  const tables = tableNames(STAGE);
  const created = await ensureTables(db, tables).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`DynamoDB Local is not reachable at ${ENDPOINT} (${reason}). Start it with: npm run db:start`);
  });
  const handler = makeHandler({ ...dynamoStores(db, tables), clock: () => new Date(), hasher: makeHasher() });
  const counter = { next: 1 };

  const serve = async (request: IncomingMessage, response: ServerResponse) => {
    const requestId = `local-${counter.next}`;
    counter.next += 1;
    const result = await handler(await toEvent(request, requestId));
    response.writeHead(result.statusCode, result.headers);
    response.end(result.body);
  };

  createServer((request, response) => {
    serve(request, response).catch(() => {
      response.writeHead(500, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'busy' }));
    });
  }).listen(PORT, () => {
    process.stdout.write(`DevSpeak API (stage ${STAGE}) on http://localhost:${PORT}, DynamoDB Local at ${ENDPOINT}, web origin ${WEB_ORIGIN}\n`);
    process.stdout.write(created.length > 0 ? `Created tables: ${created.join(', ')}\n` : 'Tables already there.\n');
  });
}

await main();
