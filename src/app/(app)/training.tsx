import Ionicons from '@expo/vector-icons/Ionicons';
import { ChipRow } from '@/components/ChipRow';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/typography';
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
import { isTimedName, suggestedDay, type Split, type SplitDay, type SplitExercise } from '@/lib/splits';
import { addDays } from '@/lib/date';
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
  const [timed, setTimed] = useState(false);
  const [minutes, setMinutes] = useState('');
  const [km, setKm] = useState('');
  const [swapFor, setSwapFor] = useState<string | null>(null);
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
      if (s.duration_min) continue; // timed sets have no weight PR
      const b = best.get(k.toLowerCase());
      if (!b || s.weight > b.weight || (s.weight === b.weight && s.reps > b.reps)) best.set(k.toLowerCase(), s);
    }
    return { recent: seen.slice(0, 10), prs: best };
  }, [all]);
  useEffect(() => onRecent(recent), [recent, onRecent]);

  // split: which day is today? Asked until you pick; the next day in order is suggested.
  const picked = split && split.last_day_date === date ? split.days.find((d) => d.id === split.last_day_id) ?? null : null;
  const suggested = split ? suggestedDay(split, date) : null;
  const day = picked;
  const chooseDay = async (d: SplitDay) => {
    if (!split) return;
    setSplit({ ...split, last_day_id: d.id, last_day_date: date });
    await supabase.from('training_splits').update({ last_day_id: d.id, last_day_date: date }).eq('id', split.id);
  };
  // swaps for this date only (the split itself stays the same)
  const swaps = split?.swaps?.[date] ?? {};
  const exercisesToday: (SplitExercise & { was?: string })[] = (day?.exercises ?? []).map((e) => (swaps[e.name] ? { ...e, ...swaps[e.name], was: e.name } : e));
  const saveSwaps = async (next: Record<string, SplitExercise>) => {
    if (!split) return;
    const cutoff = addDays(date, -14);
    const all = Object.fromEntries(Object.entries({ ...(split.swaps ?? {}), [date]: next }).filter(([d, v]) => d >= cutoff && Object.keys(v).length));
    setSplit({ ...split, swaps: all });
    await supabase.from('training_splits').update({ swaps: all }).eq('id', split.id);
  };
  const swapTo = (orig: string, x: { id?: string; name: string; timed?: boolean }) => {
    const o = day?.exercises.find((e) => e.name === orig);
    const t = x.timed ?? isTimedName(x.name);
    saveSwaps({ ...swaps, [orig]: { id: x.id, name: x.name, timed: t || undefined, sets: o?.sets, reps: t && !o?.timed ? '20 min' : o?.reps } });
    toast(`Swapped for today · ${x.name}`, { icon: 'swap-horizontal' });
  };
  const unswap = (orig: string) => {
    const { [orig]: _, ...rest } = swaps;
    saveSwaps(rest);
  };
  const pick = (x: { id?: string; name: string; timed?: boolean }) => {
    setExercise(x.name);
    setExerciseId(x.id);
    const past = all.find((s) => s.exercise_name.trim().toLowerCase() === x.name.trim().toLowerCase());
    setTimed(x.timed ?? (past ? !!past.duration_min : isTimedName(x.name)));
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
    if (timed) {
      const m = num(minutes);
      if (!m) return notify('Time required', 'How many minutes?');
      const d = num(km) || null;
      setBusy(true);
      const { error } = await supabase.from('training').insert({ user_id: session!.user.id, log_date: date, exercise_name: exercise.trim(), weight: 0, reps: 0, duration_min: m, distance_km: d, exercise_id: exerciseId ?? null });
      setBusy(false);
      if (error) return notify('Save failed', error.message);
      toast(`Logged · ${fmtTime(m)}${d ? ` · ${d} km` : ''}`, { icon: 'stopwatch-outline' });
      setMinutes('');
      setKm('');
      reload();
      return;
    }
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
  const cardioMin = sum(todaySets, (s) => Number(s.duration_min ?? 0));
  const week = lastNDays(7).map((d) => ({
    label: weekday(d).slice(0, 2),
    value: sum(all.filter((s) => s.log_date === d), (s) => s.weight * s.reps),
  }));

  return (
    <>
      {split && split.days.length ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>{day ? "Today's workout" : 'Which day is today?'}</H2>
            <Muted>{split.name}</Muted>
          </Row>
          <ChipRow>
            {split.days.map((d, i) => (
              <Chip
                key={d.id}
                label={`${i + 1}. ${d.name}${!day && suggested?.id === d.id ? ' · next' : ''}`}
                active={day?.id === d.id}
                icon={d.rest ? 'bed-outline' : undefined}
                onPress={() => chooseDay(d)}
              />
            ))}
          </ChipRow>
          {!day ? (
            <>
              <Muted>Pick the day of your split you're doing{date === today() ? ' today' : ' on this date'}.</Muted>
              {suggested ? <Btn small title={`Use ${suggested.name}`} icon="checkmark" variant="secondary" onPress={() => chooseDay(suggested)} /> : null}
            </>
          ) : day.rest ? (
            <Muted>Rest day. Recovery is part of the plan: sleep, protein, a walk.</Muted>
          ) : exercisesToday.length ? (
            exercisesToday.map((e, k) => {
              const done = todaySets.filter((x) => x.exercise_name.trim().toLowerCase() === e.name.toLowerCase()).length;
              const active = e.name.toLowerCase() === exercise.trim().toLowerCase();
              const full = e.sets ? done >= e.sets : false;
              return (
                <Pressable
                  key={`${e.was ?? e.name}-${k}`}
                  onPress={() => pick(e)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingLeft: 12, paddingRight: 4, borderRadius: 12, borderWidth: 1, borderColor: active ? c.accent : c.border, backgroundColor: active ? tint(c.accent, 0.08) : c.cardAlt }}
                >
                  <Ionicons name={full ? 'checkmark-circle' : e.timed ? 'stopwatch-outline' : 'ellipse-outline'} size={20} color={full ? c.accent : c.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '500' }}>{e.name}</Text>
                    <Muted numberOfLines={1}>
                      {done}/{e.sets ?? '–'} {e.timed ? (e.sets === 1 ? 'session' : 'rounds') : 'sets'}
                      {e.reps ? ` · ${e.reps}${e.timed || /[a-z]/i.test(e.reps) ? '' : ' reps'}` : ''}
                    </Muted>
                    {e.was ? <Muted numberOfLines={1} style={{ fontSize: 12 }}>Today only · instead of {e.was}</Muted> : null}
                  </View>
                  {e.was ? (
                    <IconBtn name="arrow-undo-outline" color={c.muted} onPress={() => unswap(e.was!)} label={`Back to ${e.was}`} />
                  ) : (
                    <IconBtn name="swap-horizontal" color={c.muted} onPress={() => setSwapFor(e.name)} label={`Swap ${e.name} for today`} />
                  )}
                  {e.id ? <IconBtn name="information-circle-outline" color={c.muted} onPress={() => setDetail(e.id!)} label="How to do it" /> : null}
                </Pressable>
              );
            })
          ) : (
            <Muted>No exercises on this day yet. Add them in My split.</Muted>
          )}
          {day && !day.rest ? <Muted>Tap an exercise to log it. The swap icon changes it for today only.</Muted> : null}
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
        <Segmented<'reps' | 'time'>
          value={timed ? 'time' : 'reps'}
          onChange={(v) => setTimed(v === 'time')}
          options={[
            { value: 'reps', label: 'Weight × reps' },
            { value: 'time', label: 'Time' },
          ]}
        />
        {timed ? (
          <Row gap={12}>
            <Field containerStyle={{ flex: 1 }} label="Minutes" value={minutes} onChangeText={setMinutes} keyboardType="decimal-pad" placeholder="0" />
            <Field containerStyle={{ flex: 1 }} label="Distance (km, optional)" value={km} onChangeText={setKm} keyboardType="decimal-pad" placeholder="–" />
          </Row>
        ) : (
          <Row gap={12}>
            <Field containerStyle={{ flex: 1 }} label="Weight (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="0" />
            <Field containerStyle={{ flex: 1 }} label="Reps" value={reps} onChangeText={setReps} keyboardType="number-pad" placeholder="0" />
          </Row>
        )}
        {timed && lastSets.length ? <Muted>Last ({prettyDate(lastDate!)}): {lastSets.map(setText).join(', ')}</Muted> : null}
        {!timed && pr ? (
          <Muted>
            PR: {pr.weight} kg × {pr.reps} ({prettyDate(pr.log_date)})
            {lastSets.length ? `  ·  Last (${prettyDate(lastDate!)}): ${lastSets.map(setText).join(', ')}` : ''}
          </Muted>
        ) : null}
        <Btn title="Log set" icon="add" onPress={log} loading={busy} />
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Sets</H2>
          <Muted>
            {todaySets.length} {todaySets.length === 1 ? 'set' : 'sets'}{volume ? ` · ${fmtCompact(volume)} volume` : ''}{cardioMin ? ` · ${fmtTime(cardioMin)}` : ''}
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
                  <Muted>{setText(s)}</Muted>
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
      <ExercisePicker
        visible={!!swapFor}
        onClose={() => setSwapFor(null)}
        onPick={(x) => {
          if (swapFor) swapTo(swapFor, x);
          setSwapFor(null);
        }}
        recent={recent}
      />
      <ExerciseDetail id={detail} onClose={() => setDetail(null)} />
    </>
  );
}

const fmtTime = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${Math.round(m % 60)}m` : m < 1 ? `${Math.round(m * 60)} sec` : `${+m.toFixed(1)} min`);
/** "60 kg × 8" or "25 min · 4 km" */
const setText = (s: TrainingSet) => (s.duration_min ? `${fmtTime(Number(s.duration_min))}${s.distance_km ? ` · ${s.distance_km} km` : ''}` : `${s.weight} kg × ${s.reps}`);
