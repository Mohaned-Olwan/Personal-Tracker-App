import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { ProgressRing } from '@/components/charts';
import { Btn, Card, Chip, Field, H2, Label, Muted, notify, Row, Screen } from '@/components/ui';
import { kaiBuildRoadmap, nextTopic, progressOf, type LearningRoadmap, type ProgressRow } from '@/lib/learning';
import { setDraft } from '@/lib/learningDraft';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { must, useLoader } from '@/lib/useLoader';

const LEVELS = ['Complete beginner', 'Know the basics', 'Intermediate'];
const TIMES = ['15 min a day', '30 min a day', '1 hour a day', '2+ hours a day'];
const SOURCE_TAG: Record<LearningRoadmap['source'], string> = { catalog: 'Catalog', custom: 'My own', kai: 'Built by Kai' };

export default function LearningHome() {
  const c = useTheme();
  const [roadmaps, setRoadmaps] = useState<LearningRoadmap[]>([]);
  const [prog, setProg] = useState<ProgressRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [goal, setGoal] = useState('');
  const [level, setLevel] = useState(LEVELS[0]);
  const [time, setTime] = useState(TIMES[1]);
  const [building, setBuilding] = useState(false);

  useLoader(async () => {
    const [r, p] = await Promise.all([
      supabase.from('learning_roadmaps').select('*').eq('is_active', true).order('updated_at', { ascending: false }),
      supabase.from('learning_progress').select('roadmap_id,topic_id,status,updated_at').limit(5000),
    ]);
    setRoadmaps(must(r));
    setProg(must(p));
    setLoaded(true);
  }, []);

  const build = async () => {
    if (goal.trim().length < 4) return notify('Tell Kai what you want to learn');
    setBuilding(true);
    try {
      const d = await kaiBuildRoadmap(goal.trim(), level, time);
      setDraft({ ...d, source: 'kai' });
      router.push('/learning/new' as never);
    } catch (e: any) {
      notify('Kai could not build it', e?.message ?? String(e));
    } finally {
      setBuilding(false);
    }
  };

  const kaiCard = (
    <Card>
      <Row gap={12}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="sparkles" size={18} color={c.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <H2>Build a roadmap with Kai</H2>
          <Muted>Say what you want to learn and why. Kai plans the steps, you edit before saving</Muted>
        </View>
      </Row>
      <Field value={goal} onChangeText={setGoal} placeholder="e.g. Learn SQL to build my own WFM reports" multiline style={{ minHeight: 64 }} />
      <Label>Where are you now?</Label>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {LEVELS.map((l) => <Chip key={l} label={l} active={level === l} onPress={() => setLevel(l)} />)}
      </Row>
      <Label>Time you can give it</Label>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {TIMES.map((t) => <Chip key={t} label={t} active={time === t} onPress={() => setTime(t)} />)}
      </Row>
      <Btn title={building ? 'Kai is planning…' : 'Build my roadmap'} icon="sparkles" onPress={build} loading={building} />
    </Card>
  );

  return (
    <Screen>
      {roadmaps.length ? (
        <View style={{ gap: 12 }}>
          <H2>My roadmaps</H2>
          {roadmaps.map((r) => {
            const p = progressOf(r, prog);
            const nx = nextTopic(r, prog);
            return (
              <Card key={r.id} onPress={() => router.push(`/learning/${r.id}` as never)}>
                <Row gap={12}>
                  <ProgressRing size={52} stroke={6} progress={p.pct} color={c.accent}>
                    <Text style={{ color: c.text, fontSize: 12, fontWeight: '500' }}>{Math.round(p.pct * 100)}%</Text>
                  </ProgressRing>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }} numberOfLines={2}>{r.title}</Text>
                    <Muted>
                      {p.done}/{p.total} done · {SOURCE_TAG[r.source]}
                    </Muted>
                    {nx ? (
                      <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
                        Next: <Text style={{ color: c.text }}>{nx.title}</Text>
                      </Text>
                    ) : p.total ? (
                      <Text style={{ color: c.accent, fontSize: 13, fontWeight: '500' }}>Finished</Text>
                    ) : (
                      <Text style={{ color: c.muted, fontSize: 13 }}>Add your first topic</Text>
                    )}
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={c.muted} />
                </Row>
              </Card>
            );
          })}
        </View>
      ) : loaded ? (
        <Card style={{ backgroundColor: tint(c.accent, 0.08), borderColor: tint(c.accent, 0.3) }}>
          <H2>What do you want to learn?</H2>
          <Muted>
            Follow a ready path from the catalog (free university-level courses and practical guides), write your own, or let Kai build one for
            your goal. Then tick topics off as you go and Kai keeps you moving.
          </Muted>
        </Card>
      ) : null}

      <Row gap={12}>
        <Btn title="Browse catalog" icon="library-outline" variant="secondary" onPress={() => router.push('/learning/browse' as never)} style={{ flex: 1 }} />
        <Btn title="Write my own" icon="create-outline" variant="secondary" onPress={() => { setDraft(null); router.push('/learning/new' as never); }} style={{ flex: 1 }} />
      </Row>
      {kaiCard}
    </Screen>
  );
}
