import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/typography';
import { ProgressRing } from '@/components/charts';
import { toast } from '@/components/motion';
import { DateField, fmt12, TimeField } from '@/components/pickers';
import { Btn, Card, Check, Chip, confirmAsync, Empty, Field, H2, IconBtn, Label, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { addDays, lastNDays, prettyDate } from '@/lib/date';
import { useKeyboardHeight } from '@/lib/keyboard';
import { calendarToday, MED_REPEAT_MIN, rescheduleSoon } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { HABIT_COLORS, solid, tint, useTheme } from '@/lib/theme';
import type { Medication, MedLog } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

const nowHHMM = () => new Date().toTimeString().slice(0, 5);

export default function Meds() {
  const c = useTheme();
  const { session, profile } = useAuth();
  const uid = session!.user.id;
  const [date, setDate] = useState(calendarToday());
  const [meds, setMeds] = useState<Medication[]>([]);
  const [logs, setLogs] = useState<MedLog[]>([]);
  const [editing, setEditing] = useState<Partial<Medication> | null>(null);
  const isToday = date === calendarToday();

  const { refreshing, reload, loading } = useLoader(async () => {
    const [m, l] = await Promise.all([
      supabase.from('medications').select('*').order('created_at'),
      supabase.from('med_logs').select('*').gte('log_date', [lastNDays(30)[0], date].sort()[0]),
    ]);
    setMeds(must(m));
    setLogs(must(l));
  }, [date]);

  const active = meds.filter((m) => m.is_active && m.start_date <= date && (!m.end_date || m.end_date >= date));
  const doses = active
    .flatMap((m) => m.times.map((t) => ({ m, t })))
    .sort((a, b) => a.t.localeCompare(b.t));
  const taken = (m: Medication, t: string, d = date) => logs.find((l) => l.med_id === m.id && l.log_date === d && l.slot_time === t);
  const takenCount = doses.filter((x) => taken(x.m, x.t)).length;

  const toggle = async (m: Medication, t: string) => {
    const ex = taken(m, t);
    if (ex) {
      setLogs((ls) => ls.filter((x) => x.id !== ex.id));
      const { error } = await supabase.from('med_logs').delete().eq('id', ex.id);
      if (error) notify('Failed', error.message);
    } else {
      const temp: MedLog = { id: `tmp-${Date.now()}`, med_id: m.id, log_date: date, slot_time: t, taken_at: new Date().toISOString() };
      setLogs((ls) => [...ls, temp]);
      const { error } = await supabase.from('med_logs').insert({ user_id: uid, med_id: m.id, log_date: date, slot_time: t });
      if (error) {
        setLogs((ls) => ls.filter((x) => x.id !== temp.id));
        return notify('Failed', error.message);
      }
      toast(`${m.name} taken`, { icon: 'medkit' });
    }
    rescheduleSoon(profile); // stops the "still need to take" nudges for this dose
    reload();
  };

  // 7-day adherence per med
  const adherence = (m: Medication) => {
    const ds = lastNDays(7).filter((d) => d >= m.start_date && (!m.end_date || d <= m.end_date) && d <= calendarToday());
    const exp = ds.length * m.times.length;
    const got = logs.filter((l) => l.med_id === m.id && ds.includes(l.log_date)).length;
    return exp ? got / exp : 0;
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading}>
      <Row style={{ justifyContent: 'space-between' }}>
        <IconBtn name="chevron-back" color={c.text} onPress={() => setDate(addDays(date, -1))} />
        <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }}>{isToday ? 'Today' : prettyDate(date)}</Text>
        <IconBtn name="chevron-forward" color={c.text} onPress={() => setDate(addDays(date, 1))} />
      </Row>

      <Card>
        <Row gap={16}>
          <ProgressRing size={84} stroke={9} progress={doses.length ? takenCount / doses.length : 0} color="#F472B6">
            <Text style={{ color: c.text, fontWeight: '600', fontSize: 18 }}>
              {takenCount}/{doses.length}
            </Text>
          </ProgressRing>
          <View style={{ flex: 1, gap: 4 }}>
            <H2>{doses.length === 0 ? 'No doses scheduled' : takenCount === doses.length ? 'All doses taken' : `${doses.length - takenCount} dose${doses.length - takenCount > 1 ? 's' : ''} left`}</H2>
            <Muted>
              Each dose rings at its time, then nudges every {MED_REPEAT_MIN} min until you tick it off here.
            </Muted>
          </View>
        </Row>
      </Card>

      {doses.length ? (
        <Card>
          <H2>Doses</H2>
          {doses.map(({ m, t }) => {
            const tk = taken(m, t);
            const late = isToday && !tk && t < nowHHMM();
            return (
              <Pressable key={`${m.id}-${t}`} onPress={() => toggle(m, t)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Row gap={12} style={{ paddingVertical: 8 }}>
                  <Check checked={!!tk} onPress={() => toggle(m, t)} size={26} color={m.color} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '600', fontSize: 15, textDecorationLine: tk ? 'line-through' : 'none' }}>
                      {m.name}
                      {m.dose ? <Text style={{ color: c.muted, fontWeight: '600' }}> · {m.dose}</Text> : null}
                    </Text>
                    <Text style={{ color: late ? c.danger : c.muted, fontSize: 12, fontWeight: late ? '500' : '400' }}>
                      {fmt12(t)}
                      {tk ? ` · taken ${fmt12(new Date(tk.taken_at).toTimeString().slice(0, 5))}` : late ? ' · overdue' : ''}
                    </Text>
                  </View>
                </Row>
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
        <H2>My medicines</H2>
        <Btn small title="Add" icon="add" onPress={() => setEditing({ times: ['09:00'], color: '#F472B6', is_active: true })} />
      </Row>
      {meds.length === 0 ? (
        <Card>
          <Empty text="Add a medicine or supplement with its times and Kai will remind you" icon="medkit-outline" />
        </Card>
      ) : null}
      {meds.map((m) => (
        <Card key={m.id} onPress={() => setEditing(m)} style={{ opacity: m.is_active ? 1 : 0.55 }}>
          <Row gap={12}>
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: tint(m.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="medkit" size={19} color={m.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '600' }}>
                {m.name}
                {m.dose ? <Text style={{ color: c.muted, fontWeight: '600' }}> · {m.dose}</Text> : null}
              </Text>
              <Muted>
                {m.times.length}× a day · {m.times.map(fmt12).join(', ')}
                {m.end_date ? ` · until ${prettyDate(m.end_date)}` : ''}
                {!m.is_active ? ' · paused' : ''}
              </Muted>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: c.text, fontWeight: '600' }}>{Math.round(adherence(m) * 100)}%</Text>
              <Muted style={{ fontSize: 11 }}>7-day</Muted>
            </View>
          </Row>
        </Card>
      ))}

      <Muted style={{ textAlign: 'center' }}>Kai helps you stay consistent. It doesn't give medical advice; ask your doctor or pharmacist about doses.</Muted>
      <Btn title="Notification settings" variant="ghost" icon="notifications-outline" onPress={() => router.push('/notifications' as never)} />

      <MedEditor
        med={editing}
        uid={uid}
        onClose={() => setEditing(null)}
        onSaved={(msg) => {
          setEditing(null);
          toast(msg, { icon: 'medkit' });
          rescheduleSoon(profile);
          reload();
        }}
      />
    </Screen>
  );
}

function MedEditor({ med, uid, onClose, onSaved }: { med: Partial<Medication> | null; uid: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const c = useTheme();
  const kb = useKeyboardHeight();
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [times, setTimes] = useState<string[]>([]);
  const [color, setColor] = useState('#F472B6');
  const [end, setEnd] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (!med) return;
    setName(med.name ?? '');
    setDose(med.dose ?? '');
    setTimes(med.times ?? ['09:00']);
    setColor(med.color ?? '#F472B6');
    setEnd(med.end_date ?? null);
    setNotes(med.notes ?? '');
    setActive(med.is_active ?? true);
  }, [med]);

  const preset = (n: number) => {
    const sets: Record<number, string[]> = { 1: ['09:00'], 2: ['09:00', '21:00'], 3: ['08:00', '14:00', '20:00'], 4: ['08:00', '12:00', '16:00', '20:00'] };
    setTimes(sets[n]);
  };

  const save = async () => {
    if (!name.trim()) return notify('Name is required');
    if (!times.length) return notify('Add at least one time');
    setBusy(true);
    const row = { name: name.trim(), dose: dose.trim() || null, times: [...new Set(times)].sort(), color, end_date: end, notes: notes.trim() || null, is_active: active };
    const res = med?.id ? await supabase.from('medications').update(row).eq('id', med.id) : await supabase.from('medications').insert({ ...row, user_id: uid });
    setBusy(false);
    if (res.error) return notify('Save failed', res.error.message);
    onSaved(med?.id ? 'Medicine updated' : 'Medicine added');
  };
  const remove = async () => {
    if (!med?.id || !(await confirmAsync(`Delete ${med.name}?`, 'Its history is deleted too. Use "Pause" to keep history.'))) return;
    const { error } = await supabase.from('medications').delete().eq('id', med.id);
    if (error) return notify('Delete failed', error.message);
    onSaved('Medicine deleted');
  };

  return (
    <Modal visible={!!med} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)', paddingBottom: Platform.OS === 'ios' ? 0 : kb }}>
        <View style={{ backgroundColor: solid(c), borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '92%', width: '100%', maxWidth: 760, alignSelf: 'center', borderWidth: 1, borderColor: c.border }}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>{med?.id ? 'Edit medicine' : 'New medicine'}</H2>
              <IconBtn name="close" onPress={onClose} color={c.text} label="Close" />
            </Row>
            <Field label="Name" value={name} onChangeText={setName} placeholder="Vitamin D, Panadol…" autoFocus={!med?.id} />
            <Field label="Dose (optional)" value={dose} onChangeText={setDose} placeholder="1 tablet, 500 mg, 5 ml" />
            <Label>How many times a day?</Label>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {[1, 2, 3, 4].map((n) => (
                <Chip key={n} label={`${n}×`} active={times.length === n} onPress={() => preset(n)} />
              ))}
            </Row>
            <Label>At what times?</Label>
            {times.map((t, i) => (
              <Row key={i} gap={8}>
                <View style={{ flex: 1 }}>
                  <TimeField value={t} onChange={(v) => v && setTimes((ts) => ts.map((x, k) => (k === i ? v : x)))} />
                </View>
                {times.length > 1 ? <IconBtn name="remove-circle-outline" color={c.danger} onPress={() => setTimes((ts) => ts.filter((_, k) => k !== i))} label="Remove time" /> : null}
              </Row>
            ))}
            {times.length < 8 ? <Btn small title="Add a time" icon="add" variant="secondary" onPress={() => setTimes((ts) => [...ts, '12:00'])} /> : null}
            <DateField label="Until (optional)" value={end} onChange={setEnd} placeholder="Ongoing" clearable maxYear={new Date().getFullYear() + 3} minYear={new Date().getFullYear()} />
            <Label>Colour</Label>
            <Row gap={12} style={{ flexWrap: 'wrap' }}>
              {HABIT_COLORS.map((col) => (
                <Pressable key={col} onPress={() => setColor(col)} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: col, borderWidth: 3, borderColor: color === col ? c.text : 'transparent' }} />
              ))}
            </Row>
            <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="With food, before sleep…" multiline />
            {med?.id ? (
              <Pressable onPress={() => setActive(!active)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Check checked={!active} onPress={() => setActive(!active)} />
                <Text style={{ color: c.text, fontWeight: '500' }}>Paused (no reminders, history kept)</Text>
              </Pressable>
            ) : null}
            <Btn title="Save" icon="checkmark" onPress={save} loading={busy} />
            {med?.id ? <Btn title="Delete" variant="danger" icon="trash-outline" onPress={remove} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
