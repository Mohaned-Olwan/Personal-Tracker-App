import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import {
  Btn,
  Card,
  Check,
  Chip,
  confirmAsync,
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
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ACTIVITY, bmiCategory, calcBmi, calcBmr, calcTdee } from '@/lib/body';
import { isValidYMD, normalizeTime, prettyDate } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import { THEME_ORDER, THEMES, useTheme, useThemeControl, type ThemeId } from '@/lib/theme';
import { GOAL_LABELS, RELIGIONS, type Activity, type Gender, type Profile, type Religion } from '@/lib/types';
import { useLoader } from '@/lib/useLoader';

export default function Settings() {
  const c = useTheme();
  const { profile, session, updateProfile, signOut } = useAuth();
  const p = profile!;
  const [latestWeight, setLatestWeight] = useState<number | null>(null);

  useLoader(async () => {
    const { data } = await supabase
      .from('body_logs')
      .select('weight_kg')
      .not('weight_kg', 'is', null)
      .order('log_date', { ascending: false })
      .limit(1);
    setLatestWeight(data?.[0]?.weight_kg != null ? Number(data[0].weight_kg) : null);
  }, []);

  const save = async (patch: Partial<Profile>, msg = 'Saved') => {
    try {
      await updateProfile(patch);
      if (msg) notify(msg);
    } catch (e: any) {
      notify('Save failed', e?.message ?? String(e));
    }
  };

  return (
    <Screen>
      <ThemeSection onPick={(id) => save({ theme: id }, '')} />
      <TargetsSection p={p} latestWeight={latestWeight} save={save} />
      <ProfileSection p={p} save={save} />
      <DaySection p={p} save={save} />
      <RemindersSection p={p} save={save} />

      <Card>
        <H2>Tracking</H2>
        <ToggleRow
          label="Body measurements"
          sub="Off = track weight only"
          value={p.measurements_enabled}
          onChange={(v) => save({ measurements_enabled: v }, '')}
        />
        {p.gender === 'female' ? (
          <>
            <ToggleRow
              label="Coach can see cycle data"
              sub="Lets the AI explain weight swings, cravings and energy across your cycle"
              value={p.ai_include_period}
              onChange={(v) => save({ ai_include_period: v }, '')}
            />
            <CycleLengths p={p} save={save} />
          </>
        ) : null}
      </Card>

      <Card>
        <H2>Account</H2>
        <Muted>{session?.user.email}</Muted>
        <Btn
          title="Log out"
          icon="log-out-outline"
          variant="danger"
          onPress={async () => {
            if (await confirmAsync('Log out?', undefined, 'Log out')) await signOut();
          }}
        />
      </Card>
      <Muted style={{ textAlign: 'center' }}>v{Constants.expoConfig?.version ?? '1.0.0'}</Muted>
      <View style={{ height: 1, backgroundColor: c.bg }} />
    </Screen>
  );
}

/* ---------------- Theme ---------------- */
function ThemeSection({ onPick }: { onPick: (id: ThemeId) => void }) {
  const c = useTheme();
  const { themeId, setThemeId } = useThemeControl();
  return (
    <Card>
      <H2>Theme</H2>
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        {THEME_ORDER.map((id) => {
          const t = THEMES[id];
          const on = id === themeId;
          return (
            <Pressable
              key={id}
              onPress={() => {
                setThemeId(id);
                onPick(id);
              }}
              style={{
                width: 104,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: on ? c.accent : c.border,
                overflow: 'hidden',
              }}
            >
              <View style={{ backgroundColor: t.bg, padding: 10, gap: 6, height: 74 }}>
                <View style={{ backgroundColor: t.card, borderRadius: 6, height: 18, borderWidth: 1, borderColor: t.border, justifyContent: 'center', paddingHorizontal: 6 }}>
                  <View style={{ width: '60%', height: 4, borderRadius: 2, backgroundColor: t.text, opacity: 0.7 }} />
                </View>
                <Row gap={5}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.accent }} />
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.info }} />
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.danger }} />
                </Row>
              </View>
              <Row style={{ backgroundColor: t.card, paddingHorizontal: 10, paddingVertical: 7, justifyContent: 'space-between' }}>
                <Text style={{ color: t.text, fontWeight: '800', fontSize: 13 }}>{t.name}</Text>
                {on ? <Ionicons name="checkmark-circle" size={16} color={t.accent} /> : null}
              </Row>
            </Pressable>
          );
        })}
      </Row>
    </Card>
  );
}

/* ---------------- Targets ---------------- */
function TargetsSection({
  p,
  latestWeight,
  save,
}: {
  p: Profile;
  latestWeight: number | null;
  save: (patch: Partial<Profile>, msg?: string) => Promise<void>;
}) {
  const c = useTheme();
  const [override, setOverride] = useState(p.targets_source === 'manual');
  const [cal, setCal] = useState(String(p.calories_target ?? 2000));
  const [pro, setPro] = useState(String(p.protein_target ?? 150));
  useEffect(() => {
    setCal(String(p.calories_target ?? 2000));
    setPro(String(p.protein_target ?? 150));
    setOverride(p.targets_source === 'manual');
  }, [p.calories_target, p.protein_target, p.targets_source]);

  const bmi = calcBmi(latestWeight, p.height_cm);
  const bmr = calcBmr(latestWeight, p.height_cm, p.dob, p.gender);
  const tdee = calcTdee(bmr, p.activity_level);

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Targets</H2>
        <View style={{ backgroundColor: p.targets_source === 'ai' ? c.accentSoft : c.cardAlt, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}>
          <Text style={{ color: p.targets_source === 'ai' ? c.accent : c.muted, fontWeight: '800', fontSize: 12 }}>
            {p.targets_source === 'ai' ? 'Set by Kai' : 'Manual'}
          </Text>
        </View>
      </Row>

      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Pill label="BMI" value={bmi ? `${bmi}` : '—'} sub={bmiCategory(bmi)} />
        <Pill label="Maintenance" value={tdee ? `${tdee}` : '—'} sub="kcal (TDEE)" />
        <Pill label="Weight" value={latestWeight ? `${latestWeight} kg` : '—'} />
        <Pill
          label={p.goal_type ? GOAL_LABELS[p.goal_type] : 'Goal'}
          value={p.target_weight_kg ? `${p.target_weight_kg} kg` : '—'}
          sub={p.target_date ? prettyDate(p.target_date) : ''}
        />
      </Row>

      {p.plan_summary ? (
        <View style={{ backgroundColor: c.cardAlt, borderRadius: 14, padding: 12, gap: 4 }}>
          <Label>Current plan</Label>
          <Text style={{ color: c.text, lineHeight: 20 }}>{p.plan_summary}</Text>
        </View>
      ) : null}

      <Btn title="Update targets with Kai" icon="sparkles" onPress={() => router.push('/goal-coach')} />

      <Pressable onPress={() => setOverride(!override)}>
        <Row gap={10}>
          <Check checked={override} onPress={() => setOverride(!override)} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '700' }}>Override targets manually</Text>
            <Muted>Use your own numbers instead of Kai's</Muted>
          </View>
        </Row>
      </Pressable>

      {override ? (
        <>
          <Row gap={10}>
            <Field containerStyle={{ flex: 1 }} label="Calories / day" value={cal} onChangeText={setCal} keyboardType="number-pad" />
            <Field containerStyle={{ flex: 1 }} label="Protein g / day" value={pro} onChangeText={setPro} keyboardType="number-pad" />
          </Row>
          <Btn
            title="Save my targets"
            variant="secondary"
            onPress={() =>
              save({ calories_target: Math.round(num(cal)) || 2000, protein_target: Math.round(num(pro)) || 150, targets_source: 'manual' })
            }
          />
        </>
      ) : (
        <Row gap={8}>
          <Pill label="Calories" value={`${p.calories_target ?? 2000}`} sub="kcal / day" />
          <Pill label="Protein" value={`${p.protein_target ?? 150} g`} sub="per day" />
        </Row>
      )}
    </Card>
  );
}

/* ---------------- Profile ---------------- */
function ProfileSection({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const c = useTheme();
  const [name, setName] = useState(p.name ?? '');
  const [dob, setDob] = useState(p.dob ?? '');
  const [gender, setGender] = useState<Gender>(p.gender ?? 'male');
  const [religion, setReligion] = useState<Religion | null>(p.religion);
  const [height, setHeight] = useState(p.height_cm ? String(p.height_cm) : '');
  const [activity, setActivity] = useState<Activity | null>(p.activity_level);

  return (
    <Card>
      <H2>Profile</H2>
      <Field label="Name" value={name} onChangeText={setName} />
      <Row gap={10}>
        <Field containerStyle={{ flex: 1 }} label="Date of birth" value={dob} onChangeText={setDob} placeholder="YYYY-MM-DD" />
        <Field containerStyle={{ flex: 1 }} label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="decimal-pad" />
      </Row>
      <View style={{ gap: 6 }}>
        <Label>Gender</Label>
        <Segmented<Gender> value={gender} onChange={setGender} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
      </View>
      <View style={{ gap: 6 }}>
        <Label>Religion</Label>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {RELIGIONS.map((r) => (
            <Chip key={r.value} label={r.label} active={religion === r.value} onPress={() => setReligion(r.value)} />
          ))}
        </Row>
      </View>
      <View style={{ gap: 6 }}>
        <Label>Activity level</Label>
        <Segmented<Activity> value={activity ?? 'medium'} onChange={setActivity} options={ACTIVITY.map((a) => ({ value: a.value, label: a.label }))} />
        <Muted>{ACTIVITY.find((a) => a.value === activity)?.desc}</Muted>
      </View>
      <Btn
        title="Save profile"
        variant="secondary"
        onPress={() => {
          if (!name.trim()) return notify('Name is required');
          if (!isValidYMD(dob)) return notify('Date of birth must be YYYY-MM-DD');
          save({ name: name.trim(), dob, gender, religion, height_cm: num(height) || p.height_cm, activity_level: activity });
        }}
      />
      <Text style={{ color: c.muted, fontSize: 12 }}>Changing activity or body stats? Re-run the coach so your targets follow.</Text>
    </Card>
  );
}

/* ---------------- Day boundary ---------------- */
function DaySection({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const c = useTheme();
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [tz, setTz] = useState(p.timezone ?? device);
  const h = p.day_start_hour ?? 0;
  const fmt = (n: number) => `${String(n).padStart(2, '0')}:00`;
  return (
    <Card>
      <H2>Day & streaks</H2>
      <Muted>
        A new day — and the streak check — starts at <Text style={{ color: c.text, fontWeight: '800' }}>{fmt(h)}</Text>. Night shift? Set it
        to 04:00 so a 2 AM meal still counts as yesterday.
      </Muted>
      <Row style={{ justifyContent: 'center' }} gap={18}>
        <IconBtn name="remove-circle-outline" size={30} color={c.text} onPress={() => h > 0 && save({ day_start_hour: h - 1 }, '')} />
        <Text style={{ color: c.text, fontSize: 28, fontWeight: '800', minWidth: 90, textAlign: 'center' }}>{fmt(h)}</Text>
        <IconBtn name="add-circle-outline" size={30} color={c.text} onPress={() => h < 12 && save({ day_start_hour: h + 1 }, '')} />
      </Row>
      <Field label="Timezone" value={tz} onChangeText={setTz} autoCapitalize="none" autoCorrect={false} />
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {[device, 'Africa/Cairo', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/London'].filter((v, i, a) => a.indexOf(v) === i).map((z) => (
          <Chip key={z} label={z} active={tz === z} onPress={() => setTz(z)} />
        ))}
      </Row>
      <Btn title="Save timezone" variant="secondary" disabled={tz === p.timezone} onPress={() => save({ timezone: tz.trim() })} />
    </Card>
  );
}

/* ---------------- Reminders ---------------- */
function RemindersSection({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const c = useTheme();
  const [newTime, setNewTime] = useState('');
  const [wake, setWake] = useState(p.wake_time ?? '08:00');
  const [locBusy, setLocBusy] = useState(false);
  const times = [...(p.food_reminder_times ?? [])].sort();

  const addTime = () => {
    const t = normalizeTime(newTime)?.slice(0, 5);
    if (!t) return notify('Use HH:MM (24h), e.g. 14:30');
    if (times.includes(t)) return setNewTime('');
    if (times.length >= 6) return notify('Up to 6 food reminders');
    save({ food_reminder_times: [...times, t].sort() }, '');
    setNewTime('');
  };

  const useMyLocation = async () => {
    setLocBusy(true);
    try {
      const L = await import('expo-location');
      const perm = await L.requestForegroundPermissionsAsync();
      if (!perm.granted) return notify('Location blocked', 'Allow location for Kai, or keep Cairo as default.');
      const pos = await L.getCurrentPositionAsync({ accuracy: L.Accuracy.Balanced });
      await save({ latitude: Math.round(pos.coords.latitude * 1000) / 1000, longitude: Math.round(pos.coords.longitude * 1000) / 1000 }, 'Location saved for prayer times');
    } catch (e: any) {
      notify('Could not get location', e?.message ?? String(e));
    } finally {
      setLocBusy(false);
    }
  };

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Reminders</H2>
        <Btn small title="Open" variant="ghost" icon="notifications-outline" onPress={() => router.push('/reminders' as never)} />
      </Row>
      {p.religion === 'muslim' ? (
        <>
          <ToggleRow label="Prayer times" sub="A reminder at each of the 5 prayers" value={p.notif_prayers} onChange={(v) => save({ notif_prayers: v }, '')} />
          {p.notif_prayers ? (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Muted style={{ flex: 1 }}>
                Location: {p.latitude != null ? `${p.latitude}, ${p.longitude}` : 'Cairo (default)'}
              </Muted>
              <Btn small title="Use my location" variant="secondary" icon="locate-outline" loading={locBusy} onPress={useMyLocation} />
              {p.latitude != null ? <Btn small title="Cairo" variant="ghost" onPress={() => save({ latitude: null, longitude: null }, '')} /> : null}
            </Row>
          ) : null}
        </>
      ) : null}
      <ToggleRow label="Food check-ins" sub="Skipped if you logged a meal in the last 3 hours" value={p.notif_food} onChange={(v) => save({ notif_food: v }, '')} />
      {p.notif_food ? (
        <>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {times.map((t) => (
              <Pressable
                key={t}
                onPress={() => save({ food_reminder_times: times.filter((x) => x !== t) }, '')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: c.accentSoft, borderWidth: 1, borderColor: c.accent }}
              >
                <Text style={{ color: c.accent, fontWeight: '800' }}>{t}</Text>
                <Ionicons name="close" size={14} color={c.accent} />
              </Pressable>
            ))}
          </Row>
          <Row>
            <Field containerStyle={{ flex: 1 }} value={newTime} onChangeText={setNewTime} placeholder="Add time, e.g. 01:30" autoCorrect={false} onSubmitEditing={addTime} />
            <Btn title="Add" variant="secondary" onPress={addTime} />
          </Row>
        </>
      ) : null}
      <ToggleRow label="Morning weigh-in" sub="At your wake-up time; skipped if you already weighed in" value={p.notif_weight} onChange={(v) => save({ notif_weight: v }, '')} />
      {p.notif_weight ? (
        <Row>
          <Field containerStyle={{ flex: 1 }} label="I usually wake up at" value={wake} onChangeText={setWake} placeholder="HH:MM" autoCorrect={false} />
          <Btn
            title="Save"
            variant="secondary"
            disabled={wake === p.wake_time}
            onPress={() => {
              const t = normalizeTime(wake)?.slice(0, 5);
              if (!t) return notify('Use HH:MM (24h), e.g. 14:00');
              setWake(t);
              save({ wake_time: t });
            }}
            style={{ alignSelf: 'flex-end' }}
          />
        </Row>
      ) : null}
    </Card>
  );
}

/* ---------------- Cycle lengths ---------------- */
function CycleLengths({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const [period, setPeriod] = useState(String(p.period_length_days ?? 5));
  const [cycle, setCycle] = useState(String(p.cycle_length_days ?? 28));
  return (
    <>
      <Row gap={10}>
        <Field containerStyle={{ flex: 1 }} label="Period lasts (days)" value={period} onChangeText={setPeriod} keyboardType="number-pad" />
        <Field containerStyle={{ flex: 1 }} label="Cycle length (days)" value={cycle} onChangeText={setCycle} keyboardType="number-pad" />
      </Row>
      <Btn
        title="Save cycle settings"
        variant="secondary"
        onPress={() => {
          const pl = Math.round(num(period)), cl = Math.round(num(cycle));
          if (pl < 1 || pl > 15 || cl < 15 || cl > 60) return notify('Period 1–15 days, cycle 15–60 days');
          save({ period_length_days: pl, cycle_length_days: cl });
        }}
      />
    </>
  );
}

function ToggleRow({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useTheme();
  return (
    <Row gap={12}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontWeight: '700' }}>{label}</Text>
        {sub ? <Muted>{sub}</Muted> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: c.accent, false: c.cardAlt }} thumbColor={c.dark ? '#fff' : undefined} />
    </Row>
  );
}

function Pill({ label, value, sub }: { label: string; value: string; sub?: string }) {
  const c = useTheme();
  return (
    <View style={{ backgroundColor: c.cardAlt, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, minWidth: 96, flexGrow: 1 }}>
      <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700' }}>{label}</Text>
      <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>{value}</Text>
      {sub ? <Text style={{ color: c.muted, fontSize: 11 }}>{sub}</Text> : null}
    </View>
  );
}
