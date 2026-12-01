import { WithGear } from '@/components/SettingsSheet';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/typography';
import { Donut } from '@/components/charts';
import { CountUp, FadeIn, toast } from '@/components/motion';
import { useKeyboardHeight } from '@/lib/keyboard';
import {
  Btn,
  Card,
  Chip,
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
import { addDays, lastNDays, today } from '@/lib/date';
import { sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { solid, useTheme } from '@/lib/theme';
import { guessMealType, hasGoals, MEAL_TYPES, type Meal, type MealType } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Draft = { meal_type: MealType; meal_name: string; calories: string; protein: string; carb: string; fat: string };
const blank = (): Draft => ({ meal_type: guessMealType(), meal_name: '', calories: '', protein: '', carb: '', fat: '' });

export default function Nutrition() {
  const c = useTheme();
  const { profile, session } = useAuth();
  const [date, setDate] = useState(today());
  const [meals, setMeals] = useState<Meal[]>([]);
  const [history, setHistory] = useState<Meal[]>([]);
  const [quickKcal, setQuickKcal] = useState('');
  const [quickProtein, setQuickProtein] = useState('');
  const [draft, setDraft] = useState<Draft>(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aiFlag, setAiFlag] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  const { refreshing, reload, loading } = useLoader(async () => {
    const [res, hist] = await Promise.all([
      supabase.from('calories').select('*').eq('log_date', date).order('created_at'),
      supabase.from('calories').select('*').gte('log_date', lastNDays(45)[0]).order('created_at', { ascending: false }).limit(400),
    ]);
    setMeals(must(res));
    setHistory(must(hist));
  }, [date]);

  // MyFitnessPal-style helpers -------------------------------------------
  // Recent foods: most-logged meals of the last 45 days (one tap to add again).
  const recent = (() => {
    const map = new Map<string, { m: Meal; n: number }>();
    for (const m of history) {
      const k = m.meal_name.trim().toLowerCase();
      if (m.meal_name.startsWith('Quick add')) continue;
      const cur = map.get(k);
      if (cur) cur.n++;
      else map.set(k, { m, n: 1 });
    }
    return [...map.values()].sort((a, b) => b.n - a.n).slice(0, 10).map((x) => x.m);
  })();
  const yesterday = history.filter((m) => m.log_date === addDays(date, -1));
  // Logging streak: consecutive days with at least one entry, ending today (or yesterday if today is empty).
  const streak = (() => {
    const days = new Set(history.map((m) => m.log_date));
    let d = today();
    if (!days.has(d)) d = addDays(d, -1);
    let n = 0;
    while (days.has(d)) {
      n++;
      d = addDays(d, -1);
    }
    return n;
  })();

  const insertMeals = async (rows: Partial<Meal>[], msg: string) => {
    const { error } = await supabase.from('calories').insert(
      rows.map((m) => ({
        user_id: session!.user.id,
        log_date: date,
        meal_type: m.meal_type ?? draft.meal_type,
        meal_name: m.meal_name,
        calories: m.calories ?? 0,
        protein: m.protein ?? 0,
        carb: m.carb ?? 0,
        fat: m.fat ?? 0,
        ai_estimated: m.ai_estimated ?? false,
      })),
    );
    if (error) return notify('Save failed', error.message);
    toast(msg, { icon: 'restaurant' });
    reload();
  };
  const addAgain = (m: Meal) => insertMeals([{ ...m, meal_type: draft.meal_type }], `${m.meal_name} added`);
  const copyYesterday = () =>
    yesterday.length ? insertMeals(yesterday, `Copied ${yesterday.length} item${yesterday.length > 1 ? 's' : ''} from yesterday`) : notify('Nothing logged yesterday');
  const quickAdd = async () => {
    const k = num(quickKcal);
    const pr = num(quickProtein);
    if (!k && !pr) return;
    await insertMeals(
      [{ meal_name: `Quick add · ${Math.round(k)} kcal${pr ? ` · ${Math.round(pr)} g protein` : ''}`, calories: k, protein: pr }],
      `+${Math.round(k)} kcal${pr ? ` · +${Math.round(pr)} g protein` : ''}`,
    );
    setQuickKcal('');
    setQuickProtein('');
  };

  const calT = profile?.calories_target ?? 2000;
  const proT = profile?.protein_target ?? 150;
  const tot = {
    cal: sum(meals, (m) => m.calories),
    p: sum(meals, (m) => m.protein),
    c: sum(meals, (m) => m.carb),
    f: sum(meals, (m) => m.fat),
  };

  const set = (k: keyof Draft) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));

  // group meals by slot, in the day's natural order; untagged (older) entries go under "Other"
  const groups = [
    ...MEAL_TYPES.map((t) => ({ key: t.value as string, label: t.label, icon: t.icon, items: meals.filter((m) => m.meal_type === t.value) })),
    { key: 'other', label: 'Other', icon: 'ellipsis-horizontal', items: meals.filter((m) => !m.meal_type) },
  ].filter((g) => g.items.length);

  const save = async () => {
    if (!draft.meal_name.trim()) return notify('Meal name is required');
    setSaving(true);
    const row = {
      meal_type: draft.meal_type,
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
    toast(editingId ? 'Meal updated' : `${row.meal_name} logged`, { icon: 'restaurant' });
    setDraft((d) => ({ ...blank(), meal_type: d.meal_type }));
    setEditingId(null);
    setAiFlag(false);
    reload();
  };

  const edit = (m: Meal) => {
    setEditingId(m.id);
    setAiFlag(m.ai_estimated);
    setDraft({
      meal_type: m.meal_type ?? guessMealType(),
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
    toast('Deleted', { icon: 'trash' });
  };

  if (!hasGoals(profile)) return <LockedFood />;

  const remaining = calT - tot.cal;
  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading}>
      <WithGear onGear={() => router.push('/goal-coach' as never)} label="Adjust goals">
        <DateStepper date={date} onChange={setDate} />
      </WithGear>

      <Card>
        {/* MFP formula: Goal − Food = Remaining */}
        <Row gap={16}>
          <Donut
            size={112}
            parts={[
              { value: tot.p * 4, color: c.info },
              { value: tot.c * 4, color: c.accent },
              { value: tot.f * 9, color: c.warn },
            ]}
          >
            <CountUp value={Math.abs(Math.round(remaining))} style={{ color: remaining < 0 ? c.danger : c.text, fontSize: 22, fontWeight: '500' }} />
            <Text style={{ color: c.muted, fontSize: 10, fontWeight: '500' }}>{remaining < 0 ? 'over' : 'left'}</Text>
          </Donut>
          <View style={{ flex: 1, gap: 8 }}>
            <Muted>Goal {calT} − Food {Math.round(tot.cal)} = {Math.round(remaining)}</Muted>
            <Macro label="Protein" g={tot.p} target={proT} color={c.info} />
            <Macro label="Carbs" g={tot.c} color={c.accent} />
            <Macro label="Fat" g={tot.f} color={c.warn} />
          </View>
        </Row>
        <Progress label="Calories" value={tot.cal} max={calT} />
        <Progress label="Protein" value={tot.p} max={proT} unit="g" color={c.info} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>Logging streak · {streak} day{streak === 1 ? '' : 's'}</Muted>
        </Row>
      </Card>

      <Row gap={12}>
        <Btn title="AI estimate" icon="sparkles" onPress={() => setAiOpen(true)} style={{ flex: 1 }} />
        <Btn title="Copy yesterday" icon="copy-outline" variant="secondary" onPress={copyYesterday} />
      </Row>





      <Card>
        <H2>Quick add</H2>
        <Row gap={12} style={{ alignItems: 'flex-end' }}>
          <Field containerStyle={{ flex: 1 }} label="Kcal" value={quickKcal} onChangeText={setQuickKcal} keyboardType="decimal-pad" placeholder="250" returnKeyType="next" />
          <Field containerStyle={{ flex: 1 }} label="Protein g" value={quickProtein} onChangeText={setQuickProtein} keyboardType="decimal-pad" placeholder="0" returnKeyType="done" onSubmitEditing={quickAdd} />
          <Btn title="Add" icon="add" onPress={quickAdd} />
        </Row>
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
                setDraft(blank());
                setAiFlag(false);
              }}
            />
          ) : null}
        </Row>
      </Card>
      <Card>
        <H2>Meals</H2>
        {meals.length === 0 ? <Empty text="Nothing logged for this day" icon="restaurant-outline" /> : null}
        {groups.map((g) => (
          <View key={g.key} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
              <Row gap={8}>
                <Ionicons name={g.icon as never} size={15} color={c.accent} />
                <Text style={{ color: c.accent, fontWeight: '600', fontSize: 13 }}>{g.label}</Text>
              </Row>
              <Muted>
                {Math.round(sum(g.items, (m) => m.calories))} kcal · P {Math.round(sum(g.items, (m) => m.protein))}
              </Muted>
            </Row>
            {g.items.map((m) => (
              <Row key={m.id} style={{ paddingVertical: 4 }}>
                <View style={{ flex: 1 }}>
                  <Row gap={8}>
                    <Text style={{ color: c.text, fontWeight: '500', fontSize: 15, flexShrink: 1 }}>{m.meal_name}</Text>
                    {m.ai_estimated ? <Ionicons name="sparkles" size={12} color={c.accent} /> : null}
                  </Row>
                  <Muted>
                    {Math.round(m.calories)} kcal · P {Math.round(m.protein)} · C {Math.round(m.carb)} · F {Math.round(m.fat)}
                  </Muted>
                </View>
                <IconBtn name="create-outline" onPress={() => edit(m)} label="Edit" />
                <IconBtn name="trash-outline" onPress={() => remove(m)} color={c.danger} label="Delete" />
              </Row>
            ))}
            <Divider />
          </View>
        ))}
      </Card>
      {recent.length ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Recent foods</H2>
            <Muted>adds to {MEAL_TYPES.find((t) => t.value === draft.meal_type)?.label}</Muted>
          </Row>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {MEAL_TYPES.map((t) => (
              <Chip key={t.value} label={t.label} active={draft.meal_type === t.value} onPress={() => set('meal_type')(t.value)} />
            ))}
          </Row>
          {recent.map((m) => (
            <Pressable key={m.id} onPress={() => addAgain(m)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              <Row gap={12} style={{ paddingVertical: 4 }}>
                <Ionicons name="add-circle" size={22} color={c.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '500' }} numberOfLines={1}>{m.meal_name}</Text>
                  <Muted>{Math.round(m.calories)} kcal · P {Math.round(m.protein)} · C {Math.round(m.carb)} · F {Math.round(m.fat)}</Muted>
                </View>
              </Row>
            </Pressable>
          ))}
        </Card>
      ) : null}
      <AiModal
        visible={aiOpen}
        date={date}
        onClose={() => setAiOpen(false)}
        onSaved={() => {
          setAiOpen(false);
          toast('Meal logged', { icon: 'sparkles' });
          reload();
        }}
        userId={session!.user.id}
      />
    </Screen>
  );
}

function Macro({ label, g, target, color }: { label: string; g: number; target?: number; color: string }) {
  const c = useTheme();
  return (
    <Row gap={8}>
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color }} />
      <Text style={{ color: c.text, fontWeight: '500', flex: 1 }}>{label}</Text>
      <Text style={{ color: c.muted, fontVariant: ['tabular-nums'] }}>
        {Math.round(g)}
        {target ? ` / ${target}` : ''} g
      </Text>
    </Row>
  );
}

/** Food stays locked until the user has targets (from Kai or typed in). */
function LockedFood() {
  const c = useTheme();
  const { updateProfile } = useAuth();
  const [manual, setManual] = useState(false);
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [busy, setBusy] = useState(false);
  const saveManual = async () => {
    const k = Math.round(num(kcal));
    const pr = Math.round(num(protein));
    if (k < 1000 || k > 6000) return notify('Calories should be between 1000 and 6000');
    if (pr < 30 || pr > 400) return notify('Protein should be between 30 and 400 g');
    setBusy(true);
    try {
      await updateProfile({ calories_target: k, protein_target: pr, targets_source: 'manual', plan_updated_at: new Date().toISOString() });
      toast('Goals set — Food unlocked', { icon: 'lock-open' });
    } catch (e: any) {
      notify('Could not save', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen>
      <FadeIn>
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 24 }}>
          <View style={{ width: 84, height: 84, borderRadius: 28, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="lock-closed" size={38} color={c.accent} />
          </View>
          <Text style={{ color: c.text, fontSize: 24, fontWeight: '500', textAlign: 'center' }}>Set your goals to start tracking food</Text>
          <Muted style={{ textAlign: 'center', maxWidth: 420 }}>
            Calories only mean something against a target. Let Kai build one from your body and goal (2 minutes), or type your own.
          </Muted>
        </View>
      </FadeIn>
      <Btn title="Set my goals with Kai" icon="sparkles" onPress={() => router.push('/goal-coach' as never)} />
      {!manual ? (
        <Btn title="I'll set them myself" variant="secondary" onPress={() => setManual(true)} />
      ) : (
        <Card>
          <H2>Your daily targets</H2>
          <Row gap={12}>
            <Field containerStyle={{ flex: 1 }} label="Calories" value={kcal} onChangeText={setKcal} keyboardType="number-pad" />
            <Field containerStyle={{ flex: 1 }} label="Protein g" value={protein} onChangeText={setProtein} keyboardType="number-pad" />
          </Row>
          <Btn title="Save & unlock" icon="lock-open" onPress={saveManual} loading={busy} />
        </Card>
      )}
    </Screen>
  );
}

function MealFields({ draft, set }: { draft: Draft; set: (k: keyof Draft) => (v: string) => void }) {
  return (
    <View style={{ gap: 12 }}>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {MEAL_TYPES.map((t) => (
          <Chip key={t.value} label={t.label} icon={t.icon as never} active={draft.meal_type === t.value} onPress={() => set('meal_type')(t.value)} />
        ))}
      </Row>
      <Field label="Meal" value={draft.meal_name} onChangeText={set('meal_name')} placeholder="Chicken shawarma plate" />
      <Row gap={12}>
        <Field containerStyle={{ flex: 1 }} label="Kcal" value={draft.calories} onChangeText={set('calories')} keyboardType="decimal-pad" placeholder="0" />
        <Field containerStyle={{ flex: 1 }} label="Protein g" value={draft.protein} onChangeText={set('protein')} keyboardType="decimal-pad" placeholder="0" />
      </Row>
      <Row gap={12}>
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
  const kb = useKeyboardHeight();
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
        meal_type: draft?.meal_type ?? guessMealType(),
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
      meal_type: draft.meal_type,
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
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)', paddingBottom: Platform.OS === 'ios' ? 0 : kb }}>
        <View
          style={{
            backgroundColor: solid(c),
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
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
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
