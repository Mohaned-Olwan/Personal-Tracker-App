import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FadeIn } from '@/components/motion';
import { DateField } from '@/components/pickers';
import { Btn, Card, Check, Chip, Field, H1, H2, Label, Muted, num, Row, Screen, Segmented } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ACTIVITY, bmiCategory, calcBmi, waterGoal } from '@/lib/body';
import { addDays, isValidYMD, today } from '@/lib/date';
import { toggleableModules, type ModuleKey } from '@/lib/nav';
import { supabase } from '@/lib/supabase';
import { screenBg, tint, useTheme } from '@/lib/theme';
import { RELIGIONS, type Activity, type Gender, type GoalType, type Profile, type Religion } from '@/lib/types';

type Step = 1 | 2 | 3;

const GOALS: { value: GoalType; label: string; desc: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { value: 'cut', label: 'Lose fat', desc: 'Get leaner, eat in a deficit', icon: 'trending-down' },
  { value: 'bulk', label: 'Build muscle', desc: 'Lean bulk, small surplus', icon: 'trending-up' },
  { value: 'recomp', label: 'Recomp', desc: 'Lose fat and build muscle at the same weight', icon: 'swap-vertical' },
  { value: 'maintain', label: 'Stay where I am', desc: 'Keep my weight, stay healthy', icon: 'remove' },
];

/**
 * First-time setup in 3 short steps:
 *  1. About you   2. Weight / training goal (optional)   3. What you want to track
 * Everything here can be changed later in Settings.
 */
export default function Onboarding() {
  const c = useTheme();
  const { session, profile, setProfile } = useAuth();
  const meta = session?.user.user_metadata ?? {};
  const p = profile;
  const [step, setStep] = useState<Step>(1);

  // step 1
  const [name, setName] = useState(p?.name ?? meta.full_name ?? meta.name ?? '');
  const [dob, setDob] = useState(p?.dob ?? '');
  const [gender, setGender] = useState<Gender | null>(p?.gender ?? null);
  const [religion, setReligion] = useState<Religion | null>(p?.religion ?? null);
  // step 2
  const [fitness, setFitness] = useState<boolean>(p?.fitness_goal ?? true);
  const [goal, setGoal] = useState<GoalType>(p?.goal_type ?? 'cut');
  const [gym, setGym] = useState<boolean>(p?.trains_gym ?? true);
  const [height, setHeight] = useState(p?.height_cm ? String(p.height_cm) : '');
  const [weight, setWeight] = useState('');
  const [target, setTarget] = useState(p?.target_weight_kg ? String(p.target_weight_kg) : '');
  const [targetDate, setTargetDate] = useState(p?.target_date ?? addDays(today(), 180));
  const [activity, setActivity] = useState<Activity | null>(p?.activity_level ?? null);
  // step 3
  const [hidden, setHidden] = useState<Set<ModuleKey> | null>(null);

  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bmi = calcBmi(num(weight), num(height));

  // Modules that apply to this person (Cycle for women, Prayers for Muslims)
  const draft = useMemo(() => ({ gender, religion, hidden_tabs: [] }) as unknown as Profile, [gender, religion]);
  // Kai, Insights and Notifications are always on (not listed); To do is on by default and can be switched off in Settings
  const modules = toggleableModules(draft).filter((m) => m.key !== 'tasks');
  // Sensible starting picks from step 2; the user can change them
  const suggestedHidden = (): Set<ModuleKey> => {
    const h = new Set<ModuleKey>();
    if (!fitness) {
      h.add('body');
      h.add('nutrition');
    }
    if (!fitness && !gym) h.add('training');
    return h;
  };

  const next1 = () => {
    setErr(null);
    if (!name.trim()) return setErr('Name is required');
    if (!isValidYMD(dob)) return setErr('Pick your date of birth');
    if (!gender) return setErr('Pick a gender');
    if (!religion) return setErr('Pick a religion option');
    setStep(2);
  };
  const next2 = () => {
    setErr(null);
    if (fitness) {
      const h = num(height), w = num(weight), tw = num(target);
      if (h < 100 || h > 250) return setErr('Height in cm (100–250)');
      if (w < 25 || w > 400) return setErr('Current weight in kg');
      if (tw && (tw < 25 || tw > 400)) return setErr('Target weight in kg');
      if (!activity) return setErr('Pick your activity level');
    }
    setHidden(suggestedHidden());
    setStep(3);
  };

  const finish = async () => {
    setErr(null);
    setBusy(true);
    try {
      const uid = session!.user.id;
      const h = num(height), w = num(weight), tw = num(target);
      const row = {
        user_id: uid,
        name: name.trim(),
        dob,
        gender,
        religion,
        fitness_goal: fitness,
        trains_gym: gym,
        goal_type: fitness ? goal : null,
        height_cm: fitness ? h : p?.height_cm ?? null,
        activity_level: fitness ? activity : p?.activity_level ?? null,
        target_weight_kg: fitness && tw ? tw : null,
        target_date: fitness && tw ? targetDate : null,
        bmi: fitness ? bmi : null,
        hidden_tabs: [...(hidden ?? suggestedHidden())],
        ...((hidden ?? suggestedHidden()).has('water') ? {} : { water_goal_ml: waterGoal(fitness && w ? w : null, gender, fitness ? activity : null) }),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo',
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase.from('profiles').upsert(row, { onConflict: 'user_id' }).select().single();
      if (error) throw error;
      if (fitness && w) {
        const { error: e2 } = await supabase.from('body_logs').upsert({ user_id: uid, log_date: today(), weight_kg: w }, { onConflict: 'user_id,log_date' });
        if (e2) throw e2;
      }
      setProfile(data as Profile); // -> status "ready" -> home opens with the guided tour
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const stepper = (
    <View style={{ gap: 8 }}>
      <Row gap={4}>
        {[1, 2, 3].map((n) => (
          <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: n <= step ? c.accent : c.border }} />
        ))}
      </Row>
      <Muted>Step {step} of 3</Muted>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: screenBg(c) }}>
      <Screen>
        {stepper}

        {step === 1 ? (
          <FadeIn style={{ gap: 16 }}>
            <View style={{ gap: 8 }}>
              <H1>{p ? "Let's finish your profile" : 'About you'}</H1>
              <Muted>Kai keeps your whole life on track: health, habits, tasks, money and more</Muted>
            </View>
            <Card>
              <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
              <DateField
                label="Date of birth"
                value={dob || null}
                onChange={(v) => setDob(v ?? '')}
                placeholder="Pick your birthday"
                minYear={new Date().getFullYear() - 90}
                maxYear={new Date().getFullYear() - 10}
                defaultValue={`${new Date().getFullYear() - 22}-01-01`}
              />
              <View style={{ gap: 8 }}>
                <Label>Gender</Label>
                <Segmented<Gender | ''>
                  value={gender ?? ''}
                  onChange={(v) => setGender((v || null) as Gender | null)}
                  options={[
                    { value: 'male', label: 'Male' },
                    { value: 'female', label: 'Female' },
                  ]}
                />
              </View>
              <View style={{ gap: 8 }}>
                <Label>Religion</Label>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  {RELIGIONS.map((r) => (
                    <Chip key={r.value} label={r.label} active={religion === r.value} onPress={() => setReligion(r.value)} />
                  ))}
                </Row>
                <Muted>Muslim adds a prayer tracker with prayer-time reminders</Muted>
              </View>
            </Card>
          </FadeIn>
        ) : null}

        {step === 2 ? (
          <FadeIn style={{ gap: 16 }}>
            <View style={{ gap: 8 }}>
              <H1>Your body goal</H1>
              <Muted>Optional. Skip it and Kai works as a tracker for the rest of your life: habits, tasks, money, sleep and more</Muted>
            </View>
            <Card>
              <Pressable onPress={() => setFitness(!fitness)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Check checked={fitness} onPress={() => setFitness(!fitness)} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '500', fontSize: 16 }}>I want to set a weight / training goal</Text>
                  <Muted>Turns on weight tracking, calorie targets and Kai's body coaching</Muted>
                </View>
              </Pressable>
            </Card>

            {fitness ? (
              <>
                <Card>
                  <H2>What's the goal?</H2>
                  {GOALS.map((g) => {
                    const on = goal === g.value;
                    return (
                      <Pressable
                        key={g.value}
                        onPress={() => setGoal(g.value)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.cardAlt }}
                      >
                        <Ionicons name={g.icon} size={18} color={on ? c.accent : c.muted} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: on ? c.accent : c.text, fontWeight: '500', fontSize: 15 }}>{g.label}</Text>
                          <Text style={{ color: c.muted, fontSize: 13 }}>{g.desc}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                  <Pressable onPress={() => setGym(!gym)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
                    <Check checked={gym} onPress={() => setGym(!gym)} />
                    <Text style={{ color: c.text, fontWeight: '500' }}>I train at a gym / lift weights</Text>
                  </Pressable>
                </Card>

                <Card>
                  <H2>Body</H2>
                  <Row gap={12}>
                    <Field containerStyle={{ flex: 1 }} label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="decimal-pad" />
                    <Field containerStyle={{ flex: 1 }} label="Weight now (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
                  </Row>
                  {bmi ? (
                    <Muted>
                      BMI {bmi} · {bmiCategory(bmi)}
                    </Muted>
                  ) : null}
                  {goal !== 'maintain' ? (
                    <>
                      <Field label="Target weight (kg, optional)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" />
                      <DateField label="By when" value={targetDate || null} onChange={(v) => setTargetDate(v ?? '')} maxYear={new Date().getFullYear() + 4} minYear={new Date().getFullYear()} />
                      <Row gap={8} style={{ flexWrap: 'wrap' }}>
                        {[3, 6, 9, 12].map((m) => {
                          const d = addDays(today(), Math.round(m * 30.4));
                          return <Chip key={m} label={`${m} months`} active={targetDate === d} onPress={() => setTargetDate(d)} />;
                        })}
                      </Row>
                    </>
                  ) : null}
                </Card>

                <Card>
                  <H2>Activity level</H2>
                  {ACTIVITY.map((a) => {
                    const on = activity === a.value;
                    return (
                      <Pressable
                        key={a.value}
                        onPress={() => setActivity(a.value)}
                        style={{ padding: 16, borderRadius: 12, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.cardAlt, gap: 2 }}
                      >
                        <Text style={{ color: on ? c.accent : c.text, fontWeight: '500', fontSize: 15 }}>{a.label}</Text>
                        <Text style={{ color: c.muted, fontSize: 13 }}>{a.desc}</Text>
                      </Pressable>
                    );
                  })}
                </Card>
              </>
            ) : (
              <Card>
                <Pressable onPress={() => setGym(!gym)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Check checked={gym} onPress={() => setGym(!gym)} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '500' }}>I still want to log workouts</Text>
                    <Muted>Keeps the Training tab. Sleep has its own tab</Muted>
                  </View>
                </Pressable>
              </Card>
            )}
          </FadeIn>
        ) : null}

        {step === 3 ? (
          <FadeIn style={{ gap: 16 }}>
            <View style={{ gap: 8 }}>
              <H1>What do you want to track?</H1>
              <Muted>Pick what fits your life. Anything you leave off is hidden, with no reminders. Change it any time in Settings</Muted>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {modules.map((m) => {
                const on = !(hidden ?? suggestedHidden()).has(m.key!);
                return (
                  <Pressable
                    key={m.key}
                    onPress={() => {
                      const n = new Set(hidden ?? suggestedHidden());
                      if (n.has(m.key!)) n.delete(m.key!);
                      else n.add(m.key!);
                      setHidden(n);
                    }}
                    style={{
                      flexBasis: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1,
                      borderColor: on ? c.accent : c.border, backgroundColor: on ? tint(c.accent, 0.1) : c.card,
                    }}
                  >
                    <Ionicons name={(on ? m.icon : `${m.icon}-outline`) as never} size={18} color={on ? c.accent : c.muted} />
                    <Text style={{ color: on ? c.text : c.muted, fontWeight: '500', flex: 1 }}>{m.title}</Text>
                    <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={on ? c.accent : c.muted} />
                  </Pressable>
                );
              })}
            </View>
          </FadeIn>
        ) : null}

        {err ? <Text style={{ color: c.danger, fontWeight: '500' }}>{err}</Text> : null}
        <Row gap={12}>
          {step > 1 ? <Btn title="Back" variant="secondary" onPress={() => setStep((step - 1) as Step)} /> : null}
          <Btn
            title={step === 3 ? 'Start using Kai' : 'Continue'}
            icon={step === 3 ? 'checkmark' : 'arrow-forward'}
            onPress={step === 1 ? next1 : step === 2 ? next2 : finish}
            loading={busy}
            style={{ flex: 1 }}
          />
        </Row>
      </Screen>
    </SafeAreaView>
  );
}
