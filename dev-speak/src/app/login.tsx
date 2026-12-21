import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AuthFrame, errorText } from '../components/auth';
import { Button, Field, layout, Notice, Segments, T } from '../components/ui';
import { LANGS, useT, type Lang } from '../i18n';
import { DICTS } from '../i18n/lang';
import { login, type ApiError } from '../lib/api';
import { hasErrors, loginErrors, type FieldErrors } from '../lib/auth';
import { api, deviceName, useStore } from '../lib/store';

const LANG_OPTIONS = LANGS.map((lang) => ({ value: lang, label: DICTS[lang].langName }));

/** D06. The username is filled in when the server ended the session. */
export default function LoginScreen() {
  const { account, sync, srs, settings, updateSettings, logIn } = useStore();
  const t = useT();
  const [username, setUsername] = useState(sync.isSessionEnded ? (account?.username ?? '') : '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<'username' | 'password'>>({});
  const [serverError, setServerError] = useState<ApiError | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const hasLocalProgress = account === null && Object.keys(srs).length > 0;

  const submit = async () => {
    const found = loginErrors({ username, password });
    setErrors(found);
    if (hasErrors(found) || isBusy) return;
    setIsBusy(true);
    setServerError(null);
    const result = await login(api, { username: username.trim(), password, deviceName });
    if (!result.ok) {
      setIsBusy(false);
      setServerError(result.error);
      return;
    }
    await logIn(username.trim(), result.value);
    router.replace('/');
  };

  return (
    <AuthFrame title={t.auth.login}>
      <Segments<Lang> label={t.common.language} options={LANG_OPTIONS} value={settings.lang} onChange={(lang) => updateSettings({ lang })} />
      {sync.isSessionEnded ? <T variant="small" tone="muted">{t.auth.sessionEnded}</T> : null}
      {hasLocalProgress ? <T variant="small" tone="muted">{t.auth.seedNote}</T> : null}
      <Field label={t.auth.username} value={username} onChangeText={setUsername} autoComplete="username" error={errorText(t, errors.username)} />
      <Field
        label={t.auth.password}
        value={password}
        onChangeText={setPassword}
        secure
        secureLabels={{ show: t.auth.showPassword, hide: t.auth.hidePassword }}
        autoComplete="current-password"
        onSubmit={submit}
        error={errorText(t, errors.password)}
      />
      {serverError ? <Notice>{errorText(t, serverError) ?? ''}</Notice> : null}
      <Button label={t.auth.login} onPress={submit} disabled={isBusy} />
      <View style={layout.wrapRow}>
        <Button label={t.auth.forgot} kind="quiet" onPress={() => router.push('/reset')} />
        <Button label={t.auth.haveInvite} kind="quiet" onPress={() => router.push('/signup')} />
      </View>
    </AuthFrame>
  );
}
