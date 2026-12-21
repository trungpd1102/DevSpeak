import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { LEARNING_GOALS, type LearningGoal } from '../shared/types';
import { checkName } from '../shared/validate';
import { useT, type Dict } from '../i18n';
import type { ApiError } from '../lib/api';
import { hasErrors, passwordErrors, type FieldErrors, type PasswordForm } from '../lib/auth';
import { useStore, type SyncStatus } from '../lib/store';
import { errorText, PasswordChecklist } from './auth';
import { Button, Card, Choices, Field, layout, Notice, Segments, T } from './ui';

/** The profile, sync and account parts of D05, shown once logged in. */

const NEW_PER_DAY_OPTIONS = ['4', '8', '12', '16'].map((value) => ({ value, label: value }));

const formatWhen = (t: Dict, iso: string): string =>
  new Date(iso).toLocaleString(t.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function syncLine(t: Dict, status: SyncStatus, error: ApiError | null, lastSyncAt: string | null): string {
  if (status === 'syncing') return t.settings.syncing;
  if (status === 'failed') return errorText(t, error) ?? t.auth.errors.other;
  return lastSyncAt === null ? t.settings.neverSynced : t.settings.lastSync(formatWhen(t, lastSyncAt));
}

export function ProfileCard() {
  const { profile, updateProfile } = useStore();
  const t = useT();
  // What is being typed, and the profile name it started from: a name synced from another device replaces it.
  const [draft, setDraft] = useState({ base: profile?.displayName ?? '', text: profile?.displayName ?? '' });
  const goalOptions = LEARNING_GOALS.map((goal) => ({ value: goal, label: t.settings.goals[goal] }));
  if (profile === null) return null;
  const displayName = draft.base === profile.displayName ? draft.text : profile.displayName;
  const isNameValid = checkName(displayName).ok;

  const changeName = (value: string) => {
    setDraft({ base: profile.displayName, text: value });
    if (checkName(value).ok) updateProfile({ displayName: value.trim() });
  };

  return (
    <Card>
      <T variant="label">{t.settings.profile}</T>
      <Field label={t.auth.displayName} value={displayName} onChangeText={changeName} error={isNameValid ? null : t.auth.errors.badName} />
      <T variant="small" tone="muted">{t.settings.goal}</T>
      <Choices<LearningGoal> label={t.settings.goal} options={goalOptions} value={profile.goal} onChange={(goal) => updateProfile({ goal })} />
      <T variant="small" tone="muted">{t.settings.newPerDay}</T>
      <Segments<string>
        label={t.settings.newPerDay}
        options={NEW_PER_DAY_OPTIONS}
        value={String(profile.newPerDay)}
        onChange={(value) => updateProfile({ newPerDay: Number(value) })}
      />
    </Card>
  );
}

export function SyncCard() {
  const { sync, outbox, syncStatus, syncError, syncNow } = useStore();
  const t = useT();
  return (
    <Card>
      <T variant="label">{t.settings.sync}</T>
      <T variant="small" tone={syncStatus === 'failed' ? 'bad' : 'muted'} accessibilityLiveRegion="polite">
        {syncLine(t, syncStatus, syncError, sync.lastSyncAt)}
      </T>
      {outbox.length > 0 ? <T variant="small" tone="muted">{t.settings.unsent(outbox.length)}</T> : null}
      {sync.isSessionEnded ? <Notice>{t.auth.sessionEnded}</Notice> : null}
      {sync.isSessionEnded ? (
        <Button label={t.auth.login} icon="log-in" onPress={() => router.push('/login')} />
      ) : (
        <Button label={t.settings.syncNow} icon="refresh-cw" kind="outline" onPress={syncNow} disabled={syncStatus === 'syncing'} />
      )}
    </Card>
  );
}

const EMPTY_PASSWORD: PasswordForm = { currentPassword: '', password: '', repeat: '' };

function PasswordChange({ username, onClose }: { username: string; onClose: () => void }) {
  const { changePassword } = useStore();
  const t = useT();
  const [form, setForm] = useState(EMPTY_PASSWORD);
  const [errors, setErrors] = useState<FieldErrors<keyof PasswordForm>>({});
  const [serverError, setServerError] = useState<ApiError | null>(null);
  const [isDone, setIsDone] = useState(false);
  const set = (field: keyof PasswordForm) => (value: string) => setForm((current) => ({ ...current, [field]: value }));
  const secureLabels = { show: t.auth.showPassword, hide: t.auth.hidePassword };

  const submit = async () => {
    const found = passwordErrors(form, username);
    setErrors(found);
    if (hasErrors(found)) return;
    const result = await changePassword(form);
    if (!result.ok) {
      setServerError(result.error);
      return;
    }
    setServerError(null);
    setIsDone(true);
  };

  if (isDone) return <T variant="small" tone="good" accessibilityLiveRegion="polite">{t.settings.passwordChanged}</T>;
  return (
    <View style={layout.stack}>
      <Field label={t.auth.currentPassword} value={form.currentPassword} onChangeText={set('currentPassword')} secure secureLabels={secureLabels} autoComplete="current-password" error={errorText(t, errors.currentPassword)} />
      <Field label={t.auth.newPassword} value={form.password} onChangeText={set('password')} hint={t.auth.passwordHint} secure secureLabels={secureLabels} autoComplete="new-password" error={errorText(t, errors.password)} />
      <PasswordChecklist password={form.password} username={username} />
      <Field label={t.auth.repeatPassword} value={form.repeat} onChangeText={set('repeat')} secure secureLabels={secureLabels} autoComplete="new-password" onSubmit={submit} error={errorText(t, errors.repeat)} />
      {serverError ? <Notice>{errorText(t, serverError) ?? ''}</Notice> : null}
      <View style={layout.wrapRow}>
        <Button label={t.settings.changePassword} onPress={submit} />
        <Button label={t.settings.cancel} kind="quiet" onPress={onClose} />
      </View>
    </View>
  );
}

function AccountDeletion({ onClose }: { onClose: () => void }) {
  const { deleteAccount } = useStore();
  const t = useT();
  const [password, setPassword] = useState('');
  const [serverError, setServerError] = useState<ApiError | null>(null);

  const submit = async () => {
    const result = await deleteAccount(password);
    if (!result.ok) {
      setServerError(result.error);
      return;
    }
    router.replace('/login');
  };

  return (
    <View style={layout.stack}>
      <T variant="small">{t.settings.deleteWarning}</T>
      <Field label={t.auth.password} value={password} onChangeText={setPassword} secure secureLabels={{ show: t.auth.showPassword, hide: t.auth.hidePassword }} autoComplete="current-password" />
      {serverError ? <Notice>{errorText(t, serverError) ?? ''}</Notice> : null}
      <View style={layout.wrapRow}>
        <Button label={t.settings.deleteConfirm} kind="bad" onPress={submit} disabled={password === ''} />
        <Button label={t.settings.cancel} kind="quiet" onPress={onClose} />
      </View>
    </View>
  );
}

type Panel = 'none' | 'password' | 'delete' | 'logout' | 'logoutAll';

export function AccountCard() {
  const { account, logOut, logOutEverywhere } = useStore();
  const t = useT();
  const [panel, setPanel] = useState<Panel>('none');
  const [unsent, setUnsent] = useState(0);
  if (account === null) return null;

  const leave = async (everywhere: boolean, force: boolean) => {
    const result = await (everywhere ? logOutEverywhere(force) : logOut(force));
    if (result.unsent > 0) {
      setUnsent(result.unsent);
      setPanel(everywhere ? 'logoutAll' : 'logout');
      return;
    }
    router.replace('/login');
  };

  return (
    <Card>
      <T variant="label">{t.settings.account}</T>
      <T variant="small" tone="muted">{t.settings.loggedInAs(account.username)}</T>
      {panel === 'password' ? <PasswordChange username={account.username} onClose={() => setPanel('none')} /> : null}
      {panel === 'delete' ? <AccountDeletion onClose={() => setPanel('none')} /> : null}
      {panel === 'logout' || panel === 'logoutAll' ? (
        <View style={layout.stack}>
          <Notice>{t.settings.logOutUnsent(unsent)}</Notice>
          <View style={layout.wrapRow}>
            <Button label={t.settings.logOutAnyway} kind="bad" onPress={() => leave(panel === 'logoutAll', true)} />
            <Button label={t.settings.cancel} kind="quiet" onPress={() => setPanel('none')} />
          </View>
        </View>
      ) : null}
      {panel === 'none' ? (
        <View style={layout.wrapRow}>
          <Button label={t.settings.changePassword} icon="key" kind="outline" onPress={() => setPanel('password')} />
          <Button label={t.settings.logOut} icon="log-out" kind="outline" onPress={() => leave(false, false)} />
          <Button label={t.settings.logOutEverywhere} kind="outline" onPress={() => leave(true, false)} />
          <Button label={t.settings.deleteAccount} kind="quiet" onPress={() => setPanel('delete')} />
        </View>
      ) : null}
    </Card>
  );
}

export function LoginCard() {
  const t = useT();
  return (
    <Card>
      <T variant="label">{t.settings.account}</T>
      <T variant="small" tone="muted">{t.settings.logInHint}</T>
      <Button label={t.auth.login} icon="log-in" onPress={() => router.push('/login')} />
    </Card>
  );
}
