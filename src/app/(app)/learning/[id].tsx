import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
import { ProgressRing } from '@/components/charts';
import { toast } from '@/components/motion';
import { Btn, Card, Chip, confirmAsync, Field, H1, H2, IconBtn, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchCatalogRoadmap, nextTopic, openLink, progressOf, RESOURCE_ICON, searchLinks, slugId, type LearningRoadmap, type Resource, type ProgressRow, type Section, type Topic, type TopicStatus } from '@/lib/learning';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { must, useLoader } from '@/lib/useLoader';

const NEXT: Record<'none' | TopicStatus, 'none' | TopicStatus> = { none: 'learning', learning: 'done', done: 'none', skipped: 'none' };

export default function RoadmapDetail() {
  const c = useTheme();
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [r, setR] = useState<LearningRoadmap | null>(null);
  const [prog, setProg] = useState<ProgressRow[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<Record<string, string>>({});
  const [newSection, setNewSection] = useState('');
  const [extra, setExtra] = useState<{ resources: Resource[]; topics: Map<string, Topic> }>({ resources: [], topics: new Map() });

  useLoader(async () => {
    const [a, b] = await Promise.all([
      supabase.from('learning_roadmaps').select('*').eq('id', id).single(),
      supabase.from('learning_progress').select('roadmap_id,topic_id,status,updated_at').eq('roadmap_id', id),
    ]);
    const road = must(a) as LearningRoadmap;
    setR(road);
    setProg(must(b));
    // catalog roadmaps: pull the latest explanations and links (also fills in roadmaps started before links existed)
    if (road.catalog_id)
      fetchCatalogRoadmap(road.catalog_id)
        .then((cr) => setExtra({ resources: cr.resources ?? [], topics: new Map(cr.sections.flatMap((x) => x.topics).map((t) => [t.id, t])) }))
        .catch(() => {});
  }, [id]);

  if (!r) return <Screen><ActivityIndicator color={c.accent} style={{ marginTop: 24 }} /></Screen>;

  const sections = r.sections ?? [];
  const status = (t: Topic): 'none' | TopicStatus => prog.find((p) => p.topic_id === t.id)?.status ?? 'none';
  const p = progressOf(r, prog);
  const nx = nextTopic(r, prog);

  const setStatus = async (t: Topic, s: 'none' | TopicStatus) => {
    const now = new Date().toISOString();
    setProg((ps) => [...ps.filter((x) => x.topic_id !== t.id), ...(s === 'none' ? [] : [{ roadmap_id: r.id, topic_id: t.id, status: s, updated_at: now }])]);
    const res =
      s === 'none'
        ? await supabase.from('learning_progress').delete().eq('roadmap_id', r.id).eq('topic_id', t.id)
        : await supabase.from('learning_progress').upsert({ user_id: session!.user.id, roadmap_id: r.id, topic_id: t.id, status: s, updated_at: now }, { onConflict: 'roadmap_id,topic_id' });
    if (res.error) return notify('Save failed', res.error.message);
    supabase.from('learning_roadmaps').update({ updated_at: now }).eq('id', r.id).then(() => {});
    if (s === 'done') toast(`Done: ${t.title}`, { icon: 'checkmark-circle' });
  };

  const saveSections = async (next: Section[]) => {
    setR({ ...r, sections: next });
    const { error } = await supabase.from('learning_roadmaps').update({ sections: next, updated_at: new Date().toISOString() }).eq('id', r.id);
    if (error) notify('Save failed', error.message);
  };
  const addTopic = (s: Section) => {
    const title = (adding[s.id] ?? '').trim();
    if (!title) return;
    let tid = slugId(title);
    while (sections.some((x) => x.topics.some((t) => t.id === tid))) tid += '-2';
    saveSections(sections.map((x) => (x.id === s.id ? { ...x, topics: [...x.topics, { id: tid, title }] } : x)));
    setAdding({ ...adding, [s.id]: '' });
  };
  const removeTopic = async (s: Section, t: Topic) => {
    if (!(await confirmAsync(`Remove "${t.title}"?`))) return;
    saveSections(sections.map((x) => (x.id === s.id ? { ...x, topics: x.topics.filter((y) => y.id !== t.id) } : x)));
    supabase.from('learning_progress').delete().eq('roadmap_id', r.id).eq('topic_id', t.id).then(() => {});
  };
  const addSection = () => {
    const title = newSection.trim();
    if (!title) return;
    let sid = slugId(title);
    while (sections.some((x) => x.id === sid)) sid += '-2';
    saveSections([...sections, { id: sid, title, topics: [] }]);
    setNewSection('');
  };
  const archive = async () => {
    if (!(await confirmAsync(`Remove "${r.title}" from your roadmaps?`, 'Your ticks are deleted with it.', 'Remove'))) return;
    const { error } = await supabase.from('learning_roadmaps').delete().eq('id', r.id);
    if (error) return notify('Failed', error.message);
    toast('Roadmap removed', { icon: 'trash' });
    router.back();
  };
  const askKai = (t: Topic) => {
    const q = `I'm learning "${t.title}" (part of my "${r.title}" roadmap). Explain what it is in simple words, why it matters, and give me one small exercise to practice it today.`;
    router.navigate({ pathname: '/coach', params: { q } } as never);
  };

  const icon = (s: 'none' | TopicStatus) =>
    s === 'done' ? (
      <Ionicons name="checkmark-circle" size={24} color={c.accent} />
    ) : s === 'learning' ? (
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.accent, alignItems: 'center', justifyContent: 'center', margin: 1 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.accent }} />
      </View>
    ) : s === 'skipped' ? (
      <Ionicons name="remove-circle-outline" size={24} color={c.muted} />
    ) : (
      <Ionicons name="ellipse-outline" size={24} color={c.muted} />
    );

  return (
    <Screen>
      <Card>
        <Row gap={16}>
          <ProgressRing size={76} stroke={8} progress={p.pct} color={c.accent}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }}>{Math.round(p.pct * 100)}%</Text>
          </ProgressRing>
          <View style={{ flex: 1, gap: 4 }}>
            <H1 style={{ fontSize: 22 }}>{r.title}</H1>
            <Muted>
              {p.done} of {p.total} done{p.learning ? ` · ${p.learning} in progress` : ''}
            </Muted>
          </View>
        </Row>
        {r.description ? <Muted>{r.description}</Muted> : null}
        {extra.resources.length ? (
          <View style={{ gap: 8 }}>
            <Text style={{ color: c.muted, fontSize: 12 }}>Start here</Text>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {extra.resources.map((x) => <Chip key={x.url} icon={RESOURCE_ICON[x.kind]} label={x.label} onPress={() => openLink(x.url)} />)}
            </Row>
          </View>
        ) : null}
        {nx ? (
          <Pressable onPress={() => setOpen(nx.id)} style={{ backgroundColor: tint(c.accent, 0.1), borderRadius: 10, padding: 12, gap: 2 }}>
            <Text style={{ color: c.muted, fontSize: 12 }}>Up next</Text>
            <Text style={{ color: c.text, fontWeight: '500' }}>{nx.title}</Text>
          </Pressable>
        ) : null}
        <Muted>Tap the circle: start → done → clear. Tap a topic for details.</Muted>
      </Card>

      {sections.map((s, i) => {
        const done = s.topics.filter((t) => status(t) === 'done').length;
        const isCollapsed = collapsed.has(s.id);
        return (
          <Card key={s.id}>
            <Pressable
              onPress={() => {
                const n = new Set(collapsed);
                if (n.has(s.id)) n.delete(s.id);
                else n.add(s.id);
                setCollapsed(n);
              }}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <H2 style={{ flex: 1 }}>
                  {sections.length > 1 ? `${i + 1}. ` : ''}
                  {s.title}
                </H2>
                <Text style={{ color: done === s.topics.length && done ? c.accent : c.muted, fontSize: 13 }}>
                  {done}/{s.topics.length}
                </Text>
                <Ionicons name={isCollapsed ? 'chevron-down' : 'chevron-up'} size={16} color={c.muted} />
              </Row>
            </Pressable>
            {!isCollapsed ? (
              <>
                {s.note ? <Muted>{s.note}</Muted> : null}
                {s.topics.map((t) => {
                  const st = status(t);
                  const isOpen = open === t.id;
                  const cat = extra.topics.get(t.id);
                  const note = t.note ?? cat?.note;
                  const links = t.resources ?? cat?.resources ?? [];
                  return (
                    <View key={t.id} style={{ gap: 8 }}>
                      <Row gap={12}>
                        <Pressable hitSlop={8} onPress={() => setStatus(t, NEXT[st])} accessibilityLabel={`Status: ${st}`}>
                          {icon(st)}
                        </Pressable>
                        <Pressable style={{ flex: 1 }} onPress={() => setOpen(isOpen ? null : t.id)}>
                          <Text style={{ color: st === 'done' || st === 'skipped' ? c.muted : c.text, fontSize: 15, textDecorationLine: st === 'done' ? 'line-through' : 'none' }}>
                            {t.title}
                          </Text>
                          {t.meta?.duration || t.meta?.effort ? (
                            <Text style={{ color: c.muted, fontSize: 12 }}>{[t.meta?.duration, t.meta?.effort].filter(Boolean).join(' · ')}</Text>
                          ) : null}
                        </Pressable>
                        <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={14} color={c.muted} />
                      </Row>
                      {isOpen ? (
                        <View style={{ marginLeft: 36, gap: 8, paddingBottom: 4 }}>
                          {note ? <Text style={{ color: c.text, fontSize: 14, lineHeight: 21 }}>{note}</Text> : null}
                          {t.meta?.prerequisites ? <Muted>Needs: {t.meta.prerequisites}</Muted> : null}
                          <Row gap={8} style={{ flexWrap: 'wrap' }}>
                            {t.url ? <Chip icon="open-outline" label="Open course" active onPress={() => openLink(t.url!)} /> : null}
                            {links.map((x) => <Chip key={x.url} icon={RESOURCE_ICON[x.kind]} label={x.label} active onPress={() => openLink(x.url)} />)}
                            {searchLinks(`${t.title} ${t.url ? '' : r.title} tutorial`).map((l) => (
                              <Chip key={l.label} icon={l.icon} label={l.label} onPress={() => openLink(l.url)} />
                            ))}
                            <Chip icon="sparkles" label="Ask Kai" onPress={() => askKai(t)} />
                          </Row>
                          <Row gap={8} style={{ flexWrap: 'wrap' }}>
                            <Chip label="Learning" active={st === 'learning'} onPress={() => setStatus(t, st === 'learning' ? 'none' : 'learning')} />
                            <Chip label="Done" active={st === 'done'} onPress={() => setStatus(t, st === 'done' ? 'none' : 'done')} />
                            <Chip label="Skip" active={st === 'skipped'} onPress={() => setStatus(t, st === 'skipped' ? 'none' : 'skipped')} />
                            <IconBtn name="trash-outline" color={c.danger} onPress={() => removeTopic(s, t)} label="Remove topic" />
                          </Row>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
                <Row gap={8}>
                  <Field
                    containerStyle={{ flex: 1 }}
                    value={adding[s.id] ?? ''}
                    onChangeText={(v) => setAdding({ ...adding, [s.id]: v })}
                    placeholder="Add a topic"
                    onSubmitEditing={() => addTopic(s)}
                    returnKeyType="done"
                  />
                  <IconBtn name="add-circle" size={30} color={c.accent} onPress={() => addTopic(s)} label="Add topic" />
                </Row>
              </>
            ) : null}
          </Card>
        );
      })}

      <Card>
        <H2>Add a section</H2>
        <Row gap={8}>
          <Field containerStyle={{ flex: 1 }} value={newSection} onChangeText={setNewSection} placeholder="e.g. Projects" onSubmitEditing={addSection} returnKeyType="done" />
          <IconBtn name="add-circle" size={30} color={c.accent} onPress={addSection} label="Add section" />
        </Row>
      </Card>
      {r.source === 'catalog' && r.catalog_id?.startsWith('ossu-') ? (
        <Muted>From OSSU (Open Source Society University), used under its open license. Courses link to their original providers.</Muted>
      ) : null}
      {r.source === 'catalog' && r.catalog_id?.startsWith('rmsh-') ? (
        <Muted>Roadmap structure from roadmap.sh, used with permission. Links go to the original authors.</Muted>
      ) : null}
      <Btn title="Remove this roadmap" variant="ghost" icon="trash-outline" onPress={archive} />
    </Screen>
  );
}
