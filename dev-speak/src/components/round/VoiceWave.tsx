import { StyleSheet, View } from 'react-native';

export const WAVE_BARS = 28;
const MIN_HEIGHT = 4;
const MAX_HEIGHT = 44;

/** Real microphone levels, newest on the right. There is no wave for the model voice: speech gives no audio data. */
export function VoiceWave({ levels, color }: { levels: readonly number[]; color: string }) {
  const bars = Array.from({ length: WAVE_BARS }, (_, index) => levels[levels.length - WAVE_BARS + index] ?? 0);
  return (
    <View style={styles.wave} aria-hidden importantForAccessibility="no-hide-descendants">
      {bars.map((level, index) => (
        // A bar's slot is its identity: bars never move between slots.
        <View key={index} style={[styles.bar, { height: MIN_HEIGHT + level * (MAX_HEIGHT - MIN_HEIGHT), backgroundColor: color }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wave: { height: MAX_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  bar: { width: 5, borderRadius: 3 },
});
