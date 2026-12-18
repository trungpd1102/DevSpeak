/**
 * Error codes the server sends and the app turns into text with `t()`.
 * Codes, not sentences: the app shows them in the learner's language.
 */
export type ErrorCode = 'badUsername' | 'badPassword' | 'badProfile' | 'badCard' | 'badEvent' | 'badBatch';

/** The result of checking input from outside: the value, typed and cleaned, or why it was refused. */
export type Check<T> = { ok: true; value: T } | { ok: false; error: ErrorCode };

export const passed = <T>(value: T): Check<T> => ({ ok: true, value });
export const refused = <T>(error: ErrorCode): Check<T> => ({ ok: false, error });
