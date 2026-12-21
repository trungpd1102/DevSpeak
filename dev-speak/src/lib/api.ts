import { isErrorCode, type ErrorCode } from '../shared/errorCodes.ts';
import { LANGS, LEARNING_GOALS, ROUND_SIZES, TOPIC_IDS, type AppEvent, type Card, type EventBatch, type Lang, type Profile } from '../shared/types.ts';
import { isRecord } from '../shared/validate.ts';

/**
 * The app's side of the HTTP API in replica/architecture.md. One `request` does
 * the fetch; the functions below name the routes and check the answers' shapes,
 * so the rest of the app never sees JSON. Network trouble is `offline`; an
 * answer the app can't read counts as `busy`, since retrying later may help.
 */

export type ApiError = ErrorCode | 'offline';
export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiError };
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** The part of `fetch` this file uses, so tests can hand in their own. */
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; text: () => Promise<string> }>;

export type Api = {
  request: (method: Method, path: string, body: unknown, token: string | null) => Promise<ApiResult<unknown>>;
};

export const succeeded = <T>(value: T): ApiResult<T> => ({ ok: true, value });
export const failed = <T>(error: ApiError): ApiResult<T> => ({ ok: false, error });

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const errorOf = (status: number, parsed: unknown): ApiError => {
  if (isRecord(parsed) && isErrorCode(parsed.error)) return parsed.error;
  return status === 413 ? 'tooLarge' : 'busy';
};

export function makeApi(baseUrl: string, fetchLike: FetchLike): Api {
  return {
    request: async (method, path, body, token) => {
      const headers = {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      };
      const init = { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
      const response = await fetchLike(`${baseUrl}${path}`, init).catch(() => null);
      if (response === null) return failed('offline');
      const parsed = parseJson(await response.text());
      if (response.status >= 200 && response.status < 300) return succeeded(parsed);
      return failed(errorOf(response.status, parsed));
    },
  };
}

/** Runs the guard on a successful answer; an answer of the wrong shape is a server fault, so `busy`. */
async function expecting<T>(answer: Promise<ApiResult<unknown>>, guard: (value: unknown) => value is T): Promise<ApiResult<T>> {
  const result = await answer;
  if (!result.ok) return failed(result.error);
  return guard(result.value) ? succeeded(result.value) : failed('busy');
}

const isOneOf = <T>(options: readonly T[], value: unknown): value is T => options.some((option) => option === value);

export const isProfile = (value: unknown): value is Profile =>
  isRecord(value) &&
  typeof value.displayName === 'string' &&
  isOneOf(LEARNING_GOALS, value.goal) &&
  isOneOf(LANGS, value.lang) &&
  typeof value.newPerDay === 'number' &&
  isOneOf(ROUND_SIZES, value.roundSize) &&
  typeof value.updatedAt === 'string';

export const isCard = (value: unknown): value is Card =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  isOneOf(TOPIC_IDS, value.topic) &&
  typeof value.vi === 'string' &&
  typeof value.en === 'string' &&
  typeof value.note === 'string' &&
  typeof value.owner === 'string' &&
  typeof value.updatedAt === 'string' &&
  (value.deleted === undefined || value.deleted === true);

export type SessionResult = { token: string; profile: Profile };

const isSessionResult = (value: unknown): value is SessionResult =>
  isRecord(value) && typeof value.token === 'string' && isProfile(value.profile);

const isDone = (value: unknown): value is Record<string, never> => isRecord(value);

const isCardList = (value: unknown): value is { cards: Card[] } => isRecord(value) && Array.isArray(value.cards) && value.cards.every(isCard);

export type PostResult = { seq: number; isNew: boolean };

const isPostResult = (value: unknown): value is PostResult =>
  isRecord(value) && typeof value.seq === 'number' && typeof value.isNew === 'boolean';

/** A batch as the server stored it. Events were checked on the way in; the app trusts their shape. */
export type StoredBatch = EventBatch & { seq: number; receivedAt: string };
export type Download = { batches: StoredBatch[]; hasMore: boolean };

const isStoredBatch = (value: unknown): value is StoredBatch =>
  isRecord(value) &&
  typeof value.batchId === 'string' &&
  typeof value.deviceId === 'string' &&
  typeof value.seq === 'number' &&
  Array.isArray(value.events) &&
  value.events.every((change: unknown): change is AppEvent => isRecord(change) && typeof change.type === 'string' && isRecord(change.payload));

const isDownload = (value: unknown): value is Download =>
  isRecord(value) && Array.isArray(value.batches) && value.batches.every(isStoredBatch) && typeof value.hasMore === 'boolean';

export type SignupBody = { inviteCode: string; username: string; password: string; displayName: string; deviceName: string; lang: Lang };
export type LoginBody = { username: string; password: string; deviceName: string };
export type ResetBody = { username: string; code: string; newPassword: string; deviceName: string };
export type PasswordBody = { currentPassword: string; newPassword: string; deviceName: string };

export const signup = (api: Api, body: SignupBody) => expecting(api.request('POST', '/v1/auth/signup', body, null), isSessionResult);
export const login = (api: Api, body: LoginBody) => expecting(api.request('POST', '/v1/auth/login', body, null), isSessionResult);
export const reset = (api: Api, body: ResetBody) => expecting(api.request('POST', '/v1/auth/reset', body, null), isSessionResult);
export const logout = (api: Api, token: string) => expecting(api.request('POST', '/v1/auth/logout', undefined, token), isDone);
export const logoutAll = (api: Api, token: string) => expecting(api.request('POST', '/v1/auth/logout-all', undefined, token), isDone);
export const changePassword = (api: Api, token: string, body: PasswordBody) => expecting(api.request('POST', '/v1/auth/password', body, token), isSessionResult);
export const getProfile = (api: Api, token: string) => expecting(api.request('GET', '/v1/profile', undefined, token), isProfile);
export const putProfile = (api: Api, token: string, profile: Profile) => expecting(api.request('PUT', '/v1/profile', profile, token), isProfile);
export const deleteAccount = (api: Api, token: string, password: string) => expecting(api.request('DELETE', '/v1/account', { password }, token), isDone);

export const getCards = (api: Api, token: string, since: string | null) =>
  expecting(api.request('GET', `/v1/cards${since === null ? '' : `?since=${encodeURIComponent(since)}`}`, undefined, token), isCardList);
export const putCard = (api: Api, token: string, card: Card) => expecting(api.request('PUT', `/v1/cards/${encodeURIComponent(card.id)}`, card, token), isCard);
export const deleteCard = (api: Api, token: string, cardId: string) => expecting(api.request('DELETE', `/v1/cards/${encodeURIComponent(cardId)}`, undefined, token), isDone);

export const postEvents = (api: Api, token: string, batch: EventBatch) => expecting(api.request('POST', '/v1/events', batch, token), isPostResult);
export const getEvents = (api: Api, token: string, after: number) => expecting(api.request('GET', `/v1/events?after=${after}`, undefined, token), isDownload);
