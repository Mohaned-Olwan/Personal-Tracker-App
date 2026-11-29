import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  Btn,
  Card,
  Chip,
  confirmAsync,
  Divider,
  Field,
  H2,
  IconBtn,
  Label,
  Muted,
  notify,
  Row,
  Screen,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { analyze, CYCLE_COLORS, dayMap, FLOWS, MOODS, PHASE_GUIDE, SYMPTOMS } from '@/lib/cycle';
import { addDays, diffDays, fromYMD, MONTH_NAMES, prettyDate, today, toYMD } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import type { Flow, PeriodCycle, PeriodDayLog } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

export default function Period() {
  const c = useTheme();
  const { profile, session } = useAuth();
  const uid = session!.user.id;
  const t = today();
  const [cycles, setCycles] = useState<PeriodCycle[]>([]);
  const [logs, setLogs] = useState<PeriodDayLog[]>([]);
  const [selected, setSelected] = useState(t);
  const [month, setMonth] = useState(t.slice(0, 7)); // YYYY-MM

  const { refreshing, reload } = useLoader(async () => {
    const [cy, dl] = await Promise.all([
      supabase.from('period_cycles').select('id,start_date,end_date').order('start_date', { ascending: true }),
      supabase.from('period_day_logs').select('*').gte('log_date', addDays(t, -400)),
    ]);
    setCycles(must(cy));
    setLogs(must(dl));
  }, []);

  const info = useMemo(
    () => analyze(cycles, profile?.cycle_length_days ?? 28, profile?.period_length_days ?? 5, t),
    [cycles, profile?.cycle_length_days, profile?.period_length_days, t],
  );

  const monthStart = `${month}-01`;
  const first = fromYMD(monthStart);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, '0')}`;
  const kinds = useMemo(() => dayMap(cycles, info, addDays(monthStart, -7), addDays(monthEnd, 7), t), [cycles, info, monthStart, monthEnd, t]);

  /* ----- actions ----- */
  const startOn = async (d: string) => {
    const { error } = await supabase.from('period_cycles').upsert({ user_id: uid, start_date: d, end_date: null }, { onConflict: 'user_id,start_date' });
    if (error) return notify('Could not save', error.message);
    reload();
  };
  const endOn = async (cy: PeriodCycle, d: string) => {
    if (d < cy.start_date) return notify('End date is before the start');
    const { error } = await supabase.from('period_cycles').update({ end_date: d }).eq('id', cy.id);
    if (error) return notify('Could not save', error.message);
    reload();
  };
  const removeCycle = async (cy: PeriodCycle) => {
    if (!(await confirmAsync(`Delete period starting ${prettyDate(cy.start_date)}?`))) return;
    const { error } = await supabase.from('period_cycles').delete().eq('id', cy.id);
    if (error) return notify('Delete failed', error.message);
    reload();
  };

  /* ----- hero text ----- */
  let big = '—';
  let line = 'Log the first day of your last period to start predictions.';
  if (info.ongoing) {
    big = `Day ${info.cycleDay}`;
    line = 'of your period';
  } else if (info.lateBy > 0) {
    big = `${info.lateBy} day${info.lateBy === 1 ? '' : 's'} late`;
    line = `Expected ${prettyDate(info.nextStart!)}`;
  } else if (info.daysUntilNext != null) {
    big = info.daysUntilNext === 0 ? 'Today' : `${info.daysUntilNext} day${info.daysUntilNext === 1 ? '' : 's'}`;
    line = info.daysUntilNext === 0 ? 'Period expected today' : `until next period · ${prettyDate(info.nextStart!)}`;
  }

  const ongoingCycle = info.ongoing;
  const selectedCycle = cycles.find((cy) => cy.start_date <= selected && (cy.end_date ?? addDays(cy.start_date, info.avgPeriod - 1)) >= selected);

  if (profile?.gender !== 'female') return <Redirect href="/" />;

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {/* Hero */}
      <View style={{ borderRadius: 24, padding: 20, gap: 14, backgroundColor: tint(CYCLE_COLORS.period, c.dark ? 0.16 : 0.1), borderWidth: 1, borderColor: tint(CYCLE_COLORS.period, 0.35) }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            {info.phase ? (
              <Text style={{ color: CYCLE_COLORS.period, fontWeight: '800', fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' }}>
                {info.phase} phase · cycle day {info.cycleDay}
              </Text>
            ) : null}
            <Text style={{ color: c.text, fontSize: 36, fontWeight: '800', letterSpacing: -1 }}>{big}</Text>
            <Text style={{ color: c.muted, fontSize: 15 }}>{line}</Text>
          </View>
          <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: CYCLE_COLORS.period, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="water" size={26} color="#fff" />
          </View>
        </Row>
        {ongoingCycle ? (
          <Btn title="Period ended today" icon="checkmark" onPress={() => endOn(ongoingCycle, t)} style={{ backgroundColor: CYCLE_COLORS.period }} />
        ) : (
          <Btn title="Period started today" icon="add" onPress={() => startOn(t)} style={{ backgroundColor: CYCLE_COLORS.period }} />
        )}
        {info.fertileStart && !info.ongoing ? (
          <Text style={{ color: c.muted, fontSize: 13 }}>
            Fertile window {prettyDate(info.fertileStart)} – {prettyDate(info.fertileEnd!)} · ovulation ≈ {prettyDate(info.ovulation!)}
          </Text>
        ) : null}
      </View>

      {/* Phase guide: food + training for where she is in the cycle */}
      {info.phase ? <PhaseGuide phase={info.phase} cycleDay={info.cycleDay} /> : null}

      {/* Calendar */}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <IconBtn name="chevron-back" color={c.text} onPress={() => setMonth(shiftMonth(month, -1))} />
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>
            {MONTH_NAMES[first.getMonth()]} {first.getFullYear()}
          </Text>
          <IconBtn name="chevron-forward" color={c.text} onPress={() => setMonth(shiftMonth(month, 1))} />
        </Row>
        <View style={{ flexDirection: 'row' }}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <Text key={i} style={{ flex: 1, textAlign: 'center', color: c.muted, fontSize: 12, fontWeight: '700' }}>{d}</Text>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Array.from({ length: (first.getDay() + 6) % 7 }, (_, i) => (
            <View key={`b${i}`} style={{ width: `${100 / 7}%`, aspectRatio: 1 }} />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const d = `${month}-${String(i + 1).padStart(2, '0')}`;
            const k = kinds.get(d) ?? null;
            const sel = d === selected;
            const isToday = d === t;
            const hasLog = logs.some((l) => l.log_date === d);
            const fill = k === 'period' ? CYCLE_COLORS.period : k === 'fertile' ? tint(CYCLE_COLORS.fertile, 0.22) : k === 'ovulation' ? CYCLE_COLORS.ovulation : 'transparent';
            const border = k === 'predicted' ? CYCLE_COLORS.period : sel ? c.text : isToday ? c.muted : 'transparent';
            const txt = k === 'period' || k === 'ovulation' ? '#fff' : k === 'predicted' ? CYCLE_COLORS.period : c.text;
            return (
              <Pressable key={d} onPress={() => setSelected(d)} style={{ width: `${100 / 7}%`, aspectRatio: 1, padding: 3 }}>
                <View
                  style={{
                    flex: 1,
                    borderRadius: 999,
                    backgroundColor: fill,
                    borderWidth: k === 'predicted' || sel || isToday ? 2 : 0,
                    borderStyle: k === 'predicted' ? 'dashed' : 'solid',
                    borderColor: border,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: txt, fontWeight: isToday || sel ? '800' : '600', fontSize: 14 }}>{i + 1}</Text>
                  {hasLog ? <View style={{ position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: k === 'period' ? '#fff' : c.accent }} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <Row gap={12} style={{ flexWrap: 'wrap' }}>
          <Legend color={CYCLE_COLORS.period} label="Period" />
          <Legend color={CYCLE_COLORS.period} label="Predicted" dashed />
          <Legend color={tint(CYCLE_COLORS.fertile, 0.4)} label="Fertile" />
          <Legend color={CYCLE_COLORS.ovulation} label="Ovulation" />
        </Row>
      </Card>

      {/* Selected day */}
      <DayLog
        key={selected}
        date={selected}
        uid={uid}
        log={logs.find((l) => l.log_date === selected) ?? null}
        inPeriod={!!selectedCycle}
        onStart={() => startOn(selected)}
        onEnd={ongoingCycle && selected >= ongoingCycle.start_date ? () => endOn(ongoingCycle, selected) : undefined}
        onSaved={reload}
      />

      {/* History */}
      <Card>
        <H2>History</H2>
        <Muted>
          Average cycle {info.avgCycle} days · period {info.avgPeriod} days{' '}
          {info.usedHistory ? '(from your logs)' : '(from your settings — log 3+ periods for personal averages)'}
        </Muted>
        {[...cycles].reverse().slice(0, 12).map((cy, i, arr) => {
          const next = cycles[cycles.length - i] as PeriodCycle | undefined; // the one after this in time
          const len = cy.end_date ? diffDays(cy.end_date, cy.start_date) + 1 : null;
          const gap = next ? diffDays(next.start_date, cy.start_date) : null;
          return (
            <View key={cy.id}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: CYCLE_COLORS.period }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{prettyDate(cy.start_date)}</Text>
                  <Muted>
                    {len ? `${len}-day period` : 'end not logged'}
                    {gap ? ` · ${gap}-day cycle` : ''}
                  </Muted>
                </View>
                <IconBtn name="trash-outline" color={c.danger} onPress={() => removeCycle(cy)} label="Delete" />
              </Row>
            </View>
          );
        })}
        {cycles.length === 0 ? <Muted>No periods logged yet.</Muted> : null}
      </Card>

      <Muted style={{ textAlign: 'center' }}>Predictions are estimates, not medical advice or contraception.</Muted>
    </Screen>
  );
}

function DayLog({
  date,
  uid,
  log,
  inPeriod,
  onStart,
  onEnd,
  onSaved,
}: {
  date: string;
  uid: string;
  log: PeriodDayLog | null;
  inPeriod: boolean;
  onStart: () => void;
  onEnd?: () => void;
  onSaved: () => void;
}) {
  const c = useTheme();
  const [flow, setFlow] = useState<Flow | null>(log?.flow ?? null);
  const [symptoms, setSymptoms] = useState<string[]>(log?.symptoms ?? []);
  const [mood, setMood] = useState<string | null>(log?.mood ?? null);
  const [note, setNote] = useState(log?.note ?? '');
  const [busy, setBusy] = useState(false);

  const toggle = (s: string) => setSymptoms((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from('period_day_logs')
      .upsert({ user_id: uid, log_date: date, flow, symptoms, mood, note: note.trim() || null }, { onConflict: 'user_id,log_date' });
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    onSaved();
  };

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>{prettyDate(date)}</H2>
        {date <= today() ? (
          inPeriod ? (
            onEnd ? <Btn small title="Period ended this day" variant="secondary" onPress={onEnd} /> : null
          ) : (
            <Btn small title="Period started this day" variant="secondary" onPress={onStart} />
          )
        ) : null}
      </Row>
      <Label>Flow</Label>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {FLOWS.map((f) => (
          <Chip key={f} label={cap(f)} active={flow === f} onPress={() => setFlow(flow === f ? null : f)} />
        ))}
      </Row>
      <Label>Symptoms</Label>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {SYMPTOMS.map((s) => (
          <Chip key={s.key} label={s.label} active={symptoms.includes(s.key)} onPress={() => toggle(s.key)} />
        ))}
      </Row>
      <Label>Mood</Label>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {MOODS.map((m) => (
          <Chip key={m} label={cap(m)} active={mood === m} onPress={() => setMood(mood === m ? null : m)} />
        ))}
      </Row>
      <Field value={note} onChangeText={setNote} placeholder="Note (optional)" />
      <Btn title="Save day" onPress={save} loading={busy} variant="secondary" />
      <Text style={{ color: c.muted, fontSize: 12 }}>Symptoms help the coach spot patterns across your cycle.</Text>
    </Card>
  );
}

function PhaseGuide({ phase, cycleDay }: { phase: keyof typeof PHASE_GUIDE; cycleDay: number | null }) {
  const c = useTheme();
  const g = PHASE_GUIDE[phase];
  const section = (icon: React.ComponentProps<typeof Ionicons>['name'], title: string, items: string[]) => (
    <View style={{ gap: 6 }}>
      <Row gap={6}>
        <Ionicons name={icon} size={16} color={CYCLE_COLORS.period} />
        <Text style={{ color: c.text, fontWeight: '800' }}>{title}</Text>
      </Row>
      {items.map((t) => (
        <Row key={t} gap={8} style={{ alignItems: 'flex-start' }}>
          <Text style={{ color: CYCLE_COLORS.period, fontWeight: '900' }}>•</Text>
          <Text style={{ color: c.text, flex: 1, lineHeight: 20 }}>{t}</Text>
        </Row>
      ))}
    </View>
  );
  return (
    <Card>
      <View>
        <H2>{phase} phase guide</H2>
        <Muted>{g.when}</Muted>
      </View>
      {section('restaurant-outline', 'Food', g.food)}
      {section('barbell-outline', 'Training', g.training)}
      <View style={{ backgroundColor: tint(CYCLE_COLORS.period, 0.1), borderRadius: 12, padding: 12 }}>
        <Text style={{ color: c.text, lineHeight: 20 }}>{g.headsUp}</Text>
      </View>
      <Btn
        title="Ask Kai about this phase"
        icon="sparkles"
        variant="secondary"
        onPress={() =>
          router.push({
            pathname: '/coach',
            params: {
              q: `I'm on cycle day ${cycleDay ?? '?'} (${phase} phase). Based on my targets and my recent food, training and weight, what should I adjust in my eating and training this phase?`,
            },
          })
        }
      />
    </Card>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  const c = useTheme();
  return (
    <Row gap={6}>
      <View
        style={{
          width: 12,
          height: 12,
          borderRadius: 6,
          backgroundColor: dashed ? 'transparent' : color,
          borderWidth: dashed ? 2 : 0,
          borderStyle: 'dashed',
          borderColor: color,
        }}
      />
      <Text style={{ color: c.muted, fontSize: 12 }}>{label}</Text>
    </Row>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  return toYMD(new Date(y, m - 1 + n, 1)).slice(0, 7);
}
