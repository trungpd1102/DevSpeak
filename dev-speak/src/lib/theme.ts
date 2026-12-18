import { createContext, use, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { activitiesFor, resolveMode, THEMES, type ActivityColors, type ActivityId, type Appearance, type Colors, type Mode, type ThemeId } from './palette';

export type { ActivityId, Appearance, ColorName, Colors, Mode, ThemeId } from './palette';

export const FONT = {
  heading: 'Baloo2_700Bold',
  body: 'Nunito_500Medium',
  bold: 'Nunito_700Bold',
  heavy: 'Nunito_800ExtraBold',
};

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const RADIUS = { card: 22, button: 18, panel: 26, small: 12 };
export const BORDER = 3;
/** Height of the hard bottom edge under clay parts. */
export const EDGE = { round: 8, card: 5, button: 5 };
export const MOTION_MS = { press: 120, panel: 200 };
export const MAX_WIDTH = 640;

export type ThemeChoice = { theme: ThemeId; appearance: Appearance };

/** Set once at the root from the device settings. */
export const ThemeContext = createContext<ThemeChoice>({ theme: 'galaxy', appearance: 'system' });

export const useMode = (): Mode => resolveMode(use(ThemeContext).appearance, useColorScheme());
export const useIsDark = (): boolean => useMode() === 'dark';
export const useColors = (): Colors => THEMES[use(ThemeContext).theme][useMode()];

export function useActivity(id: ActivityId): ActivityColors {
  const colors = useColors();
  const mode = useMode();
  return useMemo(() => activitiesFor(colors, mode)[id], [colors, mode, id]);
}

/** Set once at the root from the device setting, so each button does not subscribe on its own. */
export const ReducedMotionContext = createContext(false);
export const useReducedMotion = (): boolean => use(ReducedMotionContext);
