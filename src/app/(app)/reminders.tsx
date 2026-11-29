import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Btn, Card, Divider, Empty, H2, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { prettyDateTime } from '@/lib/date';
import {
  calendarToday,
  daySchedule,
  deviceStatus,
  disableOnThisDevice,
  enableOnThisDevice,
  hhmm,
  type DeviceStatus,
  type Reminder,
} from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { useLoader } from '@/lib/useLoader';

const KIND_ICON = { prayer: 'moon', food: 'restaurant', weight: 'scale' } as const;

export default function Reminders() {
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

  useEffect(() => {
    deviceStatus().then(setStatus).catch(() => setStatus('unsupported'));
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const { refreshing, reload } = useLoader(async () => {
    const [pr, cal, body, log] = await Promise.all([
      supabase.from('prayers').select('*').eq('log_date', ymd).maybeSingle(),
      supabase.from('calories').select('created_at').gte('created_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
      supabase.from('body_logs').select('id').eq('log_date', ymd).not('weight_kg', 'is', null),
      supabase.from('notification_log').select('slot,title,body,sent_at').order('sent_at', { ascending: false }).limit(10),
    ]);
    setPrayed((pr.data as Record<string, boolean>) ?? {});
    setMealTimes((cal.data ?? []).map((r: { created_at: string }) => new Date(r.created_at).getTime()));
    setWeighed(!!body.data?.length);
    setSent(log.data ?? []);
  }, [ymd]);

  const schedule = daySchedule(p, ymd);

  const state = (r: Reminder): 'done' | 'missed' | 'upcoming' => {
    const done =
      r.kind === 'prayer'
        ? !!prayed[r.key.split(':').pop()!]
        : r.kind === 'weight'
          ? weighed
          : mealTimes.some((t) => t >= r.at.getTime() - 3 * 3600_000 && t <= r.at.getTime() + 3 * 3600_000);
    if (done) return 'done';
    return r.at.getTime() < now ? 'missed' : 'upcoming';
  };

  const nextUp = schedule.find((r) => state(r) === 'upcoming');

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
    <Screen refreshing={refreshing} onRefresh={reload}>
      {/* This device */}
      <Card style={{ borderColor: status === 'on' ? tint(c.accent, 0.5) : c.border }}>
        <Row gap={12}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: status === 'on' ? c.accent : c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={status === 'on' ? 'notifications' : 'notifications-off-outline'} size={22} color={status === 'on' ? c.accentText : c.muted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>
              {status === 'on' ? 'Reminders are on for this device' : 'Reminders are off on this device'}
            </Text>
            <Muted>
              {status === 'needs-install'
                ? 'On iPhone: Safari → Share → Add to Home Screen, then open Kai from the icon and enable here.'
                : status === 'denied'
                  ? 'Notifications are blocked. Allow them in your browser / phone settings for Kai, then come back.'
                  : status === 'unsupported'
                    ? "This browser doesn't support push notifications. Try Chrome, Edge or the Android app."
                    : status === 'on'
                      ? 'Prayer, food and weigh-in reminders will arrive even when Kai is closed.'
                      : 'Turn them on to get prayer times, food check-ins and your morning weigh-in.'}
            </Muted>
          </View>
        </Row>
        {status === 'off' ? <Btn title="Enable reminders" icon="notifications" onPress={enable} loading={busy} /> : null}
        {status === 'on' ? <Btn title="Turn off on this device" variant="secondary" onPress={disable} loading={busy} /> : null}
      </Card>

      {/* Today */}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Today</H2>
          {nextUp ? <Muted>Next: {nextUp.label} at {hhmm(nextUp.at)}</Muted> : null}
        </Row>
        {schedule.length === 0 ? <Empty text="All reminders are switched off. Turn some on in Settings." icon="notifications-off-outline" /> : null}
        {schedule.map((r, i) => {
          const s = state(r);
          const color = s === 'done' ? c.accent : s === 'missed' ? c.danger : c.muted;
          return (
            <View key={r.key}>
              {i > 0 ? <Divider /> : null}
              <Pressable onPress={() => router.push(r.url as never)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Row gap={12} style={{ paddingVertical: 4 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={KIND_ICON[r.kind]} size={17} color={c.text} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '700' }}>{r.label}</Text>
                    <Muted>{hhmm(r.at)}</Muted>
                  </View>
                  <Row gap={4}>
                    <Ionicons name={s === 'done' ? 'checkmark-circle' : s === 'missed' ? 'alert-circle' : 'time-outline'} size={18} color={color} />
                    <Text style={{ color, fontWeight: '700', fontSize: 12 }}>{s === 'done' ? 'Done' : s === 'missed' ? 'Missed' : 'Upcoming'}</Text>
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
              <Text style={{ color: c.text, fontWeight: '700' }}>{n.title}</Text>
              <Muted>
                {n.body} · {prettyDateTime(n.sent_at)}
              </Muted>
            </View>
          ))}
        </Card>
      ) : null}

      <Btn title="Reminder settings" variant="ghost" icon="settings-outline" onPress={() => router.push('/settings')} />
    </Screen>
  );
}
