import { StyleSheet, View } from 'react-native';
import { useT } from '../i18n';
import { THEME_IDS, THEMES } from '../lib/palette';
import { BORDER, EDGE, RADIUS, SPACE, useMode, type ThemeId } from '../lib/theme';
import { Clay, Icon, T } from './ui';

type ThemeTileProps = { theme: ThemeId; isSelected: boolean; onSelect: (theme: ThemeId) => void };

/** A tile painted in its own theme, in the current light or dark mode, so the choice shows what it gives. */
function ThemeTile({ theme, isSelected, onSelect }: ThemeTileProps) {
  const t = useT();
  const own = THEMES[theme][useMode()];
  return (
    <Clay
      face={own.bg}
      edge={isSelected ? own.primaryEdge : own.edge}
      border={isSelected ? own.primary : own.line}
      edgeHeight={EDGE.button}
      radius={RADIUS.button}
      onPress={() => onSelect(theme)}
      accessibilityRole="radio"
      accessibilityState={{ checked: isSelected }}
      accessibilityLabel={t.settings.themes[theme]}
      style={styles.tile}
      faceStyle={styles.face}
    >
      <View style={[styles.swatch, { backgroundColor: own.primary, borderColor: own.tint }]} />
      <T variant="label" style={[styles.name, { color: own.text }]}>{t.settings.themes[theme]}</T>
      {isSelected ? <Icon name="check" size={18} color={own.primaryText} /> : <View style={styles.checkSpace} />}
    </Clay>
  );
}

type ThemePickerProps = { value: ThemeId; onChange: (theme: ThemeId) => void };

export function ThemePicker({ value, onChange }: ThemePickerProps) {
  const t = useT();
  return (
    <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={t.settings.theme}>
      {THEME_IDS.map((theme) => (
        <ThemeTile key={theme} theme={theme} isSelected={theme === value} onSelect={onChange} />
      ))}
    </View>
  );
}

const SWATCH = 28;

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  tile: { flexBasis: '47%', flexGrow: 1 },
  face: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, paddingVertical: SPACE.md, paddingHorizontal: SPACE.md },
  swatch: { width: SWATCH, height: SWATCH, borderRadius: SWATCH / 2, borderWidth: BORDER },
  name: { flex: 1 },
  checkSpace: { width: 18 },
});
