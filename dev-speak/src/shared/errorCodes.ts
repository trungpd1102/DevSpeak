/**
 * Error codes the server sends and the app turns into text with `t()`.
 * Codes, not sentences: the app shows them in the learner's language.
 */
export type ErrorCode =
  // A field failed its rule in validate.ts.
  | 'badUsername'
  | 'badPassword'
  | 'badName'
  | 'badProfile'
  | 'badCard'
  | 'badEvent'
  | 'badBatch'
  | 'badReminder'
  | 'badRequest'
  // Accounts and sessions.
  | 'badLogin'
  | 'locked'
  | 'badInvite'
  | 'badCode'
  | 'usernameTaken'
  | 'badSession'
  // Everything else.
  | 'tooManyCards'
  | 'tooLarge'
  | 'notFound'
  | 'busy';

/** Every code, for telling a server answer from a damaged one. */
export const ERROR_CODES: readonly ErrorCode[] = [
  'badUsername', 'badPassword', 'badName', 'badProfile', 'badCard', 'badEvent', 'badBatch', 'badReminder', 'badRequest',
  'badLogin', 'locked', 'badInvite', 'badCode', 'usernameTaken', 'badSession',
  'tooManyCards', 'tooLarge', 'notFound', 'busy',
];

export const isErrorCode = (value: unknown): value is ErrorCode => ERROR_CODES.some((code) => code === value);

/** The result of checking input from outside: the value, typed and cleaned, or why it was refused. */
export type Check<T> = { ok: true; value: T } | { ok: false; error: ErrorCode };

export const passed = <T>(value: T): Check<T> => ({ ok: true, value });
export const refused = <T>(error: ErrorCode): Check<T> => ({ ok: false, error });
