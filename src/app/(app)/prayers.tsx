import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, DateStepper, H2, Muted, notify, Row, Screen, Stat } from '@/components/ui';
import { useAuth } from '@/lib/auth';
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
  const history = lastNDays(14);

  const { refreshing, reload } = useLoader(async () => {
    const from = [lastNDays(90)[0], date].sort()[0];
    const res = await supabase.from('prayers').select('*').gte('log_date', from).order('log_date');
    setRows(must(res));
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
  };

  const last7 = lastNDays(7);
  const done7 = last7.reduce((n, d) => n + prayersDone(rows.find((r) => r.log_date === d)), 0);
  const fajr7 = last7.filter((d) => rows.find((r) => r.log_date === d)?.fajr).length;

  if (profile?.religion !== 'muslim') return <Redirect href="/" />;

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <DateStepper date={date} onChange={setDate} />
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
                gap: 14,
                padding: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: on ? c.accent : c.border,
                backgroundColor: on ? c.accentSoft : c.cardAlt,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? c.accent : c.muted} />
              <Text style={{ color: c.text, fontSize: 17, fontWeight: '800', flex: 1 }}>{p.label}</Text>
              <Muted>{on ? 'Done' : 'Tap'}</Muted>
            </Pressable>
          );
        })}
      </Card>

      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        <Stat label="Full-day streak" value={`${prayerStreak(rows)}d`} icon="flame-outline" tone="good" />
        <Stat label="Last 7 days" value={`${done7}/35`} sub={`${Math.round((done7 / 35) * 100)}%`} icon="stats-chart-outline" />
        <Stat label="Fajr (7d)" value={`${fajr7}/7`} icon="sunny-outline" tone={fajr7 >= 6 ? 'good' : fajr7 <= 3 ? 'bad' : 'neutral'} />
      </Row>

      <Card>
        <H2>Last 14 days</H2>
        <View style={{ gap: 6 }}>
          <Row gap={6}>
            <View style={{ width: 64 }} />
            {PRAYERS.map((p) => (
              <Text key={p.key} style={{ flex: 1, textAlign: 'center', color: c.muted, fontSize: 11, fontWeight: '700' }}>
                {p.label.slice(0, 3)}
              </Text>
            ))}
          </Row>
          {[...history].reverse().map((d) => {
            const r = rows.find((x) => x.log_date === d);
            return (
              <Pressable key={d} onPress={() => setDate(d)}>
                <Row gap={6}>
                  <Text style={{ width: 64, color: d === date ? c.accent : c.muted, fontSize: 12, fontWeight: '700' }}>
                    {weekday(d)} {d.slice(8)}
                  </Text>
                  {PRAYERS.map((p) => (
                    <View
                      key={p.key}
                      style={{
                        flex: 1,
                        height: 16,
                        borderRadius: 5,
                        backgroundColor: r?.[p.key] ? c.accent : c.cardAlt,
                        borderWidth: 1,
                        borderColor: r?.[p.key] ? c.accent : c.border,
                      }}
                    />
                  ))}
                </Row>
              </Pressable>
            );
          })}
        </View>
      </Card>
    </Screen>
  );
}
