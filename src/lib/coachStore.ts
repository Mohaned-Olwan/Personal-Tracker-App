/**
 * Kai chat lives here, outside the screen, so switching tabs (which closes the
 * Kai screen) no longer loses the answer. When the reply lands and you're not
 * looking at Kai, you get a "Kai replied" notification / banner.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { toast } from '@/components/motion';
import { coachChat, type ChatMessage } from './ai';
import { isOnline, onBackOnline } from './offline';
import { baseUrl } from './reminders';

type State = { uid: string | null; messages: ChatMessage[]; busy: boolean; loaded: boolean; unread: boolean };
let state: State = { uid: null, messages: [], busy: false, loaded: false, unread: false };
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};
const key = (uid: string) => `coach-history:${uid}`;
const persist = () => {
  if (state.uid) AsyncStorage.setItem(key(state.uid), JSON.stringify(state.messages.slice(-60))).catch(() => {});
};

let viewing = false; // is the Kai screen open right now?
export function setViewingCoach(v: boolean) {
  viewing = v;
  if (v && state.unread) set({ unread: false });
}

export async function loadCoach(uid: string) {
  if (state.uid === uid && state.loaded) return;
  set({ uid, messages: [], busy: false, loaded: false, unread: false });
  try {
    const v = await AsyncStorage.getItem(key(uid));
    if (state.uid === uid) set({ messages: v ? JSON.parse(v) : [], loaded: true });
  } catch {
    set({ loaded: true });
  }
}

export const isCoachLoaded = () => state.loaded;

export function clearCoach() {
  set({ messages: [], unread: false });
  persist();
}

/** The last message is yours and nothing is on its way: the app was closed mid-answer. */
export const awaitingRetry = (s: State) => !s.busy && s.messages.length > 0 && s.messages[s.messages.length - 1].role === 'user';

export async function sendToKai(text: string, opts?: { retry?: boolean }) {
  const prompt = text.trim();
  if (!prompt || state.busy || !state.uid) return;
  const uid = state.uid;
  // On retry the question is already in the list; send it again without duplicating it.
  const history = opts?.retry ? state.messages.slice(0, -1) : state.messages;
  if (!isOnline()) {
    // keep the question; it's asked automatically when the internet is back
    set({ messages: [...history, { role: 'user', content: prompt }] });
    persist();
    toast("You're offline. I'll ask Kai when you're back online", { icon: 'cloud-offline-outline' as never, tone: 'bad' });
    return;
  }
  set({ messages: [...history, { role: 'user', content: prompt }], busy: true });
  persist();
  let reply: string;
  try {
    reply = await Promise.race([
      coachChat(prompt, history),
      new Promise<string>((_, rej) => setTimeout(() => rej(new Error('Kai took too long to answer. Try again')), 60_000)),
    ]);
    reply = reply || '(no reply)';
  } catch (e: any) {
    reply = `Couldn't answer: ${e?.message ?? e}`;
  }
  if (state.uid !== uid) return; // signed out meanwhile
  set({ messages: [...state.messages, { role: 'assistant', content: reply }], busy: false });
  persist();
  notifyReply(reply);
}

/** Tell the user Kai answered, unless they're already looking at the chat. */
async function notifyReply(reply: string) {
  const preview = reply.replace(/[*_`#>|-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const appActive = AppState.currentState === 'active';
  const webHidden = Platform.OS === 'web' && typeof document !== 'undefined' && document.visibilityState === 'hidden';
  if (viewing && appActive && !webHidden) return;
  set({ unread: !viewing });

  // In the app but on another tab: a banner is enough.
  if (appActive && !webHidden) {
    toast('Kai replied', { icon: 'sparkles' });
    return;
  }
  // App in the background / browser tab hidden: a real notification.
  try {
    if (Platform.OS === 'web') {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const reg = await navigator.serviceWorker?.getRegistration(`${baseUrl()}/`);
      const opts = { body: preview, tag: 'kai-reply', icon: `${baseUrl()}/icons/icon-192.png`, data: { url: `${location.origin}${baseUrl()}/coach` } };
      if (reg) await reg.showNotification('Kai replied', opts);
      else new Notification('Kai replied', opts);
    } else {
      const N = await import('expo-notifications');
      const perm = await N.getPermissionsAsync();
      if (!perm.granted) return;
      if (Platform.OS === 'android')
        await N.setNotificationChannelAsync('reminders', { name: 'Reminders', importance: N.AndroidImportance.HIGH }).catch(() => {});
      await N.scheduleNotificationAsync({
        content: { title: 'Kai replied', body: preview, data: { url: '/coach' }, sound: true },
        trigger: Platform.OS === 'android' ? { channelId: 'reminders', seconds: 1, type: N.SchedulableTriggerInputTypes.TIME_INTERVAL } : null,
      });
    }
  } catch {
    /* notifications are a bonus; the answer is saved either way */
  }
}

export function useCoach(uid: string) {
  useEffect(() => {
    loadCoach(uid);
  }, [uid]);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/** For the menu: a dot on Kai when an answer arrived while you were elsewhere. */
export function useCoachUnread(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state.unread,
    () => state.unread,
  );
}

// Back online with an unanswered question: ask it now.
onBackOnline(() => {
  if (awaitingRetry(state)) sendToKai(state.messages[state.messages.length - 1].content, { retry: true });
});
