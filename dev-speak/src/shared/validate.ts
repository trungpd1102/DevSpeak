import { passed, refused, type Check } from './errorCodes.ts';
import {
  DAY_FIELDS,
  EVENT_TYPES,
  EVENT_VERSION,
  LANGS,
  LEARNING_GOALS,
  OWN_CARD_PREFIX,
  PRACTICE_FIELDS,
  ROUND_SIZES,
  SHARED_OWNER,
  TOPIC_IDS,
  type AppEvent,
  type Card,
  type DayLog,
  type EventBatch,
  type EventType,
  type Lang,
  type PauseMark,
  type Profile,
  type ReminderInput,
  type Schedule,
} from './types.ts';

/**
 * Rules for everything that crosses between the app and the server. The app checks
 * before sending, so the learner sees the problem at once; the server checks again,
 * because anything can call it. Rules are in replica/dynamodb.md, "Validation rules".
 */

const MAX_FUTURE_MS = 5 * 60_000;
const MAX_EVENTS = 100;
const MAX_PRACTICE_AMOUNT = 24 * 60 * 60;
/** `shared` holds the built-in cards; an account with that name would own them. */
const RESERVED_USERNAMES: readonly string[] = [SHARED_OWNER];

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isOneOf = <T>(options: readonly T[], value: unknown): value is T => options.some((option) => option === value);

/** Length in characters as people count them, so "ế" is one, not two. */
const length = (text: string): number => [...text].length;

const isTextOfLength = (value: unknown, min: number, max: number): value is string =>
  typeof value === 'string' && length(value) >= min && length(value) <= max;

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

const isWhole = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && typeof value === 'number' && value >= min && value <= max;

/** Exactly what `toISOString` writes. One format lets times be compared as text: `12:00:00Z` would sort after `12:00:00.500Z`. */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_-]{8,80}$/;
/** Shorter than other ids: built-in cards are called `daily-1`. */
const CARD_ID = /^[A-Za-z0-9_-]{3,80}$/;
const USERNAME = /^[a-z0-9_]{3,30}$/;
const CONTROL = /\p{Cc}/u;

export const isTime = (value: unknown): value is string =>
  typeof value === 'string' && ISO_UTC.test(value) && !Number.isNaN(Date.parse(value));

/** A time from a device; a clock a little fast is fine, one far ahead would win every "later wins" forever. */
const isPastTime = (value: unknown, now: Date): value is string =>
  isTime(value) && Date.parse(value) <= now.getTime() + MAX_FUTURE_MS;

const isDateKey = (value: unknown): value is string =>
  typeof value === 'string' && DATE_KEY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

export const isCardId = (value: unknown): value is string => typeof value === 'string' && CARD_ID.test(value);

export const checkLang = (input: unknown): Check<Lang> => (isOneOf(LANGS, input) ? passed(input) : refused('badRequest'));

export function checkUsername(input: unknown): Check<string> {
  if (typeof input !== 'string') return refused('badUsername');
  const username = input.trim().toLowerCase();
  if (!USERNAME.test(username) || RESERVED_USERNAMES.includes(username)) return refused('badUsername');
  return passed(username);
}

/** A rule a new password breaks; the app shows each one as a line of a checklist. */
export type PasswordRule = 'length' | 'lower' | 'upper' | 'digit' | 'symbol' | 'username' | 'common' | 'pattern';
export const PASSWORD_RULES: readonly PasswordRule[] = ['length', 'lower', 'upper', 'digit', 'symbol', 'username', 'common', 'pattern'];

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

/**
 * Words attackers try first, in English and Vietnamese. Look-alike swaps are undone
 * before the check: "P@ssw0rd-2026!" is "password" with digits around it.
 */
const COMMON_WORDS = new Set([
  'password', 'passwd', 'pass', 'qwerty', 'qwertyuiop', 'asdf', 'asdfgh', 'asdfghjkl', 'zxcvbn', 'abc', 'abcdef', 'admin', 'administrator',
  'root', 'user', 'login', 'welcome', 'letmein', 'iloveyou', 'loveyou', 'love', 'secret', 'master', 'dragon', 'monkey', 'football',
  'baseball', 'sunshine', 'princess', 'shadow', 'superman', 'batman', 'trustno', 'hello', 'hellohello', 'changeme', 'default', 'test', 'guest',
  'devspeak', 'english', 'matkhau', 'anhyeuem', 'emyeuanh', 'yeuem', 'iloveu', 'vietnam', 'hanoi', 'saigon',
]);

const LEET_LETTERS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '|': 'l', '+': 't' };

const lettersOf = (password: string): string =>
  [...password.toLowerCase()].map((char) => LEET_LETTERS[char] ?? char).filter((char) => /\p{L}/u.test(char)).join('');

/** Longest first, so "qwertyuiop" goes before "qwerty" can split it. */
const COMMON_BY_LENGTH = [...COMMON_WORDS].sort((a, b) => b.length - a.length);
const MIN_OWN_LETTERS = 4;

/** Common words removed, fewer than 4 letters of its own are left: a common word with digits and symbols around it. */
const isCommon = (password: string): boolean => {
  const own = COMMON_BY_LENGTH.reduce((letters, word) => letters.replaceAll(word, ''), lettersOf(password));
  return own.length < MIN_OWN_LETTERS;
};

/** Four of the same character, or four in a row up or down: "aaaa", "1234", "dcba". */
const RUN_LENGTH = 4;

const hasRun = (password: string): boolean => {
  const codes = [...password.toLowerCase()].map((char) => char.codePointAt(0) ?? 0);
  return codes.slice(0, Math.max(0, codes.length - RUN_LENGTH + 1)).some((_, start) => {
    const steps = codes.slice(start + 1, start + RUN_LENGTH).map((code, index) => code - (codes[start + index] ?? 0));
    return [0, 1, -1].some((step) => steps.every((difference) => difference === step));
  });
};

const RULE_BROKEN: Record<PasswordRule, (password: string, username: string) => boolean> = {
  length: (password) => !isTextOfLength(password, PASSWORD_MIN, PASSWORD_MAX),
  lower: (password) => !/\p{Ll}/u.test(password),
  upper: (password) => !/\p{Lu}/u.test(password),
  digit: (password) => !/\p{Nd}/u.test(password),
  symbol: (password) => !/[^\p{L}\p{Nd}\s]/u.test(password),
  username: (password, username) => username.length >= 3 && password.toLowerCase().includes(username.toLowerCase()),
  common: isCommon,
  pattern: hasRun,
};

/** Every rule a new password breaks, for the checklist under the field. Empty means it is strong enough. */
export const passwordProblems = (password: string, username: string): PasswordRule[] => {
  const normalized = password.normalize('NFC');
  const name = username.trim();
  return PASSWORD_RULES.filter((rule) => RULE_BROKEN[rule](normalized, name));
};

/**
 * A new password: sign-up, reset and change. Logging in never runs this, so a password
 * set under older rules still works. Normalized first, so the same password typed on a
 * phone and a PC gives the same hash.
 */
export function checkPassword(input: unknown, username: string): Check<string> {
  if (typeof input !== 'string') return refused('badPassword');
  const password = input.normalize('NFC');
  return passwordProblems(password, username).length === 0 ? passed(password) : refused('badPassword');
}

const cleanName = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return isTextOfLength(name, 1, 40) && !CONTROL.test(name) ? name : null;
};

/** A display name or a device name: 1 to 40 characters after trimming, no control characters. */
export function checkName(input: unknown): Check<string> {
  const name = cleanName(input);
  return name === null ? refused('badName') : passed(name);
}

/** No 0/O or 1/I/L pairs to mix up: Crockford's alphabet. 32 letters, so 12 of them carry 60 bits. */
export const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 12;
const LOOK_ALIKES: Record<string, string> = { O: '0', I: '1', L: '1' };

/**
 * An invite or reset code as typed: spaces and dashes dropped, upper-cased,
 * and the letters people confuse with digits read as those digits.
 */
export function checkCode(input: unknown): Check<string> {
  if (typeof input !== 'string') return refused('badCode');
  const letters = [...input.toUpperCase().replace(/[\s-]/g, '')].map((letter) => LOOK_ALIKES[letter] ?? letter);
  const isValid = letters.length === CODE_LENGTH && letters.every((letter) => CODE_ALPHABET.includes(letter));
  return isValid ? passed(letters.join('')) : refused('badCode');
}

export function checkProfile(input: unknown, now: Date): Check<Profile> {
  if (!isRecord(input)) return refused('badProfile');
  const displayName = cleanName(input.displayName);
  const { goal, lang, newPerDay, roundSize, updatedAt } = input;
  if (displayName === null) return refused('badProfile');
  if (!isOneOf(LEARNING_GOALS, goal) || !isOneOf(LANGS, lang) || !isOneOf(ROUND_SIZES, roundSize)) return refused('badProfile');
  if (!isWhole(newPerDay, 0, 20) || !isPastTime(updatedAt, now)) return refused('badProfile');
  return passed({ displayName, goal, lang, newPerDay, roundSize, updatedAt });
}

/**
 * A card to store for `owner`. The owner comes from the session or the owner's command,
 * never from the input. Own cards need the `mine-` id, so they can't take a built-in card's place.
 */
export function checkCard(input: unknown, owner: string, now: Date): Check<Card> {
  if (!isRecord(input)) return refused('badCard');
  const { id, topic, vi, en, note, updatedAt } = input;
  if (!isCardId(id) || !isOneOf(TOPIC_IDS, topic) || !isPastTime(updatedAt, now)) return refused('badCard');
  if (owner !== SHARED_OWNER && !id.startsWith(OWN_CARD_PREFIX)) return refused('badCard');
  if (!isTextOfLength(en, 1, 300) || !isTextOfLength(vi, 1, 300) || !isTextOfLength(note, 0, 500)) return refused('badCard');
  return passed({ id, topic, vi, en, note, owner, updatedAt });
}

const NUMBER_FIELDS = ['stability', 'difficulty', 'elapsed_days', 'scheduled_days', 'learning_steps', 'reps', 'lapses'] as const;

const isSchedule = (value: unknown): value is Schedule =>
  isRecord(value) &&
  isTime(value.due) &&
  (value.last_review === undefined || isTime(value.last_review)) &&
  isWhole(value.state, 0, 3) &&
  NUMBER_FIELDS.every((field) => isCount(value[field]));

const isDayLog = (value: unknown): value is DayLog => isRecord(value) && DAY_FIELDS.every((field) => isCount(value[field]));

const isPauseMark = (value: unknown): value is PauseMark =>
  isRecord(value) && typeof value.isPaused === 'boolean' && isTime(value.at);

/** A map whose every key and value pass, or null; the result holds only checked entries. */
function checkMap<T>(value: unknown, isKey: (key: string) => boolean, isValue: (item: unknown) => item is T): Record<string, T> | null {
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  const isValid = entries.every(([key, item]) => isKey(key) && isValue(item));
  return isValid ? Object.fromEntries(entries.filter((entry): entry is [string, T] => isValue(entry[1]))) : null;
}

type Head = { id: string; version: number; at: string };

type EventChecks = { [K in EventType]: (payload: unknown, head: Head) => AppEvent<K> | null };

const EVENT_CHECKS: EventChecks = {
  grade: (payload, head) => {
    if (!isRecord(payload)) return null;
    const { cardId, card, date, isNew } = payload;
    if (!isCardId(cardId) || !isSchedule(card) || !isDateKey(date) || typeof isNew !== 'boolean') return null;
    return { ...head, type: 'grade', payload: { cardId, card, date, isNew } };
  },
  practice: (payload, head) => {
    if (!isRecord(payload)) return null;
    const { date, field, amount } = payload;
    if (!isDateKey(date) || !isOneOf(PRACTICE_FIELDS, field) || !isCount(amount) || amount > MAX_PRACTICE_AMOUNT) return null;
    return { ...head, type: 'practice', payload: { date, field, amount } };
  },
  pauseCard: (payload, head) => {
    if (!isRecord(payload)) return null;
    const { cardId, isPaused } = payload;
    if (!isCardId(cardId) || typeof isPaused !== 'boolean') return null;
    return { ...head, type: 'pauseCard', payload: { cardId, isPaused } };
  },
  seed: (payload, head) => {
    if (!isRecord(payload)) return null;
    const srs = checkMap(payload.srs, isCardId, isSchedule);
    const days = checkMap(payload.days, isDateKey, isDayLog);
    const paused = checkMap(payload.paused, isCardId, isPauseMark);
    if (srs === null || days === null || paused === null) return null;
    return { ...head, type: 'seed', payload: { srs, days, paused } };
  },
};

export function checkEvent(input: unknown, now: Date): Check<AppEvent> {
  if (!isRecord(input)) return refused('badEvent');
  const { id, type, version, at, payload } = input;
  if (!isId(id) || !isOneOf(EVENT_TYPES, type) || !isWhole(version, 1, EVENT_VERSION) || !isPastTime(at, now)) {
    return refused('badEvent');
  }
  const checked = EVENT_CHECKS[type](payload, { id, version, at });
  return checked ? passed(checked) : refused('badEvent');
}

/** Push services the server may call. Nothing else is ever fetched, so a reminder can't aim the server elsewhere. */
const PUSH_HOSTS: readonly string[] = ['push.apple.com', 'fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com'];
const P256DH = /^[A-Za-z0-9_-]{87}$/;
const AUTH_SECRET = /^[A-Za-z0-9_-]{22}$/;
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isPushHost = (host: string): boolean => PUSH_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));

function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000 || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && url.port === '' && url.username === '' && url.password === '' && isPushHost(url.hostname);
}

export function checkReminder(input: unknown): Check<ReminderInput> {
  if (!isRecord(input)) return refused('badReminder');
  const { deviceId, endpoint, p256dh, auth, remindAt, utcOffsetMinutes, lang } = input;
  if (!isId(deviceId) || !isPushEndpoint(endpoint) || !isOneOf(LANGS, lang)) return refused('badReminder');
  if (typeof p256dh !== 'string' || !P256DH.test(p256dh) || typeof auth !== 'string' || !AUTH_SECRET.test(auth)) return refused('badReminder');
  if (typeof remindAt !== 'string' || !CLOCK_TIME.test(remindAt) || !isWhole(utcOffsetMinutes, -840, 840)) return refused('badReminder');
  return passed({ deviceId, endpoint, p256dh, auth, remindAt, utcOffsetMinutes, lang });
}

const isPassed = <T>(check: Check<T>): check is { ok: true; value: T } => check.ok;

/** The `seed` event travels alone, in the batch `seed-<deviceId>`, so it can be stored only once per login. */
const isSeedRuleKept = (batchId: string, deviceId: string, events: readonly AppEvent[]): boolean => {
  const hasSeed = events.some((change) => change.type === 'seed');
  const isSeedBatch = batchId === `seed-${deviceId}`;
  return hasSeed === isSeedBatch && (!hasSeed || events.length === 1);
};

export function checkBatch(input: unknown, now: Date): Check<EventBatch> {
  if (!isRecord(input)) return refused('badBatch');
  const { batchId, deviceId, events } = input;
  if (!isId(batchId) || !isId(deviceId) || !Array.isArray(events)) return refused('badBatch');
  if (events.length < 1 || events.length > MAX_EVENTS) return refused('badBatch');

  const checks = events.map((change) => checkEvent(change, now));
  const valid = checks.filter(isPassed).map((check) => check.value);
  if (valid.length !== events.length) return refused('badEvent');
  if (!isSeedRuleKept(batchId, deviceId, valid)) return refused('badBatch');
  return passed({ batchId, deviceId, events: valid });
}
