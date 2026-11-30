import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { toast } from '@/components/motion';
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
import { addDays, fromYMD, lastNDays, prettyDate, today, weekday } from '@/lib/date';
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

  const { refreshing, reload } = useLoader(async () => {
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

  const dayProgress = (d: string) => (habits.length ? habits.filter((h) => isDone(h, logOf(h.id, d))).length / habits.length : 0);

  const writeLog = async (h: Habit, patch: Partial<HabitLog>) => {
    const cur = logOf(h.id, date);
    const next: HabitLog = { habit_id: h.id, log_date: date, completed: cur?.completed ?? false, count: cur?.count ?? null, note: cur?.note ?? null, ...patch };
    if (h.goal_type === 'count') next.completed = isDone(h, next);
    setLogs((ls) => [...ls.filter((l) => !(l.habit_id === h.id && l.log_date === date)), next]);
    const { id: _id, ...row } = next;
    const { error } = await supabase.from('habit_logs').upsert({ ...row, user_id: uid }, { onConflict: 'habit_id,log_date' });
    if (error) return notify('Save failed', error.message);
    if (next.completed && !cur?.completed) toast(`${h.habit_name} done 🔥`, { icon: 'flame' });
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
    else toast(next.stayed_clean ? 'Clean day logged 💪' : 'Slip logged. Reset and go again.', { icon: next.stayed_clean ? 'shield-checkmark' : 'refresh' });
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {/* Week rings */}
      <View style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <IconBtn name="chevron-back" color={c.text} onPress={() => setDate(addDays(date, -7))} />
          <Text style={{ color: c.text, fontWeight: '800' }}>{prettyDate(date)}</Text>
          <IconBtn name="chevron-forward" color={c.text} onPress={() => setDate(addDays(date, 7) > t ? t : addDays(date, 7))} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          {week.map((d) => {
            const sel = d === date;
            const future = d > t;
            return (
              <Pressable key={d} disabled={future} onPress={() => setDate(d)} style={{ alignItems: 'center', gap: 4, flex: 1, opacity: future ? 0.35 : 1 }}>
                <Text style={{ color: sel ? c.text : c.muted, fontSize: 12, fontWeight: sel ? '800' : '600' }}>{weekday(d)}</Text>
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
        const s = streaks.find((x) => x.habit_id === h.id);
        const eff = s ? Math.round((s.total_completed / Math.max(1, s.days_tracked)) * 100) : 0;
        return (
          <Card key={h.id} style={{ gap: 12 }}>
            <Row gap={12}>
              <Pressable onPress={() => setEditing(h)} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: tint(h.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={h.icon as IconName} size={21} color={h.color} />
              </Pressable>
              <Pressable onPress={() => setEditing(h)} style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }} numberOfLines={1}>{h.habit_name}</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  {h.goal_type === 'count' ? `${Number(l?.count ?? 0)}/${Number(h.target_count ?? 0)} ${h.unit ?? ''} · ` : ''}
                  Streak {s?.current_streak ?? 0} · Best {s?.best_streak ?? 0} · {eff}%
                </Text>
              </Pressable>
              <Pressable onPress={() => setNoteFor(h)} hitSlop={6} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={l?.note ? 'document-text' : 'document-text-outline'} size={17} color={l?.note ? h.color : c.muted} />
              </Pressable>
              <Pressable
                onPress={() => onCheck(h)}
                style={({ pressed }) => ({
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: done ? h.color : tint(h.color, 0.14),
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: [{ scale: pressed ? 0.9 : 1 }],
                })}
              >
                <Ionicons name={h.goal_type === 'count' && !done ? 'add' : 'checkmark'} size={24} color={done ? '#111' : h.color} />
              </Pressable>
            </Row>
            <HeatGrid start={gridStart} end={t} color={h.color} isOn={(d) => isDone(h, logOf(h.id, d))} />
          </Card>
        );
      })}

      {/* Habits to stop */}
      <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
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
              <Pressable onPress={() => setEditingStop(h)} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: tint(color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={(h.icon ?? 'ban') as IconName} size={21} color={color} />
              </Pressable>
              <Pressable onPress={() => setEditingStop(h)} style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>{h.habit_name}</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>{h.goal_days ? `Goal ${h.goal_days} days clean` : 'No goal set'}</Text>
              </Pressable>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: c.text, fontSize: 24, fontWeight: '800' }}>{streak}</Text>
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
                    <Text style={{ color: c.text, fontWeight: '800', fontSize: 18, minWidth: 24, textAlign: 'center' }}>{log?.slip_count ?? 0}</Text>
                    <IconBtn name="add-circle-outline" color={c.text} onPress={() => saveStopLog(h, { slip_count: (log?.slip_count ?? 0) + 1 })} />
                  </Row>
                </Row>
                <TriggerNote initial={log?.trigger_note ?? ''} onSave={(note) => saveStopLog(h, { trigger_note: note || null })} />
              </>
            ) : null}
            <Row gap={3}>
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
function HeatGrid({ start, end, color, isOn }: { start: string; end: string; color: string; isOn: (d: string) => boolean }) {
  const c = useTheme();
  const s = fromYMD(start);
  const monday = addDays(start, -((s.getDay() + 6) % 7));
  const cols: string[][] = [];
  for (let w = 0; w <= GRID_WEEKS; w++) cols.push(Array.from({ length: 7 }, (_, i) => addDays(monday, w * 7 + i)));
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {cols.map((col, ci) => (
        <View key={ci} style={{ flex: 1, gap: 3 }}>
          {col.map((d) => (
            <View
              key={d}
              style={{
                aspectRatio: 1,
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

function Toggle({ label, active, color, onPress }: { label: string; active: boolean; color: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} style={{ flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: active ? color : c.border, backgroundColor: active ? tint(color, 0.15) : c.cardAlt }}>
      <Text style={{ color: active ? color : c.text, fontWeight: '800' }}>{label}</Text>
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
          <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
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
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {HABIT_COLORS.map((col) => (
          <Pressable key={col} onPress={() => setColor(col)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: col, borderWidth: 3, borderColor: color === col ? c.text : 'transparent' }} />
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
  const [timed, setTimed] = useState(false);
  const [time, setTime] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => {
    if (!habit) return;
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
    if (timed && !time) return notify('Pick the time for the daily alarm');
    setBusy(true);
    const row = {
      habit_name: name.trim(), color, icon, goal_type: type,
      target_count: type === 'count' ? num(target) : null, unit: type === 'count' ? unit.trim() || null : null,
      reminder_time: timed ? time : null, reminder_offset_min: timed ? offset : 0,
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
        <Row gap={10}>
          <Field containerStyle={{ flex: 1 }} label="Daily target" value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="10000" />
          <Field containerStyle={{ flex: 1 }} label="Unit" value={unit} onChangeText={setUnit} placeholder="steps" />
        </Row>
      ) : null}
      <Label>Timed habit</Label>
      <Pressable onPress={() => setTimed(!timed)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Check checked={timed} onPress={() => setTimed(!timed)} color={color} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '700' }}>Ring an alarm every day</Text>
          <Muted>For habits with a set time, like gym at 6 PM or reading at 10 PM.</Muted>
        </View>
      </Pressable>
      {timed ? (
        <View style={{ gap: 10 }}>
          <TimeField label="Daily time" value={time} onChange={setTime} defaultValue="18:00" />
          <Label>Heads-up before</Label>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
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
      <Text style={{ color: c.text, fontSize: 32, fontWeight: '800', textAlign: 'center' }}>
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
            <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>{prettyDate(l.log_date)}</Text>
            <Text style={{ color: c.text, lineHeight: 20 }}>{l.note}</Text>
          </View>
        </View>
      ))}
    </Sheet>
  );
}
