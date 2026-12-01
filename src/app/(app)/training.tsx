import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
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
  Label,
  Segmented,
  H2,
  IconBtn,
  Muted,
  notify,
  num,
  Row,
  Screen,
} from '@/components/ui';
import { toast } from '@/components/motion';
import { ExerciseBrowser, ExerciseDetail, ExercisePicker } from '@/components/training/ExerciseUI';
import { SplitTab } from '@/components/training/SplitTab';
import { useAuth } from '@/lib/auth';
import { lastNDays, prettyDate, today, weekday } from '@/lib/date';
import { fmtCompact, sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { suggestedDay, type Split, type SplitDay } from '@/lib/splits';
import { tint, useTheme } from '@/lib/theme';
import type { TrainingSet } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Tab = 'log' | 'exercises' | 'split';
let lastTab: Tab = 'log'; // remembered while the app is open

export default function TrainingScreen() {
  const [tab, setTabState] = useState<Tab>(lastTab);
  const setTab = (t: Tab) => {
    lastTab = t;
    setTabState(t);
  };
  const [date, setDate] = useState(today());
  const [split, setSplit] = useState<Split | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [detail, setDetail] = useState<string | null>(null);

  useLoader(async () => {
    const res = await supabase.from('training_splits').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(1);
    setSplit((must(res)[0] as Split) ?? null);
  }, []);

  if (tab === 'exercises')
    return (
      <View style={{ flex: 1 }}>
        <ExerciseBrowser onPick={(r) => setDetail(r[0])} header={<Tabs tab={tab} setTab={setTab} />} />
        <ExerciseDetail id={detail} onClose={() => setDetail(null)} />
      </View>
    );
  return (
    <Screen>
      <Tabs tab={tab} setTab={setTab} />
      {tab === 'log' ? (
        <>
          <DateStepper date={date} onChange={setDate} />
          <Training date={date} split={split} setSplit={setSplit} onRecent={setRecent} />
        </>
      ) : (
        <SplitTab split={split} onChange={setSplit} recent={recent} />
      )}
    </Screen>
  );
}

function Tabs({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  return (
    <Segmented<Tab>
      value={tab}
      onChange={setTab}
      options={[
        { value: 'log', label: 'Log' },
        { value: 'exercises', label: 'Exercises' },
        { value: 'split', label: 'My split' },
      ]}
    />
  );
}

function Training({ date, split, setSplit, onRecent }: { date: string; split: Split | null; setSplit: (s: Split) => void; onRecent: (r: string[]) => void }) {
  const c = useTheme();
  const { session } = useAuth();
  const [all, setAll] = useState<TrainingSet[]>([]);
  const [exercise, setExercise] = useState('');
  const [exerciseId, setExerciseId] = useState<string | undefined>();
  const [picking, setPicking] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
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
  useEffect(() => onRecent(recent), [recent, onRecent]);

  // split: today's day (picked or suggested)
  const day = split ? (split.last_day_date === date ? split.days.find((d) => d.id === split.last_day_id) : null) ?? suggestedDay(split, date) : null;
  const chooseDay = async (d: SplitDay) => {
    if (!split) return;
    setSplit({ ...split, last_day_id: d.id, last_day_date: date });
    await supabase.from('training_splits').update({ last_day_id: d.id, last_day_date: date }).eq('id', split.id);
  };
  const pick = (x: { id?: string; name: string }) => {
    setExercise(x.name);
    setExerciseId(x.id);
    setPicking(false);
  };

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
      .insert({ user_id: session!.user.id, log_date: date, exercise_name: exercise.trim(), weight: w, reps: r, exercise_id: exerciseId ?? null });
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    if (isPr && pr) toast(`New PR · ${exercise.trim()} ${w} × ${r}`, { icon: 'trophy' });
    else toast(`Set logged · ${w} × ${r}`, { icon: 'barbell' });
    setReps(''); // keep exercise + weight for the next set
    reload();
  };

  const remove = async (s: TrainingSet) => {
    if (!(await confirmAsync('Delete this set?'))) return;
    const { error } = await supabase.from('training').delete().eq('id', s.id);
    if (error) return notify('Delete failed', error.message);
    setAll((a) => a.filter((x) => x.id !== s.id));
    toast('Set deleted', { icon: 'trash' });
  };

  const volume = sum(todaySets, (s) => s.weight * s.reps);
  const week = lastNDays(7).map((d) => ({
    label: weekday(d).slice(0, 2),
    value: sum(all.filter((s) => s.log_date === d), (s) => s.weight * s.reps),
  }));

  return (
    <>
      {split && split.days.length ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Today's workout</H2>
            <Muted>{split.name}</Muted>
          </Row>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {split.days.map((d, i) => (
              <Chip key={d.id} label={`${i + 1}. ${d.name}`} active={day?.id === d.id} icon={d.rest ? 'bed-outline' : undefined} onPress={() => chooseDay(d)} />
            ))}
          </ScrollView>
          {day?.rest ? (
            <Muted>Rest day. Recovery is part of the plan: sleep, protein, a walk.</Muted>
          ) : day ? (
            day.exercises.length ? (
              day.exercises.map((e, k) => {
                const done = todaySets.filter((x) => x.exercise_name.trim().toLowerCase() === e.name.toLowerCase()).length;
                const active = e.name.toLowerCase() === exercise.trim().toLowerCase();
                const full = e.sets ? done >= e.sets : false;
                return (
                  <Pressable
                    key={`${e.name}-${k}`}
                    onPress={() => pick(e)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: active ? c.accent : c.border, backgroundColor: active ? tint(c.accent, 0.08) : c.cardAlt }}
                  >
                    <Ionicons name={full ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={full ? c.accent : c.muted} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: c.text, fontWeight: '500' }}>{e.name}</Text>
                      <Muted>
                        {done}/{e.sets ?? '–'} sets{e.reps ? ` · ${e.reps} reps` : ''}
                      </Muted>
                    </View>
                    {e.id ? <IconBtn name="information-circle-outline" color={c.muted} onPress={() => setDetail(e.id!)} label="How to do it" /> : null}
                  </Pressable>
                );
              })
            ) : (
              <Muted>No exercises on this day yet. Add them in My split.</Muted>
            )
          ) : null}
          <Muted>Tap an exercise to log it below. Tomorrow the next day is suggested automatically.</Muted>
        </Card>
      ) : null}

      <Card>
        <H2>Log a set</H2>
        <Label>Exercise</Label>
        <Row gap={8}>
          <Pressable
            onPress={() => setPicking(true)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: c.input }}
          >
            <Ionicons name="search" size={16} color={c.muted} />
            <Text style={{ color: exercise ? c.text : c.muted, flex: 1 }} numberOfLines={1}>
              {exercise || 'Pick from 2,000+ exercises'}
            </Text>
          </Pressable>
          {exerciseId ? <IconBtn name="information-circle-outline" color={c.accent} onPress={() => setDetail(exerciseId)} label="How to do it" /> : null}
        </Row>
        {recent.length ? (
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {recent.map((e) => (
              <Chip key={e} label={e} active={e.toLowerCase() === exercise.trim().toLowerCase()} onPress={() => pick({ name: e, id: all.find((x) => x.exercise_name === e)?.exercise_id ?? undefined })} />
            ))}
          </Row>
        ) : null}
        <Row gap={12}>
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
        {todaySets.length === 0 ? <Empty text="No sets logged for this day" icon="barbell-outline" /> : null}
        {todaySets.map((s, i) => {
          const best = prs.get(s.exercise_name.trim().toLowerCase());
          const isBest = best?.id === s.id;
          return (
            <View key={s.id}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '500' }}>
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
      <ExercisePicker visible={picking} onClose={() => setPicking(false)} onPick={pick} recent={recent} />
      <ExerciseDetail id={detail} onClose={() => setDetail(null)} />
    </>
  );
}
