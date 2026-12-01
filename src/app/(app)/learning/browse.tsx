import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { chooseAsync } from '@/components/ChoiceHost';
import { toast } from '@/components/motion';
import { Card, Chip, Empty, Field, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchCatalog, openLink, type CatalogEntry } from '@/lib/learning';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { useLoader } from '@/lib/useLoader';

type Filter = 'all' | 'kai' | 'ossu' | 'roadmap.sh';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'kai', label: 'Kai guides' },
  { value: 'ossu', label: 'University (OSSU)' },
  { value: 'roadmap.sh', label: 'Tech (roadmap.sh)' },
];
const SOURCE_COLOR: Record<CatalogEntry['source'], string> = { kai: '#FACC15', ossu: '#38BDF8', 'roadmap.sh': '#A78BFA' };

export default function Browse() {
  const c = useTheme();
  const { session } = useAuth();
  const [items, setItems] = useState<CatalogEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');

  useLoader(async () => {
    try {
      setItems(await fetchCatalog());
      setErr(null);
    } catch (e: any) {
      setErr(e?.message ?? 'Could not load the catalog');
    }
  }, []);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (items ?? []).filter((i) => (f === 'all' || i.source === f) && (!s || `${i.title} ${i.description} ${i.field ?? ''}`.toLowerCase().includes(s)));
  }, [items, q, f]);

  const openEntry = async (e: CatalogEntry) => {
    if (e.kind === 'path') return router.push(`/learning/catalog/${e.id}` as never);
    const pick = await chooseAsync<'open' | 'track'>(e.title, 'This roadmap lives on roadmap.sh. You can open it there, and track it here with your own checklist.', [
      { value: 'open', label: 'Open on roadmap.sh', primary: true },
      { value: 'track', label: 'Track it here too', sub: 'Adds it to My roadmaps with an empty checklist you fill in' },
    ]);
    if (pick === 'open') openLink(e.url!);
    if (pick === 'track') {
      const { data, error } = await supabase
        .from('learning_roadmaps')
        .insert({
          user_id: session!.user.id, source: 'catalog', catalog_id: e.id, title: e.title, description: `Following ${e.url}`,
          sections: [{ id: 'main', title: 'My checklist', topics: [] }],
        })
        .select('id')
        .single();
      if (error) return notify('Failed', error.message);
      toast('Added to My roadmaps', { icon: 'school' });
      router.replace(`/learning/${data.id}` as never);
    }
  };

  return (
    <Screen>
      <Field value={q} onChangeText={setQ} placeholder="Search: math, SQL, business, frontend…" />
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {FILTERS.map((x) => <Chip key={x.value} label={x.label} active={f === x.value} onPress={() => setF(x.value)} />)}
      </Row>
      {!items && !err ? <ActivityIndicator color={c.accent} style={{ marginTop: 24 }} /> : null}
      {err ? <Empty text={`${err}. Check your connection and try again`} icon="cloud-offline-outline" /> : null}
      {items && !list.length ? <Empty text="Nothing matches. Try another word, or build your own with Kai" icon="search-outline" /> : null}
      {list.map((e) => {
        const col = SOURCE_COLOR[e.source];
        return (
          <Card key={e.id} onPress={() => openEntry(e)}>
            <Row gap={12} style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: tint(col, 0.16), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={e.kind === 'link' ? 'open-outline' : e.source === 'kai' ? 'sparkles' : 'school'} size={17} color={col} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }}>{e.title}</Text>
                <Muted numberOfLines={2}>{e.description}</Muted>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  {e.kind === 'path' ? `${e.topics} topics · ` : 'Opens on roadmap.sh · '}
                  {e.source_name}
                </Text>
              </View>
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
