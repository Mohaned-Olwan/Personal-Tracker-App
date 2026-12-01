import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { toast } from '@/components/motion';
import { Btn, Card, Field, H2, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { parseOutline, type Section } from '@/lib/learning';
import { peekDraft, setDraft } from '@/lib/learningDraft';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

const toOutline = (sections: Section[]) => sections.map((s) => `# ${s.title}\n${s.topics.map((t) => `- ${t.title}`).join('\n')}`).join('\n\n');

/** Create a roadmap: written by hand / pasted, or a draft Kai built (editable before saving). */
export default function NewRoadmap() {
  const c = useTheme();
  const { session } = useAuth();
  const [draft] = useState(peekDraft);
  const original = draft ? toOutline(draft.sections) : '';
  const [title, setTitle] = useState(draft?.title ?? '');
  const [desc, setDesc] = useState(draft?.description ?? '');
  const [outline, setOutline] = useState(original);
  const [busy, setBusy] = useState(false);

  const sections = useMemo(() => (draft && outline === original ? draft.sections : parseOutline(outline)), [outline, draft, original]);
  const count = sections.reduce((a, s) => a + s.topics.length, 0);

  const save = async () => {
    if (!title.trim()) return notify('Give it a title');
    if (!count) return notify('Add at least one topic');
    setBusy(true);
    const { data, error } = await supabase
      .from('learning_roadmaps')
      .insert({ user_id: session!.user.id, source: draft?.source ?? 'custom', title: title.trim(), description: desc.trim() || null, sections })
      .select('id')
      .single();
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    setDraft(null);
    toast('Roadmap saved', { icon: 'school' });
    router.replace(`/learning/${data.id}` as never);
  };

  return (
    <Screen>
      {draft ? (
        <Card>
          <H2>Kai's plan</H2>
          <Muted>Check it before saving: rename, reorder or delete lines in the outline. You can add topics later too.</Muted>
        </Card>
      ) : null}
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
