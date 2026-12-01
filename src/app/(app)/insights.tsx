import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import { AreaChart, BarChart, ProgressRing } from '@/components/charts';
import { InsightsStartSettings } from '@/components/ScreenSettings';
import { SettingsSheet, WithGear } from '@/components/SettingsSheet';
import { Card, H2, Muted, Row, Screen, Segmented } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { addDays, diffDays, lastNDays, prettyDate, toYMD, today, weekday } from '@/lib/date';
import { moduleOn, type ModuleKey } from '@/lib/nav';
import { periodDaySet } from '@/lib/reminders';
import { fmtCompact, fmtMoney, prayersDone, sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { isDueOn } from '@/lib/habitSchedule';
import type { Habit, PrayerRow } from '@/lib/types';
import { useLoader } from '@/lib/useLoader';

type Range = 7 | 30 | 90 | 0; // 0 = everything since the start date
type Rows = Record<string, any[]>;

export default function Insights() {
  const c = useTheme();
  const { profile, session } = useAuth();
  const p = profile!;
  const [range, setRange] = useState<Range>(30);
  const [gear, setGear] = useState(false);
  // Insights only count data from this date: the user's choice, or the day they signed up.
  const start = p.insights_start_date ?? (session?.user.created_at ? toYMD(new Date(session.user.created_at)) : '2000-01-01');
  const n = range || Math.min(366, Math.max(1, diffDays(today(), start) + 1));
  const [r, setR] = useState<Rows>({});
  const on = (k: ModuleKey) => moduleOn(p, k);
  const raw = lastNDays(n);
  const days = raw.filter((d) => d >= start);
  const prev = range ? lastNDays(n, addDays(raw[0], -1)).filter((d) => d >= start) : []; // the same-length period before
  const span = Math.max(1, days.length);

  const { loading } = useLoader(async () => {
    const from = prev[0] ?? days[0] ?? today();
    const q = (t: string, cols: string) => supabase.from(t).select(cols).gte('log_date', from).limit(5000);
    const [calories, water, sleep, training, habits, hlogs, body, finance, prayers, meds, mlogs, tasks, cycles] = await Promise.all([
      q('calories', 'log_date,calories,protein'),
      q('water_logs', 'log_date,amount_ml'),
      q('sleep', 'log_date,sleep_hours'),
      q('training', 'log_date,weight,reps'),
      supabase.from('habits').select('*').eq('is_active', true),
      q('habit_logs', 'log_date,habit_id,completed'),
      q('body_logs', 'log_date,weight_kg'),
      q('finance', 'log_date,income,expenses'),
      q('prayers', '*'),
      supabase.from('medications').select('id,times,start_date,end_date,is_active'),
      q('med_logs', 'log_date,med_id'),
      supabase.from('tasks').select('is_completed,completed_at,created_at').gte('created_at', new Date(from + 'T00:00:00').toISOString()),
      p.gender === 'female' ? supabase.from('period_cycles').select('start_date,end_date') : Promise.resolve({ data: [] }),
    ]);
    setR({
      calories: calories.data ?? [], water: water.data ?? [], sleep: sleep.data ?? [], training: training.data ?? [],
      habits: habits.data ?? [], hlogs: hlogs.data ?? [], body: body.data ?? [], finance: finance.data ?? [],
      prayers: prayers.data ?? [], meds: meds.data ?? [], mlogs: mlogs.data ?? [], tasks: tasks.data ?? [], cycles: cycles.data ?? [],
    });
  }, [range, start]);

  const by = (rows: any[] | undefined, ds: string[], f: (x: any) => number) =>
    ds.map((d) => sum((rows ?? []).filter((x) => x.log_date === d), f));
  const avgLogged = (vals: number[]) => {
    const v = vals.filter((x) => x > 0);
    return v.length ? sum(v, (x) => x) / v.length : 0;
  };
  const label = (d: string) => (range === 7 ? weekday(d).slice(0, 2) : String(Number(d.slice(8))));
  const series = (vals: number[]) => days.map((d, i) => ({ label: label(d), value: vals[i] }));

  // nutrition
  const kcal = by(r.calories, days, (x) => +x.calories);
  const kcalPrev = by(r.calories, prev, (x) => +x.calories);
  const protein = by(r.calories, days, (x) => +x.protein);
  const foodDays = kcal.filter((v) => v > 0).length;
  // water
  const water = by(r.water, days, (x) => +x.amount_ml / 1000);
  const waterPrev = by(r.water, prev, (x) => +x.amount_ml / 1000);
  // sleep
  const sleep = by(r.sleep, days, (x) => +x.sleep_hours);
  const sleepPrev = by(r.sleep, prev, (x) => +x.sleep_hours);
  // training
  const vol = by(r.training, days, (x) => +x.weight * +x.reps);
  const trainDays = vol.filter((v) => v > 0).length;
  const trainDaysPrev = by(r.training, prev, (x) => +x.weight * +x.reps).filter((v) => v > 0).length;
  // habits
  const nHabits = (r.habits ?? []).length;
  // completion = done / habits on that day's list (rest days of 3×/week or specific-day habits don't count)
  const doneSet = new Set((r.hlogs ?? []).filter((l) => l.completed).map((l) => `${l.habit_id}|${l.log_date}`));
  const dayPct = (d: string) => {
    const due = (r.habits ?? []).filter((h: Habit) => isDueOn(h, d, (x) => doneSet.has(`${h.id}|${x}`)));
    return due.length ? due.filter((h: Habit) => doneSet.has(`${h.id}|${d}`)).length / due.length : null;
  };
  const avgOf = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x != null);
    return v.length ? sum(v, (x) => x) / v.length : 0;
  };
  const habitPct = days.map((d) => dayPct(d) ?? 0);
  const habitAvg = avgOf(days.map(dayPct));
  const habitPrev = avgOf(prev.map(dayPct));
  // weight
  const wMap = new Map((r.body ?? []).filter((b) => b.weight_kg != null).map((b) => [b.log_date, Number(b.weight_kg)]));
  const weights = days.map((d) => wMap.get(d) ?? null);
  const wVals = weights.filter((x): x is number => x != null);
  // money
  const net = by(r.finance, days, (x) => +x.income - +x.expenses);
  const spend = by(r.finance, days, (x) => +x.expenses);
  const spendPrev = by(r.finance, prev, (x) => +x.expenses);
  // prayers (period days excused)
  const excused = periodDaySet(r.cycles ?? [], p.period_length_days ?? 5);
  const prayerDays = days.filter((d) => !excused.has(d));
  const prayed = sum(prayerDays, (d) => prayersDone((r.prayers ?? []).find((x: PrayerRow) => x.log_date === d)));
  const prayerPct = prayerDays.length ? prayed / (prayerDays.length * 5) : 0;
  // meds
  const medExpected = sum(r.meds ?? [], (m) => days.filter((d) => d >= m.start_date && (!m.end_date || d <= m.end_date) && d <= today()).length * (m.times?.length ?? 0));
  const medTaken = (r.mlogs ?? []).filter((l) => days.includes(l.log_date)).length;
  // tasks
  const since = new Date((days[0] ?? today()) + 'T00:00:00').toISOString();
  const tasksDone = (r.tasks ?? []).filter((t) => t.is_completed && t.completed_at >= since).length;
  const tasksAdded = (r.tasks ?? []).filter((t) => t.created_at >= since).length;

  const trend = (now: number, before: number, unit = '', goodUp = true, digits = 1) => {
    if (!before) return null;
    const diff = now - before;
    const up = diff > 0;
    const good = goodUp ? up : !up;
    return (
      <Row gap={4}>
        <Ionicons name={up ? 'trending-up' : 'trending-down'} size={14} color={Math.abs(diff) < 1e-9 ? c.muted : good ? c.accent : c.danger} />
        <Text style={{ color: c.muted, fontSize: 12 }}>
          {up ? '+' : ''}
          {diff.toFixed(digits)}
          {unit} vs previous {n} days
        </Text>
      </Row>
    );
  };

  // headline wins & slips
  // Three tones: good (on track), neutral (a bit off, just information) and attention (clearly off).
  // Only "attention" gets the warning look, so the summary doesn't read like a list of alarms.
  type Tone = 'good' | 'neutral' | 'attention';
  const notes: { tone: Tone; text: string }[] = [];
  const toneOf = (ratio: number, good: number, bad: number): Tone => (ratio >= good ? 'good' : ratio < bad ? 'attention' : 'neutral');
  if (on('water')) {
    const a = avgLogged(water);
    const g = (p.water_goal_ml ?? 2500) / 1000;
    if (a) notes.push({ tone: toneOf(a / g, 0.9, 0.5), text: `Water: ${a.toFixed(1)} L/day on logged days (goal ${g.toFixed(1)} L)` });
  }
  if (on('sleep')) {
    const a = avgLogged(sleep);
    if (a) notes.push({ tone: a >= 7 ? 'good' : a < 5.5 ? 'attention' : 'neutral', text: `Sleep averaged ${a.toFixed(1)} h${a < 7 ? ', under the 7 h line' : ''}` });
  }
  if (on('nutrition') && p.calories_target) {
    const a = avgLogged(kcal);
    const off = a ? Math.abs(a - p.calories_target) / p.calories_target : 0;
    if (a) notes.push({ tone: off < 0.1 ? 'good' : off > 0.3 || foodDays / span < 0.3 ? 'attention' : 'neutral', text: `Calories ${Math.round(a)}/day vs target ${p.calories_target} · logged ${foodDays}/${span} days` });
  }
  if (on('habits') && nHabits) notes.push({ tone: toneOf(habitAvg, 0.7, 0.35), text: `Habits: ${Math.round(habitAvg * 100)}% completion` });
  if (on('meds') && medExpected) notes.push({ tone: toneOf(medTaken / medExpected, 0.9, 0.6), text: `Medicines: ${Math.round((medTaken / medExpected) * 100)}% of doses taken` });
  if (on('prayers') && prayerDays.length) notes.push({ tone: toneOf(prayerPct, 0.9, 0.5), text: `Prayers: ${Math.round(prayerPct * 100)}%${excused.size ? ' (period days excused)' : ''}` });
  const TONE = {
    good: { icon: 'checkmark-circle' as const, color: c.accent, label: 'On track' },
    neutral: { icon: 'ellipse-outline' as const, color: c.muted, label: 'Info' },
    attention: { icon: 'alert-circle' as const, color: c.warn, label: 'Needs attention' },
  };

  return (
    <Screen loading={loading}>
      <WithGear onGear={() => setGear(true)}>
        <Segmented<string>
          value={String(range)}
          onChange={(v) => setRange(Number(v) as Range)}
          options={[
            { value: '7', label: '7 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
            { value: '0', label: 'All' },
          ]}
        />
      </WithGear>
      <SettingsSheet visible={gear} onClose={() => setGear(false)} title="Insights settings">
        <InsightsStartSettings />
      </SettingsSheet>
      <Row gap={6}>
        <Muted style={{ flex: 1 }}>
          Counting from {prettyDate(start)}{p.insights_start_date ? '' : ' (when you joined)'}{days.length < n ? ` · ${days.length} ${days.length === 1 ? 'day' : 'days'} so far` : ''}
        </Muted>
      </Row>

      {notes.length ? (
        <Card>
          <H2>The short version</H2>
          {notes.map((n) => (
            <Row key={n.text} gap={8} accessible accessibilityLabel={`${TONE[n.tone].label}: ${n.text}`}>
              <Ionicons name={TONE[n.tone].icon} size={18} color={TONE[n.tone].color} />
              <Text style={{ color: n.tone === 'neutral' ? c.muted : c.text, flex: 1 }}>{n.text}</Text>
            </Row>
          ))}
          {on('coach') ? (
            <Text onPress={() => router.push({ pathname: '/coach', params: { q: `Review my last ${span} days and give me the 3 most important fixes.` } } as never)} style={{ color: c.accent, fontWeight: '600' }}>
              Ask Kai for a full review →
            </Text>
          ) : null}
        </Card>
      ) : null}

      {/* consistency rings */}
      <Card>
        <H2>Consistency</H2>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: 12 }}>
          {on('habits') && nHabits ? <Gauge label="Habits" v={habitAvg} color="#FF9F0A" /> : null}
          {on('nutrition') ? <Gauge label="Food logged" v={foodDays / span} color={c.accent} /> : null}
          {on('meds') && medExpected ? <Gauge label="Medicines" v={medTaken / medExpected} color="#F472B6" /> : null}
          {on('prayers') && prayerDays.length ? <Gauge label="Prayers" v={prayerPct} color="#2DD4A3" /> : null}
          {on('training') ? <Gauge label="Train days" v={trainDays / span} color="#818CF8" sub={`${trainDays} days`} /> : null}
        </View>
      </Card>

      {on('body') && wVals.length ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Weight</H2>
            <Text style={{ color: c.text, fontWeight: '600' }}>
              {wVals[wVals.length - 1].toFixed(1)} kg
              {wVals.length > 1 ? (
                <Text style={{ color: wVals[wVals.length - 1] <= wVals[0] ? c.accent : c.warn }}>
                  {'  '}
                  {wVals[wVals.length - 1] - wVals[0] > 0 ? '+' : ''}
                  {(wVals[wVals.length - 1] - wVals[0]).toFixed(1)}
                </Text>
              ) : null}
            </Text>
          </Row>
          <AreaChart points={weights} goal={p.target_weight_kg != null ? Number(p.target_weight_kg) : null} format={(v) => v.toFixed(1)} labels={[prettyDate(days[0]), 'today']} />
        </Card>
      ) : null}

      {on('nutrition') ? (
        <Card>
          <H2>Calories</H2>
          <Muted>avg {Math.round(avgLogged(kcal))} kcal on logged days · protein avg {Math.round(avgLogged(protein))} g</Muted>
          <BarChart data={series(kcal)} goal={p.calories_target} format={fmtCompact} />
          {trend(avgLogged(kcal), avgLogged(kcalPrev), ' kcal', false, 0)}
        </Card>
      ) : null}

      {on('water') ? (
        <Card>
          <H2>Water</H2>
          <BarChart data={series(water)} color="#38BDF8" goal={(p.water_goal_ml ?? 2500) / 1000} format={(v) => `${v.toFixed(1)} L`} />
          {trend(avgLogged(water), avgLogged(waterPrev), ' L')}
        </Card>
      ) : null}

      {on('sleep') ? (
        <Card>
          <H2>Sleep</H2>
          <AreaChart points={sleep.map((v) => v || null)} color="#818CF8" goal={7.5} format={(v) => `${v.toFixed(1)}h`} labels={[prettyDate(days[0]), 'today']} />
          {trend(avgLogged(sleep), avgLogged(sleepPrev), ' h')}
        </Card>
      ) : null}
      {on('training') ? (
        <>
          <Card>
            <H2>Training volume</H2>
            <Muted>{trainDays} training days · {fmtCompact(sum(vol, (x) => x))} kg moved</Muted>
            <BarChart data={series(vol)} color="#FF9F0A" format={fmtCompact} />
            {trend(trainDays, trainDaysPrev, ' days', true, 0)}
          </Card>
        </>
      ) : null}

      {on('habits') && nHabits ? (
        <Card>
          <H2>Habit completion</H2>
          <BarChart data={series(habitPct.map((x) => Math.round(x * 100)))} color="#FF9F0A" goal={100} format={(v) => `${Math.round(v)}%`} />
          {trend(habitAvg * 100, habitPrev * 100, ' pts', true, 0)}
        </Card>
      ) : null}

      {on('finance') ? (
        <Card>
          <H2>Money</H2>
          <Muted>
            spent {fmtMoney(sum(spend, (x) => x))} · net {fmtMoney(sum(net, (x) => x))}
          </Muted>
          <BarChart data={series(net)} color={c.accent} format={fmtMoney} />
          {trend(sum(spend, (x) => x), sum(spendPrev, (x) => x), '', false, 0)}
        </Card>
      ) : null}

      {on('tasks') ? (
        <Card>
          <H2>To do</H2>
          <Row gap={20}>
            <Big label="completed" v={tasksDone} color={c.accent} />
            <Big label="added" v={tasksAdded} color={c.muted} />
          </Row>
          <Muted>{tasksDone >= tasksAdded ? "You're finishing more than you add. Good control." : 'Adding faster than finishing. Prune the "Later / drop" box.'}</Muted>
        </Card>
      ) : null}
    </Screen>
  );
}

function Gauge({ label, v, color, sub }: { label: string; v: number; color: string; sub?: string }) {
  const c = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 8, width: 92 }}>
      <ProgressRing size={74} stroke={8} progress={v} color={color} track={tint(color, 0.15)}>
        <Text style={{ color: c.text, fontWeight: '600' }}>{Math.round(Math.min(1, v) * 100)}%</Text>
      </ProgressRing>
      <Text style={{ color: c.muted, fontSize: 12, fontWeight: '500', textAlign: 'center' }}>{sub ?? label}</Text>
      {sub ? <Text style={{ color: c.muted, fontSize: 11 }}>{label}</Text> : null}
    </View>
  );
}

function Big({ label, v, color }: { label: string; v: number; color: string }) {
  const c = useTheme();
  return (
    <View>
      <Text style={{ color, fontSize: 30, fontWeight: '500' }}>{v}</Text>
      <Text style={{ color: c.muted, fontSize: 12 }}>{label}</Text>
    </View>
  );
}
