/**
 * OFFLINE MODE
 *
 * Every database request from the app goes through `offlineFetch` (plugged into the Supabase client).
 *  - Reads: a copy of each answer is saved on the device. With no internet, the saved copy is used,
 *    so screens open with the last data you saw.
 *  - Writes (log a meal, tick a habit, …): if there's no internet they go into a queue on the device,
 *    and the app answers as if they were saved. Screens show them straight away (the queue is
 *    "overlaid" on the saved copies). The queue is sent, in order, as soon as you're back online,
 *    even days later.
 *  - New rows get their id on the phone, so a retried send can never create a duplicate.
 * Sign-in and Kai/AI calls are not queued: they need the internet.
 *
 * SPEED (online too):
 *  - Saves for everyday tables are answered instantly and sent in the background (same queue), so
 *    taps never wait on the network and animations don't stall.
 *  - Reads answer from the saved copy right away when there is one, and refresh it in the background;
 *    screens re-render once when fresh data arrives. Opening the app refreshes recent screens' data.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

const REST = '/rest/v1/';
const realFetch: typeof fetch = (...a) => fetch(...a);

/* ------------------------------------------------------------------ */
/* Status (online / pending changes) for the banner                    */
/* ------------------------------------------------------------------ */

type Status = { online: boolean; pending: number; syncing: boolean; lastSync: number | null };
let status: Status = { online: true, pending: 0, syncing: false, lastSync: null };
const listeners = new Set<() => void>();
function setStatus(p: Partial<Status>) {
  const next = { ...status, ...p };
  if (next.online === status.online && next.pending === status.pending && next.syncing === status.syncing && next.lastSync === status.lastSync) return;
  status = next;
  listeners.forEach((l) => l());
}
export function useNetStatus(): Status {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
    () => status,
  );
}
export const isOnline = () => status.online;
const onlineListeners = new Set<() => void>();
/** Run something whenever the connection comes back (e.g. re-ask Kai). */
export function onBackOnline(fn: () => void) {
  onlineListeners.add(fn);
  return () => onlineListeners.delete(fn);
}

/* ------------------------------------------------------------------ */
/* Saved copies of reads (size-capped, least-recently-used goes first) */
/* ------------------------------------------------------------------ */

type Entry = { body: string; range: string | null; at: number };
const IDX = 'oc:idx';
const MAX_BYTES = 3_000_000; // phones cap app storage at ~6 MB; stay well under
const MAX_ENTRY = 400_000;
let idx: Record<string, { k: string; t: number; n: number }> = {};
const mem = new Map<string, Entry>();
let ready: Promise<void> | null = null;

const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

function init(): Promise<void> {
  if (!ready)
    ready = (async () => {
      try {
        const [i, q] = await AsyncStorage.multiGet([IDX, QKEY]);
        idx = i[1] ? JSON.parse(i[1]) : {};
        queue = q[1] ? JSON.parse(q[1]) : [];
        queue = collapse(queue);
      } catch {
        idx = {};
        queue = [];
      }
      setStatus({ pending: queue.length });
      startWatchers();
    })();
  return ready;
}

/** Sign-out: send what's waiting (best effort), then forget every saved read so the next account starts clean. */
export async function clearSavedData() {
  await init();
  await Promise.race([flushQueue(), new Promise((r) => setTimeout(r, 4000))]);
  const keys = Object.values(idx).map((v) => v.k);
  idx = {};
  mem.clear();
  queue = [];
  warmed = false;
  await AsyncStorage.multiRemove([...keys, IDX, QKEY]).catch(() => {});
  setStatus({ pending: 0 });
}

async function readEntry(key: string): Promise<Entry | null> {
  if (mem.has(key)) return mem.get(key)!;
  const meta = idx[key];
  if (!meta) return null;
  try {
    const v = await AsyncStorage.getItem(meta.k);
    if (!v) return null;
    const e = JSON.parse(v) as Entry;
    mem.set(key, e);
    return e;
  } catch {
    return null;
  }
}

async function writeEntry(key: string, e: Entry) {
  if (e.body.length > MAX_ENTRY) return;
  mem.set(key, e);
  const k = `oc:e:${hash(key)}`;
  idx[key] = { k, t: Date.now(), n: e.body.length };
  // evict oldest until under the cap
  let total = Object.values(idx).reduce((a, x) => a + x.n, 0);
  const drop: string[] = [];
  if (total > MAX_BYTES) {
    for (const [kk, v] of Object.entries(idx).sort((a, b) => a[1].t - b[1].t)) {
      if (total <= MAX_BYTES * 0.8 || kk === key) continue;
      total -= v.n;
      drop.push(v.k);
      delete idx[kk];
      mem.delete(kk);
    }
  }
  try {
    await AsyncStorage.multiSet([
      [k, JSON.stringify(e)],
      [IDX, JSON.stringify(idx)],
    ]);
    if (drop.length) await AsyncStorage.multiRemove(drop);
  } catch {
    /* storage full: carry on without a copy */
  }
}

/* ------------------------------------------------------------------ */
/* Queue of changes made offline                                       */
/* ------------------------------------------------------------------ */

type Op = { id: string; method: string; url: string; headers: Record<string, string>; body: string | null; at: number; tries?: number };
let retryTimer: ReturnType<typeof setTimeout> | null = null;
/** Try a stuck change again later: 5s, 10s, 20s … up to 5 minutes. */
const retryLater = (tries: number) => {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    flushQueue();
  }, Math.min(300_000, 5000 * 2 ** Math.min(tries - 1, 6)));
};
const QKEY = 'oq';
let queue: Op[] = [];
const saveQueue = () => {
  setStatus({ pending: queue.length });
  return AsyncStorage.setItem(QKEY, JSON.stringify(queue)).catch(() => {});
};

// Tables whose primary key is a uuid called `id`: new rows get their id here.
const UUID_TABLES = new Set([
  'calories', 'water_logs', 'habit_logs', 'habit_stop_logs', 'prayers', 'sleep', 'training', 'finance', 'tasks', 'notes',
  'body_logs', 'medications', 'med_logs', 'debts', 'period_cycles', 'period_day_logs', 'coach_plans', 'habits', 'habits_to_stop',
  'wallets', 'money_inbox',
]);
/**
 * Saves to these tables return at once and sync in the background. Not included: profiles (the app needs
 * the server's answer) and anything that isn't simple user data.
 */
const BACKGROUND_WRITES = new Set([
  ...UUID_TABLES, 'training_splits', 'learning_progress', 'learning_roadmaps',
]);

/* ---------- "data changed" signal: screens re-render when a background refresh brings new data ---------- */
const changeListeners = new Set<(table: string) => void>();
export function onDataChanged(fn: (table: string) => void) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}
const emitChange = (table: string) => changeListeners.forEach((f) => f(table));
/** Bumped on every local save, per table: a server read that started before the save is out of date. */
const writeGen = new Map<string, number>();
const genOf = (t: string) => writeGen.get(t) ?? 0;

/* ---------- a save that failed for good (e.g. rejected by the server): tell the user once ---------- */
let onDropped: ((what: string) => void) | null = null;
export function setSyncErrorHandler(fn: (what: string) => void) {
  onDropped = fn;
}
export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

let tokenProvider: (() => Promise<string | null>) | null = null;
/** supabase.ts tells us how to get a fresh sign-in token when sending old changes. */
export function setTokenProvider(fn: () => Promise<string | null>) {
  tokenProvider = fn;
}

let flushing: Promise<void> | null = null;
/** Send queued changes in order. Stops at the first network problem and tries again later. */
/**
 * Same change queued again (e.g. "delete trash older than <now>" with a newer time): keep only the newest.
 * The key is the URL with timestamps removed, so deletes of different rows are never merged.
 */
const opKey = (o: Op) => `${o.method} ${o.url.replace(/\d{4}-\d{2}-\d{2}T[\d:.%A-Z]+/gi, 'T')}`;
function collapse(ops: Op[]): Op[] {
  const out: Op[] = [];
  for (const o of ops) {
    if (o.method === 'DELETE') {
      const i = out.findIndex((x) => x.method === 'DELETE' && opKey(x) === opKey(o));
      if (i >= 0) out.splice(i, 1);
    }
    out.push(o);
  }
  return out;
}

export function flushQueue(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    await init();
    if (!queue.length) return;
    setStatus({ syncing: true });
    try {
      const token = tokenProvider ? await tokenProvider().catch(() => null) : null;
      while (queue.length) {
        const op = queue[0];
        // header names may be stored lower-case (native Headers): replace, never send two Authorization headers
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(op.headers)) if (k.toLowerCase() !== 'authorization' && k.toLowerCase() !== 'content-length') headers[k] = v;
        const stale = Object.entries(op.headers).find(([k]) => k.toLowerCase() === 'authorization')?.[1];
        if (token || stale) headers.Authorization = token ? `Bearer ${token}` : stale!;
        let res: Response;
        try {
          const t = withTimeout(20_000);
          try {
            res = await realFetch(op.url, { method: op.method, headers, body: op.body ?? undefined, signal: t.signal });
          } finally {
            t.done();
          }
        } catch {
          setStatus({ online: false });
          return; // still offline: keep everything queued
        }
        setStatus({ online: true });
        if (res.status === 401) return void retryLater(2); // signed out / token not refreshed yet: try later
        if (res.status >= 500) return void retryLater((op.tries = (op.tries ?? 0) + 1)); // server trouble: try later
        // 2xx done; 409 = it already arrived earlier (same id); other 4xx can never succeed, so drop it
        if (!res.ok && res.status !== 409) {
          // Only give up when the database itself says the change is invalid (PostgREST error with a code).
          // Anything else (proxy/network oddities, 4xx without a database answer) keeps the change on the phone
          // and tries again later, so nothing you did is lost or undone.
          const text = await res.text().catch(() => '');
          let dbError = false;
          try {
            dbError = !!JSON.parse(text)?.code;
          } catch {
            /* not a database answer */
          }
          AsyncStorage.setItem('oq:lasterr', JSON.stringify({ at: Date.now(), status: res.status, url: op.url, method: op.method, text: text.slice(0, 300) })).catch(() => {});
          console.warn('sync failed', op.method, op.url, res.status, text.slice(0, 200));
          op.tries = (op.tries ?? 0) + 1;
          if (!dbError && op.tries < 20) {
            await saveQueue();
            retryLater(op.tries);
            return;
          }
          onDropped?.(`${res.status} ${text.slice(0, 120)}`);
          setTimeout(() => emitChange(tableOf(op.url)), 0);
        } else await foldIntoSaved(op);
        queue.shift();
        await saveQueue();
      }
      setStatus({ lastSync: Date.now() });
    } finally {
      setStatus({ syncing: false });
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/* ------------------------------------------------------------------ */
/* Applying queued changes on top of saved reads                       */
/* ------------------------------------------------------------------ */

const tableOf = (url: string) => url.split(REST)[1]?.split('?')[0] ?? '';
const paramsOf = (url: string) => new URL(url).searchParams;
const META = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and']);

function cmp(a: unknown, b: string): number {
  const na = Number(a), nb = Number(b);
  if (a !== null && a !== '' && b !== '' && !Number.isNaN(na) && !Number.isNaN(nb) && typeof a !== 'boolean') return na - nb;
  return String(a).localeCompare(b);
}
/** Does a row pass the simple filters in a request URL? Unknown filters let it through. */
function matches(row: Record<string, unknown>, params: URLSearchParams): boolean {
  for (const [col, expr] of params) {
    if (META.has(col)) continue;
    const neg = expr.startsWith('not.');
    const e = neg ? expr.slice(4) : expr;
    const dot = e.indexOf('.');
    const op = e.slice(0, dot);
    const val = decodeURIComponent(e.slice(dot + 1));
    const v = row[col];
    let ok = true;
    switch (op) {
      case 'eq': ok = cmp(v, val) === 0 || String(v) === val; break;
      case 'neq': ok = String(v) !== val; break;
      case 'gt': ok = v != null && cmp(v, val) > 0; break;
      case 'gte': ok = v != null && cmp(v, val) >= 0; break;
      case 'lt': ok = v != null && cmp(v, val) < 0; break;
      case 'lte': ok = v != null && cmp(v, val) <= 0; break;
      case 'is': ok = val === 'null' ? v == null : String(v) === val; break;
      case 'in': ok = val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/"/g, '')).includes(String(v)); break;
      default: ok = true;
    }
    if (neg) ok = !ok;
    if (!ok) return false;
  }
  return true;
}
const asRows = (body: string | null): Record<string, unknown>[] => {
  if (!body) return [];
  try {
    const j = JSON.parse(body);
    return Array.isArray(j) ? j : [j];
  } catch {
    return [];
  }
};
const sameKey = (a: Record<string, unknown>, b: Record<string, unknown>, cols: string[]) => cols.every((c) => String(a[c]) === String(b[c]));

/** Apply queued writes for this table to a list of rows from a read. */
function overlay(table: string, readParams: URLSearchParams, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  let out = rows.slice();
  for (const op of queue) {
    if (tableOf(op.url) !== table) continue;
    const p = paramsOf(op.url);
    if (op.method === 'POST') {
      const conflict = p.get('on_conflict')?.split(',') ?? (out[0] && 'id' in out[0] ? ['id'] : []);
      for (const r0 of asRows(op.body)) {
        // the database fills created_at itself; until then show when you logged it
        const r = { created_at: new Date(op.at).toISOString(), ...r0 };
        const i = conflict.length ? out.findIndex((x) => sameKey(x, r, conflict)) : -1;
        if (i >= 0) out[i] = { ...out[i], ...r0 };
        else if (matches(r, readParams)) out.push(r);
      }
    } else if (op.method === 'PATCH') {
      const patch = asRows(op.body)[0] ?? {};
      out = out.map((x) => (matches(x, p) ? { ...x, ...patch } : x)).filter((x) => matches(x, readParams));
    } else if (op.method === 'DELETE') {
      out = out.filter((x) => !matches(x, p));
    }
  }
  return out;
}

/** Apply one finished change to every saved copy of its table, so the copies stay correct without a refetch. */
async function foldIntoSaved(op: Op) {
  const table = tableOf(op.url);
  for (const key of Object.keys(idx)) {
    const url = key.slice(key.indexOf(' ') + 1);
    if (tableOf(url) !== table) continue;
    const e = await readEntry(key);
    if (!e) continue;
    const saved = queue;
    queue = [op]; // reuse the overlay logic for just this change
    const rows = overlay(table, paramsOf(url), asRows(e.body));
    queue = saved;
    const isObject = key.startsWith('application/vnd.pgrst.object');
    await writeEntry(key, { ...e, body: JSON.stringify(isObject ? rows[0] ?? null : rows) });
  }
}

/** Every saved row of a table we know about (for answering an offline update with the full row). */
async function knownRows(table: string): Promise<Record<string, unknown>[]> {
  const seen = new Map<string, Record<string, unknown>>();
  for (const key of Object.keys(idx)) {
    if (tableOf(key.slice(key.indexOf(' ') + 1)) !== table) continue;
    const e = await readEntry(key);
    for (const r of asRows(e?.body ?? null)) seen.set(String(r.id ?? r.user_id ?? JSON.stringify(r)), r);
  }
  return [...seen.values()];
}

/* ------------------------------------------------------------------ */
/* The fetch the Supabase client uses                                  */
/* ------------------------------------------------------------------ */

const hdrs = (h?: HeadersInit): Record<string, string> => {
  const o: Record<string, string> = {};
  if (!h) return o;
  if (h instanceof Headers) h.forEach((v, k) => (o[k] = v));
  else if (Array.isArray(h)) h.forEach(([k, v]) => (o[k] = v));
  else Object.assign(o, h);
  return o;
};
const getH = (h: Record<string, string>, name: string) => Object.entries(h).find(([k]) => k.toLowerCase() === name)?.[1] ?? '';

function withTimeout(ms: number, outer?: AbortSignal | null) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  outer?.addEventListener?.('abort', () => ctl.abort());
  return { signal: ctl.signal, done: () => clearTimeout(t) };
}

function respond(rowsOrNull: unknown, opts: { object: boolean; status?: number }) {
  const rows = Array.isArray(rowsOrNull) ? rowsOrNull : rowsOrNull == null ? [] : [rowsOrNull];
  const body = opts.object ? JSON.stringify(rows[0] ?? null) : JSON.stringify(rows);
  return new Response(body, {
    status: opts.status ?? 200,
    headers: { 'Content-Type': 'application/json', 'Content-Range': `0-${Math.max(0, rows.length - 1)}/*` },
  });
}

export const offlineFetch: typeof fetch = async (input, init0) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
  if (!url.includes(REST)) {
    // sign-in, Kai/AI: straight through, but notice when the internet is gone
    try {
      const r = await realFetch(input, init0);
      setStatus({ online: true });
      return r;
    } catch (e) {
      setStatus({ online: false });
      throw e;
    }
  }
  await init();
  const method = (init0?.method ?? 'GET').toUpperCase();
  const headers = hdrs(init0?.headers);
  const accept = getH(headers, 'accept');
  const object = accept.includes('vnd.pgrst.object');
  const table = tableOf(url);
  const params = paramsOf(url);

  /* ---------- reads ---------- */
  if (method === 'GET' || method === 'HEAD') {
    const key = `${accept} ${url}`;
    // Saved copy first (instant), then refresh it in the background if it's more than a few seconds old.
    if (method === 'GET' && !/count=/i.test(hdrs(init0?.headers ?? {}).Prefer ?? hdrs(init0?.headers ?? {}).prefer ?? '')) {
      const saved = await readEntry(key);
      if (saved) {
        if (status.online && Date.now() - saved.at > FRESH_MS) revalidate(key, url, init0, accept);
        const rows = overlay(table, params, asRows(saved.body));
        return respond(object ? rows[0] ?? null : rows, { object });
      }
    }
    if (status.online) {
      // never wait for waiting changes: read now, then lay the waiting changes over the answer
      if (queue.length) flushQueue();
      const gen = genOf(table);
      const t = withTimeout(12_000, init0?.signal);
      try {
        const res = await realFetch(input, { ...init0, signal: t.signal });
        t.done();
        setStatus({ online: true });
        if (method === 'GET' && res.ok) {
          const text = await res.text();
          if (genOf(table) !== gen) {
            // saved meanwhile: answer from the saved copy + pending changes instead of this older server answer
            const saved = await readEntry(key);
            const rows = overlay(table, params, asRows(saved?.body ?? text));
            return respond(object ? rows[0] ?? null : rows, { object });
          }
          writeEntry(key, { body: text, range: res.headers.get('content-range'), at: Date.now() });
          if (!queue.length) return new Response(text, { status: res.status, headers: res.headers });
          const rows = overlay(table, params, asRows(text));
          return respond(object ? rows[0] ?? null : rows, { object, status: res.status });
        }
        return res;
      } catch (e) {
        t.done();
        if ((init0?.signal as AbortSignal | undefined)?.aborted) throw e;
        setStatus({ online: false });
      }
    }
    // offline: saved copy + queued changes
    const saved = await readEntry(key);
    const rows = overlay(table, params, asRows(saved?.body ?? null));
    if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'Content-Range': `*/${rows.length}` } });
    return respond(object ? rows[0] ?? null : rows, { object });
  }

  /* ---------- writes ---------- */
  let body = typeof init0?.body === 'string' ? init0.body : null;
  // give brand-new rows their id now, so a retried send can't make a duplicate
  if (method === 'POST' && body && UUID_TABLES.has(table) && !params.get('on_conflict')) {
    try {
      const j = JSON.parse(body);
      const add = (r: Record<string, unknown>) => (r.id ? r : { id: uuid(), ...r });
      body = JSON.stringify(Array.isArray(j) ? j.map(add) : add(j));
    } catch {
      /* not JSON: send as is */
    }
  }
  const initOut = { ...init0, body: body ?? init0?.body };

  if (status.online && !queue.length && !BACKGROUND_WRITES.has(table)) {
    const t = withTimeout(15_000, init0?.signal);
    try {
      const res = await realFetch(input, { ...initOut, signal: t.signal });
      t.done();
      setStatus({ online: true });
      return res;
    } catch {
      t.done();
      setStatus({ online: false });
    }
  }

  // queue it and answer as if it was saved (online: sent right after, in the background)
  const op: Op = { id: uuid(), method, url, headers, body, at: Date.now() };
  writeGen.set(table, genOf(table) + 1);
  queue = collapse([...queue, op]);
  await saveQueue();
  setStatus({ pending: queue.length });
  // other open screens re-read (a screen ignores changes it makes while it is loading, so this can't loop)
  emitChange(table);
  if (status.online) setTimeout(() => flushQueue(), 0);

  const wantsRows = getH(headers, 'prefer').includes('return=representation');
  if (!wantsRows) return new Response(null, { status: method === 'POST' ? 201 : 204 });
  let rows: Record<string, unknown>[];
  if (method === 'POST') rows = asRows(body);
  else if (method === 'PATCH') {
    const patch = asRows(body)[0] ?? {};
    const hit = (await knownRows(table)).filter((r) => matches(r, params));
    rows = (hit.length ? hit : [{}]).map((r) => ({ ...r, ...patch }));
  } else rows = (await knownRows(table)).filter((r) => matches(r, params));
  return respond(object ? rows[0] ?? null : rows, { object, status: method === 'POST' ? 201 : 200 });
};

/* ------------------------------------------------------------------ */
/* Background refresh of saved copies                                  */
/* ------------------------------------------------------------------ */

const FRESH_MS = 20_000;
const inflight = new Set<string>();
async function authHeaders(accept: string): Promise<Record<string, string>> {
  const token = tokenProvider ? await tokenProvider().catch(() => null) : null;
  return { apikey: probeKey, Accept: accept || 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}
/** Fetch a saved read again; if the answer changed, save it and tell screens to re-render. */
async function revalidate(key: string, url: string, init0: RequestInit | undefined, accept: string) {
  if (inflight.has(key)) return;
  inflight.add(key);
  try {
    if (queue.length) flushQueue();
    const table = tableOf(url);
    const gen = genOf(table);
    const headers = init0?.headers ? hdrs(init0.headers) : await authHeaders(accept);
    const t = withTimeout(15_000);
    const res = await realFetch(url, { method: 'GET', headers, signal: t.signal });
    t.done();
    if (!res.ok) return;
    const text = await res.text();
    // a save happened while this read was on its way, or is still waiting: this answer is already old
    if (genOf(table) !== gen || queue.some((o) => tableOf(o.url) === table)) return;
    const old = await readEntry(key);
    await writeEntry(key, { body: text, range: res.headers.get('content-range'), at: Date.now() });
    if (old?.body !== text) emitChange(tableOf(url));
  } catch {
    /* offline or slow: keep the saved copy */
  } finally {
    inflight.delete(key);
  }
}

/** On app open (online): refresh the data of screens used in the last few days, so tabs open instantly. */
let warmed = false;
async function warmUp() {
  if (warmed || !status.online || !tokenProvider) return;
  warmed = true;
  const recent = Object.entries(idx)
    .filter(([, v]) => Date.now() - v.t < 3 * 86400_000)
    .sort((a, b) => b[1].t - a[1].t)
    .slice(0, 40);
  for (const [key] of recent) {
    const sp = key.indexOf(' ');
    await revalidate(key, key.slice(sp + 1), undefined, key.slice(0, sp));
  }
}

/* ------------------------------------------------------------------ */
/* Noticing when the internet comes back                               */
/* ------------------------------------------------------------------ */

let probeUrl = '';
let probeKey = '';
export function setProbe(url: string, key: string) {
  probeUrl = url;
  probeKey = key;
}
async function probe() {
  if (!probeUrl) return;
  try {
    const t = withTimeout(6000);
    await realFetch(`${probeUrl}/rest/v1/`, { method: 'HEAD', headers: { apikey: probeKey }, signal: t.signal });
    t.done();
    const was = status.online;
    setStatus({ online: true });
    await flushQueue();
    if (!was) onlineListeners.forEach((f) => f());
    warmUp();
  } catch {
    setStatus({ online: false });
  }
}

let watching = false;
function startWatchers() {
  if (watching) return;
  watching = true;
  // check every 15 s while offline (or while changes are waiting), right away when the app comes back
  setInterval(() => {
    if (!status.online || queue.length) probe();
  }, 15_000);
  AppState.addEventListener('change', (s) => s === 'active' && probe());
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('online', () => probe());
    window.addEventListener('offline', () => setStatus({ online: false }));
    if (typeof navigator !== 'undefined' && navigator.onLine === false) setStatus({ online: false });
  }
  probe();
}
