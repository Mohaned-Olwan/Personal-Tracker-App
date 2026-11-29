import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatBubble } from '@/components/ChatBubble';
import { Btn, Chip, confirmAsync, Muted, notify, Row } from '@/components/ui';
import { goalSetup, type ChatMessage, type GoalMetrics } from '@/lib/ai';
import { useAuth } from '@/lib/auth';
import { prettyDate } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { GOAL_LABELS, type CoachPlan } from '@/lib/types';

const QUICK = ['Sounds good, set it', 'I want to lean bulk', 'Recomp instead', 'Make it more aggressive', 'I train 4 days a week', 'I work night shifts'];

/**
 * Step 2 of setup (and "Update targets with coach" in Settings).
 * The coach discusses your goal; when you agree it returns a plan, which the
 * server has already safety-checked. Accepting it writes your new targets.
 */
export default function GoalCoach() {
  const c = useTheme();
  const { status, session, updateProfile } = useAuth();
  const firstRun = status === 'needsGoals';
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [metrics, setMetrics] = useState<GoalMetrics | null>(null);
  const [plan, setPlan] = useState<CoachPlan | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const scroll = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const started = useRef(false);

  const ask = async (text: string, history: ChatMessage[]) => {
    setBusy(true);
    try {
      const res = await goalSetup(text, history);
      setMetrics(res.metrics);
      const reply = res.reply || '(no reply)';
      setMessages([...history, ...(text ? [{ role: 'user' as const, content: text }] : []), { role: 'assistant', content: reply }]);
      if (res.plan) {
        setPlan(res.plan);
        setWarnings(res.warnings ?? []);
      }
    } catch (e: any) {
      setMessages([...history, ...(text ? [{ role: 'user' as const, content: text }] : []), { role: 'assistant', content: `Error: ${e?.message ?? e}` }]);
    } finally {
      setBusy(false);
    }
  };

  // Coach speaks first.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    ask('', []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60);
  }, [messages, plan, busy]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', content: t }]);
    ask(t, messages);
  };

  const accept = async () => {
    if (!plan) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const { error } = await supabase.from('coach_plans').insert({
        user_id: session!.user.id,
        status: 'accepted',
        goal_type: plan.goal_type,
        start_weight_kg: metrics?.current_weight_kg ?? null,
        target_weight_kg: plan.target_weight_kg,
        target_date: plan.target_date,
        activity_level: plan.activity_level,
        bmi: plan.bmi,
        bmr: plan.bmr,
        tdee: plan.tdee,
        calories_target: plan.calories_target,
        protein_target: plan.protein_target,
        carbs_target: plan.carbs_target,
        fat_target: plan.fat_target,
        weekly_change_kg: plan.weekly_change_kg,
        summary: plan.summary,
        transcript: messages,
        accepted_at: now,
      });
      if (error) throw error;
      await updateProfile({
        calories_target: plan.calories_target,
        protein_target: plan.protein_target,
        ...(plan.target_weight_kg ? { target_weight_kg: plan.target_weight_kg } : {}),
        ...(plan.target_date ? { target_date: plan.target_date } : {}),
        ...(plan.activity_level ? { activity_level: plan.activity_level } : {}),
        ...(plan.bmi ? { bmi: plan.bmi } : {}),
        targets_source: 'ai',
        ...(plan.goal_type ? { goal_type: plan.goal_type } : {}),
        plan_summary: plan.summary,
        plan_updated_at: now,
      });
      if (!firstRun) router.back();
      // first run: status flips to "ready" and the app opens automatically
    } catch (e: any) {
      notify('Could not save plan', e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  const skip = async () => {
    if (!(await confirmAsync('Skip the coach?', 'You keep default targets (2000 kcal / 150 g). You can run the coach later from Settings.', 'Skip'))) return;
    await updateProfile({ plan_updated_at: new Date().toISOString(), targets_source: 'manual' });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* header */}
        <Row style={{ paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            {firstRun ? <Muted>Step 2 of 2 · Your plan</Muted> : null}
            <Text style={{ color: c.text, fontSize: 22, fontWeight: '800' }}>Kai · Goal setup</Text>
          </View>
          {firstRun ? (
            <Pressable onPress={skip} hitSlop={10}>
              <Text style={{ color: c.muted, fontWeight: '700' }}>Skip for now</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Ionicons name="close" size={26} color={c.text} />
            </Pressable>
          )}
        </Row>

        {/* metrics strip */}
        {metrics ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
            <Metric label="Weight" value={metrics.current_weight_kg ? `${metrics.current_weight_kg} kg` : '—'} />
            <Metric label="BMI" value={metrics.bmi ? `${metrics.bmi}` : '—'} sub={metrics.bmi_category ? metrics.bmi_category[0].toUpperCase() + metrics.bmi_category.slice(1) : undefined} />
            <Metric label="Maintenance" value={metrics.tdee ? `${metrics.tdee} kcal` : '—'} />
            <Metric label="Goal" value={metrics.target_weight_kg ? `${metrics.target_weight_kg} kg` : '—'} sub={metrics.target_date ? prettyDate(metrics.target_date) : undefined} />
          </ScrollView>
        ) : null}

        <ScrollView
          ref={scroll as never}
          contentContainerStyle={{ padding: 16, gap: 10, width: '100%', maxWidth: 760, alignSelf: 'center' }}
          keyboardShouldPersistTaps="handled"
        >
          {messages.map((m, i) => (
            <ChatBubble key={i} role={m.role} content={m.content} />
          ))}
          {busy ? (
            <Row gap={8} style={{ paddingVertical: 6 }}>
              <ActivityIndicator color={c.accent} />
              <Muted>{messages.length ? 'Kai is thinking…' : 'Kai is reading your numbers…'}</Muted>
            </Row>
          ) : null}

          {plan ? (
            <View style={{ borderWidth: 1, borderColor: c.accent, backgroundColor: c.card, borderRadius: 20, padding: 16, gap: 12 }}>
              <Row gap={8}>
                <Ionicons name="trophy" size={18} color={c.accent} />
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 17, flex: 1 }}>Your plan</Text>
                {plan.goal_type ? (
                  <View style={{ backgroundColor: c.accentSoft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}>
                    <Text style={{ color: c.accent, fontWeight: '800', fontSize: 12 }}>{GOAL_LABELS[plan.goal_type]}</Text>
                  </View>
                ) : null}
              </Row>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                <Metric label="Calories" value={`${plan.calories_target}`} sub="kcal / day" />
                <Metric label="Protein" value={`${plan.protein_target} g`} />
                {plan.carbs_target != null ? <Metric label="Carbs" value={`${plan.carbs_target} g`} /> : null}
                {plan.fat_target != null ? <Metric label="Fat" value={`${plan.fat_target} g`} /> : null}
                {plan.weekly_change_kg != null ? <Metric label="Pace" value={`${plan.weekly_change_kg > 0 ? '+' : ''}${plan.weekly_change_kg} kg/wk`} /> : null}
              </Row>
              {plan.summary ? <Text style={{ color: c.text, lineHeight: 21 }}>{plan.summary}</Text> : null}
              {warnings.map((w) => (
                <Row key={w} gap={6}>
                  <Ionicons name="shield-checkmark" size={14} color={c.warn} />
                  <Text style={{ color: c.warn, fontSize: 13, flex: 1 }}>{w}</Text>
                </Row>
              ))}
              <Row>
                <Btn title="Accept plan" icon="checkmark" onPress={accept} loading={saving} style={{ flex: 1 }} />
                <Btn title="Keep talking" variant="secondary" onPress={() => setPlan(null)} />
              </Row>
            </View>
          ) : null}
        </ScrollView>

        {/* composer */}
        <View style={{ borderTopWidth: 1, borderColor: c.border }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 10 }} keyboardShouldPersistTaps="handled">
            {QUICK.map((q) => (
              <Chip key={q} label={q} onPress={() => send(q)} />
            ))}
          </ScrollView>
          <Row style={{ paddingHorizontal: 10, paddingBottom: 10, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Reply to Kai…"
              placeholderTextColor={c.muted}
              multiline
              onKeyPress={(e: any) => {
                if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                  e.preventDefault?.();
                  send(input);
                }
              }}
              style={{ flex: 1, color: c.text, backgroundColor: c.input, borderColor: c.border, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, maxHeight: 120 }}
            />
            <Pressable
              onPress={() => send(input)}
              disabled={busy || !input.trim()}
              style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', opacity: busy || !input.trim() ? 0.4 : 1 }}
            >
              <Ionicons name="arrow-up" size={22} color={c.accentText} />
            </Pressable>
          </Row>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  const c = useTheme();
  return (
    <View style={{ backgroundColor: c.cardAlt, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, minWidth: 92 }}>
      <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700' }}>{label}</Text>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>{value}</Text>
      {sub ? <Text style={{ color: c.muted, fontSize: 11 }}>{sub}</Text> : null}
    </View>
  );
}
