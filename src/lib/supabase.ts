import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { offlineFetch, setProbe, setSyncErrorHandler, setTokenProvider } from './offline';

// Public values only. The publishable (anon) key is designed to ship in clients;
// Row-Level Security on every table is what protects the data.
// NEVER put a service_role / secret key or any AI provider key in this repo.
export const SUPABASE_URL = 'https://tlymtmoujpagwymfvuiy.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_r2QvJMQLX7b2mffCiGNxLQ_ysHrNmhD';

const isWeb = Platform.OS === 'web';

const webStorage: SupportedStorage | undefined =
  isWeb && typeof window !== 'undefined' ? window.localStorage : undefined;

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  // Offline mode: saved copies of reads + a queue for writes (see lib/offline.ts)
  global: { fetch: offlineFetch },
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

// When old offline changes are sent, use a fresh sign-in token (it may have expired while offline).
setTokenProvider(async () => (await supabase.auth.getSession()).data.session?.access_token ?? null);
setProbe(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// a background save the server rejected: say so once (the screen re-reads, so the item disappears)
let lastSyncErr = 0;
setSyncErrorHandler((why) => {
  if (Date.now() - lastSyncErr < 8000) return;
  lastSyncErr = Date.now();
  import('@/components/motion').then(({ toast }) => toast(`The server rejected a change (${why.split(' ')[0]})`, { icon: 'cloud-offline', tone: 'bad' })).catch(() => {});
});
