import { router } from 'expo-router';
import { useState } from 'react';
import { AuthFrame, errorText, PasswordChecklist } from '../components/auth';
import { Button, Field, Notice, T } from '../components/ui';
import { useT } from '../i18n';
import { reset, type ApiError } from '../lib/api';
import { hasErrors, resetErrors, type FieldErrors, type ResetForm } from '../lib/auth';
import { api, deviceName, useStore } from '../lib/store';

const EMPTY: ResetForm = { username: '', code: '', password: '', repeat: '' };

/** D08. A reset code from the owner sets a new password and logs this device in. */
export default function ResetScreen() {
  const { account, logIn } = useStore();
  const t = useT();
  const [form, setForm] = useState({ ...EMPTY, username: account?.username ?? '' });
  const [errors, setErrors] = useState<FieldErrors<keyof ResetForm>>({});
  const [serverError, setServerError] = useState<ApiError | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const set = (field: keyof ResetForm) => (value: string) => setForm((current) => ({ ...current, [field]: value }));
  const secureLabels = { show: t.auth.showPassword, hide: t.auth.hidePassword };

  const submit = async () => {
    const found = resetErrors(form);
    setErrors(found);
    if (hasErrors(found) || isBusy) return;
    setIsBusy(true);
    setServerError(null);
    const username = form.username.trim();
    const result = await reset(api, { username, code: form.code.trim(), newPassword: form.password, deviceName });
    if (!result.ok) {
      setIsBusy(false);
      setServerError(result.error);
      return;
    }
    await logIn(username, result.value);
    router.replace('/');
  };

  return (
    <AuthFrame title={t.auth.reset}>
      <T variant="small" tone="muted">{t.auth.resetHelp}</T>
      <Field label={t.auth.username} value={form.username} onChangeText={set('username')} autoComplete="username" error={errorText(t, errors.username)} />
      <Field label={t.auth.code} value={form.code} onChangeText={set('code')} hint={t.auth.codeHint} error={errorText(t, errors.code)} />
      <Field
        label={t.auth.newPassword}
        value={form.password}
        onChangeText={set('password')}
        hint={t.auth.passwordHint}
        secure
        secureLabels={secureLabels}
        autoComplete="new-password"
        error={errorText(t, errors.password)}
      />
      <PasswordChecklist password={form.password} username={form.username} />
      <Field
        label={t.auth.repeatPassword}
        value={form.repeat}
        onChangeText={set('repeat')}
        secure
        secureLabels={secureLabels}
        autoComplete="new-password"
        onSubmit={submit}
        error={errorText(t, errors.repeat)}
      />
      {serverError ? <Notice>{errorText(t, serverError) ?? ''}</Notice> : null}
      <Button label={t.auth.reset} onPress={submit} disabled={isBusy} />
    </AuthFrame>
  );
}
