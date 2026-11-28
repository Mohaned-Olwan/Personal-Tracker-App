import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from 'react-native';
import {
  Btn,
  Card,
  confirmAsync,
  DateStepper,
  Divider,
  Empty,
  Field,
  H2,
  IconBtn,
  Muted,
  notify,
  num,
  Progress,
  Row,
  Screen,
} from '@/components/ui';
import { estimateMacros } from '@/lib/ai';
import { useAuth } from '@/lib/auth';
import { today } from '@/lib/date';
import { sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import type { Meal } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Draft = { meal_name: string; calories: string; protein: string; carb: string; fat: string };
const blank: Draft = { meal_name: '', calories: '', protein: '', carb: '', fat: '' };

export default function Nutrition() {
  const c = useTheme();
  const { profile, session } = useAuth();
  const [date, setDate] = useState(today());
  const [meals, setMeals] = useState<Meal[]>([]);
  const [draft, setDraft] = useState<Draft>(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aiFlag, setAiFlag] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  const { refreshing, reload } = useLoader(async () => {
    const res = await supabase.from('calories').select('*').eq('log_date', date).order('created_at');
    setMeals(must(res));
  }, [date]);

  const calT = profile?.calories_target ?? 2000;
  const proT = profile?.protein_target ?? 150;
  const tot = {
    cal: sum(meals, (m) => m.calories),
    p: sum(meals, (m) => m.protein),
    c: sum(meals, (m) => m.carb),
    f: sum(meals, (m) => m.fat),
  };

  const set = (k: keyof Draft) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const save = async () => {
    if (!draft.meal_name.trim()) return notify('Meal name is required');
    setSaving(true);
    const row = {
      meal_name: draft.meal_name.trim(),
      calories: num(draft.calories),
      protein: num(draft.protein),
      carb: num(draft.carb),
      fat: num(draft.fat),
      log_date: date,
    };
    const res = editingId
      ? await supabase.from('calories').update(row).eq('id', editingId)
      : await supabase.from('calories').insert({ ...row, user_id: session!.user.id, ai_estimated: aiFlag });
    setSaving(false);
    if (res.error) return notify('Save failed', res.error.message);
    setDraft(blank);
    setEditingId(null);
    setAiFlag(false);
    reload();
  };

  const edit = (m: Meal) => {
    setEditingId(m.id);
    setAiFlag(m.ai_estimated);
    setDraft({
      meal_name: m.meal_name,
      calories: String(m.calories ?? ''),
      protein: String(m.protein ?? ''),
      carb: String(m.carb ?? ''),
      fat: String(m.fat ?? ''),
    });
  };

  const remove = async (m: Meal) => {
    if (!(await confirmAsync(`Delete "${m.meal_name}"?`))) return;
    const { error } = await supabase.from('calories').delete().eq('id', m.id);
    if (error) return notify('Delete failed', error.message);
    setMeals((ms) => ms.filter((x) => x.id !== m.id));
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <DateStepper date={date} onChange={setDate} />

      <Card>
        <Progress label="Calories" value={tot.cal} max={calT} />
        <Progress label="Protein" value={tot.p} max={proT} unit="g" color={c.info} />
        <Muted>
          Carbs {Math.round(tot.c)}g · Fat {Math.round(tot.f)}g
        </Muted>
      </Card>

      <Btn title="Estimate with AI" icon="sparkles" onPress={() => setAiOpen(true)} />

      <Card>
        <H2>Meals</H2>
        {meals.length === 0 ? <Empty text="Nothing logged for this day." icon="restaurant-outline" /> : null}
        {meals.map((m, i) => (
          <View key={m.id}>
            {i > 0 ? <Divider /> : null}
            <Row style={{ paddingVertical: 4 }}>
              <View style={{ flex: 1 }}>
                <Row gap={6}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 15, flexShrink: 1 }}>{m.meal_name}</Text>
                  {m.ai_estimated ? <Ionicons name="sparkles" size={12} color={c.accent} /> : null}
                </Row>
                <Muted>
                  {Math.round(m.calories)} kcal · P {Math.round(m.protein)} · C {Math.round(m.carb)} · F {Math.round(m.fat)}
                </Muted>
              </View>
              <IconBtn name="create-outline" onPress={() => edit(m)} label="Edit" />
              <IconBtn name="trash-outline" onPress={() => remove(m)} color={c.danger} label="Delete" />
            </Row>
          </View>
        ))}
      </Card>

      <Card>
        <H2>{editingId ? 'Edit meal' : 'Log manually'}</H2>
        <MealFields draft={draft} set={set} />
        <Row>
          <Btn title={editingId ? 'Update' : 'Add meal'} onPress={save} loading={saving} style={{ flex: 1 }} />
          {editingId ? (
            <Btn
              title="Cancel"
              variant="secondary"
              onPress={() => {
                setEditingId(null);
                setDraft(blank);
                setAiFlag(false);
              }}
            />
          ) : null}
        </Row>
      </Card>

      <AiModal
        visible={aiOpen}
        date={date}
        onClose={() => setAiOpen(false)}
        onSaved={() => {
          setAiOpen(false);
          reload();
        }}
        userId={session!.user.id}
      />
    </Screen>
  );
}

function MealFields({ draft, set }: { draft: Draft; set: (k: keyof Draft) => (v: string) => void }) {
  return (
    <View style={{ gap: 10 }}>
      <Field label="Meal" value={draft.meal_name} onChangeText={set('meal_name')} placeholder="Chicken shawarma plate" />
      <Row gap={10}>
        <Field containerStyle={{ flex: 1 }} label="Kcal" value={draft.calories} onChangeText={set('calories')} keyboardType="decimal-pad" placeholder="0" />
        <Field containerStyle={{ flex: 1 }} label="Protein g" value={draft.protein} onChangeText={set('protein')} keyboardType="decimal-pad" placeholder="0" />
      </Row>
      <Row gap={10}>
        <Field containerStyle={{ flex: 1 }} label="Carbs g" value={draft.carb} onChangeText={set('carb')} keyboardType="decimal-pad" placeholder="0" />
        <Field containerStyle={{ flex: 1 }} label="Fat g" value={draft.fat} onChangeText={set('fat')} keyboardType="decimal-pad" placeholder="0" />
      </Row>
    </View>
  );
}

function AiModal({
  visible,
  date,
  onClose,
  onSaved,
  userId,
}: {
  visible: boolean;
  date: string;
  onClose: () => void;
  onSaved: () => void;
  userId: string;
}) {
  const c = useTheme();
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setPrompt('');
    setDraft(null);
    setNotes('');
  };

  const run = async () => {
    if (prompt.trim().length < 3) return notify('Describe the meal first', 'Include portions: "2 eggs, 1 pita, 30g cheese".');
    setBusy(true);
    try {
      const e = await estimateMacros(prompt.trim(), date);
      setDraft({
        meal_name: e.meal_name ?? prompt.slice(0, 40),
        calories: String(Math.round(e.calories ?? 0)),
        protein: String(Math.round(e.protein ?? 0)),
        carb: String(Math.round(e.carb ?? 0)),
        fat: String(Math.round(e.fat ?? 0)),
      });
      setNotes(e.notes ?? '');
    } catch (err: any) {
      notify('Estimate failed', err?.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    const { error } = await supabase.from('calories').insert({
      user_id: userId,
      log_date: date,
      meal_name: draft.meal_name.trim() || 'Meal',
      calories: num(draft.calories),
      protein: num(draft.protein),
      carb: num(draft.carb),
      fat: num(draft.fat),
      ai_estimated: true,
    });
    setSaving(false);
    if (error) return notify('Save failed', error.message);
    reset();
    onSaved();
  };

  const set = (k: keyof Draft) => (v: string) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <View
          style={{
            backgroundColor: c.bg,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            maxHeight: '92%',
            width: '100%',
            maxWidth: 760,
            alignSelf: 'center',
            borderWidth: 1,
            borderColor: c.border,
          }}
        >
          <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>Estimate with AI</H2>
              <IconBtn name="close" onPress={onClose} color={c.text} label="Close" />
            </Row>
            <Field
              label="What did you eat? Be specific"
              value={prompt}
              onChangeText={setPrompt}
              multiline
              placeholder={'e.g. 250g grilled chicken breast, 1 cup white rice, side salad with 1 tbsp olive oil'}
            />
            <Btn title={draft ? 'Re-estimate' : 'Estimate'} icon="sparkles" onPress={run} loading={busy} variant={draft ? 'secondary' : 'primary'} />
            {draft ? (
              <Card>
                <Muted>Review and correct before saving. The AI guesses — you're accountable for the number.</Muted>
                <MealFields draft={draft} set={set} />
                {notes ? <Muted style={{ fontStyle: 'italic' }}>{notes}</Muted> : null}
                <Btn title="Save to log" onPress={save} loading={saving} />
              </Card>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
