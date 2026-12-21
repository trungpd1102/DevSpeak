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

/** The result of checking input from outside: the value, typed and cleaned, or why it was refused. */
export type Check<T> = { ok: true; value: T } | { ok: false; error: ErrorCode };

export const passed = <T>(value: T): Check<T> => ({ ok: true, value });
export const refused = <T>(error: ErrorCode): Check<T> => ({ ok: false, error });
