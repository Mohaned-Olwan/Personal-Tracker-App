import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
import { Btn, Card, Chip, Divider, Empty, H2, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { prettyDateTime } from '@/lib/date';
import {
  calendarToday,
  daySchedule,
  deviceStatus,
  disableOnThisDevice,
  enableOnThisDevice,
  EMPTY_CTX,
  hhmm,
  loadScheduleCtx,
  type DeviceStatus,
  type Reminder,
  type ReminderKind,
  type ScheduleCtx,
} from '@/lib/reminders';
import { fmt12 } from '@/components/pickers';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { useLoader } from '@/lib/useLoader';

const KIND_ICON: Record<ReminderKind, React.ComponentProps<typeof Ionicons>['name']> = {
  prayer: 'moon', food: 'restaurant', weight: 'scale', water: 'water', habit: 'flame', task: 'checkbox', med: 'medkit', note: 'document-text',
};
const FILTERS: { key: 'all' | ReminderKind; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'med', label: 'Medicines' },
  { key: 'habit', label: 'Habits' },
  { key: 'task', label: 'To do' },
  { key: 'water', label: 'Water' },
  { key: 'food', label: 'Food' },
  { key: 'prayer', label: 'Prayers' },
  { key: 'weight', label: 'Weigh-in' },
  { key: 'note', label: 'Notes' },
];

export default function Notifications() {
  const c = useTheme();
  const { profile, session } = useAuth();
  const p = profile!;
  const ymd = calendarToday();
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [prayed, setPrayed] = useState<Record<string, boolean>>({});
  const [mealTimes, setMealTimes] = useState<number[]>([]);
  const [weighed, setWeighed] = useState(false);
  const [sent, setSent] = useState<{ slot: string; title: string; body: string; sent_at: string }[]>([]);
  const [now, setNow] = useState(Date.now());
  const [ctx, setCtx] = useState<ScheduleCtx>(EMPTY_CTX);
  const [waterLogs, setWaterLogs] = useState<{ t: number; ml: number }[]>([]);
  const [habitDone, setHabitDone] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<'all' | ReminderKind>('all');

  useEffect(() => {
    deviceStatus().then(setStatus).catch(() => setStatus('unsupported'));
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const { refreshing, reload, loading } = useLoader(async () => {
    const [pr, cal, body, log, cx, wl, hl] = await Promise.all([
      supabase.from('prayers').select('*').eq('log_date', ymd).maybeSingle(),
      supabase.from('calories').select('created_at').gte('created_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
      supabase.from('body_logs').select('id').eq('log_date', ymd).not('weight_kg', 'is', null),
      supabase.from('notification_log').select('slot,title,body,sent_at').order('sent_at', { ascending: false }).limit(10),
      loadScheduleCtx(p),
      supabase.from('water_logs').select('amount_ml,created_at').eq('log_date', ymd),
      supabase.from('habit_logs').select('habit_id').eq('log_date', ymd).eq('completed', true),
    ]);
    setCtx(cx);
    setWaterLogs((wl.data ?? []).map((r: { amount_ml: number; created_at: string }) => ({ t: new Date(r.created_at).getTime(), ml: r.amount_ml })));
    setHabitDone(new Set((hl.data ?? []).map((r: { habit_id: string }) => r.habit_id)));
    setPrayed((pr.data as Record<string, boolean>) ?? {});
    setMealTimes((cal.data ?? []).map((r: { created_at: string }) => new Date(r.created_at).getTime()));
    setWeighed(!!body.data?.length);
    setSent(log.data ?? []);
  }, [ymd]);

  // Taken meds drop out of the schedule, so build the list with nothing marked taken and check separately.
  const full = daySchedule(p, ymd, { ...ctx, medTaken: new Set() }).filter((r) => !r.followUp);
  const schedule = full.filter((r) => filter === 'all' || r.kind === filter);
  const waterTotal = waterLogs.reduce((a, w) => a + w.ml, 0);
  const onPeriod = p.gender === 'female' && ctx.periodDays.has(ymd);

  const state = (r: Reminder): 'done' | 'missed' | 'upcoming' => {
    const t = r.at.getTime();
    const done =
      r.kind === 'prayer'
        ? !!prayed[r.key.split(':').pop()!]
        : r.kind === 'weight'
          ? weighed
          : r.kind === 'food'
            ? mealTimes.some((m) => m >= t - 3 * 3600_000 && m <= t + 3 * 3600_000)
            : r.kind === 'water'
              ? waterTotal >= p.water_goal_ml || waterLogs.some((w) => w.t >= t - 3600_000 && w.t <= t + 90 * 60_000)
              : r.kind === 'habit'
                ? !!r.ref && habitDone.has(r.ref)
                : r.kind === 'task'
                  ? r.ref
                    ? !ctx.tasks.some((x) => x.id === r.ref)
                    : !ctx.tasks.some((x) => x.due_date === ymd && !x.due_time)
                  : r.kind === 'note'
                    ? t < now
                    : ctx.medTaken.has(`${r.ref}|${ymd}|${r.slot}`);
    if (done) return 'done';
    return t < now ? 'missed' : 'upcoming';
  };

  const nextUp = full.find((r) => state(r) === 'upcoming');

  const enable = async () => {
    setBusy(true);
    try {
      const s = await enableOnThisDevice(p, session!.user.id);
      setStatus(s);
      if (s === 'on') notify('Reminders on', Platform.OS === 'web' ? 'This browser will get Kai reminders, even when the tab is closed.' : 'Scheduled for the next 7 days. They refresh every time you open Kai.');
    } catch (e: any) {
      notify('Could not enable', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    await disableOnThisDevice().catch(() => {});
    setStatus(await deviceStatus());
    setBusy(false);
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading}>
      {/* This device */}
      <Card style={{ borderColor: status === 'on' ? tint(c.accent, 0.5) : c.border }}>
        <Row gap={12}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: status === 'on' ? c.accent : c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={status === 'on' ? 'notifications' : 'notifications-off-outline'} size={22} color={status === 'on' ? c.accentText : c.muted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }}>
              {status === 'on' ? 'Notifications are on for this device' : 'Notifications are off on this device'}
            </Text>
            <Muted>
              {status === 'needs-install'
                ? 'On iPhone: Safari → Share → Add to Home Screen, then open Kai from the icon and enable here.'
                : status === 'denied'
                  ? 'Notifications are blocked. Allow them in your browser / phone settings for Kai, then come back.'
                  : status === 'unsupported'
                    ? "This browser doesn't support push notifications. Try Chrome, Edge or the Android app."
                    : status === 'on'
                      ? Platform.OS === 'web'
                        ? 'Medicines, habit alarms, tasks, water and more will arrive even when Kai is closed.'
                        : 'Medicines and habit alarms ring on the loud "Alarms" channel; everything else is a normal notification.'
                      : 'Turn them on for medicine alarms, habit alarms, task deadlines, water breaks and more.'}
            </Muted>
          </View>
        </Row>
        {status === 'off' ? <Btn title="Enable notifications" icon="notifications" onPress={enable} loading={busy} /> : null}
        {status === 'on' ? <Btn title="Turn off on this device" variant="secondary" onPress={disable} loading={busy} /> : null}
      </Card>

      {/* Today */}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Today</H2>
          {nextUp ? <Muted>Next: {nextUp.label} · {fmt12(hhmm(nextUp.at))}</Muted> : null}
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {FILTERS.filter((f) => f.key === 'all' || full.some((r) => r.kind === f.key)).map((f) => (
            <Chip key={f.key} label={f.label} active={filter === f.key} onPress={() => setFilter(f.key)} />
          ))}
        </Row>
        {onPeriod && p.religion === 'muslim' ? (
          <Muted>You're on your period, so prayer reminders are paused and those days don't count against you.</Muted>
        ) : null}
        {schedule.length === 0 ? <Empty text="Nothing scheduled here today" icon="notifications-off-outline" /> : null}
        {schedule.map((r, i) => {
          const s = state(r);
          const color = s === 'done' ? c.accent : s === 'missed' ? c.danger : c.muted;
          return (
            <View key={r.key}>
              {i > 0 ? <Divider /> : null}
              <Pressable onPress={() => router.push(r.url as never)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Row gap={12} style={{ paddingVertical: 4 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 16, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={KIND_ICON[r.kind]} size={17} color={c.text} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '500' }}>{r.label}</Text>
                    <Muted>{fmt12(hhmm(r.at))}</Muted>
                  </View>
                  <Row gap={4}>
                    <Ionicons name={s === 'done' ? 'checkmark-circle' : s === 'missed' ? 'alert-circle' : 'time-outline'} size={18} color={color} />
                    <Text style={{ color, fontWeight: '500', fontSize: 12 }}>{s === 'done' ? 'Done' : s === 'missed' ? 'Missed' : 'Upcoming'}</Text>
                  </Row>
                </Row>
              </Pressable>
            </View>
          );
        })}
        {p.religion === 'muslim' && p.notif_prayers ? (
          <Muted style={{ fontSize: 12 }}>
            Prayer times: Egyptian General Authority method · {p.latitude != null ? 'your saved location' : 'Cairo (set your location in Settings)'}
          </Muted>
        ) : null}
      </Card>

      {/* Sent */}
      {sent.length ? (
        <Card>
          <H2>Recently sent</H2>
          {sent.map((n, i) => (
            <View key={n.slot}>
              {i > 0 ? <Divider /> : null}
              <Row gap={10} style={{ alignItems: 'flex-start' }}>
                <Ionicons name={slotIcon(n.slot, n.title)} size={18} color={c.muted} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  {/* the phone notification keeps its emoji; in the app a line icon replaces it */}
                  <Text style={{ color: c.text, fontWeight: '500' }}>{n.title.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '')}</Text>
                  <Muted>
                    {n.body} · {prettyDateTime(n.sent_at)}
                  </Muted>
                </View>
              </Row>
            </View>
          ))}
        </Card>
      ) : null}

      <Btn title="Notification settings" variant="ghost" icon="settings-outline" onPress={() => router.push('/settings')} />
    </Screen>
  );
}

function slotIcon(slot: string, title: string): React.ComponentProps<typeof Ionicons>['name'] {
  const k = `${slot} ${title}`.toLowerCase();
  if (/pray|fajr|dhuhr|asr|maghrib|isha|🕌/.test(k)) return 'moon-outline';
  if (/water|💧/.test(k)) return 'water-outline';
  if (/food|meal|🍽/.test(k)) return 'restaurant-outline';
  if (/weigh|⚖/.test(k)) return 'scale-outline';
  if (/med|💊/.test(k)) return 'medkit-outline';
  if (/task|due|📌|📋/.test(k)) return 'checkbox-outline';
  if (/habit/.test(k)) return 'leaf-outline';
  return 'notifications-outline';
}
