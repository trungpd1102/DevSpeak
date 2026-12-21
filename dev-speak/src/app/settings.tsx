import { useMemo, useState } from 'react';
import { AccountCard, LoginCard, ProfileCard, SyncCard } from '../components/AccountSettings';
import { ThemePicker } from '../components/ThemePicker';
import { Button, Card, Field, Notice, Screen, Segments, T } from '../components/ui';
import { LANGS, useT, type Lang } from '../i18n';
import { DICTS } from '../i18n/lang';
import { dateKey } from '../lib/dates';
import { exportData } from '../lib/exportData';
import { APPEARANCES, type Appearance } from '../lib/palette';
import { ROUND_SIZES, type RoundSize } from '../lib/round';
import { isReminderTime } from '../lib/settings';
import { useStore } from '../lib/store';

/** Each language is named in itself, so it can be found from either side. */
const LANG_OPTIONS = LANGS.map((lang) => ({ value: lang, label: DICTS[lang].langName }));
const SIZE_OPTIONS = ROUND_SIZES.map((size) => ({ value: String(size), label: String(size) }));

type ExportStatus = 'idle' | 'done' | 'failed';

/** D05. The profile, sync and account cards appear once logged in; the rest is this device's. */
export default function SettingsScreen() {
  const { srs, days, paused, myCards, recordings, settings, account, updateSettings } = useStore();
  const t = useT();
  const [reminder, setReminder] = useState(settings.reminderAt ?? '');
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const isReminderValid = reminder === '' || isReminderTime(reminder);
  const appearanceOptions = useMemo(
    () => APPEARANCES.map((appearance) => ({ value: appearance, label: t.settings.appearances[appearance] })),
    [t],
  );

  const changeReminder = (value: string) => {
    const trimmed = value.trim();
    setReminder(trimmed);
    if (trimmed === '') updateSettings({ reminderAt: null });
    if (isReminderTime(trimmed)) updateSettings({ reminderAt: trimmed });
  };

  const changeSize = (value: string) => {
    const size = ROUND_SIZES.find((option) => String(option) === value);
    if (size) updateSettings({ roundSize: size });
  };

  const saveExport = async () => {
    const data = { app: 'DevSpeak', exportedAt: new Date().toISOString(), srs, days, paused, cards: myCards, recordings, settings };
    const status = await exportData(`devspeak-${dateKey()}.json`, JSON.stringify(data, null, 2)).then(
      (): ExportStatus => 'done',
      (): ExportStatus => 'failed',
    );
    setExportStatus(status);
  };

  return (
    <Screen hasHeader>
      {account === null ? <LoginCard /> : <SyncCard />}
      {account === null ? null : <ProfileCard />}
      <Card>
        <T variant="label">{t.common.language}</T>
        <Segments<Lang> label={t.common.language} options={LANG_OPTIONS} value={settings.lang} onChange={(lang) => updateSettings({ lang })} />
        <T variant="label">{t.settings.roundSize}</T>
        <Segments<string> label={t.settings.roundSize} options={SIZE_OPTIONS} value={String(settings.roundSize satisfies RoundSize)} onChange={changeSize} />
      </Card>
      <Card>
        <T variant="label">{t.settings.look}</T>
        <T variant="small" tone="muted">{t.settings.appearance}</T>
        <Segments<Appearance>
          label={t.settings.appearance}
          options={appearanceOptions}
          value={settings.appearance}
          onChange={(appearance) => updateSettings({ appearance })}
        />
        <T variant="small" tone="muted">{t.settings.theme}</T>
        <ThemePicker value={settings.theme} onChange={(theme) => updateSettings({ theme })} />
      </Card>
      <Card>
        <Field
          label={t.settings.reminder}
          value={reminder}
          onChangeText={changeReminder}
          hint={t.settings.reminderHint}
          error={isReminderValid ? null : t.settings.reminderError}
        />
      </Card>
      <Card>
        <T variant="label">{t.settings.data}</T>
        <T variant="small" tone="muted">{t.settings.exportHint}</T>
        <Button label={t.settings.export} icon="download" kind="outline" onPress={saveExport} />
        {exportStatus === 'done' ? <T variant="small" tone="good" accessibilityLiveRegion="polite">{t.settings.exported}</T> : null}
        {exportStatus === 'failed' ? <Notice>{t.settings.exportError}</Notice> : null}
      </Card>
      {account === null ? null : <AccountCard />}
    </Screen>
  );
}
