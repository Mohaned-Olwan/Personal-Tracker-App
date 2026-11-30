import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Card, Chip, Field, H1, H2, Label, Muted, num, Row, Screen, Segmented } from '@/components/ui';
import { DateField } from '@/components/pickers';
import { useAuth } from '@/lib/auth';
import { ACTIVITY, bmiCategory, calcBmi } from '@/lib/body';
import { addDays, isValidYMD, today } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import { useTheme, screenBg } from '@/lib/theme';
import { RELIGIONS, type Activity, type Gender, type Profile, type Religion } from '@/lib/types';

/**
 * Step 1 of setup. Saves the profile + today's weight, then the app
 * automatically moves on to the AI goal-setting chat (status "needsGoals").
 */
export default function Onboarding() {
  const c = useTheme();
  const { session, profile, setProfile } = useAuth();
  const meta = session?.user.user_metadata ?? {};
  const p = profile;

  const [name, setName] = useState(p?.name ?? meta.full_name ?? meta.name ?? '');
  const [dob, setDob] = useState(p?.dob ?? '');
  const [gender, setGender] = useState<Gender | null>(p?.gender ?? null);
  const [religion, setReligion] = useState<Religion | null>(p?.religion ?? null);
  const [height, setHeight] = useState(p?.height_cm ? String(p.height_cm) : '');
  const [weight, setWeight] = useState('');
  const [target, setTarget] = useState(p?.target_weight_kg ? String(p.target_weight_kg) : '');
  const [targetDate, setTargetDate] = useState(p?.target_date ?? addDays(today(), 180));
  const [activity, setActivity] = useState<Activity | null>(p?.activity_level ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const bmi = calcBmi(num(weight), num(height));

  const submit = async () => {
    setErr(null);
    const h = num(height), w = num(weight), tw = num(target);
    if (!name.trim()) return setErr('Name is required.');
    if (!isValidYMD(dob)) return setErr('Pick your date of birth.');
    if (!gender) return setErr('Pick a gender.');
    if (!religion) return setErr('Pick a religion option.');
    if (h < 100 || h > 250) return setErr('Height in cm (100–250).');
    if (w < 25 || w > 400) return setErr('Current weight in kg.');
    if (tw && (tw < 25 || tw > 400)) return setErr('Target weight in kg.');
    if (tw && targetDate && !isValidYMD(targetDate)) return setErr('Pick a target date.');
    if (!activity) return setErr('Pick your activity level.');

    setBusy(true);
    try {
      const uid = session!.user.id;
      const row = {
        user_id: uid,
        name: name.trim(),
        dob,
        gender,
        religion,
        height_cm: h,
        activity_level: activity,
        target_weight_kg: tw || null,
        target_date: tw ? targetDate : null,
        bmi,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo',
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase.from('profiles').upsert(row, { onConflict: 'user_id' }).select().single();
      if (error) throw error;
      const { error: e2 } = await supabase
        .from('body_logs')
        .upsert({ user_id: uid, log_date: today(), weight_kg: w }, { onConflict: 'user_id,log_date' });
      if (e2) throw e2;
      setProfile(data as Profile); // -> status "ready" -> home opens (with the intro tour)
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: screenBg(c) }}>
      <Screen>
        <View style={{ gap: 6 }}>
          <Muted>Welcome to Kai · About you</Muted>
          <H1>{p ? "Let's finish your profile" : "Let's set your baseline"}</H1>
          <Muted>Kai keeps your whole life on track: health, habits, tasks, money and more. This takes a minute.</Muted>
        </View>

        <Card>
          <H2>Basics</H2>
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
          <View style={{ gap: 6 }}>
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
          <View style={{ gap: 6 }}>
            <Label>Religion</Label>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {RELIGIONS.map((r) => (
                <Chip key={r.value} label={r.label} active={religion === r.value} onPress={() => setReligion(r.value)} />
              ))}
            </Row>
            <Muted>Muslim shows the prayer tracker. You can change this later.</Muted>
          </View>
        </Card>

        <Card>
          <H2>Body & goal</H2>
          <Row gap={10}>
            <Field containerStyle={{ flex: 1 }} label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="decimal-pad" />
            <Field containerStyle={{ flex: 1 }} label="Weight now (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
          </Row>
          {bmi ? (
            <Muted>
              BMI {bmi} · {bmiCategory(bmi)}
            </Muted>
          ) : null}
          <Field label="Target weight (kg)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" />
          <DateField label="By when" value={targetDate || null} onChange={(v) => setTargetDate(v ?? '')} maxYear={new Date().getFullYear() + 4} minYear={new Date().getFullYear()} />
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {[3, 6, 9, 12].map((m) => {
              const d = addDays(today(), Math.round(m * 30.4));
              return <Chip key={m} label={`${m} months`} active={targetDate === d} onPress={() => setTargetDate(d)} />;
            })}
          </Row>
          <Muted>Don't worry if it's ambitious — Kai will tell you if the deadline is realistic.</Muted>
        </Card>

        <Card>
          <H2>Activity level</H2>
          {ACTIVITY.map((a) => {
            const on = activity === a.value;
            return (
              <Pressable
                key={a.value}
                onPress={() => setActivity(a.value)}
                style={{
                  padding: 14,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? c.accentSoft : c.cardAlt,
                  gap: 2,
                }}
              >
                <Text style={{ color: on ? c.accent : c.text, fontWeight: '800', fontSize: 15 }}>{a.label}</Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>{a.desc}</Text>
              </Pressable>
            );
          })}
        </Card>

        {err ? <Text style={{ color: c.danger, fontWeight: '700' }}>{err}</Text> : null}
        <Btn title="Let's go" icon="arrow-forward" onPress={submit} loading={busy} />
      </Screen>
    </SafeAreaView>
  );
}
