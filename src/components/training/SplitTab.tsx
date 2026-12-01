import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '@/components/typography';
import { toast } from '@/components/motion';
import { Btn, Card, Chip, confirmAsync, Field, H2, IconBtn, Muted, notify, Row } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useExerciseIndex } from '@/lib/exercises';
import { dayId, fromTemplate, SPLIT_TEMPLATES, type Split, type SplitDay } from '@/lib/splits';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { ExerciseDetail, ExercisePicker } from './ExerciseUI';

/** Set up your split (optional). The Log tab then shows the right day's exercises. */
export function SplitTab({ split, onChange, recent }: { split: Split | null; onChange: (s: Split | null) => void; recent: string[] }) {
  const c = useTheme();
  const { session } = useAuth();
  const { rows } = useExerciseIndex();
  const [busy, setBusy] = useState(false);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);

  const create = async (name: string, days: SplitDay[]) => {
    setBusy(true);
    const { data, error } = await supabase.from('training_splits').insert({ user_id: session!.user.id, name, days }).select('*').single();
    setBusy(false);
    if (error) return notify('Failed', error.message);
    onChange(data as Split);
    setOpenDay(days[0]?.id ?? null);
    toast('Split created', { icon: 'calendar' });
  };

  const save = async (next: Split) => {
    onChange(next);
    const { error } = await supabase.from('training_splits').update({ name: next.name, days: next.days, updated_at: new Date().toISOString() }).eq('id', next.id);
    if (error) notify('Save failed', error.message);
  };
  const setDay = (id: string, patch: Partial<SplitDay>) => split && save({ ...split, days: split.days.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  /** while typing: update on screen only; saved when the field loses focus */
  const editDay = (id: string, patch: Partial<SplitDay>) => split && onChange({ ...split, days: split.days.map((d) => (d.id === id ? { ...d, ...patch } : d)) });

  if (!split)
    return (
      <>
        <Card>
          <H2>Set up your split</H2>
          <Muted>Optional. Pick a starting point and change anything. Then in the Log tab you choose today's day and its exercises are ready to log.</Muted>
        </Card>
        {SPLIT_TEMPLATES.map((t) => (
          <Card key={t.name} onPress={() => !busy && create(t.name, fromTemplate(t, rows))}>
            <Row gap={12}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }}>{t.name}</Text>
                <Muted>{t.desc}</Muted>
                <Text style={{ color: c.muted, fontSize: 12 }}>{t.days.map((d) => d.name).join(' · ')}</Text>
              </View>
              <Ionicons name="add-circle-outline" size={22} color={c.accent} />
            </Row>
          </Card>
        ))}
        <Btn title="Start from scratch" variant="secondary" icon="create-outline" loading={busy} onPress={() => create('My split', [{ id: dayId(), name: 'Day 1', exercises: [] }])} />
      </>
    );

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= split.days.length) return;
    const days = [...split.days];
    [days[i], days[j]] = [days[j], days[i]];
    save({ ...split, days });
  };
  const removeSplit = async () => {
    if (!(await confirmAsync(`Delete "${split.name}"?`, 'Your logged sets stay.', 'Delete'))) return;
    const { error } = await supabase.from('training_splits').delete().eq('id', split.id);
    if (error) return notify('Failed', error.message);
    onChange(null);
  };

  return (
    <>
      <Card>
        <Field label="Split name" value={split.name} onChangeText={(v) => onChange({ ...split, name: v })} onEndEditing={() => save(split)} />
        <Muted>The cycle repeats in this order. Rest days count, so the Log tab can suggest what's next.</Muted>
      </Card>

      {split.days.map((d, i) => {
        const open = openDay === d.id;
        return (
          <Card key={d.id}>
            <Pressable onPress={() => setOpenDay(open ? null : d.id)}>
              <Row gap={12}>
                <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: d.rest ? c.cardAlt : tint(c.accent, 0.15), alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: d.rest ? c.muted : c.accent, fontWeight: '500' }}>{i + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }}>{d.name}</Text>
                  <Muted>{d.rest ? 'Rest day' : `${d.exercises.length} exercise${d.exercises.length === 1 ? '' : 's'}`}</Muted>
                </View>
                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
              </Row>
            </Pressable>
            {open ? (
              <View style={{ gap: 10 }}>
                <Row gap={8}>
                  <Field containerStyle={{ flex: 1 }} value={d.name} onChangeText={(v) => editDay(d.id, { name: v })} onEndEditing={() => save(split)} placeholder="Day name" />
                  <Chip label="Rest day" active={!!d.rest} onPress={() => setDay(d.id, { rest: !d.rest })} />
                </Row>
                {!d.rest ? (
                  <>
                    {d.exercises.map((e, k) => (
                      <Row key={`${e.name}-${k}`} gap={8}>
                        <Pressable style={{ flex: 1 }} onPress={() => e.id && setDetail(e.id)}>
                          <Text style={{ color: c.text }} numberOfLines={2}>
                            {e.name} {e.id ? <Ionicons name="information-circle-outline" size={13} color={c.muted} /> : null}
                          </Text>
                        </Pressable>
                        <TextInput
                          value={e.sets ? String(e.sets) : ''}
                          onChangeText={(v) => editDay(d.id, { exercises: d.exercises.map((x, y) => (y === k ? { ...x, sets: parseInt(v, 10) || undefined } : x)) })}
                          onEndEditing={() => save(split)}
                          keyboardType="number-pad"
                          placeholder="sets"
                          placeholderTextColor={c.muted}
                          style={{ width: 46, color: c.text, backgroundColor: c.input, borderRadius: 8, borderWidth: 1, borderColor: c.border, paddingVertical: 6, textAlign: 'center' }}
                        />
                        <Text style={{ color: c.muted }}>×</Text>
                        <TextInput
                          value={e.reps ?? ''}
                          onChangeText={(v) => editDay(d.id, { exercises: d.exercises.map((x, y) => (y === k ? { ...x, reps: v } : x)) })}
                          onEndEditing={() => save(split)}
                          placeholder={e.timed ? 'time' : 'reps'}
                          placeholderTextColor={c.muted}
                          style={{ width: 58, color: c.text, backgroundColor: c.input, borderRadius: 8, borderWidth: 1, borderColor: c.border, paddingVertical: 6, textAlign: 'center' }}
                        />
                        <IconBtn name="close" color={c.muted} onPress={() => setDay(d.id, { exercises: d.exercises.filter((_, y) => y !== k) })} label="Remove exercise" />
                      </Row>
                    ))}
                    <Btn small title="Add exercise" icon="add" variant="secondary" onPress={() => setPickFor(d.id)} />
                  </>
                ) : null}
                <Row gap={8} style={{ justifyContent: 'flex-end' }}>
                  <IconBtn name="arrow-up" color={c.muted} onPress={() => move(i, -1)} label="Move up" />
                  <IconBtn name="arrow-down" color={c.muted} onPress={() => move(i, 1)} label="Move down" />
                  <IconBtn
                    name="trash-outline"
                    color={c.danger}
                    onPress={async () => (await confirmAsync(`Remove ${d.name}?`)) && save({ ...split, days: split.days.filter((x) => x.id !== d.id) })}
                    label="Remove day"
                  />
                </Row>
              </View>
            ) : null}
          </Card>
        );
      })}

      <Row gap={12}>
        <Btn
          title="Add day"
          icon="add"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => {
            const d = { id: dayId(), name: `Day ${split.days.length + 1}`, exercises: [] };
            save({ ...split, days: [...split.days, d] });
            setOpenDay(d.id);
          }}
        />
        <Btn title="Add rest day" icon="bed-outline" variant="secondary" style={{ flex: 1 }} onPress={() => save({ ...split, days: [...split.days, { id: dayId(), name: 'Rest', rest: true, exercises: [] }] })} />
      </Row>
      <Btn title="Delete this split" variant="ghost" icon="trash-outline" onPress={removeSplit} />

      <ExercisePicker
        visible={!!pickFor}
        onClose={() => setPickFor(null)}
        recent={recent}
        onPick={(x) => {
          const d = split.days.find((y) => y.id === pickFor);
          if (d) setDay(d.id, { exercises: [...d.exercises, x.timed ? { ...x, sets: 1, reps: '20 min', timed: true } : { ...x, sets: 3, reps: '8-12' }] });
          setPickFor(null);
          toast(`Added ${x.name}`, { icon: 'add-circle' });
        }}
      />
      <ExerciseDetail id={detail} onClose={() => setDetail(null)} />
    </>
  );
}
