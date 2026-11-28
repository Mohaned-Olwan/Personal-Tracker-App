import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  Btn,
  Card,
  Check,
  confirmAsync,
  DateStepper,
  Divider,
  Empty,
  Field,
  H2,
  IconBtn,
  Muted,
  notify,
  Progress,
  Row,
  Screen,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { lastNDays, today } from '@/lib/date';
import { cleanStreak } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import type { Habit, HabitLog, HabitStopLog, HabitToStop } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

export default function Habits() {
  const c = useTheme();
  const { session } = useAuth();
  const uid = session!.user.id;
  const [date, setDate] = useState(today());
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLog[]>([]);
  const [stops, setStops] = useState<HabitToStop[]>([]);
  const [stopLogs, setStopLogs] = useState<HabitStopLog[]>([]);
  const [newHabit, setNewHabit] = useState('');
  const [newStop, setNewStop] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const week = lastNDays(7, date);

  const { refreshing, reload } = useLoader(async () => {
    const [h, l, s, sl] = await Promise.all([
      supabase.from('habits').select('*').eq('is_active', true).order('created_at'),
      supabase.from('habit_logs').select('*').gte('log_date', week[0]).lte('log_date', date),
      supabase.from('habits_to_stop').select('*').eq('is_active', true).order('created_at'),
      supabase.from('habit_stop_logs').select('*'),
    ]);
    setHabits(must(h));
    setLogs(must(l));
    setStops(must(s));
    setStopLogs(must(sl));
  }, [date]);

  /* ----- build ----- */
  const addHabit = async () => {
    const name = newHabit.trim();
    if (!name) return;
    const { error } = await supabase.from('habits').insert({ user_id: uid, habit_name: name, is_active: true });
    if (error) return notify('Could not add', error.message);
    setNewHabit('');
    reload();
  };

  const toggleHabit = async (h: Habit) => {
    const cur = logs.find((l) => l.habit_id === h.id && l.log_date === date);
    const completed = !cur?.completed;
    setLogs((ls) => [
      ...ls.filter((l) => !(l.habit_id === h.id && l.log_date === date)),
      { habit_id: h.id, log_date: date, completed },
    ]);
    const { error } = await supabase
      .from('habit_logs')
      .upsert({ user_id: uid, habit_id: h.id, log_date: date, completed }, { onConflict: 'habit_id,log_date' });
    if (error) notify('Save failed', error.message);
  };

  const archive = async (table: 'habits' | 'habits_to_stop', id: string, name: string) => {
    if (!(await confirmAsync(`Archive "${name}"?`, 'History is kept. It just stops showing here.', 'Archive'))) return;
    const { error } = await supabase.from(table).update({ is_active: false }).eq('id', id);
    if (error) return notify('Failed', error.message);
    reload();
  };

  /* ----- stop ----- */
  const addStop = async () => {
    const name = newStop.trim();
    if (!name) return;
    const goal = parseInt(newGoal, 10);
    const { error } = await supabase
      .from('habits_to_stop')
      .insert({ user_id: uid, habit_name: name, goal_days: Number.isFinite(goal) ? goal : null, is_active: true });
    if (error) return notify('Could not add', error.message);
    setNewStop('');
    setNewGoal('');
    reload();
  };

  const saveStopLog = async (h: HabitToStop, patch: Partial<HabitStopLog>) => {
    const cur = stopLogs.find((l) => l.habit_id === h.id && l.log_date === date);
    const next: HabitStopLog = {
      habit_id: h.id,
      log_date: date,
      stayed_clean: cur?.stayed_clean ?? true,
      slip_count: cur?.slip_count ?? 0,
      trigger_note: cur?.trigger_note ?? null,
      ...patch,
    };
    if (next.slip_count > 0) next.stayed_clean = false;
    if (next.stayed_clean) next.slip_count = 0;
    setStopLogs((ls) => [...ls.filter((l) => !(l.habit_id === h.id && l.log_date === date)), next]);
    const { id: _id, ...row } = next;
    const { error } = await supabase
      .from('habit_stop_logs')
      .upsert({ ...row, user_id: uid }, { onConflict: 'habit_id,log_date' });
    if (error) notify('Save failed', error.message);
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <DateStepper date={date} onChange={setDate} />

      <Card>
        <H2>Habits to build</H2>
        {habits.length === 0 ? <Empty text="No habits yet. Add the one that moves the needle most." icon="leaf-outline" /> : null}
        {habits.map((h, i) => {
          const done = !!logs.find((l) => l.habit_id === h.id && l.log_date === date)?.completed;
          const weekDone = week.filter((d) => logs.some((l) => l.habit_id === h.id && l.log_date === d && l.completed)).length;
          return (
            <View key={h.id}>
              {i > 0 ? <Divider /> : null}
              <Row gap={12} style={{ paddingVertical: 4 }}>
                <Check checked={done} onPress={() => toggleHabit(h)} size={28} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{h.habit_name}</Text>
                  <Row gap={4} style={{ marginTop: 5 }}>
                    {week.map((d) => {
                      const ok = logs.some((l) => l.habit_id === h.id && l.log_date === d && l.completed);
                      return (
                        <View
                          key={d}
                          style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: ok ? c.accent : c.cardAlt, borderWidth: 1, borderColor: ok ? c.accent : c.border }}
                        />
                      );
                    })}
                    <Muted style={{ marginLeft: 6 }}>{weekDone}/7</Muted>
                  </Row>
                </View>
                <IconBtn name="archive-outline" onPress={() => archive('habits', h.id, h.habit_name)} label="Archive" />
              </Row>
            </View>
          );
        })}
        <Row>
          <Field containerStyle={{ flex: 1 }} value={newHabit} onChangeText={setNewHabit} placeholder="New habit (e.g. 10k steps)" onSubmitEditing={addHabit} />
          <Btn title="Add" onPress={addHabit} />
        </Row>
      </Card>

      <Card>
        <H2>Habits to stop</H2>
        {stops.length === 0 ? <Empty text="Name what's holding you back. Tracking it is step one." icon="ban-outline" /> : null}
        {stops.map((h, i) => {
          const log = stopLogs.find((l) => l.habit_id === h.id && l.log_date === date);
          const streak = cleanStreak(h, stopLogs);
          const clean = log ? log.stayed_clean : null;
          return (
            <View key={h.id} style={{ gap: 10 }}>
              {i > 0 ? <Divider /> : null}
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 16, flex: 1 }}>{h.habit_name}</Text>
                <IconBtn name="archive-outline" onPress={() => archive('habits_to_stop', h.id, h.habit_name)} label="Archive" />
              </Row>
              {h.goal_days ? (
                <Progress label={`${streak} day${streak === 1 ? '' : 's'} clean`} value={streak} max={h.goal_days} unit="d" />
              ) : (
                <Text style={{ color: c.accent, fontWeight: '800', fontSize: 15 }}>
                  {streak} day{streak === 1 ? '' : 's'} clean <Text style={{ color: c.muted, fontWeight: '400' }}>· no goal set</Text>
                </Text>
              )}
              <Row gap={8}>
                <Toggle label="Clean today" active={clean === true} tone="good" onPress={() => saveStopLog(h, { stayed_clean: true })} />
                <Toggle label="Slipped" active={clean === false} tone="bad" onPress={() => saveStopLog(h, { stayed_clean: false, slip_count: Math.max(1, log?.slip_count ?? 0) })} />
              </Row>
              {clean === false ? (
                <>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Muted>Slips this day</Muted>
                    <Row gap={4}>
                      <IconBtn name="remove-circle-outline" onPress={() => saveStopLog(h, { slip_count: Math.max(0, (log?.slip_count ?? 1) - 1), stayed_clean: (log?.slip_count ?? 1) - 1 <= 0 })} color={c.text} />
                      <Text style={{ color: c.text, fontWeight: '800', fontSize: 18, minWidth: 24, textAlign: 'center' }}>{log?.slip_count ?? 0}</Text>
                      <IconBtn name="add-circle-outline" onPress={() => saveStopLog(h, { slip_count: (log?.slip_count ?? 0) + 1 })} color={c.text} />
                    </Row>
                  </Row>
                  <TriggerNote
                    initial={log?.trigger_note ?? ''}
                    onSave={(note) => saveStopLog(h, { trigger_note: note || null })}
                  />
                </>
              ) : null}
            </View>
          );
        })}
        <Divider />
        <Row>
          <Field containerStyle={{ flex: 1 }} value={newStop} onChangeText={setNewStop} placeholder="Habit to stop (e.g. late-night delivery)" />
        </Row>
        <Row>
          <Field containerStyle={{ flex: 1 }} value={newGoal} onChangeText={setNewGoal} placeholder="Goal days (optional, e.g. 30)" keyboardType="number-pad" />
          <Btn title="Add" onPress={addStop} />
        </Row>
      </Card>
    </Screen>
  );
}

function Toggle({ label, active, tone, onPress }: { label: string; active: boolean; tone: 'good' | 'bad'; onPress: () => void }) {
  const c = useTheme();
  const col = tone === 'good' ? c.accent : c.danger;
  const soft = tone === 'good' ? c.accentSoft : c.dangerSoft;
  return (
    <Pressable
      onPress={onPress}
      style={{
        flex: 1,
        paddingVertical: 11,
        borderRadius: 12,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: active ? col : c.border,
        backgroundColor: active ? soft : c.cardAlt,
      }}
    >
      <Text style={{ color: active ? col : c.text, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

function TriggerNote({ initial, onSave }: { initial: string; onSave: (s: string) => void }) {
  const [v, setV] = useState(initial);
  React.useEffect(() => setV(initial), [initial]);
  return (
    <Row>
      <Field containerStyle={{ flex: 1 }} value={v} onChangeText={setV} placeholder="Trigger? (bored, tired, stressed…)" />
      <Btn title="Save" variant="secondary" onPress={() => onSave(v.trim())} disabled={v === initial} />
    </Row>
  );
}
