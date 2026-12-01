import Ionicons from '@expo/vector-icons/Ionicons';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import * as NavigationBar from 'expo-navigation-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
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

/** The account couldn't load (offline, server hiccup): never a blank screen, always a way out. */
function LoadFailed() {
  const c = useTheme();
  const { retryLoad, signOut, loadError } = useAuth();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
      <Ionicons name="cloud-offline-outline" size={40} color={c.muted} />
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '500', textAlign: 'center' }} accessibilityRole="header">Couldn't load your account</Text>
      <Text style={{ color: c.muted, fontSize: 14, textAlign: 'center', maxWidth: 360 }}>
        Check your connection and try again. Your data is safe.
      </Text>
      {loadError ? <Text style={{ color: c.muted, fontSize: 12, textAlign: 'center', maxWidth: 360 }}>{loadError.slice(0, 160)}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={retryLoad}
        style={({ pressed }) => ({ backgroundColor: c.accent, paddingHorizontal: 24, minHeight: 48, justifyContent: 'center', borderRadius: 12, opacity: pressed ? 0.85 : 1 })}>
        <Text style={{ color: c.accentText, fontWeight: '600' }}>Try again</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => signOut()} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: c.muted }}>Sign out</Text>
      </Pressable>
    </View>
  );
}

function RootStack() {
  const { status } = useAuth();
  const c = useTheme();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
    // Android navigation bar buttons follow the theme (edge-to-edge: the bar itself is see-through)
    if (Platform.OS === 'android') NavigationBar.setStyle(c.dark ? 'light' : 'dark');
  }, [c.bg, c.dark]);

  // Don't mount the navigator until we know who the user is; the guards below
  // then resolve the initial URL (incl. the web OAuth ?code= return) correctly.
  if (status === 'loading') return <Loading slowHint />;
  if (status === 'error') return <LoadFailed />;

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

/** Web: a stale page whose code chunks are gone after a deploy reloads itself once instead of breaking. */
function useChunkErrorReload() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const isChunk = (m: string) => /loading (css )?chunk|dynamically imported module|importing a module script|unknown module/i.test(m);
    const reloadOnce = (m: string) => {
      if (!isChunk(m)) return;
      try {
        if (sessionStorage.getItem('kai-reloaded') === '1') return;
        sessionStorage.setItem('kai-reloaded', '1');
      } catch {
        /* storage blocked: reload anyway */
      }
      window.location.reload();
    };
    const onErr = (e: ErrorEvent) => reloadOnce(String(e?.message ?? ''));
    const onRej = (e: PromiseRejectionEvent) => reloadOnce(String((e?.reason as Error)?.message ?? e?.reason ?? ''));
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
    };
  }, []);
}

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  useServiceWorker();
  useChunkErrorReload();
  // One font everywhere. If loading fails or is slow, the app still opens (system font) instead of hanging.
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [giveUp, setGiveUp] = React.useState(false);
  useEffect(() => {
    const t = setTimeout(() => setGiveUp(true), 3000);
    return () => clearTimeout(t);
  }, []);
  const ready = fontsLoaded || !!fontError || giveUp;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;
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
