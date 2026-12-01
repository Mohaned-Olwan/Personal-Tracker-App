import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Text } from '@/components/typography';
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
import { BankSmsSetup } from '@/components/BankSmsSetup';
import { replayTour } from '@/components/GuidedTour';
import { tap, toast } from '@/components/motion';
import { DateField, fmt12, ListPicker, TimeField } from '@/components/pickers';
import { useAuth } from '@/lib/auth';
import { moduleOn, toggleableModules, type ModuleKey } from '@/lib/nav';
import { TIMEZONES, tzLabel } from '@/lib/timezones';
import { ACTIVITY, bmiCategory, calcBmi, calcBmr, calcTdee, waterGoal } from '@/lib/body';
import { isValidYMD, prettyDate } from '@/lib/date';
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
      toast(msg || 'Saved', { icon: 'checkmark-circle' });
    } catch (e: any) {
      notify('Save failed', e?.message ?? String(e));
    }
  };

  return (
    <Screen>
      <ThemeSection onPick={(id) => save({ theme: id }, `${THEMES[id].name} theme`)} onGlass={(v) => save({ glass_effect: v }, v ? 'Glass on' : 'Glass off')} />
      <GoalSection p={p} save={save} />
      <TabsSection p={p} save={save} />
      {moduleOn(p, 'nutrition') ? <TargetsSection p={p} latestWeight={latestWeight} save={save} /> : null}
      <ProfileSection p={p} save={save} />
      <DaySection p={p} save={save} />
      {moduleOn(p, 'insights') ? <InsightsStartSection p={p} save={save} /> : null}
      <RemindersSection p={p} save={save} latestWeight={latestWeight} />
      {moduleOn(p, 'finance') ? <BankSmsSetup /> : null}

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
function ThemeSection({ onPick, onGlass }: { onPick: (id: ThemeId) => void; onGlass: (on: boolean) => void }) {
  const c = useTheme();
  const { themeId, setThemeId, glass, setGlass } = useThemeControl();
  return (
    <Card>
      <H2>Theme</H2>
      <ToggleRow
        label="Glass effect"
        sub="See-through cards over a soft background tint. Works with every theme"
        value={glass}
        onChange={(v) => {
          setGlass(v);
          onGlass(v);
        }}
      />
      <Row gap={12} style={{ flexWrap: 'wrap' }}>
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
              <View style={{ backgroundColor: t.bg, padding: 12, gap: 8, height: 72 }}>
                <View style={{ backgroundColor: t.card, borderRadius: 6, height: 18, borderWidth: 1, borderColor: t.border, justifyContent: 'center', paddingHorizontal: 8 }}>
                  <View style={{ width: '60%', height: 4, borderRadius: 2, backgroundColor: t.text, opacity: 0.7 }} />
                </View>
                <Row gap={4}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.accent }} />
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.info }} />
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.danger }} />
                </Row>
              </View>
              <Row style={{ backgroundColor: t.card, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'space-between' }}>
                <Text style={{ color: t.text, fontWeight: '600', fontSize: 13 }}>{t.name}</Text>
                {on ? <Ionicons name="checkmark-circle" size={16} color={t.accent} /> : null}
              </Row>
            </Pressable>
          );
        })}
      </Row>
    </Card>
  );
}

/* ---------------- Body goal on/off + tour ---------------- */
function GoalSection({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const c = useTheme();
  const hidden = new Set(p.hidden_tabs ?? []);
  const setFitness = (on: boolean) => {
    const h = new Set(hidden);
    for (const k of ['body', 'nutrition']) on ? h.delete(k) : h.add(k);
    save({ fitness_goal: on, hidden_tabs: [...h] }, on ? 'Weight & training goal on' : 'Weight & training goal off');
  };
  return (
    <Card>
      <H2>Your experience</H2>
      <ToggleRow
        label="Weight / training goal"
        sub={p.fitness_goal !== false ? 'Weight tracking, calorie targets and body coaching are on' : 'Off: Kai is a tracker for the rest of your life, without body stats'}
        value={p.fitness_goal !== false}
        onChange={setFitness}
      />
      {p.fitness_goal !== false ? (
        <View style={{ gap: 8 }}>
          <Label>Goal</Label>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {(['cut', 'bulk', 'recomp', 'maintain'] as const).map((g) => (
              <Chip key={g} label={GOAL_LABELS[g]} active={p.goal_type === g} onPress={() => save({ goal_type: g }, `Goal: ${GOAL_LABELS[g]}`)} />
            ))}
          </Row>
          <Muted>Changing the goal? Update your targets with Kai so calories follow</Muted>
        </View>
      ) : null}
      <ToggleRow label="I train at a gym" sub="Shapes Kai's advice and the Training tab" value={p.trains_gym !== false} onChange={(v) => save({ trains_gym: v }, '')} />
      <Btn small title="Replay the app tour" variant="ghost" icon="map-outline" onPress={() => replayTour()} />
      <Text style={{ color: c.muted, fontSize: 12 }}>Switch whole tabs on or off below</Text>
    </Card>
  );
}

/* ---------------- Tabs on/off ---------------- */
function TabsSection({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const c = useTheme();
  const items = toggleableModules(p);
  const hidden = new Set(p.hidden_tabs ?? []);
  const flip = (k: ModuleKey, title: string) => {
    const next = new Set(hidden);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    save({ hidden_tabs: [...next] }, next.has(k) ? `${title} hidden` : `${title} shown`);
  };
  return (
    <Card>
      <H2>Tabs</H2>
      <Muted>Switch off anything you don't use. Its tab, home card, insights and notifications all go away. Your data stays.</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {items.map((i) => {
          const on = !hidden.has(i.key!);
          return (
            <Pressable
              key={i.key}
              onPress={() => flip(i.key!, i.title)}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
                borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.cardAlt, opacity: on ? 1 : 0.6,
              }}
            >
              <Ionicons name={(on ? i.icon : `${i.icon}-outline`) as never} size={16} color={on ? c.accent : c.muted} />
              <Text style={{ color: on ? c.text : c.muted, fontWeight: '500', textDecorationLine: on ? 'none' : 'line-through' }}>{i.title}</Text>
            </Pressable>
          );
        })}
      </View>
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
        <View style={{ backgroundColor: p.targets_source === 'ai' ? c.accentSoft : c.cardAlt, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 }}>
          <Text style={{ color: p.targets_source === 'ai' ? c.accent : c.muted, fontWeight: '600', fontSize: 12 }}>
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
        <View style={{ backgroundColor: c.cardAlt, borderRadius: 12, padding: 12, gap: 4 }}>
          <Label>Current plan</Label>
          <Text style={{ color: c.text, lineHeight: 20 }}>{p.plan_summary}</Text>
        </View>
      ) : null}

      <Btn title="Update targets with Kai" icon="sparkles" onPress={() => router.push('/goal-coach')} />

      <Pressable onPress={() => setOverride(!override)}>
        <Row gap={12}>
          <Check checked={override} onPress={() => setOverride(!override)} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '500' }}>Override targets manually</Text>
            <Muted>Use your own numbers instead of Kai's</Muted>
          </View>
        </Row>
      </Pressable>

      {override ? (
        <>
          <Row gap={12}>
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
      <Row gap={12}>
        <DateField label="Date of birth" value={dob || null} onChange={(v) => setDob(v ?? '')} minYear={new Date().getFullYear() - 90} maxYear={new Date().getFullYear() - 10} />
        {p.fitness_goal !== false ? <Field containerStyle={{ flex: 1 }} label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="decimal-pad" /> : null}
      </Row>
      <View style={{ gap: 8 }}>
        <Label>Gender</Label>
        <Segmented<Gender> value={gender} onChange={setGender} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
      </View>
      <View style={{ gap: 8 }}>
        <Label>Religion</Label>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {RELIGIONS.map((r) => (
            <Chip key={r.value} label={r.label} active={religion === r.value} onPress={() => setReligion(r.value)} />
          ))}
        </Row>
      </View>
      {p.fitness_goal !== false ? (
        <View style={{ gap: 8 }}>
          <Label>Activity level</Label>
          <Segmented<Activity> value={activity ?? 'medium'} onChange={setActivity} options={ACTIVITY.map((a) => ({ value: a.value, label: a.label }))} />
          <Muted>{ACTIVITY.find((a) => a.value === activity)?.desc}</Muted>
        </View>
      ) : null}
      <Btn
        title="Save profile"
        variant="secondary"
        onPress={() => {
          if (!name.trim()) return notify('Name is required');
          if (!isValidYMD(dob)) return notify('Pick your date of birth');
          save({ name: name.trim(), dob, gender, religion, height_cm: num(height) || p.height_cm, activity_level: activity }, 'Profile saved');
        }}
      />
      {p.fitness_goal !== false ? <Text style={{ color: c.muted, fontSize: 12 }}>Changing activity or body stats? Re-run the coach so your targets follow.</Text> : null}
    </Card>
  );
}

/* ---------------- Day boundary ---------------- */
function DaySection({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const c = useTheme();
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [tz, setTz] = useState(p.timezone ?? device);
  const h = p.day_start_hour ?? 0;
  const fmt = (n: number) => `${n % 12 === 0 ? 12 : n % 12}:00 ${n < 12 ? 'AM' : 'PM'}`;
  const before = (n: number) => fmt(n - 1).replace(':00', ':59');
  return (
    <Card>
      <H2>When your day starts</H2>
      <Muted>
        Your tracking day resets at this time, not at midnight. Food, water, habits, prayers and streaks all switch to the new day here.
        Up late or on night shift? Move it later so what you log after midnight still counts for the day you were living.
      </Muted>
      <Row style={{ justifyContent: 'center' }} gap={20}>
        <IconBtn name="remove-circle-outline" size={30} color={c.text} onPress={() => h > 0 && save({ day_start_hour: h - 1 }, '')} />
        <Text style={{ color: c.text, fontSize: 28, fontWeight: '500', minWidth: 130, textAlign: 'center' }}>{fmt(h)}</Text>
        <IconBtn name="add-circle-outline" size={30} color={c.text} onPress={() => h < 12 && save({ day_start_hour: h + 1 }, '')} />
      </Row>
      <View style={{ backgroundColor: c.cardAlt, borderRadius: 10, padding: 12, gap: 4 }}>
        <Text style={{ color: c.text, fontWeight: '500' }}>
          Your day runs {fmt(h)} → {h === 0 ? '11:59 PM' : `${before(h)} next morning`}
        </Text>
        <Muted>
          {h === 0
            ? 'Midnight, like a normal calendar. A meal at 2:00 AM counts for the new day.'
            : `Example: a meal at ${fmt(Math.max(0, h - 1)).replace(':00', ':30')} counts for the day before, because your new day only starts at ${fmt(h)}.`}
        </Muted>
      </View>
      <ListPicker
        label="Time zone"
        value={tz}
        options={TIMEZONES.includes(device) ? TIMEZONES : [device, ...TIMEZONES]}
        render={tzLabel}
        onChange={(z) => {
          setTz(z);
          save({ timezone: z }, 'Time zone saved');
        }}
      />
      {tz !== device ? <Btn small title={`Use this device's zone (${device})`} variant="ghost" onPress={() => { setTz(device); save({ timezone: device }, 'Time zone saved'); }} /> : null}
    </Card>
  );
}

/* ---------------- Insights start date ---------------- */
function InsightsStartSection({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const { session } = useAuth();
  const joined = session?.user.created_at ? new Date(session.user.created_at).toISOString().slice(0, 10) : null;
  const value = p.insights_start_date ?? joined;
  return (
    <Card>
      <H2>Insights start date</H2>
      <Muted>Insights only count what you logged from this day on. Handy if your early data was messy or you're starting fresh.</Muted>
      <DateField label="Count from" value={value} onChange={(d) => d && save({ insights_start_date: d }, `Insights now start ${prettyDate(d)}`)} />
      {p.insights_start_date ? (
        <Btn small variant="ghost" title={joined ? `Use my sign-up date (${prettyDate(joined)})` : 'Use my sign-up date'} onPress={() => save({ insights_start_date: null }, 'Insights start from your sign-up date')} />
      ) : (
        <Muted style={{ fontSize: 12 }}>Default: the day you signed up.</Muted>
      )}
    </Card>
  );
}

/* ---------------- Notifications ---------------- */
function RemindersSection({ p, save, latestWeight }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void>; latestWeight: number | null }) {
  const forYou = waterGoal(p.fitness_goal !== false ? latestWeight : null, p.gender, p.fitness_goal !== false ? p.activity_level : null);
  const c = useTheme();
  const [locBusy, setLocBusy] = useState(false);
  const times = [...(p.food_reminder_times ?? [])].sort();
  const on = (k: ModuleKey) => moduleOn(p, k);

  const addTime = (t: string | null) => {
    if (!t) return;
    if (times.includes(t)) return;
    if (times.length >= 6) return notify('Up to 6 food reminders');
    save({ food_reminder_times: [...times, t].sort() }, `Check-in at ${fmt12(t)}`);
  };

  const useMyLocation = async () => {
    setLocBusy(true);
    try {
      const L = await import('expo-location');
      const perm = await L.requestForegroundPermissionsAsync();
      if (!perm.granted) return notify('Location blocked', 'Allow location for Kai, or keep Cairo as default.');
      const pos = await L.getCurrentPositionAsync({ accuracy: L.Accuracy.Balanced });
      await save({ latitude: Math.round(pos.coords.latitude * 1000) / 1000, longitude: Math.round(pos.coords.longitude * 1000) / 1000 }, 'Location saved');
    } catch (e: any) {
      notify('Could not get location', e?.message ?? String(e));
    } finally {
      setLocBusy(false);
    }
  };

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Notifications</H2>
        <Btn small title="Open" variant="ghost" icon="notifications-outline" onPress={() => router.push('/notifications' as never)} />
      </Row>
      <TimeField label="I usually wake up at" value={p.wake_time ?? '08:00'} onChange={(v) => v && save({ wake_time: v }, `Wake time ${fmt12(v)}`)} />
      <Muted>Used for the weigh-in, water breaks and your daily task summary. Night shift? Put your real wake-up time.</Muted>

      {on('meds') ? <ToggleRow label="Medicine alarms" sub="Rings at each dose and nudges every 10 min until you tick it" value={p.notif_meds} onChange={(v) => save({ notif_meds: v }, '')} /> : null}
      {on('habits') ? <ToggleRow label="Habit alarms" sub="For habits you gave a daily time" value={p.notif_habits} onChange={(v) => save({ notif_habits: v }, '')} /> : null}
      {on('tasks') ? <ToggleRow label="Task deadlines" sub="30 min before + at the deadline, and a morning summary" value={p.notif_tasks} onChange={(v) => save({ notif_tasks: v }, '')} /> : null}

      {on('water') ? (
        <>
          <ToggleRow label="Water breaks" sub="Every few hours while you're awake" value={p.notif_water} onChange={(v) => save({ notif_water: v }, '')} />
          <Label>Daily water goal</Label>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Chip label={`For you · ${forYou / 1000} L`} icon="sparkles" active={p.water_goal_ml === forYou} onPress={() => save({ water_goal_ml: forYou }, `Water goal ${forYou / 1000} L`)} />
            {[2000, 2500, 3000, 3500, 4000].filter((ml) => ml !== forYou).map((ml) => (
              <Chip key={ml} label={`${ml / 1000} L`} active={p.water_goal_ml === ml} onPress={() => save({ water_goal_ml: ml }, `Water goal ${ml / 1000} L`)} />
            ))}
          </Row>
          {p.notif_water ? (
            <>
              <Label>Remind me every</Label>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {[60, 90, 120, 180].map((m) => (
                  <Chip key={m} label={m < 120 ? `${m} min` : `${m / 60} h`} active={p.water_interval_min === m} onPress={() => save({ water_interval_min: m }, '')} />
                ))}
              </Row>
            </>
          ) : null}
        </>
      ) : null}

      {on('prayers') ? (
        <>
          <ToggleRow label="Prayer times" sub={p.gender === 'female' ? 'Paused automatically on period days' : 'A reminder at each of the 5 prayers'} value={p.notif_prayers} onChange={(v) => save({ notif_prayers: v }, '')} />
          {p.notif_prayers ? (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Muted style={{ flex: 1 }}>Location: {p.latitude != null ? `${p.latitude}, ${p.longitude}` : 'Cairo (default)'}</Muted>
              <Btn small title="Use my location" variant="secondary" icon="locate-outline" loading={locBusy} onPress={useMyLocation} />
              {p.latitude != null ? <Btn small title="Cairo" variant="ghost" onPress={() => save({ latitude: null, longitude: null }, '')} /> : null}
            </Row>
          ) : null}
        </>
      ) : null}

      {on('nutrition') ? (
        <>
          <ToggleRow label="Food check-ins" sub="Skipped if you logged a meal in the last 3 hours" value={p.notif_food} onChange={(v) => save({ notif_food: v }, '')} />
          {p.notif_food ? (
            <>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {times.map((t) => (
                  <Pressable
                    key={t}
                    onPress={() => save({ food_reminder_times: times.filter((x) => x !== t) }, 'Removed')}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: c.accentSoft, borderWidth: 1, borderColor: c.accent }}
                  >
                    <Text style={{ color: c.accent, fontWeight: '600' }}>{fmt12(t)}</Text>
                    <Ionicons name="close" size={14} color={c.accent} />
                  </Pressable>
                ))}
              </Row>
              <TimeField value={null} onChange={addTime} placeholder="Add a check-in time" defaultValue="13:00" />
            </>
          ) : null}
        </>
      ) : null}
      {on('body') ? <ToggleRow label="Morning weigh-in" sub="At your wake-up time; skipped if you already weighed in" value={p.notif_weight} onChange={(v) => save({ notif_weight: v }, '')} /> : null}
    </Card>
  );
}

/* ---------------- Cycle lengths ---------------- */
function CycleLengths({ p, save }: { p: Profile; save: (patch: Partial<Profile>, msg?: string) => Promise<void> }) {
  const [period, setPeriod] = useState(String(p.period_length_days ?? 5));
  const [cycle, setCycle] = useState(String(p.cycle_length_days ?? 28));
  return (
    <>
      <Row gap={12}>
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
        <Text style={{ color: c.text, fontWeight: '500' }}>{label}</Text>
        {sub ? <Muted>{sub}</Muted> : null}
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={(v) => { tap(); onChange(v); }} trackColor={{ true: c.accent, false: c.cardAlt }} thumbColor={c.dark ? '#fff' : undefined} />
    </Row>
  );
}

function Pill({ label, value, sub }: { label: string; value: string; sub?: string }) {
  const c = useTheme();
  return (
    <View style={{ backgroundColor: c.cardAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, minWidth: 96, flexGrow: 1 }}>
      <Text style={{ color: c.muted, fontSize: 11, fontWeight: '500' }}>{label}</Text>
      <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>{value}</Text>
      {sub ? <Text style={{ color: c.muted, fontSize: 11 }}>{sub}</Text> : null}
    </View>
  );
}
