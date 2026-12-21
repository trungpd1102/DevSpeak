import { StyleSheet, View } from 'react-native';
import { useT, type Dict } from '../i18n';
import { SPACE } from '../lib/theme';
import { PASSWORD_RULES, passwordProblems } from '../shared/validate';
import { Planet } from './Planet';
import { Card, Icon, layout, Screen, T } from './ui';

/** The login, sign-up and reset screens share this frame: the planet, a title, one card with the form. */
export function AuthFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Screen hasHeader>
      <View style={styles.top}>
        <Planet size={96} />
        <T variant="title" center>{title}</T>
      </View>
      <Card>{children}</Card>
    </Screen>
  );
}

/** A sentence for a code from the form checks or the server; unknown codes get the general one. */
export function errorText(t: Dict, code: string | undefined | null): string | null {
  if (code === undefined || code === null) return null;
  const messages: Partial<Record<string, string>> = t.auth.errors;
  return messages[code] ?? t.auth.errors.other;
}

/**
 * The rules for a new password, each ticked as it is met while typing. The server
 * checks the same rules, from the same shared file.
 */
export function PasswordChecklist({ password, username }: { password: string; username: string }) {
  const t = useT();
  const problems = passwordProblems(password, username);
  return (
    <View style={styles.checklist} accessibilityLabel={t.auth.rulesTitle}>
      <T variant="small" tone="muted">{t.auth.rulesTitle}</T>
      {PASSWORD_RULES.map((rule) => {
        const isMet = !problems.includes(rule);
        const label = t.auth.rules[rule];
        return (
          <View key={rule} style={layout.row} accessible accessibilityLabel={isMet ? t.auth.ruleMet(label) : t.auth.ruleMissing(label)}>
            <Icon name={isMet ? 'check-circle' : 'circle'} size={16} tone={isMet ? 'good' : 'muted'} />
            <T variant="small" tone={isMet ? 'good' : 'text'}>{label}</T>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', gap: SPACE.sm },
  checklist: { gap: SPACE.xs },
});
