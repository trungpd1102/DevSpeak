import { StyleSheet, View } from 'react-native';
import type { Dict } from '../i18n';
import { SPACE } from '../lib/theme';
import { Planet } from './Planet';
import { Card, Screen, T } from './ui';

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

const styles = StyleSheet.create({
  top: { alignItems: 'center', gap: SPACE.sm },
});
