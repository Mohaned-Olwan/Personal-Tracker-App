import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform } from 'react-native';
import { invokeAi } from './ai';

/**
 * Learning catalog: built nightly by .github/workflows/roadmaps.yml from OSSU, Kai's own templates
 * and roadmap.sh (link-outs only), published to the `roadmaps-data` branch. The app only reads it.
 */
const BASE = 'https://raw.githubusercontent.com/Mohaned-Olwan/Personal-Tracker-App/roadmaps-data';

export type Topic = { id: string; title: string; note?: string; url?: string; meta?: { duration?: string; effort?: string; prerequisites?: string; code?: string } };
export type Section = { id: string; title: string; note?: string; topics: Topic[] };
export type CatalogEntry = {
  id: string;
  title: string;
  description: string;
  field?: string;
  source: 'kai' | 'ossu' | 'roadmap.sh';
  source_name: string;
  license: string;
  url?: string;
  kind: 'path' | 'link';
  topics: number;
  sections?: number;
};
export type CatalogRoadmap = Omit<CatalogEntry, 'sections' | 'topics'> & { sections: Section[] };

export type LearningRoadmap = {
  id: string;
  source: 'catalog' | 'custom' | 'kai';
  catalog_id: string | null;
  title: string;
  description: string | null;
  sections: Section[] | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};
export type TopicStatus = 'learning' | 'done' | 'skipped';
export type ProgressRow = { roadmap_id: string; topic_id: string; status: TopicStatus; updated_at: string };

/* ---------- catalog fetch with an offline copy (stale-while-revalidate) ---------- */
async function cachedJson<T>(key: string, url: string, maxAgeMs: number): Promise<T> {
  let cached: { at: number; data: T } | null = null;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) cached = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.data;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as T;
    AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), data })).catch(() => {});
    return data;
  } catch (e) {
    if (cached) return cached.data; // offline: last copy
    throw e;
  }
}

export async function fetchCatalog(): Promise<CatalogEntry[]> {
  const d = await cachedJson<{ roadmaps: CatalogEntry[] }>('learn-catalog', `${BASE}/catalog.json`, 6 * 3600_000);
  return d.roadmaps;
}
export function fetchCatalogRoadmap(id: string): Promise<CatalogRoadmap> {
  return cachedJson<CatalogRoadmap>(`learn-r:${id}`, `${BASE}/r/${encodeURIComponent(id)}.json`, 24 * 3600_000);
}

/* ---------- helpers ---------- */
export const allTopics = (sections: Section[] | null | undefined) => (sections ?? []).flatMap((s) => s.topics);

export function progressOf(r: LearningRoadmap, prog: ProgressRow[]) {
  const ids = new Set(allTopics(r.sections).map((t) => t.id));
  const mine = prog.filter((p) => p.roadmap_id === r.id && ids.has(p.topic_id));
  const done = mine.filter((p) => p.status === 'done').length;
  const skipped = mine.filter((p) => p.status === 'skipped').length;
  const total = ids.size - skipped;
  return { done, total, learning: mine.filter((p) => p.status === 'learning').length, pct: total > 0 ? done / total : 0 };
}

/** Next topic to work on: first one in progress, else first untouched. */
export function nextTopic(r: LearningRoadmap, prog: ProgressRow[]): Topic | null {
  const st = new Map(prog.filter((p) => p.roadmap_id === r.id).map((p) => [p.topic_id, p.status]));
  const all = allTopics(r.sections);
  return all.find((t) => st.get(t.id) === 'learning') ?? all.find((t) => !st.has(t.id)) ?? null;
}

export const slugId = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || Math.random().toString(36).slice(2, 8);

/** Paste-friendly outline → sections. Lines starting with "#" are sections; other lines (bullets ok) are topics. */
export function parseOutline(text: string): Section[] {
  const out: Section[] = [];
  let cur: Section | null = null;
  const uniq = (list: { id: string }[], id: string) => {
    let x = id;
    while (list.some((i) => i.id === x)) x += '-2';
    return x;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^#+\s*(.+)$/);
    if (h) {
      cur = { id: uniq(out, slugId(h[1])), title: h[1].trim(), topics: [] };
      out.push(cur);
      continue;
    }
    const title = line.replace(/^([-*•]|\d+[.)])\s*/, '').trim();
    if (!title) continue;
    if (!cur) {
      cur = { id: 'main', title: 'Topics', topics: [] };
      out.push(cur);
    }
    cur.topics.push({ id: uniq(cur.topics, slugId(title)), title });
  }
  return out.filter((s) => s.topics.length);
}

export function openLink(url: string) {
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
  else WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url));
}
/** Search buttons instead of AI-written links (AI invents URLs; searches always work). */
export const searchLinks = (q: string) => [
  { label: 'YouTube', icon: 'logo-youtube' as const, url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` },
  { label: 'Google', icon: 'search' as const, url: `https://www.google.com/search?q=${encodeURIComponent(q)}` },
];

/* ---------- Kai builds a roadmap ---------- */
export type KaiDraft = { title: string; description: string; sections: Section[] };
export async function kaiBuildRoadmap(goal: string, level: string, time: string): Promise<KaiDraft> {
  const res = await invokeAi<{ roadmap: KaiDraft }>({ mode: 'roadmap', prompt: goal, level, time });
  const r = res?.roadmap;
  if (!r?.sections?.length) throw new Error("Kai couldn't build a roadmap from that. Try describing the goal in more detail");
  // normalise ids
  const secs = r.sections.map((s, i) => ({
    id: slugId(s.title) + '-' + i,
    title: String(s.title),
    note: s.note ? String(s.note) : undefined,
    topics: (s.topics ?? []).map((t, j) => ({ id: slugId(t.title) + '-' + i + '-' + j, title: String(t.title), note: t.note ? String(t.note) : undefined })),
  }));
  return { title: String(r.title || goal), description: String(r.description || ''), sections: secs.filter((s) => s.topics.length) };
}
