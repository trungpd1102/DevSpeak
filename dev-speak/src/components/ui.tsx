import Feather from '@expo/vector-icons/Feather';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type AccessibilityRole, type StyleProp, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BORDER, EDGE, FONT, MAX_WIDTH, MOTION_MS, RADIUS, SPACE, useColors, useReducedMotion, type ColorName,
} from '../lib/theme';

export type IconName = ComponentProps<typeof Feather>['name'];

/** The web has no native animation driver. */
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

type TextVariant = 'title' | 'heading' | 'sentence' | 'body' | 'small' | 'tiny' | 'label' | 'number';

type TProps = TextProps & { variant?: TextVariant; tone?: ColorName; center?: boolean };

export function T({ variant = 'body', tone = 'text', center = false, style, ...rest }: TProps) {
  const colors = useColors();
  return (
    <Text
      {...rest}
      accessibilityRole={variant === 'title' ? 'header' : rest.accessibilityRole}
      style={[textStyles[variant], { color: colors[tone] }, center ? styles.center : null, style]}
    />
  );
}

export function Icon({ name, size = 20, tone = 'text', color }: { name: IconName; size?: number; tone?: ColorName; color?: string }) {
  const colors = useColors();
  return <Feather name={name} size={size} color={color ?? colors[tone]} aria-hidden importantForAccessibility="no" />;
}

/** `hasHeader`: the navigation header already clears the status bar. */
export function Screen({ children, hasHeader = false }: { children: ReactNode; hasHeader?: boolean }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={[styles.screen, { paddingTop: hasHeader ? SPACE.sm : insets.top + SPACE.xl }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.column}>{children}</View>
    </ScrollView>
  );
}

type CardTone = 'card' | 'tint' | 'good' | 'bad';

const CARD_COLORS: Record<CardTone, { bg: ColorName; border: ColorName; edge: ColorName }> = {
  card: { bg: 'card', border: 'line', edge: 'edge' },
  tint: { bg: 'tint', border: 'line', edge: 'edge' },
  good: { bg: 'goodBg', border: 'good', edge: 'goodEdge' },
  bad: { bg: 'badBg', border: 'bad', edge: 'badEdge' },
};

export function Card({ children, tone = 'card' }: { children: ReactNode; tone?: CardTone }) {
  const colors = useColors();
  const { bg, border, edge } = CARD_COLORS[tone];
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors[bg], borderColor: colors[border], boxShadow: `0px ${EDGE.card}px 0px ${colors[edge]}` },
      ]}
    >
      {children}
    </View>
  );
}

type ClayProps = {
  face: string;
  edge: string;
  border: string;
  edgeHeight: number;
  radius: number;
  onPress: () => void;
  children: ReactNode;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: { disabled?: boolean; selected?: boolean; checked?: boolean };
  style?: StyleProp<ViewStyle>;
  faceStyle?: StyleProp<ViewStyle>;
};

/** A pressable with a hard bottom edge. The face sinks over the edge, so nothing around it moves. */
export function Clay({
  face, edge, border, edgeHeight, radius, onPress, children, disabled = false,
  accessibilityLabel, accessibilityRole = 'button', accessibilityState, style, faceStyle,
}: ClayProps) {
  const [press] = useState(() => new Animated.Value(0));
  const isReduced = useReducedMotion();

  const animateTo = (toValue: number) => {
    Animated.timing(press, {
      toValue,
      duration: isReduced ? 0 : MOTION_MS.press,
      easing: Easing.out(Easing.quad),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  };

  const sink = press.interpolate({ inputRange: [0, 1], outputRange: [0, edgeHeight - 1] });

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => animateTo(1)}
      onPressOut={() => animateTo(0)}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, ...accessibilityState }}
      // React Native Web drops `checked` from accessibilityState; this reaches both platforms.
      aria-checked={accessibilityState?.checked}
      style={[{ borderRadius: radius, backgroundColor: edge, paddingBottom: edgeHeight }, disabled ? styles.disabled : null, style]}
    >
      <Animated.View
        style={[
          { borderRadius: radius, borderWidth: BORDER, borderColor: border, backgroundColor: face, transform: [{ translateY: sink }] },
          faceStyle,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

type ButtonKind = 'primary' | 'outline' | 'accent' | 'good' | 'bad' | 'quiet';

const BUTTON_COLORS: Record<Exclude<ButtonKind, 'quiet'>, { face: ColorName; fg: ColorName; edge: ColorName; border: ColorName }> = {
  primary: { face: 'primary', fg: 'onPrimary', edge: 'primaryEdge', border: 'primary' },
  outline: { face: 'card', fg: 'text', edge: 'edge', border: 'control' },
  accent: { face: 'accent', fg: 'onAccent', edge: 'accentEdge', border: 'accent' },
  good: { face: 'good', fg: 'onGood', edge: 'goodEdge', border: 'good' },
  bad: { face: 'bad', fg: 'onBad', edge: 'badEdge', border: 'bad' },
};

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  detail?: string;
  grow?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
};

type ButtonContentProps = { label: string; detail?: string; icon?: IconName; color: string; isShared: boolean };

/** Buttons that share a row keep each line whole: Android would otherwise break "Again" into "Agai" and "n". */
function ButtonContent({ label, detail, icon, color, isShared }: ButtonContentProps) {
  const lines = isShared ? 1 : undefined;
  return (
    <>
      {icon ? <Feather name={icon} size={18} color={color} aria-hidden /> : null}
      <View style={styles.buttonText}>
        <Text style={[styles.buttonLabel, { color }]} numberOfLines={lines} adjustsFontSizeToFit={isShared} minimumFontScale={0.8}>
          {label}
        </Text>
        {detail ? (
          <Text style={[styles.buttonDetail, { color }]} numberOfLines={lines} adjustsFontSizeToFit={isShared} minimumFontScale={0.8}>
            {detail}
          </Text>
        ) : null}
      </View>
    </>
  );
}

function QuietButton({ label, onPress, icon, detail, grow = false, disabled = false, accessibilityLabel }: ButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.buttonFace, styles.quiet, grow ? styles.grow : null, pressed ? styles.pressed : null, disabled ? styles.disabled : null]}
    >
      <ButtonContent label={label} detail={detail} icon={icon} color={colors.primaryText} isShared={grow} />
    </Pressable>
  );
}

export function Button(props: ButtonProps) {
  const colors = useColors();
  const { label, onPress, kind = 'primary', icon, detail, grow = false, disabled = false, accessibilityLabel } = props;
  if (kind === 'quiet') return <QuietButton {...props} />;

  const { face, fg, edge, border } = BUTTON_COLORS[kind];
  return (
    <Clay
      face={colors[face]}
      edge={colors[edge]}
      border={colors[border]}
      edgeHeight={EDGE.button}
      radius={RADIUS.button}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      style={grow ? styles.grow : null}
      faceStyle={[styles.buttonFace, grow ? styles.buttonShared : null]}
    >
      <ButtonContent label={label} detail={detail} icon={icon} color={colors[fg]} isShared={grow} />
    </Clay>
  );
}

type RoundButtonProps = {
  size: number;
  icon: IconName;
  label: string;
  onPress: () => void;
  face: string;
  fg: string;
  edge: string;
  iconSize?: number;
};

export function RoundButton({ size, icon, label, onPress, face, fg, edge, iconSize = size * 0.4 }: RoundButtonProps) {
  return (
    <Clay
      face={face}
      edge={edge}
      border={face}
      edgeHeight={EDGE.round}
      radius={size / 2}
      onPress={onPress}
      accessibilityLabel={label}
      faceStyle={[styles.round, { width: size, height: size }]}
    >
      <Feather name={icon} size={iconSize} color={fg} aria-hidden />
    </Clay>
  );
}

type SegmentsProps<V extends string> = {
  label: string;
  options: readonly { value: V; label: string }[];
  value: V;
  onChange: (value: V) => void;
};

export function Segments<V extends string>({ label, options, value, onChange }: SegmentsProps<V>) {
  const colors = useColors();
  return (
    <View
      style={[styles.segments, { backgroundColor: colors.tint, borderColor: colors.line }]}
      accessibilityRole="tablist"
      accessibilityLabel={label}
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            aria-selected={isSelected}
            style={({ pressed }) => [
              styles.segment,
              isSelected ? { backgroundColor: colors.card, borderColor: colors.control } : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={[styles.segmentLabel, { color: isSelected ? colors.primaryText : colors.muted }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type ChoicesProps<V extends string> = {
  label: string;
  options: readonly { value: V; label: string }[];
  value: V;
  onChange: (value: V) => void;
};

/** Like Segments, but one option a line, for labels too long to share a row. */
export function Choices<V extends string>({ label, options, value, onChange }: ChoicesProps<V>) {
  const colors = useColors();
  return (
    <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const isChecked = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: isChecked }}
            aria-checked={isChecked}
            style={({ pressed }) => [
              styles.choice,
              { backgroundColor: isChecked ? colors.tint : colors.card, borderColor: isChecked ? colors.primary : colors.line },
              pressed ? styles.pressed : null,
            ]}
          >
            <Icon name={isChecked ? 'check-circle' : 'circle'} size={20} tone={isChecked ? 'primaryText' : 'muted'} />
            <Text style={[styles.choiceLabel, { color: isChecked ? colors.primaryText : colors.text }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProgressBar({ value, label, color }: { value: number; label: string; color?: string }) {
  const colors = useColors();
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={[styles.track, { backgroundColor: colors.tint, borderColor: colors.control }]}
    >
      <View style={[styles.fill, { width: `${percent}%`, backgroundColor: color ?? colors.primary }]} />
    </View>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  hint?: string;
  error?: string | null;
  multiline?: boolean;
  onSubmit?: () => void;
  editable?: boolean;
  /** A password: hidden until the eye button shows it. `secureLabels` names that button both ways. */
  secure?: boolean;
  secureLabels?: { show: string; hide: string };
  autoComplete?: ComponentProps<typeof TextInput>['autoComplete'];
};

export function Field({ label, value, onChangeText, hint, error, multiline = false, onSubmit, editable = true, secure = false, secureLabels, autoComplete }: FieldProps) {
  const colors = useColors();
  const [isShown, setIsShown] = useState(false);
  return (
    <View style={styles.field}>
      <T variant="label">{label}</T>
      <View style={styles.inputRow}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmit}
          submitBehavior={onSubmit ? 'submit' : undefined}
          editable={editable}
          multiline={multiline}
          secureTextEntry={secure && !isShown}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.muted}
          style={[
            styles.input,
            multiline ? styles.inputTall : null,
            secure ? styles.inputWithButton : null,
            { color: colors.text, backgroundColor: colors.card, borderColor: error ? colors.bad : colors.control },
          ]}
        />
        {secure ? (
          <Pressable
            onPress={() => setIsShown((shown) => !shown)}
            accessibilityRole="button"
            accessibilityLabel={isShown ? secureLabels?.hide : secureLabels?.show}
            style={({ pressed }) => [styles.eye, pressed ? styles.pressed : null]}
            hitSlop={8}
          >
            <Icon name={isShown ? 'eye-off' : 'eye'} size={20} tone="muted" />
          </Pressable>
        ) : null}
      </View>
      {error ? <T variant="small" tone="bad" accessibilityLiveRegion="polite">{error}</T> : null}
      {hint && !error ? <T variant="small" tone="muted">{hint}</T> : null}
    </View>
  );
}

export function Notice({ children }: { children: string }) {
  const colors = useColors();
  return (
    <View style={[styles.notice, { backgroundColor: colors.badBg, borderColor: colors.bad }]} accessibilityRole="alert">
      <Icon name="alert-circle" size={18} tone="bad" />
      <T variant="small" style={styles.grow}>{children}</T>
    </View>
  );
}

const PANEL_START = 120;

/** Slides up from below when it mounts. The caller places it at the bottom of the screen. */
export function SlidePanel({ tone, children }: { tone: 'good' | 'bad'; children: ReactNode }) {
  const colors = useColors();
  const isReduced = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(rise, {
      toValue: 1,
      duration: isReduced ? 0 : MOTION_MS.panel,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start();
    return () => animation.stop();
  }, [rise, isReduced]);

  const translateY = rise.interpolate({ inputRange: [0, 1], outputRange: [PANEL_START, 0] });
  const background = tone === 'good' ? colors.goodBg : colors.badBg;

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[styles.panel, { backgroundColor: background, borderColor: colors[tone], transform: [{ translateY }] }]}
    >
      {children}
    </Animated.View>
  );
}

export const layout = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE.md },
  stack: { gap: SPACE.sm },
  grow: { flex: 1 },
});

const textStyles = StyleSheet.create({
  title: { fontFamily: FONT.heading, fontSize: 32, lineHeight: 42 },
  heading: { fontFamily: FONT.heading, fontSize: 20, lineHeight: 28 },
  sentence: { fontFamily: FONT.heading, fontSize: 27, lineHeight: 36 },
  body: { fontFamily: FONT.body, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: FONT.body, fontSize: 14, lineHeight: 20 },
  tiny: { fontFamily: FONT.bold, fontSize: 12, lineHeight: 16 },
  label: { fontFamily: FONT.bold, fontSize: 15, lineHeight: 22 },
  number: { fontFamily: FONT.heavy, fontSize: 15, lineHeight: 22, fontVariant: ['tabular-nums'] },
});

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  grow: { flex: 1 },
  screen: { flexGrow: 1, paddingHorizontal: SPACE.lg, paddingBottom: SPACE.xxl, alignItems: 'center' },
  column: { width: '100%', maxWidth: MAX_WIDTH, gap: SPACE.lg },
  card: { borderRadius: RADIUS.card, borderWidth: BORDER, padding: SPACE.lg, gap: SPACE.md, marginBottom: EDGE.card },
  buttonFace: {
    minHeight: 48, paddingHorizontal: SPACE.lg, paddingVertical: SPACE.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACE.sm,
  },
  buttonShared: { paddingHorizontal: SPACE.xs },
  quiet: { borderRadius: RADIUS.button },
  buttonText: { alignItems: 'center' },
  buttonLabel: { fontFamily: FONT.heavy, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  buttonDetail: { fontFamily: FONT.bold, fontSize: 12, lineHeight: 16 },
  round: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  segments: { flexDirection: 'row', borderRadius: RADIUS.button, borderWidth: BORDER, padding: SPACE.xs, gap: SPACE.xs },
  segment: {
    flex: 1, minHeight: 44, borderRadius: RADIUS.small, borderWidth: 2, borderColor: 'transparent',
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACE.xs,
  },
  segmentLabel: { fontFamily: FONT.bold, fontSize: 14, textAlign: 'center' },
  choices: { gap: SPACE.sm },
  choice: {
    flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, minHeight: 48, borderRadius: RADIUS.button, borderWidth: BORDER,
    paddingHorizontal: SPACE.md,
  },
  choiceLabel: { fontFamily: FONT.bold, fontSize: 15, flex: 1 },
  track: { height: 14, borderRadius: 7, borderWidth: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5 },
  field: { gap: SPACE.xs + 2 },
  inputRow: { justifyContent: 'center' },
  input: {
    fontFamily: FONT.body, fontSize: 16, minHeight: 48, borderWidth: BORDER, borderRadius: RADIUS.button,
    paddingHorizontal: SPACE.md, paddingVertical: SPACE.md,
  },
  inputWithButton: { paddingRight: 48 },
  eye: { position: 'absolute', right: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  inputTall: { minHeight: 80, textAlignVertical: 'top' },
  notice: { flexDirection: 'row', gap: SPACE.sm, borderRadius: RADIUS.button, borderWidth: 2, padding: SPACE.md },
  panel: {
    borderTopLeftRadius: RADIUS.panel, borderTopRightRadius: RADIUS.panel, borderWidth: BORDER, borderBottomWidth: 0,
    padding: SPACE.xl, gap: SPACE.md,
  },
});
