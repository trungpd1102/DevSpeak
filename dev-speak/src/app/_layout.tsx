import { Baloo2_700Bold } from '@expo-google-fonts/baloo-2/700Bold';
import { Nunito_500Medium } from '@expo-google-fonts/nunito/500Medium';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import Feather from '@expo/vector-icons/Feather';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { StoreProvider, useStore } from '../lib/store';
import { FONT, ReducedMotionContext, ThemeContext, useColors, useIsDark } from '../lib/theme';

/** Opening /my-cards directly still gets a back button. */
export const unstable_settings = { anchor: '(tabs)' };

function useDeviceReducedMotion(): boolean {
  const [isReduced, setIsReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setIsReduced, () => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setIsReduced);
    return () => subscription.remove();
  }, []);
  return isReduced;
}

/** The theme and light or dark chosen in Settings, for every screen below. */
function ThemeFromSettings({ children }: { children: ReactNode }) {
  const { settings } = useStore();
  const { theme, appearance } = settings;
  const choice = useMemo(() => ({ theme, appearance }), [theme, appearance]);
  return <ThemeContext value={choice}>{children}</ThemeContext>;
}

function ThemedStatusBar() {
  return <StatusBar style={useIsDark() ? 'light' : 'dark'} />;
}

function AppStack() {
  const colors = useColors();
  const t = useT();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: FONT.heading },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="my-cards" options={{ title: t.myCards.title, headerBackTitle: t.myCards.back }} />
      <Stack.Screen name="round" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="settings" options={{ title: t.settings.title }} />
      <Stack.Screen name="login" options={{ title: t.auth.login }} />
      <Stack.Screen name="signup" options={{ title: t.auth.signup }} />
      <Stack.Screen name="reset" options={{ title: t.auth.reset }} />
    </Stack>
  );
}

export default function RootLayout() {
  const isReducedMotion = useDeviceReducedMotion();
  const [areFontsLoaded, fontError] = useFonts({
    Baloo2_700Bold,
    Nunito_500Medium,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    ...Feather.font,
  });

  if (!areFontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ReducedMotionContext value={isReducedMotion}>
        <StoreProvider>
          <ThemeFromSettings>
            <ThemedStatusBar />
            <AppStack />
          </ThemeFromSettings>
        </StoreProvider>
      </ReducedMotionContext>
    </SafeAreaProvider>
  );
}
