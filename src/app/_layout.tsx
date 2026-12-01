import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ChoiceHost } from '@/components/ChoiceHost';
import { Backdrop, ToastHost } from '@/components/motion';
import { ReminderSync } from '@/components/ReminderSync';
import { Loading } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { baseUrl } from '@/lib/reminders';
import { THEMES, ThemeProvider, useTheme, useThemeControl, type ThemeId } from '@/lib/theme';

/** When the profile loads, adopt the theme saved on it (once per sign-in). */
function ThemeSync() {
  const { profile } = useAuth();
  const { setThemeId, setGlass } = useThemeControl();
  const applied = useRef<string | null>(null);
  useEffect(() => {
    if (!profile || applied.current === profile.user_id) return;
    applied.current = profile.user_id;
    if (profile.theme && profile.theme in THEMES) setThemeId(profile.theme as ThemeId);
    setGlass(!!profile.glass_effect);
  }, [profile, setThemeId, setGlass]);
  return null;
}

function RootStack() {
  const { status } = useAuth();
  const c = useTheme();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
  }, [c.bg]);

  // Don't mount the navigator until we know who the user is; the guards below
  // then resolve the initial URL (incl. the web OAuth ?code= return) correctly.
  if (status === 'loading') return <Loading />;

  // The navigator paints its own background; make it transparent so the theme Backdrop shows.
  const base = c.dark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: c.gradient ? 'transparent' : c.bg, card: c.card, text: c.text, border: c.border, primary: c.accent },
  };

  return (
    <NavThemeProvider value={navTheme}>
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Backdrop />
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.gradient ? 'transparent' : c.bg },
          animation: 'fade',
        }}
      >
        {/* Main app: once the profile is complete */}
        <Stack.Protected guard={status === 'ready'}>
          <Stack.Screen name="(app)" />
          {/* Goal-setting chat with Kai (opened from Food / Settings / home) */}
          <Stack.Screen name="goal-coach" options={{ animation: 'slide_from_bottom' }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'signedOut'}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'needsProfile'}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Screen name="login-callback" />
      </Stack>
    </View>
    </NavThemeProvider>
  );
}

/** Web: register the service worker early so the app can open offline. */
function useServiceWorker() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const base = baseUrl();
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {});
  }, []);
}

export default function RootLayout() {
  useServiceWorker();
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ThemeSync />
          <ReminderSync />
          <RootStack />
          <ToastHost />
          <ChoiceHost />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
