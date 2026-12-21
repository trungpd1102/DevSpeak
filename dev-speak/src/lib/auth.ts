import type { ErrorCode } from '../shared/errorCodes.ts';
import type { Lang, Profile } from '../shared/types.ts';
import { checkCode, checkName, checkPassword, checkUsername } from '../shared/validate.ts';
import type { Account } from './saved.ts';
import type { DeviceSettings } from './settings.ts';

/**
 * The pure part of logging in: what the forms check before anything is sent,
 * and how a login changes this device's state. No fetch, no storage here.
 */

/** Shown in the session list; the server needs 1 to 40 characters. */
const DEVICE_NAMES: Record<string, string> = { web: 'Web browser', android: 'Android phone', ios: 'iPhone' };

export const deviceNameOf = (platform: string): string => DEVICE_NAMES[platform] ?? 'Device';

/** Checked only on this device: the two passwords differ, or a field is empty. */
export type FormError = 'mismatch' | 'required';

/** A form's errors by field; a missing key means the field is fine. */
export type FieldErrors<F extends string> = Partial<Record<F, ErrorCode | FormError>>;

const errorOf = <T>(check: { ok: true; value: T } | { ok: false; error: ErrorCode }): ErrorCode | undefined =>
  check.ok ? undefined : check.error;

const withoutClean = <F extends string>(errors: Record<F, ErrorCode | FormError | undefined>): FieldErrors<F> =>
  Object.fromEntries(Object.entries(errors).filter(([, error]) => error !== undefined)) as FieldErrors<F>; // entries of a Record keep its keys

export type LoginForm = { username: string; password: string };
export type SignupForm = { inviteCode: string; username: string; displayName: string; password: string; repeat: string };
export type ResetForm = { username: string; code: string; password: string; repeat: string };
export type PasswordForm = { currentPassword: string; password: string; repeat: string };

const repeatError = (password: string, repeat: string): 'mismatch' | undefined => (password === repeat ? undefined : 'mismatch');

/** A login only needs both fields filled; the server says whether they match. Old passwords from before the stricter rules still log in. */
export const loginErrors = (form: LoginForm): FieldErrors<keyof LoginForm> =>
  withoutClean({
    username: errorOf(checkUsername(form.username.trim())),
    password: form.password === '' ? 'required' : undefined,
  });

export const signupErrors = (form: SignupForm): FieldErrors<keyof SignupForm> =>
  withoutClean({
    inviteCode: errorOf(checkCode(form.inviteCode.trim())),
    username: errorOf(checkUsername(form.username.trim())),
    displayName: errorOf(checkName(form.displayName)),
    password: errorOf(checkPassword(form.password, form.username)),
    repeat: repeatError(form.password, form.repeat),
  });

export const resetErrors = (form: ResetForm): FieldErrors<keyof ResetForm> =>
  withoutClean({
    username: errorOf(checkUsername(form.username.trim())),
    code: errorOf(checkCode(form.code.trim())),
    password: errorOf(checkPassword(form.password, form.username)),
    repeat: repeatError(form.password, form.repeat),
  });

/** `username`: the account's, so the new password can't contain it. */
export const passwordErrors = (form: PasswordForm, username: string): FieldErrors<keyof PasswordForm> =>
  withoutClean({
    currentPassword: form.currentPassword === '' ? 'required' : undefined,
    password: errorOf(checkPassword(form.password, username)),
    repeat: repeatError(form.password, form.repeat),
  });

export const hasErrors = (errors: FieldErrors<string>): boolean => Object.keys(errors).length > 0;

/** Who this device belongs to from now on. The id is new at each login, so an old device's batches never clash. */
export const accountOf = (username: string, deviceId: string): Account => ({ username, deviceId });

/** The profile's language and round size are what the screens read; they come to `settings` at login and at each sync. */
export const settingsFromProfile = (settings: DeviceSettings, profile: Profile): DeviceSettings => ({
  ...settings,
  lang: profile.lang,
  roundSize: profile.roundSize,
});

/** The other way: a change in Settings goes to the profile, stamped now, so other devices follow. */
export const profileWithSettings = (profile: Profile, changes: { lang?: Lang; roundSize?: Profile['roundSize'] }, at: string): Profile => ({
  ...profile,
  ...(changes.lang === undefined ? {} : { lang: changes.lang }),
  ...(changes.roundSize === undefined ? {} : { roundSize: changes.roundSize }),
  updatedAt: at,
});
