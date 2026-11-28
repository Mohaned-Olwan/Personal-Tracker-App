import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

// Public values only. The publishable (anon) key is designed to ship in clients;
// Row-Level Security on every table is what protects the data.
// NEVER put a service_role / secret key or any AI provider key in this repo.
export const SUPABASE_URL = 'https://tlymtmoujpagwymfvuiy.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_r2QvJMQLX7b2mffCiGNxLQ_ysHrNmhD';

const isWeb = Platform.OS === 'web';

const webStorage: SupportedStorage | undefined =
  isWeb && typeof window !== 'undefined' ? window.localStorage : undefined;

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: isWeb ? webStorage : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Web: the OAuth redirect lands back on the page with ?code=... and supabase-js exchanges it.
    // Native: we exchange the code ourselves after the in-app browser returns.
    detectSessionInUrl: isWeb,
    flowType: 'pkce',
  },
});

// On mobile, only refresh tokens while the app is in the foreground.
if (!isWeb) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
