import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
import { BarChart } from '@/components/charts';
import { CountUp, tap, toast } from '@/components/motion';
import { fmt12 } from '@/components/pickers';
import { SettingsSheet, WithGear } from '@/components/SettingsSheet';
import { WaterSettings } from '@/components/ScreenSettings';
import { Btn, Card, DateStepper, Divider, Field, H2, IconBtn, Muted, notify, num, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { lastNDays, today, weekday } from '@/lib/date';
import { sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import type { WaterLog } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

const BLUE = '#38BDF8';
const AMOUNTS = [150, 250, 330, 500, 750];

export default function Water() {
  const c = useTheme();
  const { session, profile } = useAuth();
  const [date, setDate] = useState(today());
  const [logs, setLogs] = useState<WaterLog[]>([]);
  const [custom, setCustom] = useState('');
  const [gear, setGear] = useState(false);
  const goal = profile?.water_goal_ml ?? 2500;
  const days = lastNDays(14);

  const { refreshing, reload, loading } = useLoader(async () => {
    const from = [days[0], date].sort()[0];
    const res = await supabase.from('water_logs').select('*').gte('log_date', from).order('created_at');
    setLogs(must(res));
  }, [date]);

  const todayLogs = logs.filter((l) => l.log_date === date);
  const total = sum(todayLogs, (l) => l.amount_ml);
  const pct = Math.min(1, total / goal);

  const add = async (ml: number) => {
    if (!ml) return;
    tap();
    const temp: WaterLog = { id: `tmp-${Date.now()}`, log_date: date, amount_ml: ml, created_at: new Date().toISOString() };
    setLogs((l) => [...l, temp]);
    const { error } = await supabase.from('water_logs').insert({ user_id: session!.user.id, log_date: date, amount_ml: ml });
    if (error) {
      setLogs((l) => l.filter((x) => x.id !== temp.id));
      return notify('Could not log', error.message);
    }
    const after = total + ml;
    toast(after >= goal && total < goal ? 'Water goal reached' : `+${ml} ml`, { icon: 'water' });
    reload();
  };
  const remove = async (l: WaterLog) => {
    setLogs((x) => x.filter((y) => y.id !== l.id));
    const { error } = await supabase.from('water_logs').delete().eq('id', l.id);
    if (error) notify('Delete failed', error.message);
    else toast('Removed', { icon: 'trash' });
  };

  const week = days.slice(-7).map((d) => ({ label: weekday(d).slice(0, 2), value: sum(logs.filter((l) => l.log_date === d), (l) => l.amount_ml) / 1000 }));
  const streak = (() => {
    let n = 0;
    for (const d of [...days].reverse()) {
      const v = sum(logs.filter((l) => l.log_date === d), (l) => l.amount_ml);
      if (v >= goal) n++;
      else if (d !== today()) break;
    }
    return n;
  })();

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading}>
      <WithGear onGear={() => setGear(true)}>
        <DateStepper date={date} onChange={setDate} />
      </WithGear>
      <SettingsSheet visible={gear} onClose={() => setGear(false)} title="Water settings">
        <WaterSettings />
      </SettingsSheet>

      <Card style={{ alignItems: 'center', gap: 16 }}>
        <Glass pct={pct} />
        <View style={{ alignItems: 'center' }}>
          <Row gap={4} style={{ alignItems: 'flex-end' }}>
            <CountUp value={total / 1000} decimals={2} style={{ color: c.text, fontSize: 36, fontWeight: '500' }} />
            <Text style={{ color: c.muted, fontSize: 16, marginBottom: 8 }}> / {(goal / 1000).toFixed(1)} L</Text>
          </Row>
          <Muted>{total >= goal ? 'Goal reached today' : `${Math.max(0, goal - total)} ml to go`}{streak ? ` · ${streak}-day streak` : ''}</Muted>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {AMOUNTS.map((a) => (
            <Pressable
              key={a}
              onPress={() => add(a)}
              style={({ pressed }) => ({
                paddingHorizontal: 16, paddingVertical: 12, borderRadius: 16, alignItems: 'center', minWidth: 76,
                backgroundColor: tint(BLUE, pressed ? 0.3 : 0.15), borderWidth: 1, borderColor: tint(BLUE, 0.4),
                transform: [{ scale: pressed ? 0.95 : 1 }],
              })}
            >
              <Ionicons name={a >= 500 ? 'water' : 'water-outline'} size={18} color={BLUE} />
              <Text style={{ color: c.text, fontWeight: '600', marginTop: 2 }}>{a} ml</Text>
            </Pressable>
          ))}
        </View>
        <Row gap={12} style={{ alignSelf: 'stretch' }}>
          <Field containerStyle={{ flex: 1 }} value={custom} onChangeText={setCustom} keyboardType="number-pad" placeholder="Custom ml" returnKeyType="done" onSubmitEditing={() => { add(Math.round(num(custom))); setCustom(''); }} />
          <Btn title="Add" icon="add" onPress={() => { add(Math.round(num(custom))); setCustom(''); }} />
        </Row>
      </Card>

      {todayLogs.length ? (
        <Card>
          <H2>Today's log</H2>
          {[...todayLogs].reverse().map((l, i) => (
            <View key={l.id}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <Ionicons name="water" size={16} color={BLUE} />
                <Text style={{ color: c.text, fontWeight: '500', flex: 1 }}>{l.amount_ml} ml</Text>
                <Muted>{fmt12(new Date(l.created_at).toTimeString().slice(0, 5))}</Muted>
                <IconBtn name="trash-outline" color={c.danger} onPress={() => remove(l)} label="Remove" />
              </Row>
            </View>
          ))}
        </Card>
      ) : null}

      <Card>
        <H2>Last 7 days</H2>
        <BarChart data={week} color={BLUE} goal={goal / 1000} format={(v) => `${v.toFixed(1)} L`} />
      </Card>

    </Screen>
  );
}

/** Animated glass that fills up with water. */
function Glass({ pct }: { pct: number }) {
  const c = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: Math.max(0, Math.min(1, pct)), duration: 800, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [pct, v]);
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(wave, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [wave]);
  const H = 170;
  return (
    <View style={{ width: 120, height: H, borderRadius: 24, borderWidth: 3, borderColor: tint(BLUE, 0.5), overflow: 'hidden', backgroundColor: c.cardAlt, justifyContent: 'flex-end' }}>
      <Animated.View style={{ height: H - 6, backgroundColor: tint(BLUE, 0.85), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [H - 6, 0] }) }] }}>
        <Animated.View
          style={{
            position: 'absolute', top: -10, left: -60, opacity: pct > 0 ? 1 : 0, width: 240, height: 24, borderRadius: 12, backgroundColor: tint(BLUE, 0.85),
            transform: [{ translateX: wave.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 30, 0] }) }],
          }}
        />
      </Animated.View>
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: pct > 0.5 ? '#fff' : c.text, fontWeight: '500', fontSize: 22 }}>{Math.round(pct * 100)}%</Text>
      </View>
    </View>
  );
}
