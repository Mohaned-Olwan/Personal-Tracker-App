/**
 * Reminders: one schedule, two delivery paths.
 *  - Android APK  -> local notifications scheduled on the phone (expo-notifications), next 7 days.
 *  - Web / iPhone -> Web Push from the server (send-reminders, every 5 min). This file only subscribes.
 * The same rules build "Today's reminders" in the app.
 */
import Constants from 'expo-constants';
import { CalculationMethod, Coordinates, PrayerTimes } from 'adhan';
import { Platform } from 'react-native';
import { addDays, fromYMD, toYMD } from './date';

/** Real calendar date (reminders follow the clock, not the night-shift day boundary). */
export const calendarToday = () => toYMD(new Date());
import { supabase } from './supabase';
import type { Profile } from './types';

// Public half of the Web Push key pair (the private half lives only in Supabase Vault).
export const VAPID_PUBLIC_KEY = 'BM3xIJVYcDJQTu0-vpv82f7aPnpwqFwskPEOC4cliu5NSU02S52J_FcEY6qGH4s6vCQqcqQRqPBXlf2qEmrrHaI';
export const CAIRO = { lat: 30.0444, lng: 31.2357 };

export type ReminderKind = 'prayer' | 'food' | 'weight';
export type Reminder = { key: string; kind: ReminderKind; label: string; title: string; body: string; at: Date; url: string };

const PRAYER_LIST = [
  ['fajr', 'Fajr'],
  ['duhr', 'Dhuhr'],
  ['asr', 'Asr'],
  ['maghreb', 'Maghrib'],
  ['ishaa', 'Isha'],
] as const;

export function prayerTimesFor(p: Profile, ymd: string) {
  const d = fromYMD(ymd);
  const coords = new Coordinates(Number(p.latitude ?? CAIRO.lat), Number(p.longitude ?? CAIRO.lng));
  const pt = new PrayerTimes(coords, d, CalculationMethod.Egyptian());
  return { fajr: pt.fajr, duhr: pt.dhuhr, asr: pt.asr, maghreb: pt.maghrib, ishaa: pt.isha };
}

const at = (ymd: string, hhmm: string): Date | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!m) return null;
  const d = fromYMD(ymd);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d;
};

export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Every reminder for one calendar day (device-local time), sorted by time. */
export function daySchedule(p: Profile, ymd: string): Reminder[] {
  const out: Reminder[] = [];
  const first = p.name?.split(' ')[0] ?? 'there';
  if (p.religion === 'muslim' && p.notif_prayers) {
    const t = prayerTimesFor(p, ymd);
    for (const [key, label] of PRAYER_LIST) {
      out.push({
        key: `${ymd}:prayer:${key}`,
        kind: 'prayer',
        label,
        title: `🕌 ${label} · ${hhmm(t[key])}`,
        body: `It's ${label} time. Tap to mark it once you've prayed.`,
        at: t[key],
        url: '/prayers',
      });
    }
  }
  if (p.notif_food) {
    for (const time of p.food_reminder_times ?? []) {
      const d = at(ymd, time);
      if (d)
        out.push({
          key: `${ymd}:food:${time}`,
          kind: 'food',
          label: `Food check-in`,
          title: '🍽️ Kai · food check-in',
          body: `${first}, log what you ate — honest numbers, honest progress.`,
          at: d,
          url: '/nutrition',
        });
    }
  }
  if (p.notif_weight) {
    const d = at(ymd, p.wake_time || '08:00');
    if (d)
      out.push({
        key: `${ymd}:weight`,
        kind: 'weight',
        label: 'Morning weigh-in',
        title: '⚖️ Kai · weigh-in',
        body: 'Morning weigh-in: after the bathroom, before food or water.',
        at: d,
        url: '/body',
      });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/* ------------------------------------------------------------------ */
/* Device status + enabling                                            */
/* ------------------------------------------------------------------ */

export type DeviceStatus = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

const isIOS = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

function baseUrl(): string {
  return ((Constants.expoConfig?.experiments as { baseUrl?: string } | undefined)?.baseUrl ?? '').replace(/\/$/, '');
}

export async function deviceStatus(): Promise<DeviceStatus> {
  if (Platform.OS !== 'web') {
    const N = await import('expo-notifications');
    const p = await N.getPermissionsAsync();
    return p.granted ? 'on' : p.canAskAgain ? 'off' : 'denied';
  }
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration(`${baseUrl()}/`);
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

/** Ask permission and turn reminders on for THIS device. */
export async function enableOnThisDevice(p: Profile, userId: string): Promise<DeviceStatus> {
  if (Platform.OS !== 'web') {
    const N = await import('expo-notifications');
    const res = await N.requestPermissionsAsync();
    if (!res.granted) return 'denied';
    await scheduleNative(p);
    return 'on';
  }
  const status = await deviceStatus();
  if (status === 'unsupported' || status === 'needs-install') return status;
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'denied';
  const reg = await navigator.serviceWorker.register(`${baseUrl()}/sw.js`, { scope: `${baseUrl()}/` });
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC_KEY) }));
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const { error } = await supabase
    .from('push_subscriptions')
    .upsert(
      { user_id: userId, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, user_agent: navigator.userAgent.slice(0, 200) },
      { onConflict: 'endpoint' },
    );
  if (error) throw error;
  return 'on';
}

export async function disableOnThisDevice(): Promise<void> {
  if (Platform.OS !== 'web') {
    const N = await import('expo-notifications');
    await N.cancelAllScheduledNotificationsAsync();
    return;
  }
  const reg = await navigator.serviceWorker.getRegistration(`${baseUrl()}/`);
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  }
}

/** Android/iOS app: (re)schedule the next 7 days of local notifications. */
export async function scheduleNative(p: Profile): Promise<number> {
  if (Platform.OS === 'web') return 0;
  const N = await import('expo-notifications');
  const perm = await N.getPermissionsAsync();
  if (!perm.granted) return 0;
  if (Platform.OS === 'android') {
    await N.setNotificationChannelAsync('reminders', {
      name: 'Reminders',
      importance: N.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#FFD60A',
    });
  }
  await N.cancelAllScheduledNotificationsAsync();
  const now = Date.now();
  let n = 0;
  for (let i = 0; i < 7; i++) {
    for (const r of daySchedule(p, addDays(calendarToday(), i))) {
      if (r.at.getTime() <= now + 30_000) continue;
      await N.scheduleNotificationAsync({
        content: { title: r.title, body: r.body, data: { url: r.url }, sound: true },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: 'reminders' },
      });
      n++;
    }
  }
  return n;
}

function urlB64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
