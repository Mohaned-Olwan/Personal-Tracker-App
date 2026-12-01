import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Card, Chip, Empty, Field, Muted, Row, Screen } from '@/components/ui';
import { fetchCatalog, type CatalogEntry } from '@/lib/learning';
import { tint, useTheme } from '@/lib/theme';
import { useLoader } from '@/lib/useLoader';

const ORDER = ['Technology', 'Data & AI', 'Business', 'Leadership', 'Communication', 'Money', 'Productivity', 'Science & Math', 'Humanities', 'Languages', 'Creative', 'Health', 'Mind', 'Career', 'Life skills', 'Trades'];
const SOURCE_COLOR: Record<CatalogEntry['source'], string> = { kai: '#FACC15', ossu: '#38BDF8', microsoft: '#34D399', community: '#F472B6', roadmapsh: '#A78BFA' };

export default function Browse() {
  const c = useTheme();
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
    const hit = (i: CatalogEntry) => !s || `${i.title} ${i.description} ${i.field ?? ''} ${i.source_name} ${i.keywords ?? ''}`.toLowerCase().includes(s);
    return (items ?? [])
      .filter((i) => (f === 'all' ? true : (i.field ?? 'Other') === f) && hit(i))
      .sort((a, b) => (ORDER.indexOf(a.field ?? '') + 99) % 99 - (ORDER.indexOf(b.field ?? '') + 99) % 99);
  }, [items, q, f]);

  // category chips with counts, in a fixed order
  const cats = useMemo(() => {
    const n = new Map<string, number>();
    for (const i of items ?? []) n.set(i.field ?? 'Other', (n.get(i.field ?? 'Other') ?? 0) + 1);
    const keys = [...n.keys()].sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99);
    return [{ key: 'all', label: `All · ${items?.length ?? 0}` }, ...keys.map((k) => ({ key: k, label: `${k} · ${n.get(k)}` }))];
  }, [items]);

  const openEntry = (e: CatalogEntry) => router.push(`/learning/catalog/${e.id}` as never);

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
      {items && !list.length ? <Empty text="Nothing matches. Try another word, or create your own roadmap" icon="search-outline" /> : null}
      {list.map((e) => {
        const col = SOURCE_COLOR[e.source];
        return (
          <Card key={e.id} onPress={() => openEntry(e)}>
            <Row gap={12} style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: tint(col, 0.16), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={e.source === 'kai' ? 'sparkles' : e.source === 'microsoft' ? 'library' : e.source === 'roadmapsh' ? 'map' : 'school'} size={17} color={col} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }}>{e.title}</Text>
                <Muted numberOfLines={2}>{e.description}</Muted>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  {e.field} · {e.topics} topics · {e.source_name}
                </Text>
              </View>
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
