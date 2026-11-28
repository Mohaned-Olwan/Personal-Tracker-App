import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Bars, Card, H1, H2, Muted, Progress, Row, Screen, Stat } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { lastNDays, prettyDate, today, weekday } from '@/lib/date';
import { cleanStreak, fmtCompact, fmtMoney, prayersDone, prayerStreak, sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { analyze } from '@/lib/cycle';
import { LineChart } from '@/components/LineChart';
import { tint, useTheme } from '@/lib/theme';
import {
  PRAYERS,
  type FinanceRow,
  type Habit,
  type HabitLog,
  type HabitStopLog,
  type HabitToStop,
  type Meal,
  type PeriodCycle,
  type PrayerRow,
  type SleepRow,
  type TrainingSet,
} from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Data = {
  meals: Meal[];
  sleep: SleepRow[];
  training: TrainingSet[];
  finance: FinanceRow[];
  prayers: PrayerRow[];
  habits: Habit[];
  habitLogs: HabitLog[];
  stops: HabitToStop[];
  stopLogs: HabitStopLog[];
  openTasks: number;
  highTasks: number;
  weights: { log_date: string; weight_kg: number }[];
  cycles: PeriodCycle[];
};

const EMPTY: Data = {
  meals: [],
  sleep: [],
  training: [],
  finance: [],
  prayers: [],
  habits: [],
  habitLogs: [],
  stops: [],
  stopLogs: [],
  openTasks: 0,
  highTasks: 0,
  weights: [],
  cycles: [],
};

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Late shift';
  if (h < 12) return 'Morning';
  if (h < 18) return 'Afternoon';
  return 'Evening';
}

export default function Dashboard() {
  const c = useTheme();
  const { profile, session } = useAuth();
  const uid = session!.user.id;
  const isMuslim = profile?.religion === 'muslim';
  const isFemale = profile?.gender === 'female';
  const [d, setD] = useState<Data>(EMPTY);
  const days = lastNDays(7);
  const start = days[0];
  const t = today();

  const { refreshing, reload } = useLoader(async () => {
    const prayerStart = lastNDays(90)[0];
    const [meals, sleep, training, finance, prayers, habits, habitLogs, stops, stopLogs, tasks, weights, cycles] = await Promise.all([
      supabase.from('calories').select('*').gte('log_date', start).lte('log_date', t),
      supabase.from('sleep').select('*').gte('log_date', start).lte('log_date', t),
      supabase.from('training').select('*').gte('log_date', start).lte('log_date', t),
      supabase.from('finance').select('*').gte('log_date', start).lte('log_date', t),
      supabase.from('prayers').select('*').gte('log_date', prayerStart).lte('log_date', t),
      supabase.from('habits').select('*').eq('is_active', true),
      supabase.from('habit_logs').select('*').gte('log_date', start).lte('log_date', t),
      supabase.from('habits_to_stop').select('*').eq('is_active', true),
      supabase.from('habit_stop_logs').select('*'),
      supabase.from('tasks').select('id,priority,due_date').eq('is_completed', false),
      supabase.from('body_logs').select('log_date,weight_kg').not('weight_kg', 'is', null).gte('log_date', lastNDays(60)[0]).order('log_date'),
      isFemale
        ? supabase.from('period_cycles').select('id,start_date,end_date').order('start_date')
        : Promise.resolve({ data: [] as PeriodCycle[], error: null }),
    ]);
    const openT = must(tasks) as { priority: string; due_date: string | null }[];
    setD({
      meals: must(meals),
      sleep: must(sleep),
      training: must(training),
      finance: must(finance),
      prayers: must(prayers),
      habits: must(habits),
      habitLogs: must(habitLogs),
      stops: must(stops),
      stopLogs: must(stopLogs),
      openTasks: openT.filter((x) => !x.due_date || x.due_date <= t).length,
      highTasks: openT.filter((x) => x.priority === 'high').length,
      weights: (must(weights) as { log_date: string; weight_kg: number }[]).map((w) => ({ ...w, weight_kg: Number(w.weight_kg) })),
      cycles: must(cycles) as PeriodCycle[],
    });
  }, []);

  const todayMeals = d.meals.filter((m) => m.log_date === t);
  const cal = sum(todayMeals, (m) => m.calories);
  const pro = sum(todayMeals, (m) => m.protein);
  const calT = profile?.calories_target ?? 2000;
  const proT = profile?.protein_target ?? 150;

  const byDay = <T extends { log_date: string }>(rows: T[], f: (r: T) => number) =>
    days.map((day) => ({ label: weekday(day).slice(0, 2), value: sum(rows.filter((r) => r.log_date === day), f) }));

  const calSeries = byDay(d.meals, (m) => m.calories);
  const sleepSeries = byDay(d.sleep, (s) => Number(s.sleep_hours ?? 0));
  const volSeries = byDay(d.training, (s) => s.weight * s.reps);
  const finSeries = byDay(d.finance, (f) => f.income - f.expenses);

  const loggedCalDays = calSeries.filter((x) => x.value > 0);
  const avgCal = loggedCalDays.length ? sum(loggedCalDays, (x) => x.value) / loggedCalDays.length : 0;
  const sleptDays = sleepSeries.filter((x) => x.value > 0);
  const avgSleep = sleptDays.length ? sum(sleptDays, (x) => x.value) / sleptDays.length : 0;

  const pStreak = prayerStreak(d.prayers);
  const todayPrayer = d.prayers.find((p) => p.log_date === t);

  const possible = d.habits.length * 7;
  const done = d.habitLogs.filter((l) => l.completed && days.includes(l.log_date) && d.habits.some((h) => h.id === l.habit_id)).length;
  const habitPct = possible ? Math.min(100, Math.round((done / possible) * 100)) : 0;

  const togglePrayer = async (key: (typeof PRAYERS)[number]['key']) => {
    const base: PrayerRow = todayPrayer ?? { log_date: t, fajr: false, duhr: false, asr: false, maghreb: false, ishaa: false };
    const next = { ...base, [key]: !base[key] };
    setD((prev) => ({ ...prev, prayers: [...prev.prayers.filter((p) => p.log_date !== t), next] }));
    const { id: _id, ...row } = next;
    await supabase.from('prayers').upsert({ ...row, user_id: uid }, { onConflict: 'user_id,log_date' });
  };

  // ---- weight card ----
  const lastW = d.weights[d.weights.length - 1];
  const goalW = profile?.target_weight_kg != null ? Number(profile.target_weight_kg) : null;
  const weightCard = (
    <Card onPress={() => router.push('/body')}>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Weight</H2>
        <Text style={{ color: c.accent, fontWeight: '700' }}>{lastW?.log_date === t ? 'Logged today' : 'Weigh in'}</Text>
      </Row>
      <Row style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Text style={{ color: c.text, fontSize: 30, fontWeight: '800' }}>
          {lastW ? lastW.weight_kg.toFixed(1) : '—'}
          <Text style={{ color: c.muted, fontSize: 15 }}> kg</Text>
        </Text>
        {goalW != null && lastW ? (
          <Muted>
            {Math.abs(lastW.weight_kg - goalW).toFixed(1)} kg to goal ({goalW})
          </Muted>
        ) : null}
      </Row>
      {d.weights.length >= 2 ? (
        <LineChart height={70} points={d.weights.map((w) => ({ label: prettyDate(w.log_date), value: w.weight_kg }))} format={(v) => v.toFixed(1)} />
      ) : null}
    </Card>
  );

  // ---- cycle card ----
  const ci = isFemale ? analyze(d.cycles, profile?.cycle_length_days ?? 28, profile?.period_length_days ?? 5, t) : null;
  const cycleCard = ci ? (
    <Card onPress={() => router.push('/period')} style={{ backgroundColor: tint('#F43F5E', c.dark ? 0.12 : 0.07), borderColor: tint('#F43F5E', 0.3) }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Cycle</H2>
        {ci.phase ? <Text style={{ color: '#F43F5E', fontWeight: '800' }}>{ci.phase} · day {ci.cycleDay}</Text> : null}
      </Row>
      <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>
        {!ci.lastStart
          ? 'Log your last period to start predictions'
          : ci.ongoing
            ? `Period day ${ci.cycleDay}`
            : ci.lateBy
              ? `${ci.lateBy} day${ci.lateBy === 1 ? '' : 's'} late`
              : `Next period in ${ci.daysUntilNext} day${ci.daysUntilNext === 1 ? '' : 's'}`}
      </Text>
    </Card>
  ) : null;

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <View>
        <Muted>{prettyDate(t)} · {t}</Muted>
        <H1>
          {greeting()}, {profile?.name?.split(' ')[0] ?? 'there'}
        </H1>
      </View>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Today's fuel</H2>
          <Pressable onPress={() => router.push('/nutrition')}>
            <Text style={{ color: c.accent, fontWeight: '700' }}>Log meal</Text>
          </Pressable>
        </Row>
        <Progress label="Calories" value={cal} max={calT} unit="" />
        <Progress label="Protein" value={pro} max={proT} unit="g" color={c.info} />
      </Card>

      {weightCard}
      {cycleCard}

      {isMuslim ? (
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Prayers today</H2>
          <Muted>{prayersDone(todayPrayer)}/5 · streak {pStreak}d</Muted>
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {PRAYERS.map((p) => {
            const on = !!todayPrayer?.[p.key];
            return (
              <Pressable
                key={p.key}
                onPress={() => togglePrayer(p.key)}
                style={{
                  flex: 1,
                  minWidth: 58,
                  paddingVertical: 10,
                  borderRadius: 12,
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? c.accentSoft : c.cardAlt,
                }}
              >
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={on ? c.accent : c.muted} />
                <Text style={{ color: on ? c.accent : c.text, fontWeight: '700', fontSize: 12, marginTop: 3 }}>{p.label}</Text>
              </Pressable>
            );
          })}
        </Row>
      </Card>
      ) : null}

      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {isMuslim ? (
          <Stat label="Prayer streak" icon="moon-outline" value={`${pStreak}d`} sub="all 5 prayed" tone={pStreak > 0 ? 'good' : 'neutral'} />
        ) : null}
        <Stat
          label="Habits (7d)"
          icon="flame-outline"
          value={possible ? `${habitPct}%` : '—'}
          sub={possible ? `${done}/${possible} check-offs` : 'add habits to build'}
          tone={habitPct >= 80 ? 'good' : habitPct < 50 && possible ? 'bad' : 'neutral'}
        />
        <Stat
          label="Tasks due"
          icon="checkbox-outline"
          value={String(d.openTasks)}
          sub={`${d.highTasks} high priority open`}
          tone={d.openTasks > 0 ? 'bad' : 'good'}
        />
      </Row>

      {d.stops.length ? (
        <Card>
          <H2>Clean streaks</H2>
          {d.stops.map((h) => {
            const s = cleanStreak(h, d.stopLogs);
            return (
              h.goal_days ? (
                <Progress key={h.id} label={h.habit_name} value={s} max={h.goal_days} unit="d" color={c.accent} />
              ) : (
                <Row key={h.id} style={{ justifyContent: 'space-between' }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{h.habit_name}</Text>
                  <Text style={{ color: c.accent, fontWeight: '800' }}>{s}d clean</Text>
                </Row>
              )
            );
          })}
        </Card>
      ) : null}

      <Card>
        <H2>Calories · 7 days</H2>
        <Muted>avg {Math.round(avgCal)} on logged days · target {calT}</Muted>
        <Bars data={calSeries} format={fmtCompact} />
      </Card>
      <Card>
        <H2>Sleep · 7 days</H2>
        <Muted>avg {avgSleep.toFixed(1)}h on logged nights</Muted>
        <Bars data={sleepSeries} color={c.info} format={(v) => `${v.toFixed(1)}h`} />
      </Card>
      <Card>
        <H2>Training volume · 7 days</H2>
        <Muted>weight × reps · total {fmtCompact(sum(volSeries, (x) => x.value))}</Muted>
        <Bars data={volSeries} color={c.warn} format={fmtCompact} />
      </Card>
      <Card>
        <H2>Net finance · 7 days</H2>
        <Muted>income − expenses · net {fmtMoney(sum(finSeries, (x) => x.value))}</Muted>
        <Bars data={finSeries} format={fmtMoney} />
      </Card>
    </Screen>
  );
}
