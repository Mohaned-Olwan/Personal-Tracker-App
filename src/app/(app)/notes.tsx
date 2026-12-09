import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Reanimated, { FadeIn as RFadeIn, FadeOut as RFadeOut, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChipRow } from '@/components/ChipRow';
import { DUR, ModalBackdrop, R_EASE, tap, toast, useEnter, usePressScale, useReduceMotion } from '@/components/motion';
import { DateField, fmt12, TimeField } from '@/components/pickers';
import { Text, TextInput } from '@/components/typography';
import { Btn, Check, Chip, confirmAsync, Empty, IconBtn, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { addDays, prettyDate, prettyDateTime, toYMD } from '@/lib/date';
import { useKeyboardHeight } from '@/lib/keyboard';
import { NOTE_COLORS, noteBg } from '@/lib/noteColors';
import { uuid } from '@/lib/offline';
import { rescheduleSoon } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { solid, useTheme } from '@/lib/theme';
import type { ChecklistItem, Note } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Filter = { kind: 'notes' } | { kind: 'reminders' } | { kind: 'archive' } | { kind: 'trash' } | { kind: 'label'; label: string };
type IconName = React.ComponentProps<typeof Ionicons>['name'];
const TRASH_DAYS = 7;
const sid = () => Math.random().toString(36).slice(2, 10);
const web = Platform.OS === 'web';
/** Mouse/trackpad on the web: cards show Keep's hover toolbar. Touch screens use long-press instead. */
const canHover = web && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
/** Cards glide to their new place when notes are pinned, archived or re-ordered (native; web keeps it simple). */
const layout = web ? undefined : LinearTransition.duration(DUR.base).easing(R_EASE);
const noOutline = web ? ({ outlineStyle: 'none' } as object) : null;

let purged = false;

export default function Notes() {
  const c = useTheme();
  const { session, profile } = useAuth();
  const { width } = useWindowDimensions();
  const [notes, setNotes] = useState<Note[]>([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>({ kind: 'notes' });
  const [grid, setGrid] = useState(true);
  const [open, setOpen] = useState<Partial<Note> | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkPanel, setBulkPanel] = useState<null | 'color' | 'labels'>(null);
  const [editLabels, setEditLabels] = useState(false);

  const { refreshing, reload, loading } = useLoader(async () => {
    // Notes that sat in the trash longer than 7 days are deleted for good (once per app start, in the background).
    if (!purged) {
      purged = true;
      supabase.from('notes').delete().lt('deleted_at', new Date(Date.now() - TRASH_DAYS * 86_400_000).toISOString()).then(() => {});
    }
    const res = await supabase.from('notes').select('*').order('last_modified', { ascending: false }).limit(1000);
    setNotes(must(res));
  }, []);

  const labels = useMemo(() => [...new Set(notes.filter((n) => !n.deleted_at).flatMap((n) => n.labels ?? []))].sort((a, b) => a.localeCompare(b)), [notes]);

  const needle = q.trim().toLowerCase();
  const matches = (n: Note) =>
    !needle ||
    n.note_subject?.toLowerCase().includes(needle) ||
    n.note?.toLowerCase().includes(needle) ||
    (n.checklist ?? []).some((i) => i.text.toLowerCase().includes(needle)) ||
    (n.labels ?? []).some((l) => l.toLowerCase().includes(needle));
  const inFilter = (n: Note) => {
    if (filter.kind === 'trash') return !!n.deleted_at;
    if (n.deleted_at) return false;
    if (filter.kind === 'archive') return n.is_archived;
    if (filter.kind === 'reminders') return !!n.reminder_at;
    if (filter.kind === 'label') return (n.labels ?? []).includes(filter.label);
    return !n.is_archived;
  };
  const shown = notes.filter((n) => inFilter(n) && matches(n));
  const pinned = filter.kind === 'notes' || filter.kind === 'label' ? shown.filter((n) => n.is_pinned) : [];
  const others = shown.filter((n) => !pinned.includes(n));

  /* ---------- changes: on screen first, saved in the background ---------- */
  const local = (ids: string[], p: Partial<Note>) => setNotes((ns) => ns.map((x) => (ids.includes(x.id) ? { ...x, ...p, last_modified: new Date().toISOString() } : x)));
  const save = async (ids: string[], p: Partial<Note>) => {
    const { error } = await (ids.length === 1 ? supabase.from('notes').update(p).eq('id', ids[0]) : supabase.from('notes').update(p).in('id', ids));
    if (error) notify('Could not update', error.message);
    if ('reminder_at' in p || 'deleted_at' in p || 'is_archived' in p) rescheduleSoon(profile);
  };
  /** Change notes, with an Undo in the toast when `msg` is given. */
  const change = (ns: Note[], p: Partial<Note>, msg?: string, icon: IconName = 'document-text') => {
    if (!ns.length) return;
    const ids = ns.map((n) => n.id);
    const before = ns.map((n) => ({ id: n.id, back: Object.fromEntries(Object.keys(p).map((k) => [k, (n as Record<string, unknown>)[k]])) as Partial<Note> }));
    local(ids, p);
    save(ids, p);
    if (msg)
      toast(msg, {
        icon,
        action: {
          label: 'Undo',
          onPress: () => {
            for (const b of before) {
              local([b.id], b.back);
              save([b.id], b.back);
            }
          },
        },
      });
  };
  const deleteForever = async (ns: Note[]) => {
    if (!(await confirmAsync(ns.length > 1 ? `Delete ${ns.length} notes forever?` : 'Delete forever?', 'This cannot be restored.', 'Delete'))) return;
    const ids = ns.map((n) => n.id);
    setNotes((xs) => xs.filter((x) => !ids.includes(x.id)));
    const { error } = await supabase.from('notes').delete().in('id', ids);
    if (error) notify('Delete failed', error.message);
  };
  const emptyTrash = async () => {
    const trash = notes.filter((n) => n.deleted_at);
    if (!trash.length || !(await confirmAsync('Empty trash?', `${trash.length} note${trash.length > 1 ? 's' : ''} will be deleted forever.`, 'Empty'))) return;
    setNotes((ns) => ns.filter((x) => !x.deleted_at));
    const { error } = await supabase.from('notes').delete().not('deleted_at', 'is', null);
    if (error) notify('Failed', error.message);
  };
  const makeCopy = (n: Partial<Note>) => {
    const row = {
      id: uuid(), user_id: session!.user.id, note_subject: n.note_subject ?? '', note: n.note ?? '', is_checklist: !!n.is_checklist,
      checklist: (n.checklist ?? []).map((x) => ({ ...x, id: sid() })), color: n.color ?? 'default', labels: n.labels ?? [],
      is_pinned: false, is_archived: false, reminder_at: null, deleted_at: null,
    };
    setNotes((ns) => [{ ...row, date_created: new Date().toISOString(), last_modified: new Date().toISOString() } as Note, ...ns]);
    supabase.from('notes').insert(row).then(({ error }) => error && notify('Copy failed', error.message));
    toast('Copy made', { icon: 'copy-outline' });
  };

  /* ---------- selection (long-press on phone, the tick on hover on the web) ---------- */
  const selecting = picked.size > 0;
  const toggle = (n: Note) => {
    tap();
    setPicked((s) => {
      const x = new Set(s);
      if (x.has(n.id)) x.delete(n.id);
      else x.add(n.id);
      return x;
    });
  };
  const sel = notes.filter((n) => picked.has(n.id));
  const clearSel = () => {
    setPicked(new Set());
    setBulkPanel(null);
  };
  useEffect(clearSel, [filter]);

  /* ---------- layout ---------- */
  const wide = width >= 1000;
  const cols = grid ? (width >= 1500 ? 5 : width >= 1250 ? 4 : width >= 700 ? 3 : 2) : 1;
  const filters: { key: string; label: string; icon: IconName; f: Filter }[] = [
    { key: 'notes', label: 'Notes', icon: 'bulb-outline', f: { kind: 'notes' } },
    { key: 'reminders', label: 'Reminders', icon: 'notifications-outline', f: { kind: 'reminders' } },
    ...labels.map((l) => ({ key: `l:${l}`, label: l, icon: 'pricetag-outline' as const, f: { kind: 'label' as const, label: l } })),
    { key: 'archive', label: 'Archive', icon: 'archive-outline', f: { kind: 'archive' } },
    { key: 'trash', label: 'Trash', icon: 'trash-outline', f: { kind: 'trash' } },
  ];
  const fkey = filter.kind === 'label' ? `l:${filter.label}` : filter.kind;
  const newNote = (list: boolean) =>
    setOpen({
      labels: filter.kind === 'label' ? [filter.label] : [],
      ...(list ? { is_checklist: true, checklist: [{ id: sid(), text: '', done: false }] } : {}),
    });

  const card = (n: Note) => (
    <NoteCard
      key={n.id}
      n={n}
      selected={picked.has(n.id)}
      selecting={selecting}
      onOpen={() => (selecting ? toggle(n) : filter.kind === 'trash' ? undefined : setOpen(n))}
      onSelect={() => toggle(n)}
      onPin={filter.kind === 'trash' ? undefined : () => change([n], { is_pinned: !n.is_pinned })}
      onColor={(col) => change([n], { color: col })}
      onArchive={filter.kind === 'trash' ? undefined : () => change([n], { is_archived: !n.is_archived }, n.is_archived ? 'Note unarchived' : 'Note archived', 'archive-outline')}
      onTrash={filter.kind === 'trash' ? undefined : () => change([n], { deleted_at: new Date().toISOString() }, 'Note moved to trash', 'trash-outline')}
      onCopy={filter.kind === 'trash' ? undefined : () => makeCopy(n)}
      onToggleItem={
        filter.kind === 'trash'
          ? undefined
          : (id) => change([n], { checklist: n.checklist.map((x) => (x.id === id ? { ...x, done: !x.done } : x)) })
      }
      trash={filter.kind === 'trash' ? { restore: () => change([n], { deleted_at: null }, 'Note restored', 'arrow-undo-outline'), forever: () => deleteForever([n]) } : undefined}
    />
  );

  const body = (
    <View style={{ flex: 1, gap: 16, minWidth: 0 }}>
      {/* top: search (or the selection bar) */}
      {selecting ? (
        <SelectionBar
          count={picked.size}
          trash={filter.kind === 'trash'}
          allPinned={sel.every((n) => n.is_pinned)}
          panel={bulkPanel}
          setPanel={setBulkPanel}
          onClose={clearSel}
          onPin={() => change(sel, { is_pinned: !sel.every((n) => n.is_pinned) })}
          onArchive={() => {
            const archive = !sel.every((n) => n.is_archived);
            change(sel, { is_archived: archive }, `${sel.length} note${sel.length > 1 ? 's' : ''} ${archive ? 'archived' : 'unarchived'}`, 'archive-outline');
            clearSel();
          }}
          onTrash={() => {
            change(sel, { deleted_at: new Date().toISOString() }, `${sel.length} note${sel.length > 1 ? 's' : ''} moved to trash`, 'trash-outline');
            clearSel();
          }}
          onRestore={() => {
            change(sel, { deleted_at: null }, `${sel.length} restored`, 'arrow-undo-outline');
            clearSel();
          }}
          onForever={() => {
            deleteForever(sel);
            clearSel();
          }}
          onColor={(col) => change(sel, { color: col })}
          labels={labels}
          labelState={(l) => (sel.every((n) => n.labels?.includes(l)) ? 'all' : sel.some((n) => n.labels?.includes(l)) ? 'some' : 'none')}
          onLabel={(l) => {
            const all = sel.every((n) => n.labels?.includes(l));
            for (const n of sel) {
              const next = all ? (n.labels ?? []).filter((x) => x !== l) : [...new Set([...(n.labels ?? []), l])];
              change([n], { labels: next });
            }
          }}
        />
      ) : (
        <Row gap={8}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.input, borderColor: c.border, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 46 }}>
            <Ionicons name="search" size={17} color={c.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search notes" placeholderTextColor={c.muted} style={[{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 8 }, noOutline]} autoCapitalize="none" />
            {q ? <IconBtn name="close" size={16} onPress={() => setQ('')} label="Clear search" /> : null}
          </View>
          <Pressable
            onPress={() => {
              tap();
              setGrid(!grid);
            }}
            accessibilityLabel={grid ? 'List view' : 'Grid view'}
            style={{ width: 46, height: 46, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name={grid ? 'reorder-four-outline' : 'grid-outline'} size={18} color={c.text} />
          </Pressable>
        </Row>
      )}

      {!wide ? (
        <ChipRow>
          {filters.map((x) => (
            <Chip key={x.key} label={x.label} icon={x.icon} active={fkey === x.key} onPress={() => setFilter(x.f)} />
          ))}
          <Chip label="Edit labels" icon="create-outline" onPress={() => setEditLabels(true)} />
        </ChipRow>
      ) : null}

      {filter.kind === 'trash' ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>Notes in the trash are deleted after {TRASH_DAYS} days</Muted>
          {shown.length ? <Btn small title="Empty trash" variant="ghost" onPress={emptyTrash} /> : null}
        </Row>
      ) : null}

      {filter.kind === 'notes' || filter.kind === 'label' ? <TakeNote onText={() => newNote(false)} onList={() => newNote(true)} /> : null}

      {shown.length === 0 ? (
        <Empty
          text={
            needle
              ? 'No matching notes'
              : filter.kind === 'trash'
                ? 'Trash is empty'
                : filter.kind === 'archive'
                  ? 'Archived notes show up here'
                  : filter.kind === 'reminders'
                    ? 'Notes with a reminder show up here'
                    : filter.kind === 'label'
                      ? `No notes with the label "${filter.label}" yet`
                      : 'Notes you add show up here'
          }
          icon={filter.kind === 'trash' ? 'trash-outline' : filter.kind === 'archive' ? 'archive-outline' : filter.kind === 'reminders' ? 'notifications-outline' : 'bulb-outline'}
        />
      ) : null}

      {pinned.length ? <Section title="Pinned" /> : null}
      <Masonry cols={cols} items={pinned} render={card} />
      {pinned.length && others.length ? <Section title="Others" /> : null}
      <Masonry cols={cols} items={others} render={card} />
    </View>
  );

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading} contentStyle={{ maxWidth: 1600 }}>
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
          <Sidebar items={filters} active={fkey} onPick={(f) => setFilter(f)} onEditLabels={() => setEditLabels(true)} />
          {body}
        </View>
      ) : (
        body
      )}

      <NoteEditor
        note={open}
        wide={width >= 700}
        allLabels={labels}
        onCopy={makeCopy}
        onClose={(row, msg) => {
          setOpen(null);
          if (!row) {
            if (msg) toast(msg, { icon: 'document-text' });
            return;
          }
          // show it right away; the save runs in the background
          const now = new Date().toISOString();
          const existing = open?.id;
          setNotes((ns) =>
            existing ? ns.map((x) => (x.id === existing ? ({ ...x, ...row, last_modified: now } as Note) : x)) : [{ ...(row as Note), date_created: now, last_modified: now }, ...ns],
          );
          (existing ? supabase.from('notes').update(row).eq('id', existing) : supabase.from('notes').insert({ ...row, user_id: session!.user.id })).then(({ error }) => {
            if (error) notify('Could not save', error.message);
          });
          if ('reminder_at' in row || 'deleted_at' in row) rescheduleSoon(profile);
          if (msg && existing && ('deleted_at' in row || 'is_archived' in row) && open) {
            const was = { deleted_at: open.deleted_at ?? null, is_archived: !!open.is_archived };
            toast(msg, {
              icon: 'deleted_at' in row && row.deleted_at ? 'trash-outline' : 'archive-outline',
              action: { label: 'Undo', onPress: () => change([{ ...(open as Note), ...row }], was) },
            });
          } else if (msg) toast(msg, { icon: 'document-text' });
        }}
      />
      <LabelEditor
        visible={editLabels}
        labels={labels}
        onClose={() => setEditLabels(false)}
        onRename={(from, to) => {
          const hit = notes.filter((n) => n.labels?.includes(from));
          for (const n of hit) change([n], { labels: [...new Set(n.labels.map((l) => (l === from ? to : l)))] });
          if (filter.kind === 'label' && filter.label === from) setFilter({ kind: 'label', label: to });
        }}
        onDelete={(l) => {
          const hit = notes.filter((n) => n.labels?.includes(l));
          for (const n of hit) change([n], { labels: n.labels.filter((x) => x !== l) });
          if (filter.kind === 'label' && filter.label === l) setFilter({ kind: 'notes' });
        }}
      />
    </Screen>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces of the list                                                  */
/* ------------------------------------------------------------------ */

function Section({ title }: { title: string }) {
  const c = useTheme();
  return <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, marginBottom: -4 }}>{title.toUpperCase()}</Text>;
}

/** Keep's left rail on wide screens: Notes, Reminders, your labels, Edit labels, Archive, Trash. */
function Sidebar({ items, active, onPick, onEditLabels }: { items: { key: string; label: string; icon: IconName; f: Filter }[]; active: string; onPick: (f: Filter) => void; onEditLabels: () => void }) {
  const c = useTheme();
  const rows = [...items];
  const at = rows.findIndex((x) => x.key === 'archive');
  return (
    <View style={{ width: 230, gap: 2, paddingTop: 2 }}>
      {rows.map((x, i) => (
        <React.Fragment key={x.key}>
          {i === at ? <RailRow icon="create-outline" label="Edit labels" onPress={onEditLabels} /> : null}
          <RailRow icon={x.icon} label={x.label} active={active === x.key} onPress={() => onPick(x.f)} accent={c.accent} />
        </React.Fragment>
      ))}
    </View>
  );
}
function RailRow({ icon, label, active, onPress, accent }: { icon: IconName; label: string; active?: boolean; onPress: () => void; accent?: string }) {
  const c = useTheme();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 16, height: 46, paddingHorizontal: 16, borderTopRightRadius: 23, borderBottomRightRadius: 23,
        borderTopLeftRadius: 12, borderBottomLeftRadius: 12,
        backgroundColor: active ? (c.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)') : hover ? (c.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)') : 'transparent',
      }}
    >
      <Ionicons name={active ? (icon.replace('-outline', '') as IconName) : icon} size={19} color={active ? accent ?? c.text : c.muted} />
      <Text numberOfLines={1} style={{ color: c.text, fontSize: 14, fontWeight: active ? '600' : '400', flex: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** "Take a note…" bar with the new-list shortcut, like Keep. */
function TakeNote({ onText, onList }: { onText: () => void; onList: () => void }) {
  const c = useTheme();
  const press = usePressScale(0.985);
  return (
    <Reanimated.View style={[{ width: '100%', maxWidth: 600, alignSelf: 'center' }, press.style]}>
      <Pressable
        onPress={onText}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingLeft: 18, paddingRight: 6, shadowColor: '#000', shadowOpacity: c.dark ? 0.35 : 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}
      >
        <Text style={{ color: c.muted, fontSize: 15, flex: 1, fontWeight: '500' }}>Take a note…</Text>
        <IconBtn name="checkbox-outline" color={c.muted} onPress={onList} label="New list" />
        <IconBtn name="create-outline" color={c.muted} onPress={onText} label="New note" />
      </Pressable>
    </Reanimated.View>
  );
}

/** Masonry: cards go to the shortest column (by an estimate of their height). */
function Masonry({ cols, items, render }: { cols: number; items: Note[]; render: (n: Note) => React.ReactNode }) {
  if (!items.length) return null;
  const est = (n: Note) =>
    56 +
    (n.note_subject ? 26 : 0) +
    (n.is_checklist ? Math.min(8, n.checklist.length) * 26 : Math.min(12, (n.note ?? '').split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 26)), 0)) * 20) +
    (n.labels?.length || n.reminder_at ? 30 : 0);
  const columns: Note[][] = Array.from({ length: cols }, () => []);
  const heights = Array(cols).fill(0);
  for (const n of items) {
    const i = heights.indexOf(Math.min(...heights));
    columns[i].push(n);
    heights[i] += est(n) + 12;
  }
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      {columns.map((col, i) => (
        <View key={i} style={{ flex: 1, gap: 12, minWidth: 0 }}>
          {col.map((n) => (
            <Reanimated.View key={n.id} layout={layout} entering={web ? undefined : RFadeIn.duration(DUR.fast)} exiting={web ? undefined : RFadeOut.duration(DUR.fast)}>
              {render(n)}
            </Reanimated.View>
          ))}
        </View>
      ))}
    </View>
  );
}

function NoteCard({
  n, selected, selecting, onOpen, onSelect, onPin, onColor, onArchive, onTrash, onCopy, onToggleItem, trash,
}: {
  n: Note;
  selected: boolean;
  selecting: boolean;
  onOpen: () => void;
  onSelect: () => void;
  onPin?: () => void;
  onColor: (id: string) => void;
  onArchive?: () => void;
  onTrash?: () => void;
  onCopy?: () => void;
  onToggleItem?: (id: string) => void;
  trash?: { restore: () => void; forever: () => void };
}) {
  const c = useTheme();
  const [hover, setHover] = useState(false);
  const [palette, setPalette] = useState(false);
  const enter = useEnter({ duration: DUR.base, distance: 6, enabled: web });
  const press = usePressScale(0.97);
  const bg = noteBg(n.color, c.dark, c.card);
  const colored = !!n.color && n.color !== 'default';
  const items = n.checklist ?? [];
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const showTools = canHover && (hover || palette) && !selecting;
  // Hover is tracked on the whole card (its buttons included) with a short grace period, so moving onto
  // the toolbar, the tick or the colour dots never makes the tools vanish.
  const leaveT = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (leaveT.current) clearTimeout(leaveT.current);
  }, []);
  const hoverProps = canHover
    ? ({
        onMouseEnter: () => {
          if (leaveT.current) clearTimeout(leaveT.current);
          setHover(true);
        },
        onMouseLeave: () => {
          if (leaveT.current) clearTimeout(leaveT.current);
          leaveT.current = setTimeout(() => {
            setHover(false);
            setPalette(false);
          }, 180);
        },
      } as object)
    : {};
  return (
    <Reanimated.View style={[enter, press.style]} {...hoverProps}>
      <Pressable
        onPress={onOpen}
        onLongPress={onSelect}
        delayLongPress={350}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={n.note_subject || n.note?.slice(0, 40) || 'Note'}
        style={{
          backgroundColor: bg,
          borderRadius: 14,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? c.accent : colored ? 'transparent' : hover ? (c.dark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.22)') : c.border,
          padding: selected ? 13 : 14,
          gap: 10,
          shadowColor: '#000',
          shadowOpacity: hover ? (c.dark ? 0.5 : 0.14) : 0,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 3 },
        }}
      >
        {/* select tick (web hover / selection mode) */}
        {(canHover && hover) || selecting ? (
          <Pressable onPress={onSelect} hitSlop={8} accessibilityLabel={selected ? 'Deselect' : 'Select'} style={{ position: 'absolute', top: -9, left: -9, zIndex: 2 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: selected ? c.accent : c.dark ? '#2A2B30' : '#fff', borderWidth: selected ? 0 : 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="checkmark" size={14} color={selected ? solid(c) : c.muted} />
            </View>
          </Pressable>
        ) : null}

        {n.note_subject || onPin ? (
          <Row style={{ alignItems: 'flex-start', gap: 8 }}>
            {n.note_subject ? (
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '600', flex: 1, lineHeight: 22 }} numberOfLines={3}>
                {n.note_subject}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            {onPin && (n.is_pinned || showTools || !canHover) ? (
              <Pressable onPress={onPin} hitSlop={10} accessibilityLabel={n.is_pinned ? 'Unpin' : 'Pin'}>
                <Ionicons name={n.is_pinned ? 'pin' : 'pin-outline'} size={17} color={n.is_pinned ? c.text : c.muted} />
              </Pressable>
            ) : null}
          </Row>
        ) : null}

        {n.is_checklist ? (
          <View style={{ gap: 2 }}>
            {open.slice(0, 8).map((i) => (
              <Pressable key={i.id} disabled={!onToggleItem || selecting} onPress={() => onToggleItem?.(i.id)} hitSlop={2} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 2 }}>
                <Ionicons name="square-outline" size={17} color={c.muted} style={{ marginTop: 1 }} />
                <Text style={{ color: c.text, fontSize: 14, flex: 1, lineHeight: 20 }} numberOfLines={2}>
                  {i.text}
                </Text>
              </Pressable>
            ))}
            {open.length > 8 ? <Muted style={{ fontSize: 13 }}>…</Muted> : null}
            {done.length ? (
              <Muted style={{ fontSize: 13, marginTop: 2 }}>
                + {done.length} checked item{done.length > 1 ? 's' : ''}
              </Muted>
            ) : null}
          </View>
        ) : n.note ? (
          <Text style={{ color: c.text, fontSize: 14, lineHeight: 21 }} numberOfLines={n.note_subject ? 12 : 14}>
            {n.note}
          </Text>
        ) : null}

        {n.reminder_at || n.labels?.length ? (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {n.reminder_at ? <Tag icon="alarm-outline" text={reminderText(n.reminder_at)} strike={new Date(n.reminder_at).getTime() < Date.now()} /> : null}
            {(n.labels ?? []).map((l) => (
              <Tag key={l} text={l} />
            ))}
          </Row>
        ) : null}

        {/* hover toolbar (web), like Keep */}
        {canHover && !trash ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: -8, marginBottom: -8, height: 34, opacity: showTools ? 1 : 0 }} pointerEvents={showTools ? 'auto' : 'none'}>
            <MiniBtn icon="color-palette-outline" label="Background" onPress={() => setPalette(!palette)} />
            {onArchive ? <MiniBtn icon={n.is_archived ? 'archive' : 'archive-outline'} label={n.is_archived ? 'Unarchive' : 'Archive'} onPress={onArchive} /> : null}
            {onCopy ? <MiniBtn icon="copy-outline" label="Make a copy" onPress={onCopy} /> : null}
            <View style={{ flex: 1 }} />
            {onTrash ? <MiniBtn icon="trash-outline" label="Delete" onPress={onTrash} /> : null}
          </View>
        ) : null}
        {palette ? <Swatches value={n.color} onPick={(col) => onColor(col)} small /> : null}

        {trash ? (
          <Row gap={4} style={{ justifyContent: 'flex-end', marginBottom: -6 }}>
            <IconBtn name="arrow-undo-outline" color={c.text} onPress={trash.restore} label="Restore" />
            <IconBtn name="trash-outline" color={c.danger} onPress={trash.forever} label="Delete forever" />
          </Row>
        ) : null}
      </Pressable>
    </Reanimated.View>
  );
}

const reminderText = (iso: string) => `${prettyDate(toYMD(new Date(iso)))}, ${fmt12(new Date(iso).toTimeString().slice(0, 5))}`;

function MiniBtn({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useTheme();
  const [h, setH] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setH(true)}
      onHoverOut={() => setH(false)}
      accessibilityLabel={label}
      // @ts-expect-error web-only tooltip
      title={label}
      style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: h ? (c.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)') : 'transparent' }}
    >
      <Ionicons name={icon} size={17} color={c.text} />
    </Pressable>
  );
}

function Tag({ text, icon, strike }: { text: string; icon?: IconName; strike?: boolean }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)' }}>
      {icon ? <Ionicons name={icon} size={12} color={c.text} /> : null}
      <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, fontWeight: '500', textDecorationLine: strike ? 'line-through' : 'none', maxWidth: 160 }}>
        {text}
      </Text>
    </View>
  );
}

/** Colour dots; the current one has a ring. */
function Swatches({ value, onPick, small }: { value: string | null | undefined; onPick: (id: string) => void; small?: boolean }) {
  const c = useTheme();
  const s = small ? 26 : 38;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: small ? 6 : 10 }}>
      {NOTE_COLORS.map((col) => {
        const on = (value ?? 'default') === col.id;
        const swatch = col.id === 'default' ? solid(c) : c.dark ? col.dark : col.light;
        return (
          <Pressable
            key={col.id}
            onPress={() => {
              tap();
              onPick(col.id);
            }}
            accessibilityLabel={col.name}
            accessibilityState={{ selected: on }}
            // @ts-expect-error web-only tooltip
            title={col.name}
            style={({ pressed }) => ({
              width: s, height: s, borderRadius: s / 2, backgroundColor: swatch, alignItems: 'center', justifyContent: 'center',
              borderWidth: 2, borderColor: on ? c.accent : col.id === 'default' ? c.border : 'transparent', transform: [{ scale: pressed ? 0.9 : 1 }],
            })}
          >
            {col.id === 'default' ? <Ionicons name="water-outline" size={small ? 12 : 16} color={c.muted} /> : on ? <Ionicons name="checkmark" size={small ? 12 : 16} color={c.text} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Top bar while notes are selected: pin, colour, labels, archive, delete. */
function SelectionBar(p: {
  count: number; trash: boolean; allPinned: boolean; panel: null | 'color' | 'labels'; setPanel: (x: null | 'color' | 'labels') => void;
  onClose: () => void; onPin: () => void; onArchive: () => void; onTrash: () => void; onRestore: () => void; onForever: () => void;
  onColor: (id: string) => void; labels: string[]; labelState: (l: string) => 'all' | 'some' | 'none'; onLabel: (l: string) => void;
}) {
  const c = useTheme();
  const st = useEnter({ duration: DUR.fast, distance: -6 });
  return (
    <Reanimated.View style={[{ gap: 10, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 6 }, st]}>
      <Row gap={4}>
        <IconBtn name="close" color={c.text} onPress={p.onClose} label="Cancel selection" />
        <Text numberOfLines={1} style={{ color: c.text, fontSize: 16, fontWeight: '600', flex: 1 }}>{p.count}</Text>
        {p.trash ? (
          <>
            <IconBtn name="arrow-undo-outline" color={c.text} onPress={p.onRestore} label="Restore" />
            <IconBtn name="trash-outline" color={c.danger} onPress={p.onForever} label="Delete forever" />
          </>
        ) : (
          <>
            <IconBtn name={p.allPinned ? 'pin' : 'pin-outline'} color={c.text} onPress={p.onPin} label={p.allPinned ? 'Unpin' : 'Pin'} />
            <IconBtn name="color-palette-outline" color={p.panel === 'color' ? c.accent : c.text} onPress={() => p.setPanel(p.panel === 'color' ? null : 'color')} label="Background" />
            <IconBtn name="pricetag-outline" color={p.panel === 'labels' ? c.accent : c.text} onPress={() => p.setPanel(p.panel === 'labels' ? null : 'labels')} label="Labels" />
            <IconBtn name="archive-outline" color={c.text} onPress={p.onArchive} label="Archive" />
            <IconBtn name="trash-outline" color={c.text} onPress={p.onTrash} label="Delete" />
          </>
        )}
      </Row>
      {p.panel === 'color' ? (
        <View style={{ paddingHorizontal: 8, paddingBottom: 8 }}>
          <Swatches value={null} onPick={p.onColor} />
        </View>
      ) : null}
      {p.panel === 'labels' ? (
        <View style={{ paddingHorizontal: 8, paddingBottom: 8, gap: 6 }}>
          {p.labels.length ? (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {p.labels.map((l) => {
                const s = p.labelState(l);
                return <Chip key={l} label={s === 'some' ? `${l} (some)` : l} icon={s === 'all' ? 'checkbox' : 'square-outline'} active={s === 'all'} onPress={() => p.onLabel(l)} />;
              })}
            </Row>
          ) : (
            <Muted>No labels yet. Add one from a note or Edit labels.</Muted>
          )}
        </View>
      ) : null}
    </Reanimated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Edit labels                                                         */
/* ------------------------------------------------------------------ */

function LabelEditor({ visible, labels, onClose, onRename, onDelete }: { visible: boolean; labels: string[]; onClose: () => void; onRename: (from: string, to: string) => void; onDelete: (l: string) => void }) {
  const c = useTheme();
  const [edits, setEdits] = useState<Record<string, string>>({});
  useEffect(() => setEdits({}), [visible]);
  if (!visible) return null;
  const finish = () => {
    for (const [from, to] of Object.entries(edits)) {
      const t = to.trim();
      if (t && t !== from) onRename(from, t);
    }
    onClose();
  };
  return (
    <Modal visible transparent animationType="none" onRequestClose={finish}>
      <ModalBackdrop onPress={finish} style={{ alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <Dialog style={{ width: '100%', maxWidth: 380, backgroundColor: solid(c), borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: 18, gap: 10 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '600' }}>Edit labels</Text>
          {labels.length ? (
            labels.map((l) => (
              <Row key={l} gap={8}>
                <Ionicons name="pricetag-outline" size={18} color={c.muted} />
                <TextInput
                  value={edits[l] ?? l}
                  onChangeText={(t) => setEdits((e) => ({ ...e, [l]: t }))}
                  style={[{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 8, borderBottomWidth: 1, borderColor: edits[l] !== undefined ? c.accent : 'transparent' }, noOutline]}
                />
                <IconBtn name="trash-outline" color={c.muted} onPress={async () => (await confirmAsync(`Delete label "${l}"?`, 'It is removed from every note. The notes stay.', 'Delete')) && onDelete(l)} label={`Delete ${l}`} />
              </Row>
            ))
          ) : (
            <Muted>No labels yet. Add one from a note's label button.</Muted>
          )}
          <Btn title="Done" onPress={finish} />
        </Dialog>
      </ModalBackdrop>
    </Modal>
  );
}

function Dialog({ children, style }: { children: React.ReactNode; style?: object }) {
  const st = useEnter({ scaleFrom: 0.94, duration: DUR.base });
  return <Reanimated.View style={[style, st]}>{children}</Reanimated.View>;
}

/* ------------------------------------------------------------------ */
/* Editor: a floating card on wide screens, full screen on phones.     */
/* Everything saves when you close it, like Keep.                      */
/* ------------------------------------------------------------------ */

type Row_ = Partial<Note>;

function NoteEditor({
  note, wide, allLabels, onClose, onCopy,
}: {
  note: Partial<Note> | null;
  wide: boolean;
  allLabels: string[];
  onClose: (row: Row_ | null, msg?: string) => void;
  onCopy: (n: Partial<Note>) => void;
}) {
  const c = useTheme();
  const kb = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isList, setIsList] = useState(false);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [pinned, setPinned] = useState(false);
  const [archived, setArchived] = useState(false);
  const [color, setColor] = useState('default');
  const [labels, setLabels] = useState<string[]>([]);
  const [reminder, setReminder] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | 'color' | 'labels' | 'reminder' | 'more'>(null);
  const [showDone, setShowDone] = useState(true);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const initial = useRef('');

  useEffect(() => {
    if (!note) return;
    const s = {
      title: note.note_subject ?? '',
      body: note.note ?? '',
      isList: !!note.is_checklist,
      items: note.checklist?.length ? note.checklist : note.is_checklist ? [{ id: sid(), text: '', done: false }] : [],
      pinned: !!note.is_pinned,
      archived: !!note.is_archived,
      color: note.color ?? 'default',
      labels: note.labels ?? [],
      reminder: note.reminder_at ?? null,
    };
    setTitle(s.title);
    setBody(s.body);
    setIsList(s.isList);
    setItems(s.items);
    setPinned(s.pinned);
    setArchived(s.archived);
    setColor(s.color);
    setLabels(s.labels);
    setReminder(s.reminder);
    setPanel(null);
    setNewLabel('');
    setFocusId(note.is_checklist && !note.id ? s.items[0]?.id ?? null : null);
    initial.current = JSON.stringify(s);
  }, [note]);

  if (!note) return null;
  const bg = noteBg(color, c.dark, solid(c));
  const cleanItems = items.filter((i) => i.text.trim());
  const empty = !title.trim() && !body.trim() && !cleanItems.length;

  const close = (extra?: Partial<Note>, msg?: string) => {
    const state = { title, body, isList, items, pinned, archived, color, labels, reminder };
    const changed = JSON.stringify(state) !== initial.current || !!extra;
    if (!changed) return onClose(null);
    if (empty && !note.id) return onClose(null, 'Empty note discarded');
    onClose(
      {
        ...(note.id ? {} : { id: uuid() }),
        note_subject: title.trim(),
        note: isList ? '' : body,
        is_checklist: isList,
        checklist: isList ? cleanItems : [],
        is_pinned: pinned,
        is_archived: archived,
        color,
        labels,
        reminder_at: reminder,
        deleted_at: null,
        ...extra,
      },
      msg,
    );
  };

  /* checklist helpers */
  const setItem = (id: string, p: Partial<ChecklistItem>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const addAfter = (id: string | null) => {
    const it = { id: sid(), text: '', done: false };
    setItems((xs) => {
      const i = id ? xs.findIndex((x) => x.id === id) : xs.length - 1;
      return [...xs.slice(0, i + 1), it, ...xs.slice(i + 1)];
    });
    setFocusId(it.id);
  };
  const removeItem = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id));
  const moveItem = (id: string, dir: -1 | 1) =>
    setItems((xs) => {
      const i = xs.findIndex((x) => x.id === id);
      const j = i + dir;
      if (j < 0 || j >= xs.length) return xs;
      const a = [...xs];
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });
  const toggleList = () => {
    if (isList) {
      setBody(items.map((i) => i.text).filter(Boolean).join('\n'));
      setIsList(false);
    } else {
      const lines = body.split('\n').map((t) => t.trim()).filter(Boolean);
      setItems(lines.length ? lines.map((t) => ({ id: sid(), text: t, done: false })) : [{ id: sid(), text: '', done: false }]);
      setIsList(true);
    }
  };
  const openItems = items.filter((i) => !i.done);
  const doneItems = items.filter((i) => i.done);

  const reminderYmd = reminder ? toYMD(new Date(reminder)) : null;
  const reminderTime = reminder ? new Date(reminder).toTimeString().slice(0, 5) : null;
  const setReminderParts = (ymd: string | null, hhmm: string | null) => {
    if (!ymd) return setReminder(null);
    const [y, m, d] = ymd.split('-').map(Number);
    const [h, mi] = (hhmm ?? '09:00').split(':').map(Number);
    setReminder(new Date(y, m - 1, d, h, mi).toISOString());
  };
  const addLabel = () => {
    const l = newLabel.trim();
    if (l && !labels.includes(l)) setLabels([...labels, l]);
    setNewLabel('');
  };

  const itemRow = (i: ChecklistItem) => (
    <Reanimated.View key={i.id} layout={layout} entering={web || reduce ? undefined : RFadeIn.duration(DUR.fast)}>
      <Row gap={6} style={{ minHeight: 40 }}>
        {!i.done ? (
          <View>
            <Pressable onPress={() => moveItem(i.id, -1)} hitSlop={4} accessibilityLabel="Move up">
              <Ionicons name="chevron-up" size={14} color={c.muted} />
            </Pressable>
            <Pressable onPress={() => moveItem(i.id, 1)} hitSlop={4} accessibilityLabel="Move down">
              <Ionicons name="chevron-down" size={14} color={c.muted} />
            </Pressable>
          </View>
        ) : (
          <View style={{ width: 14 }} />
        )}
        <Check checked={i.done} size={20} onPress={() => setItem(i.id, { done: !i.done })} />
        <TextInput
          value={i.text}
          onChangeText={(t) => setItem(i.id, { text: t })}
          placeholder="List item"
          placeholderTextColor={c.muted}
          autoFocus={focusId === i.id}
          blurOnSubmit={false}
          onSubmitEditing={() => addAfter(i.id)}
          onKeyPress={(e: { nativeEvent: { key: string } }) => {
            if (e.nativeEvent.key === 'Backspace' && !i.text && items.length > 1) removeItem(i.id);
          }}
          style={[{ flex: 1, color: i.done ? c.muted : c.text, fontSize: 15, paddingVertical: 8, textDecorationLine: i.done ? 'line-through' : 'none' }, noOutline]}
        />
        <IconBtn name="close" size={16} color={c.muted} onPress={() => removeItem(i.id)} label="Remove item" />
      </Row>
    </Reanimated.View>
  );

  const content = (
    <>
      {/* top bar */}
      <Row style={{ paddingHorizontal: 8, height: 54 }}>
        {wide ? <View style={{ width: 8 }} /> : <IconBtn name="arrow-back" size={22} color={c.text} onPress={() => close()} label="Save and close" />}
        <View style={{ flex: 1 }} />
        <IconBtn name={pinned ? 'pin' : 'pin-outline'} size={20} color={c.text} onPress={() => { tap(); setPinned(!pinned); }} label={pinned ? 'Unpin' : 'Pin'} />
        <IconBtn name={reminder ? 'alarm' : 'alarm-outline'} size={20} color={panel === 'reminder' ? c.accent : c.text} onPress={() => setPanel(panel === 'reminder' ? null : 'reminder')} label="Remind me" />
        <IconBtn
          name={archived ? 'archive' : 'archive-outline'}
          size={20}
          color={c.text}
          onPress={() => close({ is_archived: !archived }, archived ? 'Note unarchived' : 'Note archived')}
          label={archived ? 'Unarchive' : 'Archive'}
        />
      </Row>

      <ScrollView style={{ flexGrow: wide ? 0 : 1, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 16, gap: 6 }} keyboardShouldPersistTaps="handled">
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Title"
          placeholderTextColor={c.muted}
          multiline
          style={[{ color: c.text, fontSize: 22, fontWeight: '600', paddingVertical: 6, borderWidth: 0 }, noOutline]}
        />
        {isList ? (
          <View>
            {openItems.map(itemRow)}
            <Pressable onPress={() => addAfter(openItems[openItems.length - 1]?.id ?? null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingLeft: 20 }}>
              <Ionicons name="add" size={20} color={c.muted} />
              <Text style={{ color: c.muted, fontSize: 15 }}>List item</Text>
            </Pressable>
            {doneItems.length ? (
              <>
                <View style={{ height: 1, backgroundColor: c.border, marginVertical: 6 }} />
                <Pressable onPress={() => setShowDone(!showDone)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}>
                  <Ionicons name={showDone ? 'chevron-down' : 'chevron-forward'} size={16} color={c.muted} />
                  <Text style={{ color: c.muted, fontSize: 14 }}>
                    {doneItems.length} checked item{doneItems.length > 1 ? 's' : ''}
                  </Text>
                </Pressable>
                {showDone ? doneItems.map(itemRow) : null}
              </>
            ) : null}
          </View>
        ) : (
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="Take a note…"
            placeholderTextColor={c.muted}
            multiline
            autoFocus={!note.id && !note.is_checklist}
            style={[{ color: c.text, fontSize: 16, lineHeight: 24, minHeight: wide ? 140 : 260, textAlignVertical: 'top', borderWidth: 0 }, noOutline]}
          />
        )}

        {reminder || labels.length ? (
          <Row gap={6} style={{ flexWrap: 'wrap', marginTop: 8 }}>
            {reminder ? (
              <Pressable onPress={() => setPanel('reminder')}>
                <Tag icon="alarm-outline" text={reminderText(reminder)} strike={new Date(reminder).getTime() < Date.now()} />
              </Pressable>
            ) : null}
            {labels.map((l) => (
              <Pressable key={l} onPress={() => setPanel('labels')}>
                <Tag text={l} />
              </Pressable>
            ))}
          </Row>
        ) : null}
        {note.last_modified ? <Muted style={{ textAlign: 'right', marginTop: 8, fontSize: 12 }}>Edited {prettyDateTime(note.last_modified)}</Muted> : null}
      </ScrollView>

      {/* panels */}
      {panel ? <Panel key={panel}>
        {panel === 'color' ? <Swatches value={color} onPick={setColor} /> : null}
        {panel === 'labels' ? (
          <View style={{ gap: 10 }}>
            <Row gap={8}>
              <TextInput
                value={newLabel}
                onChangeText={setNewLabel}
                placeholder="Enter label name"
                placeholderTextColor={c.muted}
                onSubmitEditing={addLabel}
                style={[{ flex: 1, color: c.text, fontSize: 15, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 12, minHeight: 40 }, noOutline]}
              />
              <Btn small title="Add" disabled={!newLabel.trim()} onPress={addLabel} />
            </Row>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {[...new Set([...allLabels, ...labels])].map((l) => (
                <Chip key={l} label={l} icon={labels.includes(l) ? 'checkbox' : 'square-outline'} active={labels.includes(l)} onPress={() => setLabels(labels.includes(l) ? labels.filter((x) => x !== l) : [...labels, l])} />
              ))}
            </Row>
          </View>
        ) : null}
        {panel === 'reminder' ? (
          <View style={{ gap: 10 }}>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Chip label="Later today · 6 PM" icon="time-outline" onPress={() => setReminderParts(toYMD(new Date()), '18:00')} />
              <Chip label="Tomorrow · 8 AM" icon="sunny-outline" onPress={() => setReminderParts(addDays(toYMD(new Date()), 1), '08:00')} />
              <Chip label="Next week · 8 AM" icon="calendar-outline" onPress={() => setReminderParts(addDays(toYMD(new Date()), 7), '08:00')} />
            </Row>
            <Row gap={8}>
              <DateField value={reminderYmd} onChange={(d) => setReminderParts(d, reminderTime)} placeholder="Date" />
              <TimeField value={reminderTime} onChange={(t) => setReminderParts(reminderYmd ?? toYMD(new Date()), t)} placeholder="Time" defaultValue="09:00" />
            </Row>
            {reminder ? <Btn small title="Remove reminder" variant="ghost" onPress={() => setReminder(null)} /> : null}
          </View>
        ) : null}
        {panel === 'more' ? (
          <View style={{ gap: 2 }}>
            <MenuRow icon="pricetag-outline" text="Labels" onPress={() => setPanel('labels')} />
            {note.id ? (
              <MenuRow
                icon="copy-outline"
                text="Make a copy"
                onPress={() => {
                  onCopy({ note_subject: title.trim() ? `${title.trim()} (copy)` : '', note: isList ? '' : body, is_checklist: isList, checklist: cleanItems, color, labels });
                  close();
                }}
              />
            ) : null}
            {isList && doneItems.length ? (
              <>
                <MenuRow icon="square-outline" text="Uncheck all items" onPress={() => setItems((xs) => xs.map((x) => ({ ...x, done: false })))} />
                <MenuRow icon="remove-circle-outline" text="Delete checked items" onPress={() => setItems((xs) => xs.filter((x) => !x.done))} />
              </>
            ) : null}
            {note.id ? <MenuRow icon="trash-outline" text="Delete note" danger onPress={() => close({ deleted_at: new Date().toISOString() }, 'Note moved to trash')} /> : null}
          </View>
        ) : null}
      </Panel> : null}

      {/* bottom toolbar */}
      <Row style={{ paddingHorizontal: 8, height: 54 }}>
        <IconBtn name="color-palette-outline" size={20} color={panel === 'color' ? c.accent : c.text} onPress={() => setPanel(panel === 'color' ? null : 'color')} label="Background" />
        <IconBtn name={isList ? 'document-text-outline' : 'checkbox-outline'} size={20} color={c.text} onPress={() => { tap(); toggleList(); }} label={isList ? 'Turn into text' : 'Show checkboxes'} />
        <IconBtn name="pricetag-outline" size={20} color={panel === 'labels' ? c.accent : c.text} onPress={() => setPanel(panel === 'labels' ? null : 'labels')} label="Labels" />
        <IconBtn name="ellipsis-vertical" size={20} color={panel === 'more' ? c.accent : c.text} onPress={() => setPanel(panel === 'more' ? null : 'more')} label="More" />
        <View style={{ flex: 1 }} />
        {wide ? <Btn small title="Close" variant="ghost" onPress={() => close()} /> : null}
      </Row>
    </>
  );

  if (wide)
    return (
      <Modal visible transparent animationType="none" onRequestClose={() => close()}>
        <ModalBackdrop onPress={() => close()} style={{ alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ width: '100%', maxWidth: 620, maxHeight: '90%' }}>
            <Dialog
              style={{
                backgroundColor: bg, borderRadius: 18, borderWidth: 1, borderColor: color === 'default' ? c.border : 'transparent', overflow: 'hidden', maxHeight: '100%',
                shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 16,
              }}
            >
              {content}
            </Dialog>
          </KeyboardAvoidingView>
        </ModalBackdrop>
      </Modal>
    );

  return (
    <Modal visible animationType="slide" onRequestClose={() => close()}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: bg, paddingTop: insets.top, paddingBottom: Platform.OS === 'ios' ? insets.bottom : kb + insets.bottom }}
      >
        {content}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Option panel above the editor toolbar; slides up a little as it opens. */
function Panel({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  const st = useEnter({ duration: DUR.fast, distance: 8 });
  return <Reanimated.View style={[{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingHorizontal: 16, paddingVertical: 14, gap: 12 }, st]}>{children}</Reanimated.View>;
}

function MenuRow({ icon, text, onPress, danger }: { icon: IconName; text: string; onPress: () => void; danger?: boolean }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 6, borderRadius: 10, backgroundColor: pressed ? c.cardAlt : 'transparent' })}>
      <Ionicons name={icon} size={18} color={danger ? c.danger : c.muted} />
      <Text style={{ color: danger ? c.danger : c.text, fontSize: 15 }}>{text}</Text>
    </Pressable>
  );
}
