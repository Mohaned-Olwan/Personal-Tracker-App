import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import {
  Bars,
  Btn,
  Card,
  Chip,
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
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { lastNDays, normalizeTime, prettyDate, today, weekday } from '@/lib/date';
import { fmtCompact, sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import type { SleepRow, TrainingSet } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Tab = 'training' | 'sleep';

export default function TrainingSleep() {
  const [tab, setTab] = useState<Tab>('training');
  const [date, setDate] = useState(today());
  return (
    <Screen>
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'training', label: 'Training' },
          { value: 'sleep', label: 'Sleep' },
        ]}
      />
      <DateStepper date={date} onChange={setDate} />
      {tab === 'training' ? <Training date={date} /> : <Sleep date={date} />}
    </Screen>
  );
}

function Training({ date }: { date: string }) {
  const c = useTheme();
  const { session } = useAuth();
  const [all, setAll] = useState<TrainingSet[]>([]);
  const [exercise, setExercise] = useState('');
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [busy, setBusy] = useState(false);

  const { reload } = useLoader(async () => {
    const res = await supabase.from('training').select('*').order('created_at', { ascending: false }).limit(2000);
    setAll(must(res));
  }, []);

  const todaySets = all.filter((s) => s.log_date === date).sort((a, b) => a.created_at.localeCompare(b.created_at));

  const { recent, prs } = useMemo(() => {
    const seen: string[] = [];
    const best = new Map<string, TrainingSet>();
    for (const s of all) {
      const k = s.exercise_name.trim();
      if (!seen.includes(k)) seen.push(k);
      const b = best.get(k.toLowerCase());
      if (!b || s.weight > b.weight || (s.weight === b.weight && s.reps > b.reps)) best.set(k.toLowerCase(), s);
    }
    return { recent: seen.slice(0, 10), prs: best };
  }, [all]);

  const pr = exercise ? prs.get(exercise.trim().toLowerCase()) : undefined;
  const lastSession = exercise
    ? all.filter((s) => s.exercise_name.trim().toLowerCase() === exercise.trim().toLowerCase() && s.log_date !== date)
    : [];
  const lastDate = lastSession[0]?.log_date;
  const lastSets = lastDate ? lastSession.filter((s) => s.log_date === lastDate).reverse() : [];

  const log = async () => {
    if (!exercise.trim()) return notify('Exercise name required');
    if (!num(reps)) return notify('Reps required');
    setBusy(true);
    const w = num(weight);
    const r = Math.round(num(reps));
    const isPr = !pr || w > pr.weight || (w === pr.weight && r > pr.reps);
    const { error } = await supabase
      .from('training')
      .insert({ user_id: session!.user.id, log_date: date, exercise_name: exercise.trim(), weight: w, reps: r });
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    if (isPr && pr) notify('New PR', `${exercise.trim()}: ${w} × ${r}`);
    reload(); // keep exercise + weight filled for the next set
  };

  const remove = async (s: TrainingSet) => {
    if (!(await confirmAsync('Delete this set?'))) return;
    const { error } = await supabase.from('training').delete().eq('id', s.id);
    if (error) return notify('Delete failed', error.message);
    setAll((a) => a.filter((x) => x.id !== s.id));
  };

  const volume = sum(todaySets, (s) => s.weight * s.reps);
  const week = lastNDays(7).map((d) => ({
    label: weekday(d).slice(0, 2),
    value: sum(all.filter((s) => s.log_date === d), (s) => s.weight * s.reps),
  }));

  return (
    <>
      <Card>
        <H2>Log a set</H2>
        <Field label="Exercise" value={exercise} onChangeText={setExercise} placeholder="Bench press" autoCapitalize="words" />
        {recent.length ? (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {recent.map((e) => (
              <Chip key={e} label={e} active={e.toLowerCase() === exercise.trim().toLowerCase()} onPress={() => setExercise(e)} />
            ))}
          </Row>
        ) : null}
        <Row gap={10}>
          <Field containerStyle={{ flex: 1 }} label="Weight (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="0" />
          <Field containerStyle={{ flex: 1 }} label="Reps" value={reps} onChangeText={setReps} keyboardType="number-pad" placeholder="0" />
        </Row>
        {pr ? (
          <Muted>
            PR: {pr.weight} kg × {pr.reps} ({prettyDate(pr.log_date)})
            {lastSets.length ? `  ·  Last (${prettyDate(lastDate!)}): ${lastSets.map((s) => `${s.weight}×${s.reps}`).join(', ')}` : ''}
          </Muted>
        ) : null}
        <Btn title="Log set" icon="add" onPress={log} loading={busy} />
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Sets</H2>
          <Muted>
            {todaySets.length} sets · {fmtCompact(volume)} volume
          </Muted>
        </Row>
        {todaySets.length === 0 ? <Empty text="No sets logged for this day." icon="barbell-outline" /> : null}
        {todaySets.map((s, i) => {
          const best = prs.get(s.exercise_name.trim().toLowerCase());
          const isBest = best?.id === s.id;
          return (
            <View key={s.id}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>
                    {s.exercise_name} {isBest ? <Text style={{ color: c.warn }}> PR</Text> : null}
                  </Text>
                  <Muted>
                    {s.weight} kg × {s.reps}
                  </Muted>
                </View>
                <IconBtn name="trash-outline" color={c.danger} onPress={() => remove(s)} label="Delete set" />
              </Row>
            </View>
          );
        })}
      </Card>

      <Card>
        <H2>Volume · 7 days</H2>
        <Bars data={week} color={c.warn} format={fmtCompact} />
      </Card>

      {prs.size ? (
        <Card>
          <H2>Personal records</H2>
          {[...prs.values()]
            .sort((a, b) => b.log_date.localeCompare(a.log_date))
            .slice(0, 12)
            .map((p) => (
              <Row key={p.id} style={{ justifyContent: 'space-between' }}>
                <Text style={{ color: c.text, fontWeight: '600', flex: 1 }}>{p.exercise_name}</Text>
                <Muted>
                  {p.weight} kg × {p.reps} · {prettyDate(p.log_date)}
                </Muted>
              </Row>
            ))}
        </Card>
      ) : null}
    </>
  );
}

function Sleep({ date }: { date: string }) {
  const c = useTheme();
  const { session } = useAuth();
  const [rows, setRows] = useState<SleepRow[]>([]);
  const [bed, setBed] = useState('');
  const [hours, setHours] = useState('');
  const [busy, setBusy] = useState(false);
  const days = lastNDays(14);

  const { reload } = useLoader(async () => {
    const from = [days[0], date].sort()[0];
    const res = await supabase.from('sleep').select('*').gte('log_date', from).order('log_date', { ascending: false });
    const data: SleepRow[] = must(res);
    setRows(data);
    const cur = data.find((r) => r.log_date === date);
    setBed(cur?.sleep_start_time?.slice(0, 5) ?? '');
    setHours(cur?.sleep_hours != null ? String(cur.sleep_hours) : '');
  }, [date]);

  const save = async () => {
    const t = bed ? normalizeTime(bed) : null;
    if (bed && !t) return notify('Bedtime must be HH:MM (24h), e.g. 05:30');
    const h = num(hours);
    if (h <= 0 || h > 24) return notify('Hours must be between 0 and 24');
    setBusy(true);
    const { error } = await supabase
      .from('sleep')
      .upsert({ user_id: session!.user.id, log_date: date, sleep_start_time: t, sleep_hours: h }, { onConflict: 'user_id,log_date' });
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    reload();
  };

  const week = lastNDays(7).map((d) => ({
    label: weekday(d).slice(0, 2),
    value: Number(rows.find((r) => r.log_date === d)?.sleep_hours ?? 0),
  }));
  const logged = week.filter((w) => w.value > 0);
  const avg = logged.length ? sum(logged, (w) => w.value) / logged.length : 0;
  const bedtimes = rows.filter((r) => r.sleep_start_time).slice(0, 7).map((r) => r.sleep_start_time!.slice(0, 5));

  return (
    <>
      <Card>
        <H2>Log sleep</H2>
        <Muted>Log against the day you woke up. Night shift? Bedtime like 05:30 is fine.</Muted>
        <Row gap={10}>
          <Field containerStyle={{ flex: 1 }} label="Bedtime (24h)" value={bed} onChangeText={setBed} placeholder="23:30" autoCorrect={false} />
          <Field containerStyle={{ flex: 1 }} label="Hours slept" value={hours} onChangeText={setHours} keyboardType="decimal-pad" placeholder="7.5" />
        </Row>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {['6', '7', '7.5', '8'].map((h) => (
            <Chip key={h} label={`${h}h`} active={hours === h} onPress={() => setHours(h)} />
          ))}
        </Row>
        <Btn title="Save sleep" onPress={save} loading={busy} />
      </Card>
      <Card>
        <H2>Sleep · 7 days</H2>
        <Muted>
          avg {avg.toFixed(1)}h on {logged.length} logged nights{avg && avg < 7 ? ' — under 7h kills recovery and appetite control' : ''}
        </Muted>
        <Bars data={week} color={c.info} format={(v) => `${v.toFixed(1)}h`} />
        {bedtimes.length ? <Muted>Recent bedtimes: {bedtimes.join(' · ')}</Muted> : null}
      </Card>
    </>
  );
}
