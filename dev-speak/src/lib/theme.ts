import { createContext, use } from 'react';
import { useColorScheme } from 'react-native';
import { ACTIVITIES, DARK, LIGHT, type ActivityColors, type ActivityId, type Colors } from './palette';

export type { ActivityId, ColorName, Colors } from './palette';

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

export const useIsDark = (): boolean => useColorScheme() === 'dark';
export const useColors = (): Colors => (useIsDark() ? DARK : LIGHT);
export const useActivity = (id: ActivityId): ActivityColors => ACTIVITIES[useIsDark() ? 'dark' : 'light'][id];

/** Set once at the root from the device setting, so each button does not subscribe on its own. */
export const ReducedMotionContext = createContext(false);
export const useReducedMotion = (): boolean => use(ReducedMotionContext);
