import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import { toast } from '@/components/motion';
import { Btn, Card, Field, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { parseOutline } from '@/lib/learning';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

/** Create a roadmap: written by hand or pasted as an outline. */
export default function NewRoadmap() {
  const c = useTheme();
  const { session } = useAuth();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [outline, setOutline] = useState('');
  const [busy, setBusy] = useState(false);

  const sections = useMemo(() => parseOutline(outline), [outline]);
  const count = sections.reduce((a, s) => a + s.topics.length, 0);

  const save = async () => {
    if (!title.trim()) return notify('Give it a title');
    if (!count) return notify('Add at least one topic');
    setBusy(true);
    const { data, error } = await supabase
      .from('learning_roadmaps')
      .insert({ user_id: session!.user.id, source: 'custom', title: title.trim(), description: desc.trim() || null, sections })
      .select('id')
      .single();
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    toast('Roadmap saved', { icon: 'school' });
    router.replace(`/learning/${data.id}` as never);
  };

  return (
    <Screen>
      <Card>
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. SQL for reporting" />
        <Field label="Why / goal (optional)" value={desc} onChangeText={setDesc} placeholder="What finishing this gets you" />
        <View style={{ gap: 6 }}>
          <Field
            label="Outline"
            value={outline}
            onChangeText={setOutline}
            multiline
            autoCapitalize="sentences"
            style={{ minHeight: 260, fontFamily: undefined }}
            placeholder={'# Basics\n- First topic\n- Second topic\n\n# Next level\n- Another topic'}
          />
          <Muted>Lines starting with # are sections, every other line is a topic. Pasting a list works too.</Muted>
        </View>
        <Text style={{ color: c.muted, fontSize: 13 }}>
          {sections.length} section{sections.length === 1 ? '' : 's'} · {count} topic{count === 1 ? '' : 's'}
        </Text>
        <Row gap={12}>
          <Btn title="Cancel" variant="secondary" onPress={() => router.back()} />
          <Btn title="Save roadmap" icon="checkmark" onPress={save} loading={busy} style={{ flex: 1 }} />
        </Row>
      </Card>
    </Screen>
  );
}
