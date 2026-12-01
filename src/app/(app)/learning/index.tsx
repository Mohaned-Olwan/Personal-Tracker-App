import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import { ProgressRing } from '@/components/charts';
import { Btn, Card, H2, Muted, Row, Screen } from '@/components/ui';
import { nextTopic, progressOf, type LearningRoadmap, type ProgressRow } from '@/lib/learning';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { must, useLoader } from '@/lib/useLoader';

const SOURCE_TAG: Record<LearningRoadmap['source'], string> = { catalog: 'Catalog', custom: 'My own', kai: 'Built by Kai' };

export default function LearningHome() {
  const c = useTheme();
  const [roadmaps, setRoadmaps] = useState<LearningRoadmap[]>([]);
  const [prog, setProg] = useState<ProgressRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  useLoader(async () => {
    const [r, p] = await Promise.all([
      supabase.from('learning_roadmaps').select('*').eq('is_active', true).order('updated_at', { ascending: false }),
      supabase.from('learning_progress').select('roadmap_id,topic_id,status,updated_at').limit(5000),
    ]);
    setRoadmaps(must(r));
    setProg(must(p));
    setLoaded(true);
  }, []);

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
            Pick a path from the catalog (free university courses, Microsoft courses and practical guides for work, money, health and more), or
            write your own. Then tick topics off as you go and Kai keeps you moving.
          </Muted>
        </Card>
      ) : null}

      <Row gap={12}>
        <Btn title="Browse catalog" icon="library-outline" onPress={() => router.push('/learning/browse' as never)} style={{ flex: 1 }} />
        <Btn title="Write my own" icon="create-outline" variant="secondary" onPress={() => router.push('/learning/new' as never)} style={{ flex: 1 }} />
      </Row>
    </Screen>
  );
}
