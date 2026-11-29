import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ReminderSync } from '@/components/ReminderSync';
import { Loading } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { THEMES, ThemeProvider, useTheme, useThemeControl, type ThemeId } from '@/lib/theme';

/** When the profile loads, adopt the theme saved on it (once per sign-in). */
function ThemeSync() {
  const { profile } = useAuth();
  const { setThemeId } = useThemeControl();
  const applied = useRef<string | null>(null);
  useEffect(() => {
    if (!profile || applied.current === profile.user_id) return;
    applied.current = profile.user_id;
    if (profile.theme && profile.theme in THEMES) setThemeId(profile.theme as ThemeId);
  }, [profile, setThemeId]);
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

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg },
          animation: 'fade',
        }}
      >
        {/* Main app: only once profile + goals are set */}
        <Stack.Protected guard={status === 'ready'}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        {/* Goal-setting chat: forced after onboarding, reachable later from Settings */}
        <Stack.Protected guard={status === 'needsGoals' || status === 'ready'}>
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
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ThemeSync />
          <ReminderSync />
          <RootStack />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
