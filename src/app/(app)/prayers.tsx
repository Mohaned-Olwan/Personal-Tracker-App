import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
import { Card, DateStepper, H2, Muted, notify, Row, Screen, Stat } from '@/components/ui';
import { toast } from '@/components/motion';
import { useAuth } from '@/lib/auth';
import { periodDaySet } from '@/lib/reminders';
import { lastNDays, today, weekday } from '@/lib/date';
import { prayersDone, prayerStreak } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { PRAYERS, type PrayerKey, type PrayerRow } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

const blank = (log_date: string): PrayerRow => ({ log_date, fajr: false, duhr: false, asr: false, maghreb: false, ishaa: false });

export default function Prayers() {
  const c = useTheme();
  const { session, profile } = useAuth();
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState<PrayerRow[]>([]);
  const [excused, setExcused] = useState<Set<string>>(new Set());
  const history = lastNDays(14);

  const { refreshing, reload, loading } = useLoader(async () => {
    const from = [lastNDays(90)[0], date].sort()[0];
    const [res, cy] = await Promise.all([
      supabase.from('prayers').select('*').gte('log_date', from).order('log_date'),
      profile?.gender === 'female'
        ? supabase.from('period_cycles').select('start_date,end_date').gte('start_date', [lastNDays(110)[0], date].sort()[0])
        : Promise.resolve({ data: [] }),
    ]);
    setRows(must(res));
    setExcused(periodDaySet((cy.data as { start_date: string; end_date: string | null }[]) ?? [], profile?.period_length_days ?? 5));
  }, [date]);

  const cur = rows.find((r) => r.log_date === date) ?? blank(date);

  const toggle = async (key: PrayerKey) => {
    const next = { ...cur, [key]: !cur[key] };
    setRows((rs) => [...rs.filter((r) => r.log_date !== date), next]);
    const { id: _id, ...row } = next;
    const { error } = await supabase
      .from('prayers')
      .upsert({ ...row, user_id: session!.user.id }, { onConflict: 'user_id,log_date' });
    if (error) notify('Save failed', error.message);
    else if (!cur[key]) toast(prayersDone(next) === 5 ? 'All 5 prayed — مبارك' : `${PRAYERS.find((p) => p.key === key)?.label} logged`, { icon: 'moon' });
  };

  // Period days don't count for or against her.
  const last7 = lastNDays(7).filter((d) => !excused.has(d));
  const done7 = last7.reduce((n, d) => n + prayersDone(rows.find((r) => r.log_date === d)), 0);
  const fajr7 = last7.filter((d) => rows.find((r) => r.log_date === d)?.fajr).length;
  const isExcused = excused.has(date);

  if (profile?.religion !== 'muslim') return <Redirect href="/" />;

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading}>
      <DateStepper date={date} onChange={setDate} />
      {isExcused ? (
        <Card style={{ borderColor: '#F43F5E66' }}>
          <Row gap={12}>
            <Ionicons name="flower" size={22} color="#F43F5E" />
            <View style={{ flex: 1 }}>
              <H2>Excused today</H2>
              <Muted>You're on your period, so prayers are paused. This day won't count against your streak or stats, and there are no prayer reminders.</Muted>
            </View>
          </Row>
        </Card>
      ) : null}
      {!isExcused ? (
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{prayersDone(cur)}/5 prayed</H2>
          {prayersDone(cur) === 5 ? <Ionicons name="checkmark-done-circle" size={24} color={c.accent} /> : null}
        </Row>
        {PRAYERS.map((p) => {
          const on = cur[p.key];
          return (
            <Pressable
              key={p.key}
              onPress={() => toggle(p.key)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 16,
                padding: 16,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: on ? c.accent : c.border,
                backgroundColor: on ? c.accentSoft : c.cardAlt,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? c.accent : c.muted} />
              <Text style={{ color: c.text, fontSize: 17, fontWeight: '600', flex: 1 }}>{p.label}</Text>
              <Muted>{on ? 'Done' : 'Tap'}</Muted>
            </Pressable>
          );
        })}
      </Card>
      ) : null}

      <Row gap={12} style={{ flexWrap: 'wrap' }}>
        <Stat label="Full-day streak" value={`${prayerStreak(rows, excused)}d`} icon="flame-outline" tone="good" />
        <Stat label="Last 7 days" value={`${done7}/${last7.length * 5}`} sub={last7.length ? `${Math.round((done7 / (last7.length * 5)) * 100)}%` : 'excused'} icon="stats-chart-outline" />
        <Stat label="Fajr (7d)" value={`${fajr7}/${last7.length}`} icon="sunny-outline" tone={fajr7 >= last7.length - 1 ? 'good' : fajr7 <= last7.length / 2 ? 'bad' : 'neutral'} />
      </Row>

      <Card>
        <H2>Last 14 days</H2>
        <View style={{ gap: 8 }}>
          <Row gap={8}>
            <View style={{ width: 64 }} />
            {PRAYERS.map((p) => (
              <Text key={p.key} style={{ flex: 1, textAlign: 'center', color: c.muted, fontSize: 11, fontWeight: '500' }}>
                {p.label.slice(0, 3)}
              </Text>
            ))}
          </Row>
          {[...history].reverse().map((d) => {
            const r = rows.find((x) => x.log_date === d);
            return (
              <Pressable key={d} onPress={() => setDate(d)}>
                <Row gap={8}>
                  <Text style={{ width: 64, color: d === date ? c.accent : c.muted, fontSize: 12, fontWeight: '500' }}>
                    {weekday(d)} {d.slice(8)}
                  </Text>
                  {PRAYERS.map((p) => {
                    const ex = excused.has(d);
                    return (
                      <View
                        key={p.key}
                        style={{
                          flex: 1,
                          height: 16,
                          borderRadius: 5,
                          backgroundColor: ex ? '#F43F5E33' : r?.[p.key] ? c.accent : c.cardAlt,
                          borderWidth: 1,
                          borderColor: ex ? '#F43F5E55' : r?.[p.key] ? c.accent : c.border,
                        }}
                      />
                    );
                  })}
                </Row>
              </Pressable>
            );
          })}
        </View>
      </Card>
    </Screen>
  );
}
