import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import { LineChart } from '@/components/LineChart';
import {
  Btn,
  Card,
  confirmAsync,
  DateStepper,
  Divider,
  Empty,
  Field,
  H2,
  IconBtn,
  Muted,
  notify,
  num,
  Row,
  Screen,
  Segmented,
  Stat,
} from '@/components/ui';
import { toast } from '@/components/motion';
import { useAuth } from '@/lib/auth';
import { bmiCategory, calcBmi } from '@/lib/body';
import { addDays, prettyDate, today } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { MEASUREMENTS, type BodyLog } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Range = '30' | '90' | 'all';

export default function Body() {
  const c = useTheme();
  const { profile, session, updateProfile } = useAuth();
  const showMeasure = profile?.measurements_enabled !== false;
  const [rows, setRows] = useState<BodyLog[]>([]);
  const [date, setDate] = useState(today());
  const [range, setRange] = useState<Range>('90');
  const [weight, setWeight] = useState('');
  const [m, setM] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const { refreshing, reload, loading } = useLoader(async () => {
    const data: BodyLog[] = must(await supabase.from('body_logs').select('*').order('log_date', { ascending: true }).limit(2000));
    setRows(data);
  }, []);

  // load the selected day into the form
  const current = rows.find((r) => r.log_date === date);
  const formKey = `${date}|${current?.id ?? ''}`;
  const [loadedKey, setLoadedKey] = useState('');
  if (loadedKey !== formKey) {
    setLoadedKey(formKey);
    setWeight(current?.weight_kg != null ? String(current.weight_kg) : '');
    setM(Object.fromEntries(MEASUREMENTS.map((x) => [x.key, current?.[x.key] != null ? String(current[x.key]) : ''])));
  }

  const weighIns = rows.filter((r) => r.weight_kg != null);
  const latest = weighIns[weighIns.length - 1];
  const first = weighIns[0];
  const bmi = calcBmi(latest?.weight_kg ?? null, profile?.height_cm);
  const goal = profile?.target_weight_kg != null ? Number(profile.target_weight_kg) : null;

  const series = useMemo(() => {
    const from = range === 'all' ? '0000' : addDays(today(), -Number(range) + 1);
    return weighIns.filter((r) => r.log_date >= from).map((r) => ({ label: prettyDate(r.log_date), value: Number(r.weight_kg) }));
  }, [weighIns, range]);

  // 7-day average vs the 7 days before — smooths daily water swings
  const avg = (from: string, to: string) => {
    const v = weighIns.filter((r) => r.log_date >= from && r.log_date <= to).map((r) => Number(r.weight_kg));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const t = today();
  const thisWeek = avg(addDays(t, -6), t);
  const lastWeek = avg(addDays(t, -13), addDays(t, -7));
  const weekDelta = thisWeek != null && lastWeek != null ? thisWeek - lastWeek : null;

  const save = async () => {
    const w = weight ? num(weight) : null;
    if (w != null && (w < 25 || w > 400)) return notify('Weight in kg (25–400)');
    const meas = Object.fromEntries(MEASUREMENTS.map((x) => [x.key, m[x.key] ? num(m[x.key]) : null]));
    if (w == null && Object.values(meas).every((v) => v == null)) return notify('Enter your weight or a measurement');
    setBusy(true);
    const { error } = await supabase
      .from('body_logs')
      .upsert({ user_id: session!.user.id, log_date: date, weight_kg: w, ...(showMeasure ? meas : {}) }, { onConflict: 'user_id,log_date' });
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    // keep profile BMI in sync with the most recent weigh-in
    if (w != null && (!latest || date >= latest.log_date)) {
      const b = calcBmi(w, profile?.height_cm);
      if (b != null && b !== profile?.bmi) updateProfile({ bmi: b }).catch(() => {});
    }
    toast(w != null ? `Weigh-in saved · ${w} kg` : 'Measurements saved', { icon: 'scale' });
    reload();
  };

  const remove = async (r: BodyLog) => {
    if (!r.id || !(await confirmAsync(`Delete entry for ${prettyDate(r.log_date)}?`))) return;
    const { error } = await supabase.from('body_logs').delete().eq('id', r.id);
    if (error) return notify('Delete failed', error.message);
    reload();
  };

  const firstWithM = (k: keyof BodyLog) => rows.find((r) => r[k] != null);
  const lastWithM = (k: keyof BodyLog) => [...rows].reverse().find((r) => r[k] != null);

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading}>
      <Row gap={12} style={{ flexWrap: 'wrap' }}>
        <Stat label="Current" icon="scale-outline" value={latest ? `${Number(latest.weight_kg)} kg` : '—'} sub={latest ? prettyDate(latest.log_date) : 'no weigh-ins yet'} />
        <Stat
          label="7-day trend"
          icon="trending-down-outline"
          value={weekDelta != null ? `${weekDelta > 0 ? '+' : ''}${weekDelta.toFixed(1)} kg` : '—'}
          sub="avg vs previous week"
          tone={weekDelta == null ? 'neutral' : (goal != null && latest && goal < Number(latest.weight_kg)) === weekDelta < 0 ? 'good' : 'bad'}
        />
        <Stat
          label="To goal"
          icon="flag-outline"
          value={goal != null && latest ? `${Math.abs(Number(latest.weight_kg) - goal).toFixed(1)} kg` : '—'}
          sub={first && latest && first !== latest ? `${(Number(latest.weight_kg) - Number(first.weight_kg)).toFixed(1)} kg since start` : goal ? `goal ${goal} kg` : 'set a goal in Settings'}
        />
        <Stat label="BMI" icon="body-outline" value={bmi ? `${bmi}` : '—'} sub={bmiCategory(bmi)} />
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Weight</H2>
        </Row>
        <Segmented<Range>
          value={range}
          onChange={setRange}
          options={[
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
            { value: 'all', label: 'All' },
          ]}
        />
        {series.length >= 2 ? (
          <LineChart points={series} goal={goal} format={(v) => `${v.toFixed(1)}`} />
        ) : (
          <Empty text="Log at least two weigh-ins to see your trend" icon="analytics-outline" />
        )}
        <Muted>Weigh in daily, same time (after waking, before food). Judge the weekly average, not single days.</Muted>
      </Card>

      <Card>
        <H2>Log</H2>
        <DateStepper date={date} onChange={setDate} />
        <Field label="Weight (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder={latest ? String(Number(latest.weight_kg)) : '80.0'} />
        {showMeasure ? (
          <>
            <Muted>Measurements in cm (optional — weekly is enough)</Muted>
            <Row gap={12} style={{ flexWrap: 'wrap' }}>
              {MEASUREMENTS.map((x) => (
                <Field
                  key={x.key}
                  containerStyle={{ width: '47%', flexGrow: 1 }}
                  label={x.label}
                  value={m[x.key] ?? ''}
                  onChangeText={(v) => setM((s) => ({ ...s, [x.key]: v }))}
                  keyboardType="decimal-pad"
                />
              ))}
            </Row>
          </>
        ) : null}
        <Btn title={current ? 'Update entry' : 'Save'} onPress={save} loading={busy} />
      </Card>

      {showMeasure && rows.some((r) => MEASUREMENTS.some((x) => r[x.key] != null)) ? (
        <Card>
          <H2>Measurements</H2>
          {MEASUREMENTS.map((x) => {
            const a = firstWithM(x.key);
            const b = lastWithM(x.key);
            if (!b) return null;
            const d = a && b && a !== b ? Number(b[x.key]) - Number(a[x.key]) : null;
            return (
              <Row key={x.key} style={{ justifyContent: 'space-between' }}>
                <Text style={{ color: c.text, fontWeight: '500', flex: 1 }}>{x.label}</Text>
                <Text style={{ color: c.text, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{Number(b[x.key])} cm</Text>
                <Text style={{ color: d == null ? c.muted : d < 0 ? c.accent : c.warn, width: 80, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                  {d == null ? '—' : `${d > 0 ? '+' : ''}${d.toFixed(1)}`}
                </Text>
              </Row>
            );
          })}
          <Muted>Change since your first measurement</Muted>
        </Card>
      ) : null}

      <Card>
        <H2>History</H2>
        {rows.length === 0 ? <Empty text="No entries yet" icon="scale-outline" /> : null}
        {[...rows].reverse().slice(0, 30).map((r, i) => (
          <View key={r.id ?? r.log_date}>
            {i > 0 ? <Divider /> : null}
            <Row>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '500' }}>{r.weight_kg != null ? `${Number(r.weight_kg)} kg` : 'Measurements'}</Text>
                <Muted>{prettyDate(r.log_date)}</Muted>
              </View>
              <IconBtn name="create-outline" onPress={() => setDate(r.log_date)} label="Edit" />
              <IconBtn name="trash-outline" color={c.danger} onPress={() => remove(r)} label="Delete" />
            </Row>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
