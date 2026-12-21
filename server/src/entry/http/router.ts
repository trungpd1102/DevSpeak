import type { Check, ErrorCode } from '../../../../dev-speak/src/shared/errorCodes.ts';
import { deleteAccount, getProfile, putProfile } from '../../usecases/account.ts';
import { changePassword, login, logout, logoutAll, reset, signup } from '../../usecases/auth.ts';
import { deleteCard, getCards, putCard } from '../../usecases/cards.ts';
import type { Deps } from '../../usecases/common.ts';
import { getEvents, postEvents } from '../../usecases/events.ts';
import { deleteReminder, putReminder } from '../../usecases/reminders.ts';

/**
 * The only file that knows about HTTP. It turns a request into a use case call
 * and the use case's answer into a status and a JSON body. Use cases never see
 * headers, paths or Lambda types.
 */

export type Request = {
  method: string;
  /** Without the query string. */
  path: string;
  query: Record<string, string | undefined>;
  /** Header names lower-cased. */
  headers: Record<string, string | undefined>;
  body: string | null;
};

export type Response = { status: number; body: Record<string, unknown> };

/** 64 KB: a batch of 100 events is about 40 KB. */
export const MAX_BODY_BYTES = 64 * 1024;

const STATUS: Record<ErrorCode, number> = {
  badUsername: 400,
  badPassword: 400,
  badName: 400,
  badProfile: 400,
  badCard: 400,
  badEvent: 400,
  badBatch: 400,
  badReminder: 400,
  badRequest: 400,
  badLogin: 401,
  badSession: 401,
  badInvite: 403,
  badCode: 403,
  locked: 423,
  usernameTaken: 409,
  tooManyCards: 409,
  tooLarge: 413,
  notFound: 404,
  busy: 503,
};

type Handler = (request: Request, body: unknown, token: string | null, deps: Deps) => Promise<Check<unknown>>;

type Route = { method: string; pattern: RegExp; handler: Handler };

const route = (method: string, pattern: RegExp, handler: Handler): Route => ({ method, pattern, handler });

const cardId = (request: Request): string | undefined => /^\/v1\/cards\/([^/]+)$/.exec(request.path)?.[1];

const ROUTES: readonly Route[] = [
  route('POST', /^\/v1\/auth\/signup$/, (_r, body, _t, deps) => signup(body, deps)),
  route('POST', /^\/v1\/auth\/login$/, (_r, body, _t, deps) => login(body, deps)),
  route('POST', /^\/v1\/auth\/logout$/, (_r, _b, token, deps) => logout(token, deps)),
  route('POST', /^\/v1\/auth\/logout-all$/, (_r, _b, token, deps) => logoutAll(token, deps)),
  route('POST', /^\/v1\/auth\/password$/, (_r, body, token, deps) => changePassword(token, body, deps)),
  route('POST', /^\/v1\/auth\/reset$/, (_r, body, _t, deps) => reset(body, deps)),
  route('GET', /^\/v1\/profile$/, (_r, _b, token, deps) => getProfile(token, deps)),
  route('PUT', /^\/v1\/profile$/, (_r, body, token, deps) => putProfile(token, body, deps)),
  route('DELETE', /^\/v1\/account$/, (_r, body, token, deps) => deleteAccount(token, body, deps)),
  route('GET', /^\/v1\/cards$/, (request, _b, token, deps) => getCards(token, request.query.since ?? null, deps)),
  route('PUT', /^\/v1\/cards\/[^/]+$/, (request, body, token, deps) => putCard(token, cardId(request), body, deps)),
  route('DELETE', /^\/v1\/cards\/[^/]+$/, (request, _b, token, deps) => deleteCard(token, cardId(request), deps)),
  route('POST', /^\/v1\/events$/, (_r, body, token, deps) => postEvents(token, body, deps)),
  route('GET', /^\/v1\/events$/, (request, _b, token, deps) => getEvents(token, request.query.after ?? '0', deps)),
  route('PUT', /^\/v1\/reminder$/, (_r, body, token, deps) => putReminder(token, body, deps)),
  route('DELETE', /^\/v1\/reminder$/, (_r, body, token, deps) => deleteReminder(token, body, deps)),
];

const failure = (error: ErrorCode): Response => ({ status: STATUS[error], body: { error } });

/** The token after "Bearer ", or null. A malformed token is the use case's `badSession`. */
const bearerOf = (headers: Request['headers']): string | null => {
  const header = headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : null;
};

type Parsed = { ok: true; value: unknown } | { ok: false; error: ErrorCode };

function parseBody(body: string | null): Parsed {
  if (body === null || body === '') return { ok: true, value: {} };
  if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) return { ok: false, error: 'tooLarge' };
  try {
    return { ok: true, value: JSON.parse(body) };
  } catch {
    return { ok: false, error: 'badRequest' };
  }
}

const isRouteMatch = (request: Request) => (candidate: Route) =>
  candidate.method === request.method && candidate.pattern.test(request.path);

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const matched = ROUTES.find(isRouteMatch(request));
  if (matched === undefined) return failure('notFound');
  const parsed = parseBody(request.body);
  if (!parsed.ok) return failure(parsed.error);
  const result = await matched.handler(request, parsed.value, bearerOf(request.headers), deps);
  if (!result.ok) return failure(result.error);
  // Use cases answer with plain objects (profile, cards, batches); the wrapper serialises them.
  return { status: 200, body: result.value as Record<string, unknown> };
}
