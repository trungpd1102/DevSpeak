import { makeDb } from '../../adapters/dynamodb/client.ts';
import { dynamoStores } from '../../adapters/dynamodb/stores.ts';
import { tableNames } from '../../adapters/dynamodb/tables.ts';
import { makeHasher } from '../../domain/password.ts';
import type { Deps } from '../../usecases/common.ts';
import { handle, MAX_BODY_BYTES, type Request, type Response } from './router.ts';

/**
 * Lambda function URL entry. The event shape is the function URL's (payload
 * format 2.0); only the fields used are typed here.
 */

export type FunctionUrlEvent = {
  rawPath?: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
  requestContext?: { http?: { method?: string }; requestId?: string };
};

export type FunctionUrlResult = {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
};

/** Where the web version is served from; only that page may call this from a browser. Read per request, so a changed setting needs no cold start. */
const allowedOrigin = (): string => process.env.WEB_ORIGIN ?? '';

const BASE_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

const corsHeaders = (origin: string | undefined): Record<string, string> =>
  origin !== undefined && origin !== '' && origin === allowedOrigin()
    ? {
        'access-control-allow-origin': origin,
        'access-control-allow-methods': 'GET, POST, PUT, DELETE',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-max-age': '86400',
        vary: 'origin',
      }
    : {};

const lowerKeys = (headers: Record<string, string | undefined>): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));

const decodeBody = (event: FunctionUrlEvent): string | null => {
  if (event.body === undefined) return null;
  return event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
};

export function toRequest(event: FunctionUrlEvent): Request {
  const query = Object.fromEntries(new URLSearchParams(event.rawQueryString ?? '').entries());
  return {
    method: event.requestContext?.http?.method ?? 'GET',
    path: event.rawPath ?? '/',
    query,
    headers: lowerKeys(event.headers ?? {}),
    body: decodeBody(event),
  };
}

const toResult = (response: Response, origin: string | undefined): FunctionUrlResult => ({
  statusCode: response.status,
  headers: { ...BASE_HEADERS, ...corsHeaders(origin) },
  body: JSON.stringify(response.body),
});

/** Only what the security rules allow in a log line: never a body, token, name or card. */
export type LogLine = { requestId: string; method: string; path: string; status: number; ms: number; error?: string };

export type Logger = (line: LogLine) => void;

const stdoutLogger: Logger = (line) => {
  process.stdout.write(`${JSON.stringify(line)}\n`);
};

/** Built once per Lambda container; region and credentials come from the environment. */
const liveDeps = (): Deps => ({
  ...dynamoStores(makeDb(process.env.DYNAMODB_ENDPOINT), tableNames(process.env.STAGE ?? 'dev')),
  clock: () => new Date(),
  hasher: makeHasher(),
});

export function makeHandler(deps: Deps = liveDeps(), log: Logger = stdoutLogger): (event: FunctionUrlEvent) => Promise<FunctionUrlResult> {
  return async (event) => {
    const started = Date.now();
    const request = toRequest(event);
    const origin = request.headers.origin;
    const requestId = event.requestContext?.requestId ?? '';
    if (request.method === 'OPTIONS') return toResult({ status: 204, body: {} }, origin);
    // Checked on the raw text before anything parses it.
    if (request.body !== null && Buffer.byteLength(request.body, 'utf8') > MAX_BODY_BYTES) {
      log({ requestId, method: request.method, path: request.path, status: 413, ms: Date.now() - started, error: 'tooLarge' });
      return toResult({ status: 413, body: { error: 'tooLarge' } }, origin);
    }
    const response = await handle(request, deps).catch((error: unknown): Response => {
      log({ requestId, method: request.method, path: request.path, status: 500, ms: Date.now() - started, error: error instanceof Error ? error.name : 'unknown' });
      return { status: 500, body: { error: 'busy' } };
    });
    const errorCode = typeof response.body.error === 'string' ? response.body.error : undefined;
    log({ requestId, method: request.method, path: request.path, status: response.status, ms: Date.now() - started, ...(errorCode ? { error: errorCode } : {}) });
    return toResult(response, origin);
  };
}

/** Built on the first request, not at import: tests import this file without AWS settings. */
const live: { handler?: ReturnType<typeof makeHandler> } = {};

export const handler = (event: FunctionUrlEvent): Promise<FunctionUrlResult> => {
  live.handler ??= makeHandler();
  return live.handler(event);
};
