import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { chooseAsync } from '@/components/ChoiceHost';
import { toast } from '@/components/motion';
import { Card, Chip, Empty, Field, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchCatalog, openLink, type CatalogEntry } from '@/lib/learning';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { useLoader } from '@/lib/useLoader';

const ORDER = ['Technology', 'Data & AI', 'Business', 'Money', 'Leadership', 'Communication', 'Productivity', 'Languages', 'Health', 'Mind', 'Science & Math', 'Humanities'];
const SOURCE_COLOR: Record<CatalogEntry['source'], string> = { kai: '#FACC15', ossu: '#38BDF8', microsoft: '#34D399', community: '#F472B6', 'roadmap.sh': '#A78BFA' };
const RS = 'roadmap.sh';

export default function Browse() {
  const c = useTheme();
  const { session } = useAuth();
  const [items, setItems] = useState<CatalogEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<string>('all');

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
    const hit = (i: CatalogEntry) => !s || `${i.title} ${i.description} ${i.field ?? ''} ${i.source_name}`.toLowerCase().includes(s);
    const rank = (i: CatalogEntry) => (i.kind === 'link' ? 1 : 0); // full paths first, roadmap.sh links last
    return (items ?? [])
      .filter((i) => (f === 'all' ? true : (i.field ?? 'Other') === f) && hit(i))
      .sort((a, b) => rank(a) - rank(b) || ORDER.indexOf(a.field ?? '') - ORDER.indexOf(b.field ?? ''));
  }, [items, q, f]);

  // category chips with counts, in a fixed order; roadmap.sh last
  const cats = useMemo(() => {
    const n = new Map<string, number>();
    for (const i of items ?? []) n.set(i.field ?? 'Other', (n.get(i.field ?? 'Other') ?? 0) + 1);
    const keys = [...n.keys()].sort((a, b) => (a === RS ? 1 : b === RS ? -1 : (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99));
    return [{ key: 'all', label: `All · ${items?.filter((i) => i.kind === 'path').length ?? 0}` }, ...keys.map((k) => ({ key: k, label: `${k === RS ? 'roadmap.sh links' : k} · ${n.get(k)}` }))];
  }, [items]);

  const openEntry = async (e: CatalogEntry) => {
    if (e.kind === 'path') return router.push(`/learning/catalog/${e.id}` as never);
    const pick = await chooseAsync<'open' | 'track'>(
      e.title,
      "roadmap.sh's license doesn't allow any app to copy its topics, so this one can only open on their site. For topics inside Kai, try the Technology and Data & AI categories (free, open courses). You can still track it here with your own checklist.",
      [
      { value: 'open', label: 'Open on roadmap.sh', primary: true },
        { value: 'track', label: 'Track it here too', sub: 'Adds it to My roadmaps with an empty checklist you fill in' },
      ],
    );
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -16 }}>
        <View style={{ width: 8 }} />
        {cats.map((x) => <Chip key={x.key} label={x.label} active={f === x.key} onPress={() => setF(x.key)} />)}
        <View style={{ width: 8 }} />
      </ScrollView>
      {!items && !err ? <ActivityIndicator color={c.accent} style={{ marginTop: 24 }} /> : null}
      {err ? <Empty text={`${err}. Check your connection and try again`} icon="cloud-offline-outline" /> : null}
      {items && !list.length ? <Empty text="Nothing matches. Try another word, or build your own with Kai" icon="search-outline" /> : null}
      {list.map((e) => {
        const col = SOURCE_COLOR[e.source];
        return (
          <Card key={e.id} onPress={() => openEntry(e)}>
            <Row gap={12} style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: tint(col, 0.16), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={e.kind === 'link' ? 'open-outline' : e.source === 'kai' ? 'sparkles' : e.source === 'microsoft' ? 'library' : 'school'} size={17} color={col} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }}>{e.title}</Text>
                <Muted numberOfLines={2}>{e.description}</Muted>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  {e.kind === 'path' ? `${e.field} · ${e.topics} topics · ${e.source_name}` : 'Opens on roadmap.sh (link only)'}
                </Text>
              </View>
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
