import Ionicons from '@expo/vector-icons/Ionicons';
import { ChipRow } from '@/components/ChipRow';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View , StyleSheet } from 'react-native';
import { Text } from '@/components/typography';
import { ProgressRing } from '@/components/charts';
import { Celebrate, CountUp, FadeIn, tap, toast } from '@/components/motion';
import { LinearGradient } from 'expo-linear-gradient';
import { fmt12 } from '@/components/pickers';
import { Card, H2, Muted, notify, Progress, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { analyze, cycleHeadline } from '@/lib/cycle';
import { lastNDays, prettyDate, today } from '@/lib/date';
import { moduleOn, type ModuleKey } from '@/lib/nav';
import { calendarToday, daySchedule, hhmm, loadScheduleCtx, periodDaySet, type Reminder } from '@/lib/reminders';
import { cleanStreak, fmtMoney, prayersDone, prayerStreak, sum } from '@/lib/stats';
import { nextTopic, type LearningRoadmap, type ProgressRow } from '@/lib/learning';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import {
  hasGoals,
  PRAYERS,
  type Debt,
  type Habit,
  type HabitStopLog,
  type HabitToStop,
  type Medication,
  type PeriodCycle,
  type PrayerRow,
  type Task,
} from '@/lib/types';
import { isDueOn, weekStartOf } from '@/lib/habitSchedule';
import { must, useLoader } from '@/lib/useLoader';
import { syncWidget } from '@/widgets/sync';

type Data = {
  kcal: number;
  protein: number;
  mealsToday: number;
  water: number;
  habitsTotal: number;
  habitsDone: number;
  meds: Medication[];
  medTaken: Set<string>;
  tasks: Task[];
  prayers: PrayerRow[];
  sleepLast: { hours: number; date: string } | null;
  weights: { log_date: string; weight_kg: number }[];
  monthNet: number;
  debts: Debt[];
  cycles: PeriodCycle[];
  stops: HabitToStop[];
  stopLogs: HabitStopLog[];
  upNext: Reminder[];
  learning: { roadmaps: number; doneThisWeek: number; next: string | null };
};
const EMPTY: Data = {
  kcal: 0, protein: 0, mealsToday: 0, water: 0, habitsTotal: 0, habitsDone: 0, meds: [], medTaken: new Set(), tasks: [],
  prayers: [], sleepLast: null, weights: [], monthNet: 0, debts: [], cycles: [], stops: [], stopLogs: [], upNext: [],
  learning: { roadmaps: 0, doneThisWeek: 0, next: null },
};

const longDate = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Home() {
  const c = useTheme();
  const { profile, session } = useAuth();
  const p = profile!;
  const uid = session!.user.id;
  const t = today();
  const cal = calendarToday();
  const [d, setD] = useState<Data>(EMPTY);
  const on = (k: ModuleKey) => moduleOn(p, k);

  const { refreshing, reload, loading } = useLoader(async () => {
    const month = t.slice(0, 7) + '-01';
    const [meals, water, habits, hlogs, meds, mlogs, tasks, prayers, sleep, weights, fin, debts, cycles, stops, stopLogs, ctx, lroads, lprog] =
      await Promise.all([
        supabase.from('calories').select('calories,protein').eq('log_date', t),
        supabase.from('water_logs').select('amount_ml').eq('log_date', t),
        supabase.from('habits').select('*').eq('is_active', true),
        supabase.from('habit_logs').select('habit_id,log_date').gte('log_date', weekStartOf(t)).lte('log_date', t).eq('completed', true),
        supabase.from('medications').select('*').eq('is_active', true),
        supabase.from('med_logs').select('med_id,slot_time').eq('log_date', cal),
        supabase.from('tasks').select('*').eq('is_completed', false),
        supabase.from('prayers').select('*').gte('log_date', lastNDays(90)[0]),
        supabase.from('sleep').select('log_date,sleep_hours').order('log_date', { ascending: false }).limit(1),
        supabase.from('body_logs').select('log_date,weight_kg').not('weight_kg', 'is', null).gte('log_date', lastNDays(60)[0]).order('log_date'),
        supabase.from('finance').select('income,expenses').gte('log_date', month),
        supabase.from('debts').select('*').eq('is_settled', false),
        p.gender === 'female' ? supabase.from('period_cycles').select('id,start_date,end_date').order('start_date') : Promise.resolve({ data: [], error: null }),
        supabase.from('habits_to_stop').select('*').eq('is_active', true),
        supabase.from('habit_stop_logs').select('*'),
        loadScheduleCtx(p).catch(() => null),
        moduleOn(p, 'learning') ? supabase.from('learning_roadmaps').select('*').eq('is_active', true).order('updated_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
        moduleOn(p, 'learning') ? supabase.from('learning_progress').select('roadmap_id,topic_id,status,updated_at').limit(5000) : Promise.resolve({ data: [], error: null }),
      ]);
    const lr = (lroads.data ?? []) as LearningRoadmap[];
    const lp = (lprog.data ?? []) as ProgressRow[];
    const weekAgo = Date.now() - 7 * 86400_000;
    const now = Date.now();
    const sched = ctx ? daySchedule(p, cal, ctx).filter((r) => !r.followUp && r.at.getTime() > now - 10 * 60_000) : [];
    const sl = (sleep.data as { log_date: string; sleep_hours: number }[] | null)?.[0];
    setD({
      kcal: sum(must(meals) as { calories: number }[], (m) => m.calories),
      protein: sum(must(meals) as { protein: number }[], (m) => m.protein),
      mealsToday: (meals.data ?? []).length,
      water: sum((water.data ?? []) as { amount_ml: number }[], (w) => w.amount_ml),
      ...(() => {
        // only habits that are on today's list (a 3×/week gym habit doesn't count on rest days)
        const done = new Set(((hlogs.data ?? []) as { habit_id: string; log_date: string }[]).map((l) => `${l.habit_id}|${l.log_date}`));
        const due = ((habits.data ?? []) as Habit[]).filter((h) => isDueOn(h, t, (d) => done.has(`${h.id}|${d}`)));
        return { habitsTotal: due.length, habitsDone: due.filter((h) => done.has(`${h.id}|${t}`)).length };
      })(),
      meds: (meds.data as Medication[]) ?? [],
      medTaken: new Set(((mlogs.data ?? []) as { med_id: string; slot_time: string }[]).map((l) => `${l.med_id}|${l.slot_time}`)),
      tasks: (tasks.data as Task[]) ?? [],
      prayers: (prayers.data as PrayerRow[]) ?? [],
      sleepLast: sl ? { hours: Number(sl.sleep_hours), date: sl.log_date } : null,
      weights: ((weights.data ?? []) as { log_date: string; weight_kg: number }[]).map((w) => ({ ...w, weight_kg: Number(w.weight_kg) })),
      monthNet: sum((fin.data ?? []) as { income: number; expenses: number }[], (f) => Number(f.income) - Number(f.expenses)),
      debts: (debts.data as Debt[]) ?? [],
      cycles: (cycles.data as PeriodCycle[]) ?? [],
      stops: (stops.data as HabitToStop[]) ?? [],
      stopLogs: (stopLogs.data as HabitStopLog[]) ?? [],
      upNext: sched.slice(0, 4),
      learning: {
        roadmaps: lr.length,
        doneThisWeek: lp.filter((x) => x.status === 'done' && Date.parse(x.updated_at) >= weekAgo).length,
        next: lr.length ? nextTopic(lr[0], lp)?.title ?? null : null,
      },
    });
  }, []);

  /* ---------- derived ---------- */
  const goalsSet = hasGoals(p);
  const calT = p.calories_target ?? 2000;
  const proT = p.protein_target ?? 150;
  const waterGoal = p.water_goal_ml ?? 2500;
  const isMuslim = on('prayers');
  const isFemale = on('period');
  const ci = isFemale ? analyze(d.cycles, p.cycle_length_days ?? 28, p.period_length_days ?? 5, t) : null;
  const excused = periodDaySet(d.cycles, p.period_length_days ?? 5);
  const prayerExcused = isFemale && excused.has(t);
  const todayPrayer = d.prayers.find((r) => r.log_date === t);
  const pStreak = prayerStreak(d.prayers, excused);

  const medsToday = d.meds.filter((m) => m.start_date <= cal && (!m.end_date || m.end_date >= cal));
  const dosesDue = medsToday.flatMap((m) => m.times.map((tm) => ({ m, tm })));
  const dosesTaken = dosesDue.filter((x) => d.medTaken.has(`${x.m.id}|${x.tm}`)).length;
  const doNow = d.tasks.filter((x) => x.important && x.urgent).length;
  const dueToday = d.tasks.filter((x) => x.due_date && x.due_date <= t).length;

  // Day score: share of today's trackable things that are done.
  const parts: [number, number][] = [];
  if (on('nutrition') && goalsSet) parts.push([Math.min(1, d.kcal / calT) >= 0.6 ? 1 : d.mealsToday ? 0.5 : 0, 1]);
  if (on('water')) parts.push([Math.min(1, d.water / waterGoal), 1]);
  if (on('habits') && d.habitsTotal) parts.push([d.habitsDone / d.habitsTotal, 1]);
  if (on('meds') && dosesDue.length) parts.push([dosesTaken / dosesDue.length, 1]);
  if (isMuslim && !prayerExcused) parts.push([prayersDone(todayPrayer) / 5, 1]);
  if (on('body')) parts.push([d.weights[d.weights.length - 1]?.log_date === t ? 1 : 0, 1]);
  const score = parts.length ? sum(parts, (x) => x[0]) / parts.length : 0;

  const coachLine = (() => {
    if (on('meds') && dosesDue.length - dosesTaken > 0) return `${dosesDue.length - dosesTaken} medicine dose${dosesDue.length - dosesTaken > 1 ? 's' : ''} left today. Don't skip those.`;
    if (on('tasks') && doNow) return `${doNow} task${doNow > 1 ? 's are' : ' is'} important and urgent. Start there.`;
    if (on('nutrition') && !goalsSet) return 'Set your goals so I can start tracking your food.';
    if (on('water') && d.water < waterGoal * 0.4 && new Date().getHours() >= 13) return "You're behind on water. Have a glass now.";
    if (on('habits') && d.habitsTotal && d.habitsDone < d.habitsTotal) return `${d.habitsTotal - d.habitsDone} habit${d.habitsTotal - d.habitsDone > 1 ? 's' : ''} still open. Small wins compound.`;
    if (score >= 0.99) return 'Everything done. Rest well, you earned it.';
    return "One thing at a time. What's the most important move right now?";
  })();

  // keep the Android home-screen widget in step with what Today shows
  useEffect(() => {
    if (refreshing) return;
    syncWidget({
      name: p.name?.split(' ')[0] ?? '',
      score: Math.round(score * 100),
      water: on('water') ? `${(d.water / 1000).toFixed(1)} / ${(waterGoal / 1000).toFixed(1)} L` : 'off',
      tasks: on('tasks') ? `${doNow} do-now · ${d.tasks.length} open` : 'off',
      meds: on('meds') ? (dosesDue.length ? `${dosesTaken}/${dosesDue.length} doses` : 'none today') : 'off',
      next: d.upNext[0] ? `${fmt12(hhmm(d.upNext[0].at))} · ${d.upNext[0].label}` : 'All clear',
      updated: fmt12(new Date().toTimeString().slice(0, 5)),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, score]);

  /* ---------- actions ---------- */
  const addWater = async (ml: number) => {
    setD((x) => ({ ...x, water: x.water + ml }));
    const { error } = await supabase.from('water_logs').insert({ user_id: uid, log_date: t, amount_ml: ml });
    if (error) {
      setD((x) => ({ ...x, water: x.water - ml }));
      return notify('Could not log water', error.message);
    }
    toast(`+${ml} ml water`, { icon: 'water' });
  };
  const togglePrayer = async (key: (typeof PRAYERS)[number]['key']) => {
    const base: PrayerRow = todayPrayer ?? { log_date: t, fajr: false, duhr: false, asr: false, maghreb: false, ishaa: false };
    const next = { ...base, [key]: !base[key] };
    setD((prev) => ({ ...prev, prayers: [...prev.prayers.filter((r) => r.log_date !== t), next] }));
    const { id: _id, ...row } = next;
    const { error } = await supabase.from('prayers').upsert({ ...row, user_id: uid }, { onConflict: 'user_id,log_date' });
    if (error) notify('Save failed', error.message);
    else if (!base[key]) toast(`${PRAYERS.find((x) => x.key === key)?.label} logged`, { icon: 'moon' });
  };
  const go = (path: string) => router.navigate(path as never);

  const lastW = d.weights[d.weights.length - 1];
  const goalW = p.target_weight_kg != null ? Number(p.target_weight_kg) : null;
  const owedToMe = sum(d.debts.filter((x) => x.direction === 'owed_to_me'), (x) => x.amount);
  const iOwe = sum(d.debts.filter((x) => x.direction === 'i_owe'), (x) => x.amount);

  /* ---------- tiles ---------- */
  const tiles: React.ReactNode[] = [];
  if (on('nutrition'))
    tiles.push(
      <Tile key="food" icon="restaurant" color={c.accent} title="Food" onPress={() => go('/nutrition')}
        value={goalsSet ? `${Math.round(d.kcal)}` : 'Locked'} sub={goalsSet ? `of ${calT} kcal · ${Math.round(d.protein)}/${proT} g protein` : 'Set your goals first'}
        progress={goalsSet ? d.kcal / calT : undefined} locked={!goalsSet} />,
    );
  if (on('water'))
    tiles.push(
      <Tile key="water" icon="water" color="#38BDF8" title="Water" onPress={() => go('/water')}
        value={`${(d.water / 1000).toFixed(1)} L`} sub={`of ${(waterGoal / 1000).toFixed(1)} L`} progress={d.water / waterGoal} />,
    );
  if (on('habits'))
    tiles.push(
      <Tile key="habits" icon="flame" color="#FF9F0A" title="Habits" onPress={() => go('/habits')}
        value={d.habitsTotal ? `${d.habitsDone}/${d.habitsTotal}` : '—'} sub={d.habitsTotal ? 'done today' : 'add your first habit'}
        progress={d.habitsTotal ? d.habitsDone / d.habitsTotal : undefined} />,
    );
  if (on('meds'))
    tiles.push(
      <Tile key="meds" icon="medkit" color="#F472B6" title="Medicines" onPress={() => go('/meds')}
        value={dosesDue.length ? `${dosesTaken}/${dosesDue.length}` : '—'} sub={dosesDue.length ? 'doses taken' : 'nothing scheduled'}
        progress={dosesDue.length ? dosesTaken / dosesDue.length : undefined} />,
    );
  if (on('tasks'))
    tiles.push(
      <Tile key="tasks" icon="checkbox" color="#A78BFA" title="To do" onPress={() => go('/tasks')}
        value={`${d.tasks.length}`} sub={doNow ? `${doNow} do-now · ${dueToday} due` : `${dueToday} due today`} />,
    );
  if (on('sleep'))
    tiles.push(
      <Tile key="sleep" icon="bed" color="#818CF8" title="Sleep" onPress={() => go('/sleep')}
        value={d.sleepLast ? `${d.sleepLast.hours.toFixed(1)} h` : '—'} sub={d.sleepLast ? `last logged ${prettyDate(d.sleepLast.date)}` : 'log last night'} />,
    );
  if (on('body'))
    tiles.push(
      <Tile key="weight" icon="scale" color="#2DD4A3" title="Weight" onPress={() => go('/body')}
        value={lastW ? `${lastW.weight_kg.toFixed(1)}` : '—'} sub={lastW && goalW != null ? `${Math.abs(lastW.weight_kg - goalW).toFixed(1)} kg to ${goalW}` : lastW?.log_date === t ? 'logged today' : 'weigh in'} />,
    );
  if (on('learning'))
    tiles.push(
      <Tile key="learning" icon="school" color="#38BDF8" title="Learning" onPress={() => go('/learning')}
        value={d.learning.roadmaps ? `${d.learning.doneThisWeek}` : '—'}
        sub={d.learning.roadmaps ? (d.learning.next ? `done this week · next: ${d.learning.next}` : 'done this week') : 'pick something to learn'} />,
    );
  if (on('finance'))
    tiles.push(
      <Tile key="money" icon="wallet" color="#FACC15" title="Money" onPress={() => go('/finance')}
        value={fmtMoney(d.monthNet)} sub={owedToMe || iOwe ? `owed to you ${fmtMoney(owedToMe)} · you owe ${fmtMoney(iOwe)}` : 'net this month'} />,
    );

  // daily goal reached (score hits 100% while you're here): a small burst + success haptic
  const [doneAll, setDoneAll] = useState(0);
  const prevScore = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (prevScore.current != null && prevScore.current < 1 && score >= 1) setDoneAll((n) => n + 1);
    if (!loading) prevScore.current = score;
  }, [score, loading]);

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading}>

      {/* Hero */}
      <FadeIn>
        <View style={{ borderRadius: 16, padding: 20, gap: 16, backgroundColor: c.card, borderWidth: 1, borderColor: tint(c.accent, 0.22), overflow: 'hidden' }}>
          {/* key card: a soft accent wash from the top-left corner */}
          <LinearGradient pointerEvents="none" colors={[tint(c.accent, c.dark ? 0.12 : 0.08), tint(c.accent, 0)]} start={{ x: 0, y: 0 }} end={{ x: 0.9, y: 0.9 }} style={StyleSheet.absoluteFill} />
          <Celebrate id={doneAll} />
          <Row gap={16} style={{ alignItems: 'center' }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Muted>{p.name?.split(' ')[0] ?? 'Today'}'s day</Muted>
              <Text style={{ color: c.text, fontSize: 24, fontWeight: '500' }}>{longDate()}</Text>
            </View>
            <ProgressRing size={86} stroke={9} progress={score}>
              <CountUp value={Math.round(score * 100)} suffix="%" style={{ color: c.text, fontSize: 20, fontWeight: '500' }} />
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: '500' }}>today</Text>
            </ProgressRing>
          </Row>
          {on('coach') ? (
            <Pressable onPress={() => go('/coach')} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, borderRadius: 16, backgroundColor: c.accentSoft, opacity: pressed ? 0.8 : 1 })}>
              <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: c.accentText, fontWeight: '600' }}>K</Text>
              </View>
              <Text style={{ color: c.text, flex: 1, fontWeight: '600', lineHeight: 19 }}>{coachLine}</Text>
              <Ionicons name="chevron-forward" size={18} color={c.accent} />
            </Pressable>
          ) : null}
        </View>
      </FadeIn>

      {/* Quick actions */}
      <FadeIn>
        <ChipRow>
          {on('water') ? <Quick icon="water" label="+250 ml" onPress={() => addWater(250)} /> : null}
          {on('water') ? <Quick icon="water-outline" label="+500 ml" onPress={() => addWater(500)} /> : null}
          {on('nutrition') ? <Quick icon="restaurant-outline" label="Log meal" onPress={() => go('/nutrition')} /> : null}
          {on('meds') && dosesDue.length > dosesTaken ? <Quick icon="medkit-outline" label="Take meds" onPress={() => go('/meds')} /> : null}
          {on('tasks') ? <Quick icon="add-circle-outline" label="Add task" onPress={() => go('/tasks')} /> : null}
          {on('body') ? <Quick icon="scale-outline" label="Weigh in" onPress={() => go('/body')} /> : null}
          {on('sleep') ? <Quick icon="moon-outline" label="Log sleep" onPress={() => go('/sleep')} /> : null}
          {on('notes') ? <Quick icon="create-outline" label="Note" onPress={() => go('/notes')} /> : null}
        </ChipRow>
      </FadeIn>

      {/* Up next */}
      {on('notifications') && d.upNext.length ? (
        <Card onPress={() => go('/notifications')}>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Up next</H2>
            <Text style={{ color: c.accent, fontWeight: '500' }}>All</Text>
          </Row>
          {d.upNext.map((r) => (
            <Pressable key={r.key} onPress={() => go(r.url)}>
              <Row gap={12}>
                <Text style={{ color: c.muted, width: 70, fontWeight: '500', fontVariant: ['tabular-nums'] }}>{fmt12(hhmm(r.at))}</Text>
                <Text style={{ color: c.text, flex: 1, fontWeight: '600' }} numberOfLines={1}>{r.label}</Text>
                <Ionicons name="chevron-forward" size={14} color={c.muted} />
              </Row>
            </Pressable>
          ))}
        </Card>
      ) : null}

      {/* Tiles */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{tiles}</View>

      {/* Cycle */}
      {ci ? (
        <Card onPress={() => go('/period')} style={{ backgroundColor: tint('#F43F5E', c.dark ? 0.12 : 0.07), borderColor: tint('#F43F5E', 0.3) }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={8}>
              <Ionicons name="flower" size={18} color="#F43F5E" />
              <H2>Cycle</H2>
            </Row>
            {ci.phase ? <Text style={{ color: '#F43F5E', fontWeight: '600' }}>{ci.phase} · day {ci.cycleDay}</Text> : null}
          </Row>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '600' }}>{cycleHeadline(ci, prettyDate).big}</Text>
          <Muted>{cycleHeadline(ci, prettyDate).line}</Muted>
        </Card>
      ) : null}

      {/* Prayers */}
      {isMuslim ? (
        <Card onPress={() => go('/prayers')}>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Prayers</H2>
            <Muted>{prayerExcused ? 'Excused today' : `${prayersDone(todayPrayer)}/5 · streak ${pStreak}d`}</Muted>
          </Row>
          {!prayerExcused ? (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {PRAYERS.map((pr) => {
                const done = !!todayPrayer?.[pr.key];
                return (
                  <Pressable
                    key={pr.key}
                    onPress={() => {
                      tap();
                      togglePrayer(pr.key);
                    }}
                    style={{ flex: 1, minWidth: 56, paddingVertical: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: done ? c.accent : c.border, backgroundColor: done ? c.accentSoft : c.cardAlt }}
                  >
                    <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={done ? c.accent : c.muted} />
                    <Text style={{ color: done ? c.accent : c.text, fontWeight: '500', fontSize: 12, marginTop: 4 }}>{pr.label}</Text>
                  </Pressable>
                );
              })}
            </Row>
          ) : null}
        </Card>
      ) : null}

      {/* Quitting */}
      {on('habits') && d.stops.length ? (
        <Card onPress={() => go('/habits')}>
          <H2>Clean streaks</H2>
          {d.stops.map((h) => {
            const s = cleanStreak(h, d.stopLogs);
            return h.goal_days ? (
              <Progress key={h.id} label={h.habit_name} value={s} max={h.goal_days} unit="d" />
            ) : (
              <Row key={h.id} style={{ justifyContent: 'space-between' }}>
                <Text style={{ color: c.text, fontWeight: '500' }}>{h.habit_name}</Text>
                <Text style={{ color: c.accent, fontWeight: '600' }}>{s}d clean</Text>
              </Row>
            );
          })}
        </Card>
      ) : null}

      {on('insights') ? (
        <Card onPress={() => go('/insights')}>
          <Row gap={12}>
            <Ionicons name="analytics" size={22} color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '600' }}>See your trends</Text>
              <Muted>Charts for the last 7, 30 and 90 days</Muted>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </Row>
        </Card>
      ) : null}
      <View style={{ height: 8 }} />
      <Text style={{ color: c.muted, textAlign: 'center', fontSize: 12 }}>Kai: The Personal Tracker</Text>
    </Screen>
  );
}

function Tile({
  icon, color, title, value, sub, progress, onPress, locked,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  title: string;
  value: string;
  sub: string;
  progress?: number;
  onPress: () => void;
  locked?: boolean;
}) {
  const c = useTheme();
  return (
    <Card onPress={onPress} style={{ flexBasis: '47%', flexGrow: 1, minWidth: 150, gap: 12, padding: 16 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: tint(color, 0.16), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={locked ? 'lock-closed' : icon} size={17} color={color} />
        </View>
        {progress != null ? (
          <ProgressRing size={34} stroke={4} progress={progress} color={color}>
            {progress >= 1 ? <Ionicons name="checkmark" size={14} color={color} /> : null}
          </ProgressRing>
        ) : (
          <Ionicons name="chevron-forward" size={16} color={c.muted} />
        )}
      </Row>
      <View style={{ gap: 2 }}>
        <Text style={{ color: c.muted, fontSize: 12, fontWeight: '500' }}>{title}</Text>
        <Text style={{ color: c.text, fontSize: 22, fontWeight: '500', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{value}</Text>
        <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={2}>{sub}</Text>
      </View>
    </Card>
  );
}

function Quick({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
        backgroundColor: c.card, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Ionicons name={icon} size={16} color={c.accent} />
      <Text style={{ color: c.text, fontWeight: '500', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}
