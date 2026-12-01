import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { clearSavedData } from './offline';
import { supabase } from './supabase';
import { setDayStartHour } from './date';
import { isProfileComplete, type Profile } from './types';

WebBrowser.maybeCompleteAuthSession();

export const NATIVE_REDIRECT = 'personaltracker://login-callback';

// loading -> signedOut -> needsProfile (onboarding) -> ready
// Goals are optional at first: Food stays locked until they're set (by Kai or by hand).
type Status = 'loading' | 'signedOut' | 'needsProfile' | 'ready' | 'error';

function statusFor(p: Profile | null): Status {
  if (!isProfileComplete(p)) return 'needsProfile';
  return 'ready';
}

type AuthCtx = {
  status: Status;
  session: Session | null;
  profile: Profile | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setProfile: (p: Profile) => void;
  /** Update profile columns in the DB and in memory. Throws on error. */
  updateProfile: (patch: Partial<Profile>) => Promise<Profile>;
  /** Why the account couldn't load (status 'error'), and a way to try again. */
  loadError: string | null;
  retryLoad: () => void;
};

const Ctx = createContext<AuthCtx | null>(null);

function getParam(url: string, key: string): string | null {
  const m = url.match(new RegExp(`[?#&]${key}=([^&#]*)`));
  return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null;
}

/** Finish a native OAuth round-trip from the redirect URL (PKCE code, or implicit tokens as fallback). */
export async function completeAuthFromUrl(url: string): Promise<void> {
  const errorDesc = getParam(url, 'error_description') ?? getParam(url, 'error');
  if (errorDesc) throw new Error(errorDesc);

  const { data: existing } = await supabase.auth.getSession();
  if (existing.session) return; // already exchanged (e.g. by the deep-link route)

  const code = getParam(url, 'code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return;
  }
  const access_token = getParam(url, 'access_token');
  const refresh_token = getParam(url, 'refresh_token');
  if (access_token && refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) throw error;
  }
}

const AUTH_KEY = 'sb-tlymtmoujpagwymfvuiy-auth-token';
async function storedSession(): Promise<Session | null> {
  try {
    const raw = Platform.OS === 'web' ? window.localStorage.getItem(AUTH_KEY) : await AsyncStorage.getItem(AUTH_KEY);
    const j = raw ? JSON.parse(raw) : null;
    return j?.user?.id ? (j as Session) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const lastUser = useRef<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const sessionRef = useRef<Session | null>(null);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfileState(null);
      setStatus('signedOut');
      return;
    }
    sessionRef.current = s;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', s.user.id)
      .maybeSingle();
    if (error) {
      // Not "no profile yet": the request failed. Show a retry screen instead of sending the user to onboarding.
      console.warn('profile load failed', error.message);
      setLoadError(error.message);
      setStatus('error');
      return;
    }
    setLoadError(null);
    const p = (data as Profile) ?? null;
    if (p) setDayStartHour(p.day_start_hour ?? 0);
    setProfileState(p);
    setStatus(statusFor(p));
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!mounted) return;
      let s = data.session;
      // Offline with an expired token, supabase can't refresh it and returns no session.
      // Keep the saved one so the app still opens; it refreshes once you're back online.
      if (!s && error) s = await storedSession();
      setSession(s);
      lastUser.current = s?.user.id ?? null;
      loadProfile(s);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // A missing session that isn't a real sign-out (e.g. offline, token can't refresh) is ignored;
      // getSession() above decides the starting state.
      if (!s && event !== 'SIGNED_OUT') return;
      setSession(s);
      const uid = s?.user.id ?? null;
      // Only reload the profile when the user actually changes (not on token refresh).
      if (uid !== lastUser.current) {
        lastUser.current = uid;
        if (uid) setStatus('loading');
        // Defer: calling supabase inside this callback can deadlock the auth lock.
        setTimeout(() => loadProfile(s), 0);
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signInWithGoogle = useCallback(async () => {
    if (Platform.OS === 'web') {
      const redirectTo = window.location.origin + window.location.pathname;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) throw error;
      return; // browser navigates away to Google
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: NATIVE_REDIRECT, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data?.url) throw new Error('No OAuth URL returned');

    const res = await WebBrowser.openAuthSessionAsync(data.url, NATIVE_REDIRECT);
    if (res.type === 'success' && res.url) {
      await completeAuthFromUrl(res.url);
    }
    // On some Android devices the redirect is delivered as a deep link instead;
    // src/app/login-callback.tsx handles that path.
  }, []);

  const signOut = useCallback(async () => {
    await clearSavedData();
    await supabase.auth.signOut();
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await loadProfile(data.session);
  }, [loadProfile]);

  const setProfile = useCallback((p: Profile) => {
    setDayStartHour(p.day_start_hour ?? 0);
    setProfileState(p);
    setStatus(statusFor(p));
  }, []);

  const updateProfile = useCallback(
    async (patch: Partial<Profile>) => {
      const { data: s } = await supabase.auth.getSession();
      const uid = s.session?.user.id;
      if (!uid) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('profiles')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('user_id', uid)
        .select()
        .single();
      if (error) throw error;
      setProfile(data as Profile);
      return data as Profile;
    },
    [setProfile],
  );

  return (
    <Ctx.Provider
      value={{
        status, session, profile, signInWithGoogle, signOut, refreshProfile, setProfile, updateProfile, loadError,
        retryLoad: () => {
          setStatus('loading');
          supabase.auth.getSession().then(({ data }) => loadProfile(data.session ?? sessionRef.current)).catch(() => loadProfile(sessionRef.current));
        },
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
