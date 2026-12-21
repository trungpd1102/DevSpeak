import { router } from 'expo-router';
import { useState } from 'react';
import { AuthFrame, errorText, PasswordChecklist } from '../components/auth';
import { Button, Field, Notice, T } from '../components/ui';
import { useT } from '../i18n';
import { signup, type ApiError } from '../lib/api';
import { hasErrors, signupErrors, type FieldErrors, type SignupForm } from '../lib/auth';
import { api, deviceName, useStore } from '../lib/store';

const EMPTY: SignupForm = { inviteCode: '', username: '', displayName: '', password: '', repeat: '' };

/** D07. After signing up, Settings opens so the learner can pick a goal. */
export default function SignupScreen() {
  const { settings, logIn } = useStore();
  const t = useT();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors<keyof SignupForm>>({});
  const [serverError, setServerError] = useState<ApiError | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const set = (field: keyof SignupForm) => (value: string) => setForm((current) => ({ ...current, [field]: value }));
  const secureLabels = { show: t.auth.showPassword, hide: t.auth.hidePassword };

  const submit = async () => {
    const found = signupErrors(form);
    setErrors(found);
    if (hasErrors(found) || isBusy) return;
    setIsBusy(true);
    setServerError(null);
    const username = form.username.trim();
    const result = await signup(api, {
      inviteCode: form.inviteCode.trim(),
      username,
      password: form.password,
      displayName: form.displayName.trim(),
      deviceName,
      lang: settings.lang,
    });
    if (!result.ok) {
      setIsBusy(false);
      setServerError(result.error);
      return;
    }
    await logIn(username, result.value);
    router.replace('/settings');
  };

  return (
    <AuthFrame title={t.auth.signup}>
      <T variant="small" tone="muted">{t.auth.signupHelp}</T>
      <Field label={t.auth.inviteCode} value={form.inviteCode} onChangeText={set('inviteCode')} hint={t.auth.codeHint} error={errorText(t, errors.inviteCode)} />
      <Field label={t.auth.username} value={form.username} onChangeText={set('username')} hint={t.auth.usernameHint} autoComplete="username" error={errorText(t, errors.username)} />
      <Field label={t.auth.displayName} value={form.displayName} onChangeText={set('displayName')} autoComplete="name" error={errorText(t, errors.displayName)} />
      <Field
        label={t.auth.password}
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
      <Button label={t.auth.signup} onPress={submit} disabled={isBusy} />
    </AuthFrame>
  );
}
