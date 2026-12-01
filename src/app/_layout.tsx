import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ChoiceHost } from '@/components/ChoiceHost';
import { Backdrop, ToastHost } from '@/components/motion';
import { ReminderSync } from '@/components/ReminderSync';
import { Loading } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { baseUrl } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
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
    // When a new version takes over an already-open page, reload so the page and its files match
    // (an old page asking for files of a deleted version used to show a black screen).
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });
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

/**
 * Safety net for every screen: a page that fails to load (e.g. its file belongs to an older
 * version) reloads once on web; otherwise you get a message and buttons instead of a blank screen.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const msg = String(error?.message ?? error);
  const isLoadError = /loading (css )?chunk|dynamically imported module|importing a module script|failed to fetch|unknown module|loading module/i.test(msg);
  // send the crash details so it can be fixed (best effort, never blocks the screen)
  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) return;
        await supabase.from('app_errors').insert({
          user_id: data.session.user.id,
          message: msg.slice(0, 500),
          stack: String(error?.stack ?? '').slice(0, 4000),
          url: Platform.OS === 'web' ? window.location.href : null,
          platform: Platform.OS,
          user_agent: Platform.OS === 'web' ? navigator.userAgent : null,
        });
      } catch {
        /* ignore */
      }
    })();
  }, [msg, error]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !isLoadError) return;
    try {
      if (sessionStorage.getItem('kai-reloaded') !== '1') {
        sessionStorage.setItem('kai-reloaded', '1');
        window.location.reload();
        return;
      }
    } catch {
      /* storage blocked */
    }
  }, [isLoadError]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const t = setTimeout(() => {
      try {
        sessionStorage.removeItem('kai-reloaded');
      } catch {
        /* ignore */
      }
    }, 10000);
    return () => clearTimeout(t);
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B0F', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
      <Text style={{ color: '#F5F5F7', fontSize: 20, fontWeight: '500', textAlign: 'center' }}>
        {isLoadError ? 'Kai was updated' : 'Something went wrong'}
      </Text>
      <Text style={{ color: '#9CA3AF', fontSize: 14, textAlign: 'center', maxWidth: 360 }}>
        {isLoadError ? 'Reload to get the latest version.' : 'Your data is safe. Try again, and if it keeps happening send a screenshot of this.'}
      </Text>
      {!isLoadError ? <Text style={{ color: '#6B7280', fontSize: 12, textAlign: 'center', maxWidth: 360 }}>{msg.slice(0, 200)}</Text> : null}
      <Pressable
        onPress={() => (Platform.OS === 'web' ? window.location.reload() : retry())}
        style={{ backgroundColor: '#FACC15', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 }}
      >
        <Text style={{ color: '#111', fontWeight: '600' }}>{Platform.OS === 'web' ? 'Reload' : 'Try again'}</Text>
      </Pressable>
    </View>
  );
}
