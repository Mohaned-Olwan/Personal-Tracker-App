import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { toast } from '@/components/motion';
import { onDataChanged } from '@/lib/offline';

let lastToast = 0;

/**
 * Runs `load` whenever the screen gains focus and whenever `deps` change.
 * Returns { loading, refreshing, reload } for pull-to-refresh.
 */
export function useLoader(load: () => Promise<void>, deps: unknown[]) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const busy = useRef(false);
  const lastStart = useRef(0);
  const run = useCallback(async () => {
    busy.current = true;
    lastStart.current = Date.now();
    try {
      await loadRef.current();
      setError(null);
    } catch (e: any) {
      console.warn('load failed', e?.message ?? e);
      setError(String(e?.message ?? e));
      // one message at a time, not one per screen section
      if (Date.now() - lastToast > 8000) {
        lastToast = Date.now();
        toast("Couldn't load. Pull down to try again", { icon: 'cloud-offline', tone: 'bad' });
      }
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Let the screen's entrance (~180ms) play before fetching and re-rendering with the data
      // (InteractionManager is deprecated in this React Native version, so a short delay does the same job).
      const t = setTimeout(() => run(), 160);
      // fresh data arrived in the background (or a save happened): re-read quietly, once per burst
      let pending: ReturnType<typeof setTimeout> | null = null;
      const off = onDataChanged(() => {
        // a change made by this screen's own load (or right as it reloads itself) must not trigger another load
        if (busy.current) return;
        if (pending) clearTimeout(pending);
        pending = setTimeout(() => {
          if (!busy.current && Date.now() - lastStart.current > 600) run();
        }, 300);
      });
      return () => {
        clearTimeout(t);
        if (pending) clearTimeout(pending);
        off();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [run, ...deps]),
  );

  const reload = useCallback(async () => {
    setRefreshing(true);
    await run();
    setRefreshing(false);
  }, [run]);

  return { loading, refreshing, reload, error };
}

/** Throw on Supabase errors so callers can use plain await. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? ([] as unknown)) as T;
}
