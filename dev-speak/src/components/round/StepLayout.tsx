import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_WIDTH, SPACE } from '../../lib/theme';

type StepLayoutProps = {
  children: ReactNode;
  /** Pinned to the bottom, within thumb reach. Shown edge to edge, so it brings its own padding. */
  footer: ReactNode;
};

export function StepLayout({ children, footer }: StepLayoutProps) {
  return (
    <View style={styles.fill}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>{children}</View>
      </ScrollView>
      {footer}
    </View>
  );
}

/** Padded footer content for steps without the sliding panel. */
export function Footer({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { paddingBottom: insets.bottom + SPACE.lg }]}>
      <View style={styles.column}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, padding: SPACE.lg, alignItems: 'center' },
  column: { width: '100%', maxWidth: MAX_WIDTH, gap: SPACE.lg },
  footer: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.sm, alignItems: 'center' },
});
