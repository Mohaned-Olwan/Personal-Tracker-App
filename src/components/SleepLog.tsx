import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import {
  Bars,
  Btn,
  Card,
  Chip,
  Field,
  H2,
  Muted,
  notify,
  num,
  Row,
} from '@/components/ui';
import { toast } from '@/components/motion';
import { fmt12, TimeField } from '@/components/pickers';
import { useAuth } from '@/lib/auth';
import { lastNDays, prettyDate, weekday } from '@/lib/date';
import { sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import type { SleepRow } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

export function SleepLog({ date }: { date: string }) {
  const c = useTheme();
  const { session } = useAuth();
  const [rows, setRows] = useState<SleepRow[]>([]);
  const [bed, setBed] = useState<string | null>(null);
  const [wake, setWake] = useState<string | null>(null);
  const [hours, setHours] = useState('');
  const [busy, setBusy] = useState(false);
  const days = lastNDays(14);

  const { reload } = useLoader(async () => {
    const from = [days[0], date].sort()[0];
    const res = await supabase.from('sleep').select('*').gte('log_date', from).order('log_date', { ascending: false });
    setRows(must(res));
  }, [date]);

  const cur = rows.find((r) => r.log_date === date);

  // Bedtime + wake time → hours, worked out for you (handles crossing midnight).
  const fromTimes = (b: string | null, w: string | null) => {
    if (!b || !w) return;
    const [bh, bm] = b.split(':').map(Number);
    const [wh, wm] = w.split(':').map(Number);
    let mins = wh * 60 + wm - (bh * 60 + bm);
    if (mins <= 0) mins += 24 * 60;
    setHours(String(Math.round((mins / 60) * 4) / 4));
  };

  const save = async () => {
    const h = num(hours);
    if (h <= 0 || h > 24) return notify('Hours must be between 0 and 24');
    setBusy(true);
    const { error } = await supabase
      .from('sleep')
      .upsert({ user_id: session!.user.id, log_date: date, sleep_start_time: bed, sleep_hours: h }, { onConflict: 'user_id,log_date' });
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    toast(`Sleep logged · ${h} h`, { icon: 'moon' });
    // clear the form once it's saved
    setBed(null);
    setWake(null);
    setHours('');
    reload();
  };

  const week = lastNDays(7).map((d) => ({
    label: weekday(d).slice(0, 2),
    value: Number(rows.find((r) => r.log_date === d)?.sleep_hours ?? 0),
  }));
  const logged = week.filter((w) => w.value > 0);
  const avg = logged.length ? sum(logged, (w) => w.value) / logged.length : 0;
  const bedtimes = rows.filter((r) => r.sleep_start_time).slice(0, 7).map((r) => fmt12(r.sleep_start_time!.slice(0, 5)));

  return (
    <>
      {cur ? (
        <Card>
          <Row gap={12}>
            <Ionicons name="moon-outline" size={18} color={c.muted} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }}>
                {Number(cur.sleep_hours)} h slept{cur.sleep_start_time ? ` · bed ${fmt12(cur.sleep_start_time.slice(0, 5))}` : ''}
              </Text>
              <Muted>Logged for {prettyDate(date)}. Saving again replaces it.</Muted>
            </View>
          </Row>
        </Card>
      ) : null}
      <Card>
        <H2>Log sleep</H2>
        <Muted>Log against the day you woke up. Pick bed and wake times and I'll work out the hours.</Muted>
        <Row gap={12}>
          <TimeField
            label="Bedtime"
            placeholder="Set"
            value={bed}
            defaultValue="23:00"
            onChange={(v) => {
              setBed(v);
              fromTimes(v, wake);
            }}
          />
          <TimeField
            label="Woke up"
            placeholder="Set"
            value={wake}
            defaultValue="07:00"
            onChange={(v) => {
              setWake(v);
              fromTimes(bed, v);
            }}
          />
        </Row>
        <Field label="Hours slept" value={hours} onChangeText={setHours} keyboardType="decimal-pad" placeholder="7.5" />
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {['6', '7', '7.5', '8'].map((h) => (
            <Chip key={h} label={`${h}h`} active={hours === h} onPress={() => setHours(h)} />
          ))}
        </Row>
        <Btn title="Save sleep" icon="moon" onPress={save} loading={busy} />
      </Card>
      <Card>
        <H2>Sleep · 7 days</H2>
        <Muted>
          avg {avg.toFixed(1)}h on {logged.length} logged nights{avg && avg < 7 ? ' — under 7h hurts recovery, focus and appetite control' : ''}
        </Muted>
        <Bars data={week} color={c.info} format={(v) => `${v.toFixed(1)}h`} />
        {bedtimes.length ? <Muted>Recent bedtimes: {bedtimes.join(' · ')}</Muted> : null}
      </Card>
    </>
  );
}
