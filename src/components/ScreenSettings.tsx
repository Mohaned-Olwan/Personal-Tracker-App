// Settings shown in a screen's gear sheet. They save to the same profile fields as the main Settings page.
import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { Text } from '@/components/typography';
import { toast } from '@/components/motion';
import { DateField } from '@/components/pickers';
import { Btn, Card, Chip, H2, Label, Muted, notify, Row } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { waterGoal } from '@/lib/body';
import { prettyDate } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import type { Profile } from '@/lib/types';
import { useLoader } from '@/lib/useLoader';

function useSave() {
  const { updateProfile } = useAuth();
  return async (patch: Partial<Profile>, msg = 'Saved') => {
    try {
      await updateProfile(patch);
      if (msg) toast(msg, { icon: 'checkmark-circle' });
    } catch (e: any) {
      notify('Save failed', e?.message ?? String(e));
    }
  };
}

export function InsightsStartSettings() {
  const { profile, session } = useAuth();
  const save = useSave();
  const p = profile!;
  const joined = session?.user.created_at ? new Date(session.user.created_at).toISOString().slice(0, 10) : null;
  return (
    <Card>
      <H2>Insights start date</H2>
      <Muted>Insights only count what you logged from this day on. Handy if your early data was messy or you're starting fresh.</Muted>
      <DateField label="Count from" value={p.insights_start_date ?? joined} onChange={(d) => d && save({ insights_start_date: d }, `Insights now start ${prettyDate(d)}`)} />
      {p.insights_start_date ? (
        <Btn small variant="ghost" title={joined ? `Use my sign-up date (${prettyDate(joined)})` : 'Use my sign-up date'} onPress={() => save({ insights_start_date: null }, 'Insights start from your sign-up date')} />
      ) : (
        <Muted style={{ fontSize: 12 }}>Default: the day you signed up.</Muted>
      )}
    </Card>
  );
}

export function WaterSettings() {
  const c = useTheme();
  const { profile } = useAuth();
  const save = useSave();
  const p = profile!;
  const [weight, setWeight] = useState<number | null>(null);
  useLoader(async () => {
    const { data } = await supabase.from('body_logs').select('weight_kg').not('weight_kg', 'is', null).order('log_date', { ascending: false }).limit(1);
    setWeight(data?.[0]?.weight_kg != null ? Number(data[0].weight_kg) : null);
  }, []);
  const forYou = waterGoal(p.fitness_goal !== false ? weight : null, p.gender, p.fitness_goal !== false ? p.activity_level : null);
  return (
    <Card>
      <H2>Water</H2>
      <Label>Daily goal</Label>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Chip label={`For you · ${forYou / 1000} L`} icon="sparkles" active={p.water_goal_ml === forYou} onPress={() => save({ water_goal_ml: forYou }, `Water goal ${forYou / 1000} L`)} />
        {[2000, 2500, 3000, 3500, 4000].filter((ml) => ml !== forYou).map((ml) => (
          <Chip key={ml} label={`${ml / 1000} L`} active={p.water_goal_ml === ml} onPress={() => save({ water_goal_ml: ml }, `Water goal ${ml / 1000} L`)} />
        ))}
      </Row>
      <Row gap={12}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '500' }}>Water breaks</Text>
          <Muted>Every few hours while you're awake</Muted>
        </View>
        <Switch value={p.notif_water} onValueChange={(v) => save({ notif_water: v }, '')} trackColor={{ true: c.accent, false: c.cardAlt }} thumbColor={c.dark ? '#fff' : undefined} />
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
    </Card>
  );
}
