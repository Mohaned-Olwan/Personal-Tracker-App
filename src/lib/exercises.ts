import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

/**
 * Exercise library, built nightly by scripts/exercises/build.mjs (same job as the learning catalog).
 * Data: hasaneyldrm/exercises-dataset (MIT) + yuhonas/free-exercise-db (public domain, incl. photos).
 * The exercises-dataset GIFs are © Gym visual and are NOT copied: we only link out to them.
 */
const BASE = 'https://raw.githubusercontent.com/Mohaned-Olwan/Personal-Tracker-App/roadmaps-data/ex';

/** [id, name, target, bodyPart, equipment, hasPhotos] */
export type ExRow = [string, string, string, string, string, 0 | 1];
export type Exercise = {
  id: string;
  name: string;
  target: string;
  bodyPart: string;
  equipment: string;
  secondary: string[];
  steps: string[];
  photos?: string[];
  animation?: string;
  credit: string;
};

async function cached<T>(key: string, url: string, maxAgeMs: number): Promise<T> {
  let hit: { at: number; data: T } | null = null;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) hit = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.data;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as T;
    AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), data })).catch(() => {});
    return data;
  } catch (e) {
    if (hit) return hit.data;
    throw e;
  }
}

let indexMem: ExRow[] | null = null;
let indexReq: Promise<ExRow[]> | null = null;
export function loadExerciseIndex(): Promise<ExRow[]> {
  if (indexMem) return Promise.resolve(indexMem);
  indexReq ??= cached<{ exercises: ExRow[] }>('ex-index', `${BASE}/index.json`, 7 * 86400_000)
    .then((d) => (indexMem = d.exercises))
    .finally(() => {
      indexReq = null;
    });
  return indexReq;
}
export const fetchExercise = (id: string) => cached<Exercise>(`ex:${id}`, `${BASE}/d/${encodeURIComponent(id)}.json`, 30 * 86400_000);

export function useExerciseIndex() {
  const [rows, setRows] = useState<ExRow[] | null>(indexMem);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (indexMem) return;
    loadExerciseIndex().then(setRows).catch((e) => setError(e?.message ?? 'Could not load exercises'));
  }, []);
  return { rows, error };
}

export const BODY_PARTS = ['chest', 'back', 'shoulders', 'upper arms', 'lower arms', 'upper legs', 'lower legs', 'waist', 'cardio', 'neck'];
export const EQUIPMENT = ['body weight', 'dumbbell', 'barbell', 'cable', 'leverage machine', 'smith machine', 'kettlebell', 'band', 'ez barbell'];
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** First photo for list thumbnails (derived from the id, so the index stays small). */
export const thumbFor = async (id: string) => (await fetchExercise(id)).photos?.[0];

export function searchExercises(rows: ExRow[], q: string, part?: string | null, equip?: string | null, limit = 80) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const res: ExRow[] = [];
  for (const r of rows) {
    if (part && r[3] !== part) continue;
    if (equip && r[4] !== equip) continue;
    const hay = `${r[1]} ${r[2]} ${r[4]}`.toLowerCase();
    if (words.every((w) => hay.includes(w))) {
      res.push(r);
      if (res.length >= limit && !words.length) break;
    }
  }
  // names starting with the query first, then shorter names
  if (words.length) res.sort((a, b) => Number(!a[1].toLowerCase().startsWith(words[0])) - Number(!b[1].toLowerCase().startsWith(words[0])) || a[1].length - b[1].length);
  return res.slice(0, limit);
}
