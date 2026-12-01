import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/typography';
import { toast } from '@/components/motion';
import { Btn, Card, Chip, Empty, H1, H2, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchCatalogRoadmap, openLink, RESOURCE_ICON, type CatalogRoadmap } from '@/lib/learning';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { useLoader } from '@/lib/useLoader';

/** Preview a catalog roadmap before starting it. Starting copies its sections, so later catalog changes never move your ticks. */
export default function CatalogPreview() {
  const c = useTheme();
  const { session } = useAuth();
  const { cid } = useLocalSearchParams<{ cid: string }>();
  const [r, setR] = useState<CatalogRoadmap | null>(null);
  const [mineId, setMineId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useLoader(async () => {
    try {
      const [road, mine] = await Promise.all([
        fetchCatalogRoadmap(cid),
        supabase.from('learning_roadmaps').select('id').eq('catalog_id', cid).eq('is_active', true).limit(1),
      ]);
      setR(road);
      setMineId(mine.data?.[0]?.id ?? null);
    } catch (e: any) {
      setErr(e?.message ?? 'Could not load');
    }
  }, [cid]);

  const start = async () => {
    if (!r) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('learning_roadmaps')
      .insert({ user_id: session!.user.id, source: 'catalog', catalog_id: r.id, title: r.title, description: r.description, sections: r.sections })
      .select('id')
      .single();
    setBusy(false);
    if (error) return notify('Failed', error.message);
    toast('Roadmap started', { icon: 'school' });
    router.replace(`/learning/${data.id}` as never);
  };

  if (err) return <Screen><Empty text={err} icon="cloud-offline-outline" /></Screen>;
  if (!r) return <Screen><ActivityIndicator color={c.accent} style={{ marginTop: 24 }} /></Screen>;
  const total = r.sections.reduce((a, s) => a + s.topics.length, 0);

  return (
    <Screen>
      <View style={{ gap: 8 }}>
        <H1>{r.title}</H1>
        <Muted>{r.description}</Muted>
        <Text style={{ color: c.muted, fontSize: 12 }}>
          {r.sections.map((x) => x.title).join(' → ').slice(0, 90)} · {total} topics · {r.source_name}
        </Text>
      </View>
      {mineId ? (
        <Btn title="Open my progress" icon="arrow-forward" onPress={() => router.replace(`/learning/${mineId}` as never)} />
      ) : (
        <Btn title="Start this roadmap" icon="play" onPress={start} loading={busy} />
      )}
      {r.resources?.length ? (
        <Card>
          <H2>Start here</H2>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {r.resources.map((x) => <Chip key={x.url} icon={RESOURCE_ICON[x.kind]} label={x.label} onPress={() => openLink(x.url)} />)}
          </Row>
        </Card>
      ) : null}
      {r.sections.map((s, i) => (
        <Card key={s.id}>
          <H2>
            {i + 1}. {s.title}
          </H2>
          {s.note ? <Muted>{s.note}</Muted> : null}
          {s.topics.map((t) => (
            <View key={t.id} style={{ gap: 2 }}>
              <Text style={{ color: c.text, fontSize: 14 }}>• {t.title}</Text>
              {t.note ? <Text style={{ color: c.muted, fontSize: 12, paddingLeft: 12 }}>{t.note}</Text> : null}
              {t.meta?.duration || t.meta?.effort ? (
                <Text style={{ color: c.muted, fontSize: 12, paddingLeft: 12 }}>{[t.meta?.duration, t.meta?.effort].filter(Boolean).join(' · ')}</Text>
              ) : null}
            </View>
          ))}
        </Card>
      ))}
      {r.url ? (
        <Muted>
          Source: {r.source_name} · License: {r.license}.{' '}
          <Text style={{ color: c.accent }} onPress={() => openLink(r.url!)}>
            View original
          </Text>
        </Muted>
      ) : null}
    </Screen>
  );
}
