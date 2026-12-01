import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/typography';
import { Celebrate, R, tap, toast, usePop } from '@/components/motion';
import { fmt12, TimeField } from '@/components/pickers';
import { Ring } from '@/components/Ring';
import {
  Btn,
  Card,
  Check,
  Chip,
  confirmAsync,
  Divider,
  Empty,
  Field,
  H2,
  IconBtn,
  Label,
  Muted,
  notify,
  num,
  Row,
  Screen,
  Segmented,
  type IconName,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useKeyboardHeight } from '@/lib/keyboard';
import { rescheduleSoon } from '@/lib/reminders';
import { addDays, diffDays, fromYMD, lastNDays, prettyDate, today, weekday } from '@/lib/date';
import { freqOf, habitStreak, isDueOn, isScheduled, scheduleLabel, WEEK_ORDER, WEEKDAYS, weekCount, weekStartOf } from '@/lib/habitSchedule';
import { cleanStreak } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { HABIT_COLORS, solid, tint, useTheme } from '@/lib/theme';
import type { Habit, HabitLog, HabitStopLog, HabitStreak, HabitToStop } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

const GRID_WEEKS = 17;

const HABIT_ICONS: IconName[] = [
  'barbell', 'walk', 'bicycle', 'water', 'book', 'moon', 'sunny', 'bed', 'nutrition', 'leaf',
  'code-slash', 'school', 'musical-notes', 'brush', 'language', 'heart', 'medkit', 'happy',
  'cafe', 'phone-portrait', 'wallet', 'briefcase', 'time', 'alarm', 'flame', 'fitness',
  'basketball', 'football', 'pencil', 'checkmark',
];
const STOP_ICONS: IconName[] = ['ban', 'logo-no-smoking', 'phone-portrait', 'fast-food', 'beer', 'game-controller', 'tv', 'cart', 'pizza', 'ice-cream'];

const isDone = (h: Habit, l?: HabitLog) =>
  !!l && (h.goal_type === 'count' ? h.target_count != null && (Number(l.count) || 0) >= Number(h.target_count) : l.completed);

export default function Habits() {
  const c = useTheme();
  const { session, profile } = useAuth();
  const uid = session!.user.id;
  const t = today();
  const [date, setDate] = useState(t);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLog[]>([]);
  const [streaks, setStreaks] = useState<HabitStreak[]>([]);
  const [stops, setStops] = useState<HabitToStop[]>([]);
  const [stopLogs, setStopLogs] = useState<HabitStopLog[]>([]);
  const [editing, setEditing] = useState<Partial<Habit> | null>(null);
  const [editingStop, setEditingStop] = useState<Partial<HabitToStop> | null>(null);
  const [countFor, setCountFor] = useState<Habit | null>(null);
  const [noteFor, setNoteFor] = useState<Habit | null>(null);
  const gridStart = addDays(t, -(GRID_WEEKS * 7 - 1));

  const { refreshing, reload, loading } = useLoader(async () => {
    const [h, l, s, st, sl] = await Promise.all([
      supabase.from('habits').select('*').eq('is_active', true).order('sort_order').order('created_at'),
      supabase.from('habit_logs').select('*').gte('log_date', addDays(gridStart, -7)),
      supabase.from('habit_streaks').select('*'),
      supabase.from('habits_to_stop').select('*').eq('is_active', true).order('created_at'),
      supabase.from('habit_stop_logs').select('*'),
    ]);
    setHabits(must(h));
    setLogs(must(l));
    setStreaks(must(s));
    setStops(must(st));
    setStopLogs(must(sl));
  }, []);

  const logOf = (hid: string, d: string) => logs.find((l) => l.habit_id === hid && l.log_date === d);

  /** Week strip: Mon–Sun containing the selected date (no future days beyond today shown as dim). */
  const week = useMemo(() => {
    const d = fromYMD(date);
    const monday = addDays(date, -((d.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [date]);

  const doneFn = (h: Habit) => (d: string) => isDone(h, logOf(h.id, d));
  // Rings count only habits that are on that day's list (gym 3×/week isn't "missed" on a rest day).
  const dayProgress = (d: string) => {
    const due = habits.filter((h) => isDueOn(h, d, doneFn(h)));
    return due.length ? due.filter((h) => isDone(h, logOf(h.id, d))).length / due.length : 0;
  };

  const writeLog = async (h: Habit, patch: Partial<HabitLog>) => {
    const cur = logOf(h.id, date);
    const next: HabitLog = { habit_id: h.id, log_date: date, completed: cur?.completed ?? false, count: cur?.count ?? null, note: cur?.note ?? null, ...patch };
    if (h.goal_type === 'count') next.completed = isDone(h, next);
    setLogs((ls) => [...ls.filter((l) => !(l.habit_id === h.id && l.log_date === date)), next]);
    const { id: _id, ...row } = next;
    const { error } = await supabase.from('habit_logs').upsert({ ...row, user_id: uid }, { onConflict: 'habit_id,log_date' });
    if (error) return notify('Save failed', error.message);
    if (next.completed && !cur?.completed) toast(`${h.habit_name} done`, { icon: 'flame' });
    else if (patch.note !== undefined) toast('Note saved', { icon: 'document-text' });
    // refresh streak numbers from the view
    supabase.from('habit_streaks').select('*').then(({ data }) => data && setStreaks(data as HabitStreak[]));
  };

  const onCheck = (h: Habit) => {
    if (date > t) return notify("Can't log the future");
    if (h.goal_type === 'count') return setCountFor(h);
    writeLog(h, { completed: !logOf(h.id, date)?.completed });
  };

  const saveStopLog = async (h: HabitToStop, patch: Partial<HabitStopLog>) => {
    const cur = stopLogs.find((l) => l.habit_id === h.id && l.log_date === date);
    const next: HabitStopLog = { habit_id: h.id, log_date: date, stayed_clean: cur?.stayed_clean ?? true, slip_count: cur?.slip_count ?? 0, trigger_note: cur?.trigger_note ?? null, ...patch };
    if (next.slip_count > 0) next.stayed_clean = false;
    if (next.stayed_clean) next.slip_count = 0;
    setStopLogs((ls) => [...ls.filter((l) => !(l.habit_id === h.id && l.log_date === date)), next]);
    const { id: _id, ...row } = next;
    const { error } = await supabase.from('habit_stop_logs').upsert({ ...row, user_id: uid }, { onConflict: 'habit_id,log_date' });
    if (error) notify('Save failed', error.message);
    else toast(next.stayed_clean ? 'Clean day logged' : 'Slip logged, start again today', { icon: next.stayed_clean ? 'shield-checkmark' : 'refresh' });
  };

  // Every habit due today done: a small celebration (once per completion, not on load)
  const dueToday = habits.filter((h) => isScheduled(h, t));
  const allDone = dueToday.length > 0 && dueToday.every((h) => isDone(h, logOf(h.id, t)));
  const [cheer, setCheer] = useState(0);
  const wasAll = React.useRef<boolean | null>(null);
  React.useEffect(() => {
    if (wasAll.current === false && allDone) {
      setCheer((n) => n + 1);
      toast('Every habit done today', { icon: 'trophy' });
    }
    if (habits.length) wasAll.current = allDone;
  }, [allDone, habits.length]);

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading && !habits.length}>
      {/* Week rings */}
      <View style={{ gap: 8 }}>
        <Celebrate id={cheer} />
        <Row style={{ justifyContent: 'space-between' }}>
          <IconBtn name="chevron-back" color={c.text} onPress={() => setDate(addDays(date, -7))} />
          <Text style={{ color: c.text, fontWeight: '600' }}>{prettyDate(date)}</Text>
          <IconBtn name="chevron-forward" color={c.text} onPress={() => setDate(addDays(date, 7) > t ? t : addDays(date, 7))} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          {week.map((d) => {
            const sel = d === date;
            const future = d > t;
            return (
              <Pressable key={d} disabled={future} onPress={() => setDate(d)} style={{ alignItems: 'center', gap: 4, flex: 1, opacity: future ? 0.35 : 1 }}>
                <Text style={{ color: sel ? c.text : c.muted, fontSize: 12, fontWeight: sel ? '600' : '400' }}>{weekday(d)}</Text>
                <View style={{ borderRadius: 30, padding: 2, borderWidth: sel ? 1.5 : 0, borderColor: c.accent }}>
                  <Ring size={40} progress={dayProgress(d)} label={String(Number(d.slice(8)))} bold={sel} />
                </View>
              </Pressable>
            );
          })}
        </Row>
      </View>

      {/* Habits to build */}
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Habits to build</H2>
        <Btn small title="New" icon="add" onPress={() => setEditing({ goal_type: 'check', color: HABIT_COLORS[0], icon: 'checkmark' })} />
      </Row>
      {habits.length === 0 ? (
        <Card>
          <Empty text="Add the one habit that would move the needle most. Start with one." icon="leaf-outline" />
        </Card>
      ) : null}
      {habits.map((h) => {
        const l = logOf(h.id, date);
        const done = isDone(h, l);
        const f = freqOf(h);
        const dn = doneFn(h);
        // Daily habits: exact numbers from the database view. Others: worked out here, following the schedule.
        const v = streaks.find((x) => x.habit_id === h.id);
        const created = h.created_at.slice(0, 10);
        const st =
          f === 'daily' && v
            ? { current: v.current_streak, best: v.best_streak, unit: 'day' as const, rate: v.total_completed / Math.max(1, v.days_tracked) }
            : habitStreak(h, dn, t, created > gridStart ? created : gridStart);
        const unit = (n: number) => `${n} ${st.unit}${n === 1 ? '' : 's'}`;
        const rest = !isScheduled(h, date) && !done;
        const weekEnd = addDays(weekStartOf(date), 6);
        const thisWeek = f === 'weekly' ? weekCount(date, dn, weekEnd > t ? t : weekEnd) : 0;
        return (
          <Card key={h.id} style={{ gap: 12, opacity: rest ? 0.6 : 1 }}>
            <Row gap={12}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${h.habit_name}`} onPress={() => setEditing(h)} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: tint(h.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={h.icon as IconName} size={21} color={h.color} />
              </Pressable>
              <Pressable onPress={() => setEditing(h)} style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }} numberOfLines={1}>{h.habit_name}</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  {rest ? 'Rest day · ' : ''}
                  {scheduleLabel(h)}
                  {f === 'weekly' ? ` · ${thisWeek}/${h.times_per_week ?? 3} this week` : ''}
                  {h.goal_type === 'count' ? ` · ${Number(l?.count ?? 0)}/${Number(h.target_count ?? 0)} ${h.unit ?? ''}` : ''}
                </Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  Streak {unit(st.current)} · Best {unit(st.best)} · {Math.round(st.rate * 100)}%
                </Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Note for ${h.habit_name}`} onPress={() => setNoteFor(h)} hitSlop={6} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={l?.note ? 'document-text' : 'document-text-outline'} size={17} color={l?.note ? h.color : c.muted} />
              </Pressable>
              <HabitCheck
                done={done}
                color={h.color}
                count={h.goal_type === 'count'}
                label={h.habit_name}
                onPress={() => onCheck(h)}
              />
            </Row>
            <HeatGrid start={created > gridStart ? created : gridStart} end={t} color={h.color} isOn={(d) => isDone(h, logOf(h.id, d))} />
          </Card>
        );
      })}

      {/* Habits to stop */}
      <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
        <H2>Habits to stop</H2>
        <Btn small title="New" icon="add" variant="secondary" onPress={() => setEditingStop({ color: '#FF5A5F', icon: 'ban' })} />
      </Row>
      {stops.length === 0 ? (
        <Card>
          <Empty text="Name what's holding you back. Tracking it is step one." icon="ban-outline" />
        </Card>
      ) : null}
      {stops.map((h) => {
        const color = h.color ?? '#FF5A5F';
        const log = stopLogs.find((l) => l.habit_id === h.id && l.log_date === date);
        const streak = cleanStreak(h, stopLogs);
        const clean = log ? log.stayed_clean : null;
        const pct = h.goal_days ? Math.min(1, streak / h.goal_days) : 0;
        return (
          <Card key={h.id}>
            <Row gap={12}>
              <Pressable onPress={() => setEditingStop(h)} style={{ width: 44, height: 44, borderRadius: 21, backgroundColor: tint(color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={(h.icon ?? 'ban') as IconName} size={21} color={color} />
              </Pressable>
              <Pressable onPress={() => setEditingStop(h)} style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }}>{h.habit_name}</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>{h.goal_days ? `Goal ${h.goal_days} days clean` : 'No goal set'}</Text>
              </Pressable>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: c.text, fontSize: 24, fontWeight: '500' }}>{streak}</Text>
                <Text style={{ color: c.muted, fontSize: 11 }}>days clean</Text>
              </View>
            </Row>
            {h.goal_days ? (
              <View style={{ height: 6, borderRadius: 3, backgroundColor: c.cardAlt, overflow: 'hidden' }}>
                <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: color }} />
              </View>
            ) : null}
            <Row gap={8}>
              <Toggle label="Clean" active={clean === true} color={c.accent} onPress={() => saveStopLog(h, { stayed_clean: true })} />
              <Toggle label="Slipped" active={clean === false} color={c.danger} onPress={() => saveStopLog(h, { stayed_clean: false, slip_count: Math.max(1, log?.slip_count ?? 0) })} />
            </Row>
            {clean === false ? (
              <>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Muted>Slips on {prettyDate(date)}</Muted>
                  <Row gap={4}>
                    <IconBtn name="remove-circle-outline" color={c.text} onPress={() => saveStopLog(h, { slip_count: Math.max(0, (log?.slip_count ?? 1) - 1), stayed_clean: (log?.slip_count ?? 1) - 1 <= 0 })} />
                    <Text style={{ color: c.text, fontWeight: '600', fontSize: 18, minWidth: 24, textAlign: 'center' }}>{log?.slip_count ?? 0}</Text>
                    <IconBtn name="add-circle-outline" color={c.text} onPress={() => saveStopLog(h, { slip_count: (log?.slip_count ?? 0) + 1 })} />
                  </Row>
                </Row>
                <TriggerNote initial={log?.trigger_note ?? ''} onSave={(note) => saveStopLog(h, { trigger_note: note || null })} />
              </>
            ) : null}
            <Row gap={4}>
              {lastNDays(30, t).map((d) => {
                const sl = stopLogs.find((x) => x.habit_id === h.id && x.log_date === d);
                const bg = !sl ? c.cardAlt : sl.stayed_clean ? tint(c.accent, 0.7) : color;
                return <View key={d} style={{ flex: 1, height: 14, borderRadius: 3, backgroundColor: bg }} />;
              })}
            </Row>
            <Muted style={{ fontSize: 11 }}>Last 30 days · grey = not logged</Muted>
          </Card>
        );
      })}

      <HabitEditor habit={editing} uid={uid} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast('Habit saved', { icon: 'flame' }); rescheduleSoon(profile); reload(); }} />
      <StopEditor habit={editingStop} uid={uid} onClose={() => setEditingStop(null)} onSaved={() => { setEditingStop(null); toast('Saved'); reload(); }} />
      <CountModal
        habit={countFor}
        current={countFor ? Number(logOf(countFor.id, date)?.count ?? 0) : 0}
        onClose={() => setCountFor(null)}
        onSave={(n) => {
          if (countFor) writeLog(countFor, { count: n });
          setCountFor(null);
        }}
      />
      <NoteModal
        habit={noteFor}
        date={date}
        initial={noteFor ? logOf(noteFor.id, date)?.note ?? '' : ''}
        history={noteFor ? logs.filter((l) => l.habit_id === noteFor.id && l.note).sort((a, b) => b.log_date.localeCompare(a.log_date)) : []}
        onClose={() => setNoteFor(null)}
        onSave={(n) => {
          if (noteFor) writeLog(noteFor, { note: n || null });
          setNoteFor(null);
        }}
      />
    </Screen>
  );
}

/* ---------- heat grid: columns = weeks, rows = Mon..Sun ---------- */
// Starts at the habit's first day, so a new habit doesn't show a big empty grid; small fixed cells.
function HeatGrid({ start, end, color, isOn }: { start: string; end: string; color: string; isOn: (d: string) => boolean }) {
  const c = useTheme();
  const days = diffDays(end, start) + 1;
  if (days < 7) {
    return (
      <Row gap={8}>
        <Ionicons name="calendar-outline" size={14} color={c.muted} />
        <Text style={{ color: c.muted, fontSize: 12 }}>Your history map shows up after your first week</Text>
      </Row>
    );
  }
  const s = fromYMD(start);
  const monday = addDays(start, -((s.getDay() + 6) % 7));
  const weeks = Math.min(GRID_WEEKS, Math.ceil((diffDays(end, monday) + 1) / 7));
  const first = addDays(monday, Math.max(0, Math.ceil((diffDays(end, monday) + 1) / 7) - weeks) * 7);
  const cols: string[][] = [];
  for (let w = 0; w < weeks; w++) cols.push(Array.from({ length: 7 }, (_, i) => addDays(first, w * 7 + i)));
  const CELL = 12;
  return (
    <View accessibilityLabel={`History for the last ${weeks} weeks`} style={{ flexDirection: 'row', gap: 3, alignSelf: 'flex-start' }}>
      {cols.map((col, ci) => (
        <View key={ci} style={{ gap: 3 }}>
          {col.map((d) => (
            <View
              key={d}
              style={{
                width: CELL,
                height: CELL,
                borderRadius: 3,
                backgroundColor: d > end || d < start ? 'transparent' : isOn(d) ? color : tint(color, c.dark ? 0.12 : 0.15),
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/** Round check button: pops and gives a success haptic when a habit gets done. */
function HabitCheck({ done, color, count, label, onPress }: { done: boolean; color: string; count: boolean; label: string; onPress: () => void }) {
  const { style, pop } = usePop();
  const prev = React.useRef(done);
  React.useEffect(() => {
    if (done && !prev.current) pop();
    prev.current = done;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  return (
    <Pressable
      accessibilityRole={count ? 'button' : 'checkbox'}
      accessibilityLabel={count && !done ? `Add to ${label}` : label}
      accessibilityState={count ? undefined : { checked: done }}
      onPress={() => {
        tap(done ? 'light' : count ? 'light' : 'success');
        onPress();
      }}
    >
      <R.View style={[{ width: 44, height: 44, borderRadius: 22, backgroundColor: done ? color : tint(color, 0.14), alignItems: 'center', justifyContent: 'center' }, style]}>
        <Ionicons name={count && !done ? 'add' : 'checkmark'} size={24} color={done ? '#111' : color} />
      </R.View>
    </Pressable>
  );
}

function Toggle({ label, active, color, onPress }: { label: string; active: boolean; color: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} style={{ flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: active ? color : c.border, backgroundColor: active ? tint(color, 0.15) : c.cardAlt }}>
      <Text style={{ color: active ? color : c.text, fontWeight: '600' }}>{label}</Text>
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

/* ---------- bottom sheet wrapper ---------- */
function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const c = useTheme();
  const kb = useKeyboardHeight();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)', paddingBottom: Platform.OS === 'ios' ? 0 : kb }}>
        <View style={{ backgroundColor: solid(c), borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '92%', width: '100%', maxWidth: 760, alignSelf: 'center', borderWidth: 1, borderColor: c.border }}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>{title}</H2>
              <IconBtn name="close" onPress={onClose} color={c.text} label="Close" />
            </Row>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function IconColorPicker({ icons, icon, setIcon, color, setColor }: { icons: IconName[]; icon: string; setIcon: (s: string) => void; color: string; setColor: (s: string) => void }) {
  const c = useTheme();
  return (
    <>
      <Label>Colour</Label>
      <Row gap={12} style={{ flexWrap: 'wrap' }}>
        {HABIT_COLORS.map((col) => (
          <Pressable key={col} onPress={() => setColor(col)} style={{ width: 36, height: 36, borderRadius: 17, backgroundColor: col, borderWidth: 3, borderColor: color === col ? c.text : 'transparent' }} />
        ))}
      </Row>
      <Label>Icon</Label>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {icons.map((ic) => {
          const on = icon === ic;
          return (
            <Pressable key={ic} onPress={() => setIcon(ic)} style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? tint(color, 0.2) : c.cardAlt, borderWidth: 1.5, borderColor: on ? color : 'transparent' }}>
              <Ionicons name={ic} size={20} color={on ? color : c.muted} />
            </Pressable>
          );
        })}
      </Row>
    </>
  );
}

const minus = (hhmm: string, m: number) => {
  const [h, mm] = hhmm.split(':').map(Number);
  const t = (((h * 60 + mm - m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

function HabitEditor({ habit, uid, onClose, onSaved }: { habit: Partial<Habit> | null; uid: string; onClose: () => void; onSaved: () => void }) {
  const c = useTheme();
  const [name, setName] = useState('');
  const [color, setColor] = useState(HABIT_COLORS[0]);
  const [icon, setIcon] = useState('checkmark');
  const [type, setType] = useState<'check' | 'count'>('check');
  const [target, setTarget] = useState('');
  const [unit, setUnit] = useState('');
  const [freq, setFreq] = useState<'daily' | 'weekly' | 'days'>('daily');
  const [perWeek, setPerWeek] = useState(3);
  const [days, setDays] = useState<number[]>([]);
  const [timed, setTimed] = useState(false);
  const [time, setTime] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => {
    if (!habit) return;
    setFreq(habit.frequency ?? 'daily');
    setPerWeek(habit.times_per_week ?? 3);
    setDays(habit.days_of_week ?? []);
    setTimed(!!habit.reminder_time);
    setTime(habit.reminder_time ? habit.reminder_time.slice(0, 5) : null);
    setOffset(habit.reminder_offset_min ?? 0);
    setName(habit.habit_name ?? '');
    setColor(habit.color ?? HABIT_COLORS[0]);
    setIcon(habit.icon ?? 'checkmark');
    setType(habit.goal_type ?? 'check');
    setTarget(habit.target_count != null ? String(habit.target_count) : '');
    setUnit(habit.unit ?? '');
  }, [habit]);

  const save = async () => {
    if (!name.trim()) return notify('Name is required');
    if (type === 'count' && !num(target)) return notify('Set a daily target number');
    if (timed && !time) return notify('Pick the time for the alarm');
    if (freq === 'days' && !days.length) return notify('Pick at least one day');
    setBusy(true);
    const row = {
      habit_name: name.trim(), color, icon, goal_type: type,
      target_count: type === 'count' ? num(target) : null, unit: type === 'count' ? unit.trim() || null : null,
      reminder_time: timed ? time : null, reminder_offset_min: timed ? offset : 0,
      frequency: freq, times_per_week: freq === 'weekly' ? perWeek : null, days_of_week: freq === 'days' ? [...days].sort() : [],
    };
    const res = habit?.id ? await supabase.from('habits').update(row).eq('id', habit.id) : await supabase.from('habits').insert({ ...row, user_id: uid, is_active: true });
    setBusy(false);
    if (res.error) return notify('Save failed', res.error.message);
    onSaved();
  };

  const archive = async () => {
    if (!habit?.id || !(await confirmAsync(`Archive "${habit.habit_name}"?`, 'History is kept. It just stops showing here.', 'Archive'))) return;
    const { error } = await supabase.from('habits').update({ is_active: false }).eq('id', habit.id);
    if (error) return notify('Failed', error.message);
    onSaved();
  };

  return (
    <Sheet visible={!!habit} onClose={onClose} title={habit?.id ? 'Edit habit' : 'New habit'}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Go to gym" autoFocus={!habit?.id} />
      <Label>Type</Label>
      <Segmented<'check' | 'count'> value={type} onChange={setType} options={[{ value: 'check', label: 'Yes / No' }, { value: 'count', label: 'Count / measure' }]} />
      {type === 'count' ? (
        <Row gap={12}>
          <Field containerStyle={{ flex: 1 }} label="Daily target" value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="10000" />
          <Field containerStyle={{ flex: 1 }} label="Unit" value={unit} onChangeText={setUnit} placeholder="steps" />
        </Row>
      ) : null}
      <Label>How often</Label>
      <Segmented<'daily' | 'weekly' | 'days'>
        value={freq}
        onChange={setFreq}
        options={[
          { value: 'daily', label: 'Every day' },
          { value: 'weekly', label: 'Times a week' },
          { value: 'days', label: 'Specific days' },
        ]}
      />
      {freq === 'weekly' ? (
        <View style={{ gap: 8 }}>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <Chip key={n} label={`${n}×`} active={perWeek === n} onPress={() => setPerWeek(n)} />
            ))}
          </Row>
          <Muted>Any days you like. The streak counts weeks where you hit {perWeek}×, and rest days never break it</Muted>
        </View>
      ) : null}
      {freq === 'days' ? (
        <View style={{ gap: 8 }}>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {WEEK_ORDER.map((d) => (
              <Chip key={d} label={WEEKDAYS[d]} active={days.includes(d)} onPress={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])} />
            ))}
          </Row>
          <Muted>Only these days count. Other days are rest days and never break the streak</Muted>
        </View>
      ) : null}
      <Label>Timed habit</Label>
      <Pressable onPress={() => setTimed(!timed)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Check checked={timed} onPress={() => setTimed(!timed)} color={color} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '500' }}>{freq === 'days' ? 'Ring an alarm on those days' : freq === 'weekly' ? 'Ring an alarm until the week is done' : 'Ring an alarm every day'}</Text>
          <Muted>For habits with a set time, like gym at 6 PM or reading at 10 PM</Muted>
        </View>
      </Pressable>
      {timed ? (
        <View style={{ gap: 12 }}>
          <TimeField label="Time" value={time} onChange={setTime} defaultValue="18:00" />
          <Label>Heads-up before</Label>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {[0, 5, 10, 15, 30, 60].map((m) => (
              <Chip key={m} label={m ? `${m} min before` : 'No heads-up'} active={offset === m} onPress={() => setOffset(m)} />
            ))}
          </Row>
          <Muted>
            {time ? `Alarm at ${fmt12(time)}${offset ? `, plus a heads-up at ${fmt12(minus(time, offset))}` : ''}. Turn on notifications in the Notifications tab.` : ''}
          </Muted>
        </View>
      ) : null}
      <IconColorPicker icons={HABIT_ICONS} icon={icon} setIcon={setIcon} color={color} setColor={setColor} />
      <Btn title="Save" onPress={save} loading={busy} />
      {habit?.id ? <Btn title="Archive habit" variant="danger" icon="archive-outline" onPress={archive} /> : null}
    </Sheet>
  );
}

function StopEditor({ habit, uid, onClose, onSaved }: { habit: Partial<HabitToStop> | null; uid: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [color, setColor] = useState('#FF5A5F');
  const [icon, setIcon] = useState('ban');
  const [busy, setBusy] = useState(false);
  React.useEffect(() => {
    if (!habit) return;
    setName(habit.habit_name ?? '');
    setGoal(habit.goal_days != null ? String(habit.goal_days) : '');
    setColor(habit.color ?? '#FF5A5F');
    setIcon(habit.icon ?? 'ban');
  }, [habit]);

  const save = async () => {
    if (!name.trim()) return notify('Name is required');
    setBusy(true);
    const g = parseInt(goal, 10);
    const row = { habit_name: name.trim(), goal_days: Number.isFinite(g) ? g : null, color, icon };
    const res = habit?.id ? await supabase.from('habits_to_stop').update(row).eq('id', habit.id) : await supabase.from('habits_to_stop').insert({ ...row, user_id: uid, is_active: true });
    setBusy(false);
    if (res.error) return notify('Save failed', res.error.message);
    onSaved();
  };
  const archive = async () => {
    if (!habit?.id || !(await confirmAsync(`Archive "${habit.habit_name}"?`, undefined, 'Archive'))) return;
    const { error } = await supabase.from('habits_to_stop').update({ is_active: false }).eq('id', habit.id);
    if (error) return notify('Failed', error.message);
    onSaved();
  };

  return (
    <Sheet visible={!!habit} onClose={onClose} title={habit?.id ? 'Edit habit to stop' : 'Habit to stop'}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Late-night delivery" autoFocus={!habit?.id} />
      <Field label="Goal (days clean, optional)" value={goal} onChangeText={setGoal} keyboardType="number-pad" placeholder="30" />
      <IconColorPicker icons={STOP_ICONS} icon={icon} setIcon={setIcon} color={color} setColor={setColor} />
      <Btn title="Save" onPress={save} loading={busy} />
      {habit?.id ? <Btn title="Archive" variant="danger" icon="archive-outline" onPress={archive} /> : null}
    </Sheet>
  );
}

function CountModal({ habit, current, onClose, onSave }: { habit: Habit | null; current: number; onClose: () => void; onSave: (n: number) => void }) {
  const c = useTheme();
  const [v, setV] = useState('');
  React.useEffect(() => setV(current ? String(current) : ''), [habit, current]);
  if (!habit) return null;
  const target = Number(habit.target_count ?? 0);
  const quick = target >= 1000 ? [1000, 2500, 5000] : [1, 2, 5];
  return (
    <Sheet visible onClose={onClose} title={habit.habit_name}>
      <Text style={{ color: c.text, fontSize: 32, fontWeight: '500', textAlign: 'center' }}>
        {num(v) || 0}
        <Text style={{ color: c.muted, fontSize: 18 }}> / {target} {habit.unit ?? ''}</Text>
      </Text>
      <Field value={v} onChangeText={setV} keyboardType="decimal-pad" placeholder="0" style={{ textAlign: 'center', fontSize: 20 }} />
      <Row gap={8}>
        {quick.map((q) => (
          <Btn key={q} small title={`+${q}`} variant="secondary" style={{ flex: 1 }} onPress={() => setV(String((num(v) || 0) + q))} />
        ))}
        <Btn small title="Goal" variant="secondary" style={{ flex: 1 }} onPress={() => setV(String(target))} />
      </Row>
      <Btn title="Save" onPress={() => onSave(num(v) || 0)} />
    </Sheet>
  );
}

function NoteModal({ habit, date, initial, history, onClose, onSave }: { habit: Habit | null; date: string; initial: string; history: HabitLog[]; onClose: () => void; onSave: (s: string) => void }) {
  const c = useTheme();
  const [v, setV] = useState(initial);
  React.useEffect(() => setV(initial), [habit, initial]);
  if (!habit) return null;
  return (
    <Sheet visible onClose={onClose} title={`${habit.habit_name} · journal`}>
      <Field label={prettyDate(date)} value={v} onChangeText={setV} multiline placeholder="How did it go? What changed?" />
      <Btn title="Save note" onPress={() => onSave(v.trim())} />
      {history.length ? <Divider /> : null}
      {history.slice(0, 20).map((l) => (
        <View key={l.log_date} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ width: 4, borderRadius: 2, backgroundColor: habit.color }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: c.muted, fontSize: 12, fontWeight: '500' }}>{prettyDate(l.log_date)}</Text>
            <Text style={{ color: c.text, lineHeight: 20 }}>{l.note}</Text>
          </View>
        </View>
      ))}
    </Sheet>
  );
}
