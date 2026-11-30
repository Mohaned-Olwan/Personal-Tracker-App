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
import { supabase } from './supabase';

/** Real calendar date (reminders follow the clock, not the night-shift day boundary). */
export const calendarToday = () => toYMD(new Date());
import { isScheduled } from './habitSchedule';
import { moduleOn } from './nav';
import type { Habit, Medication, MedLog, Profile, Task } from './types';

// Public half of the Web Push key pair (the private half lives only in Supabase Vault).
export const VAPID_PUBLIC_KEY = 'BM3xIJVYcDJQTu0-vpv82f7aPnpwqFwskPEOC4cliu5NSU02S52J_FcEY6qGH4s6vCQqcqQRqPBXlf2qEmrrHaI';
export const CAIRO = { lat: 30.0444, lng: 31.2357 };

export type ReminderKind = 'prayer' | 'food' | 'weight' | 'water' | 'habit' | 'task' | 'med' | 'note';
export type Reminder = {
  key: string;
  kind: ReminderKind;
  label: string;
  title: string;
  body: string;
  at: Date;
  url: string;
  /** Loud channel (habit alarms, medicines). */
  alarm?: boolean;
  /** id of the habit / task / med this belongs to, and the slot time for meds */
  ref?: string;
  slot?: string;
  /** Follow-up nudges (meds) — hidden from the Today list. */
  followUp?: boolean;
};

/** Everything besides the profile that the schedule depends on. */
export type ScheduleCtx = {
  meds: Medication[];
  medTaken: Set<string>; // `${med_id}|${ymd}|${HH:MM}`
  habits: Habit[];
  tasks: Task[];
  periodDays: Set<string>; // logged period days (prayers are excused)
  notes: { id: string; title: string; at: string }[]; // note reminders
};
export const EMPTY_CTX: ScheduleCtx = { meds: [], medTaken: new Set(), habits: [], tasks: [], periodDays: new Set(), notes: [] };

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

const at = (ymd: string, hhmm: string | null | undefined): Date | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!m) return null;
  const d = fromYMD(ymd);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d;
};
const plusMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export const MED_REPEAT_MIN = 10;
export const MED_REPEATS = 5; // first alert + 5 nudges = keeps going for ~50 min

/** Every reminder for one calendar day (device-local time), sorted by time. */
export function daySchedule(p: Profile, ymd: string, ctx: ScheduleCtx = EMPTY_CTX): Reminder[] {
  const out: Reminder[] = [];
  const first = p.name?.split(' ')[0] ?? 'there';

  // Prayers — excused on period days.
  if (moduleOn(p, 'prayers') && p.notif_prayers && !(p.gender === 'female' && ctx.periodDays.has(ymd))) {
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

  if (moduleOn(p, 'nutrition') && p.notif_food) {
    for (const time of p.food_reminder_times ?? []) {
      const d = at(ymd, time);
      if (d)
        out.push({
          key: `${ymd}:food:${time}`,
          kind: 'food',
          label: 'Food check-in',
          title: '🍽️ Kai · food check-in',
          body: `${first}, log what you ate — honest numbers, honest progress.`,
          at: d,
          url: '/nutrition',
        });
    }
  }

  const wake = at(ymd, p.wake_time || '08:00');
  if (moduleOn(p, 'body') && p.notif_weight && wake) {
    out.push({
      key: `${ymd}:weight`,
      kind: 'weight',
      label: 'Morning weigh-in',
      title: '⚖️ Kai · weigh-in',
      body: 'Morning weigh-in: after the bathroom, before food or water.',
      at: wake,
      url: '/body',
    });
  }

  // Water: every N minutes for 16 waking hours.
  if (moduleOn(p, 'water') && p.notif_water && wake) {
    const step = Math.max(30, p.water_interval_min || 120);
    for (let m = step; m <= 16 * 60; m += step) {
      const d = plusMin(wake, m);
      out.push({
        key: `${ymd}:water:${hhmm(d)}`,
        kind: 'water',
        label: 'Drink water',
        title: '💧 Water break',
        body: `A glass now keeps you on pace for ${(p.water_goal_ml / 1000).toFixed(1)} L today.`,
        at: d,
        url: '/water',
      });
    }
  }

  // Habits with a daily time: optional early heads-up + the alarm itself.
  if (moduleOn(p, 'habits') && p.notif_habits) {
    for (const h of ctx.habits) {
      if (!h.is_active || !h.reminder_time || !isScheduled(h, ymd)) continue;
      const d = at(ymd, h.reminder_time);
      if (!d) continue;
      if (h.reminder_offset_min > 0)
        out.push({
          key: `${ymd}:habit-pre:${h.id}`,
          kind: 'habit',
          label: `${h.habit_name} in ${h.reminder_offset_min} min`,
          title: `⏳ ${h.habit_name} in ${h.reminder_offset_min} min`,
          body: 'Heads up — get ready.',
          at: plusMin(d, -h.reminder_offset_min),
          url: '/habits',
          ref: h.id,
        });
      out.push({
        key: `${ymd}:habit:${h.id}`,
        kind: 'habit',
        label: h.habit_name,
        title: `⏰ ${h.habit_name} — now`,
        body: `${first}, it's time. Do it, then tick it off.`,
        at: d,
        url: '/habits',
        alarm: true,
        ref: h.id,
      });
    }
  }

  // Tasks: 30-min warning + deadline for timed tasks; morning summary for the rest.
  if (moduleOn(p, 'tasks') && p.notif_tasks) {
    const due = ctx.tasks.filter((t) => !t.is_completed && t.due_date === ymd);
    for (const t of due) {
      const d = at(ymd, t.due_time);
      if (!d) continue;
      out.push({
        key: `${ymd}:task-pre:${t.id}`,
        kind: 'task',
        label: `${t.title} due in 30 min`,
        title: `📌 Due in 30 min: ${t.title}`,
        body: t.important ? 'Important — finish it or reschedule it on purpose.' : 'Wrap it up or push it.',
        at: plusMin(d, -30),
        url: '/tasks',
        ref: t.id,
      });
      out.push({
        key: `${ymd}:task:${t.id}`,
        kind: 'task',
        label: t.title,
        title: `⏰ Deadline: ${t.title}`,
        body: 'This is due now.',
        at: d,
        url: '/tasks',
        alarm: t.important && t.urgent,
        ref: t.id,
      });
    }
    const untimed = due.filter((t) => !t.due_time);
    if (untimed.length && wake)
      out.push({
        key: `${ymd}:tasks-today`,
        kind: 'task',
        label: `${untimed.length} task${untimed.length > 1 ? 's' : ''} due today`,
        title: `📋 ${untimed.length} task${untimed.length > 1 ? 's' : ''} due today`,
        body: untimed.slice(0, 3).map((t) => t.title).join(' · '),
        at: plusMin(wake, 20),
        url: '/tasks',
      });
  }

  // Medicines: alarm at each dose, then nudges every 10 min until ticked.
  if (moduleOn(p, 'meds') && p.notif_meds) {
    for (const m of ctx.meds) {
      if (!m.is_active || m.start_date > ymd || (m.end_date && m.end_date < ymd)) continue;
      for (const time of m.times) {
        const d = at(ymd, time);
        if (!d || ctx.medTaken.has(`${m.id}|${ymd}|${time}`)) continue;
        for (let r = 0; r <= MED_REPEATS; r++) {
          out.push({
            key: `${ymd}:med:${m.id}:${time}${r ? `:${r}` : ''}`,
            kind: 'med',
            label: `${m.name}${m.dose ? ` · ${m.dose}` : ''}`,
            title: r ? `💊 Still need to take ${m.name}` : `💊 Time for ${m.name}`,
            body: r ? 'Tap and tick it off so I stop reminding you.' : `${m.dose ? `${m.dose} — ` : ''}take it now, then mark it taken.`,
            at: plusMin(d, r * MED_REPEAT_MIN),
            url: '/meds',
            alarm: true,
            ref: m.id,
            slot: time,
            followUp: r > 0,
          });
        }
      }
    }
  }
  // Note reminders (Keep-style)
  if (moduleOn(p, 'notes')) {
    for (const n of ctx.notes ?? []) {
      const d = new Date(n.at);
      if (toYMD(d) !== ymd) continue;
      out.push({ key: `${ymd}:note:${n.id}`, kind: 'note', label: n.title || 'Note', title: n.title || 'Note reminder', body: 'Tap to open the note', at: d, url: '/notes', ref: n.id });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Logged period days (start..end, or start..start+period length while ongoing). */
export function periodDaySet(cycles: { start_date: string; end_date: string | null }[], periodLen: number): Set<string> {
  const set = new Set<string>();
  for (const c of cycles) {
    const end = c.end_date ?? addDays(c.start_date, Math.max(1, periodLen) - 1);
    for (let d = c.start_date, i = 0; d <= end && i < 15; d = addDays(d, 1), i++) set.add(d);
  }
  return set;
}

/** Fetch what the schedule needs for the next week. */
export async function loadScheduleCtx(p: Profile): Promise<ScheduleCtx> {
  const from = addDays(calendarToday(), -1);
  const to = addDays(calendarToday(), 7);
  const [meds, logs, habits, tasks, cycles, notes] = await Promise.all([
    supabase.from('medications').select('*').eq('is_active', true),
    supabase.from('med_logs').select('med_id,log_date,slot_time').gte('log_date', from),
    supabase.from('habits').select('*').eq('is_active', true).not('reminder_time', 'is', null),
    supabase.from('tasks').select('*').eq('is_completed', false).gte('due_date', from).lte('due_date', to),
    p.gender === 'female'
      ? supabase.from('period_cycles').select('start_date,end_date').gte('start_date', addDays(from, -15))
      : Promise.resolve({ data: [] as { start_date: string; end_date: string | null }[] }),
    supabase.from('notes').select('id,note_subject,note,checklist,reminder_at').is('deleted_at', null).not('reminder_at', 'is', null)
      .gte('reminder_at', new Date(Date.now() - 86_400_000).toISOString()).lte('reminder_at', new Date(Date.now() + 8 * 86_400_000).toISOString()),
  ]);
  return {
    meds: (meds.data as Medication[]) ?? [],
    medTaken: new Set(((logs.data as MedLog[]) ?? []).map((l) => `${l.med_id}|${l.log_date}|${l.slot_time}`)),
    habits: ((habits.data as Habit[]) ?? []).map((h) => ({ ...h, reminder_time: hhmmStr(h.reminder_time) })),
    tasks: ((tasks.data as Task[]) ?? []).map((t) => ({ ...t, due_time: hhmmStr(t.due_time) })),
    periodDays: periodDaySet((cycles.data as { start_date: string; end_date: string | null }[]) ?? [], p.period_length_days),
    notes: ((notes.data ?? []) as { id: string; note_subject: string; note: string; checklist: { text: string }[]; reminder_at: string }[]).map((n) => ({
      id: n.id,
      title: n.note_subject || n.note?.split('\n')[0]?.slice(0, 60) || n.checklist?.[0]?.text || '',
      at: n.reminder_at,
    })),
  };
}
const hhmmStr = (t: string | null) => (t ? t.slice(0, 5) : null);

/* ------------------------------------------------------------------ */
/* Device status + enabling                                            */
/* ------------------------------------------------------------------ */

export type DeviceStatus = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

const isIOS = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

export function baseUrl(): string {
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

/** Android/iOS app: (re)schedule the coming days of local notifications. */
export async function scheduleNative(p: Profile, ctx?: ScheduleCtx): Promise<number> {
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
    await N.setNotificationChannelAsync('alarms', {
      name: 'Alarms (habits & medicines)',
      importance: N.AndroidImportance.MAX,
      vibrationPattern: [0, 600, 250, 600, 250, 600],
      bypassDnd: true,
      lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
      lightColor: '#FF5A5F',
    });
  }
  const data = ctx ?? (await loadScheduleCtx(p).catch(() => EMPTY_CTX));
  await N.cancelAllScheduledNotificationsAsync();
  const now = Date.now();
  const all: Reminder[] = [];
  for (let i = 0; i < 7; i++) all.push(...daySchedule(p, addDays(calendarToday(), i), data));
  // Android allows ~500 pending alarms per app; keep well under it, soonest first.
  const upcoming = all.filter((r) => r.at.getTime() > now + 30_000).sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 400);
  for (const r of upcoming) {
    await N.scheduleNotificationAsync({
      content: {
        title: r.title,
        body: r.body,
        data: { url: r.url },
        sound: true,
        priority: r.alarm ? N.AndroidNotificationPriority.MAX : N.AndroidNotificationPriority.HIGH,
      },
      trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: r.alarm ? 'alarms' : 'reminders' },
    });
  }
  return upcoming.length;
}

/** Call after logging something that changes the schedule (med taken, habit/task edited). */
export function rescheduleSoon(p: Profile | null) {
  if (Platform.OS === 'web' || !p) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => scheduleNative(p).catch(() => {}), 800);
}
let timer: ReturnType<typeof setTimeout> | null = null;

function urlB64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
