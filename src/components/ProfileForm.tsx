import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Btn, Field, num, Row } from '@/components/ui';
import { isValidYMD } from '@/lib/date';
import { useTheme } from '@/lib/theme';
import type { Profile } from '@/lib/types';

export type ProfileDraft = Omit<Profile, 'user_id' | 'updated_at'>;

export function ProfileForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: Partial<ProfileDraft>;
  submitLabel: string;
  onSubmit: (p: ProfileDraft) => Promise<void>;
}) {
  const [name, setName] = useState(initial.name ?? '');
  const [dob, setDob] = useState(initial.dob ?? '');
  const [height, setHeight] = useState(initial.height_cm != null ? String(initial.height_cm) : '');
  const [cal, setCal] = useState(String(initial.calories_target ?? 2000));
  const [protein, setProtein] = useState(String(initial.protein_target ?? 150));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!name.trim()) return setErr('Name is required.');
    if (dob && !isValidYMD(dob)) return setErr('Date of birth must be YYYY-MM-DD.');
    const h = num(height);
    if (height && (h < 100 || h > 250)) return setErr('Height should be in cm (100–250).');
    setBusy(true);
    try {
      await onSubmit({
        name: name.trim(),
        dob: dob || null,
        height_cm: height ? h : null,
        calories_target: Math.round(num(cal)) || 2000,
        protein_target: Math.round(num(protein)) || 150,
      });
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" />
      <Field label="Date of birth" value={dob} onChangeText={setDob} placeholder="YYYY-MM-DD" autoCorrect={false} />
      <Field label="Height (cm)" value={height} onChangeText={setHeight} placeholder="181" keyboardType="decimal-pad" />
      <Row gap={12}>
        <Field
          containerStyle={{ flex: 1 }}
          label="Calories / day"
          value={cal}
          onChangeText={setCal}
          keyboardType="number-pad"
        />
        <Field
          containerStyle={{ flex: 1 }}
          label="Protein (g) / day"
          value={protein}
          onChangeText={setProtein}
          keyboardType="number-pad"
        />
      </Row>
      {err ? <ErrorText text={err} /> : null}
      <Btn title={submitLabel} onPress={submit} loading={busy} />
    </View>
  );
}

export function ErrorText({ text }: { text: string }) {
  const c = useTheme();
  return <Text style={{ color: c.danger, fontWeight: '600' }}>{text}</Text>;
}
