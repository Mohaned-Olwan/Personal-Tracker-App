import Ionicons from '@expo/vector-icons/Ionicons';
import { ChipRow } from '@/components/ChipRow';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text, TextInput } from '@/components/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tap, toast } from '@/components/motion';
import { DateField, fmt12, TimeField } from '@/components/pickers';
import { Btn, Check, Chip, confirmAsync, Empty, IconBtn, Muted, notify, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { addDays, prettyDate, prettyDateTime, toYMD } from '@/lib/date';
import { useKeyboardHeight } from '@/lib/keyboard';
import { NOTE_COLORS, noteBg } from '@/lib/noteColors';
import { rescheduleSoon } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { solid, useTheme } from '@/lib/theme';
import type { ChecklistItem, Note } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Filter = { kind: 'notes' } | { kind: 'reminders' } | { kind: 'archive' } | { kind: 'trash' } | { kind: 'label'; label: string };
const TRASH_DAYS = 7;
const uid = () => Math.random().toString(36).slice(2, 10);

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

  const { refreshing, reload, loading } = useLoader(async () => {
    // Notes that sat in the trash longer than 7 days are deleted for good (once per app start, in the background).
    if (!purged) {
      purged = true;
      supabase.from('notes').delete().lt('deleted_at', new Date(Date.now() - TRASH_DAYS * 86_400_000).toISOString()).then(() => {});
    }
    const res = await supabase.from('notes').select('*').order('last_modified', { ascending: false }).limit(1000);
    setNotes(must(res));
  }, []);

  const labels = useMemo(() => [...new Set(notes.filter((n) => !n.deleted_at).flatMap((n) => n.labels ?? []))].sort(), [notes]);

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

  const patch = async (n: Note, p: Partial<Note>, msg?: string) => {
    setNotes((ns) => ns.map((x) => (x.id === n.id ? { ...x, ...p } : x)));
    const { error } = await supabase.from('notes').update(p).eq('id', n.id);
    if (error) return notify('Could not update', error.message);
    if (msg) toast(msg, { icon: 'document-text' });
    if ('reminder_at' in p || 'deleted_at' in p) rescheduleSoon(profile);
  };
  const deleteForever = async (n: Note) => {
    if (!(await confirmAsync('Delete forever?', 'This note cannot be restored.'))) return;
    const { error } = await supabase.from('notes').delete().eq('id', n.id);
    if (error) return notify('Delete failed', error.message);
    setNotes((ns) => ns.filter((x) => x.id !== n.id));
  };
  const emptyTrash = async () => {
    const trash = notes.filter((n) => n.deleted_at);
    if (!trash.length || !(await confirmAsync(`Empty trash?`, `${trash.length} note${trash.length > 1 ? 's' : ''} will be deleted forever.`, 'Empty'))) return;
    const { error } = await supabase.from('notes').delete().not('deleted_at', 'is', null);
    if (error) return notify('Failed', error.message);
    setNotes((ns) => ns.filter((x) => !x.deleted_at));
  };

  const cols = grid ? (width >= 1300 ? 4 : width >= 900 ? 3 : 2) : 1;
  const filters: { key: string; label: string; icon: React.ComponentProps<typeof Ionicons>['name']; f: Filter }[] = [
    { key: 'notes', label: 'Notes', icon: 'bulb-outline', f: { kind: 'notes' } },
    { key: 'reminders', label: 'Reminders', icon: 'notifications-outline', f: { kind: 'reminders' } },
    ...labels.map((l) => ({ key: `l:${l}`, label: l, icon: 'pricetag-outline' as const, f: { kind: 'label' as const, label: l } })),
    { key: 'archive', label: 'Archive', icon: 'archive-outline', f: { kind: 'archive' } },
    { key: 'trash', label: 'Trash', icon: 'trash-outline', f: { kind: 'trash' } },
  ];
  const fkey = filter.kind === 'label' ? `l:${filter.label}` : filter.kind;

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading} contentStyle={{ maxWidth: 1400 }}>
      {/* search + view toggle */}
      <Row gap={8}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.input, borderColor: c.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 44 }}>
          <Ionicons name="search" size={16} color={c.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={c.muted} style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 8 }} autoCapitalize="none" />
          {q ? <IconBtn name="close" size={16} onPress={() => setQ('')} label="Clear search" /> : null}
        </View>
        <Pressable
          onPress={() => setGrid(!grid)}
          accessibilityLabel={grid ? 'List view' : 'Grid view'}
          style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name={grid ? 'reorder-four-outline' : 'grid-outline'} size={18} color={c.text} />
        </Pressable>
      </Row>

      <ChipRow>
        {filters.map((x) => (
          <Chip key={x.key} label={x.label} icon={x.icon} active={fkey === x.key} onPress={() => setFilter(x.f)} />
        ))}
      </ChipRow>

      {filter.kind === 'trash' ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>Notes in the trash are deleted after {TRASH_DAYS} days</Muted>
          {shown.length ? <Btn small title="Empty trash" variant="ghost" onPress={emptyTrash} /> : null}
        </Row>
      ) : null}

      {/* take a note */}
      {filter.kind === 'notes' || filter.kind === 'label' ? (
        <Row gap={8}>
          <Pressable
            onPress={() => setOpen({ labels: filter.kind === 'label' ? [filter.label] : [] })}
            style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingHorizontal: 16, justifyContent: 'center' }}
          >
            <Text style={{ color: c.muted, fontSize: 15 }}>Take a note</Text>
          </Pressable>
          <Pressable
            onPress={() => setOpen({ is_checklist: true, checklist: [{ id: uid(), text: '', done: false }], labels: filter.kind === 'label' ? [filter.label] : [] })}
            accessibilityLabel="New list"
            style={{ width: 48, height: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="checkbox-outline" size={20} color={c.text} />
          </Pressable>
        </Row>
      ) : null}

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
                    : 'Notes you add show up here'
          }
          icon={filter.kind === 'trash' ? 'trash-outline' : filter.kind === 'archive' ? 'archive-outline' : 'bulb-outline'}
        />
      ) : null}

      {pinned.length ? <Section title="Pinned" /> : null}
      <Masonry cols={cols} items={pinned} render={(n) => <NoteCard n={n} onOpen={() => setOpen(n)} onPin={() => patch(n, { is_pinned: !n.is_pinned })} />} />
      {pinned.length && others.length ? <Section title="Others" /> : null}
      <Masonry
        cols={cols}
        items={others}
        render={(n) =>
          filter.kind === 'trash' ? (
            <NoteCard
              n={n}
              onOpen={() => {}}
              trash={{
                restore: () => patch(n, { deleted_at: null }, 'Note restored'),
                forever: () => deleteForever(n),
              }}
            />
          ) : (
            <NoteCard n={n} onOpen={() => setOpen(n)} onPin={() => patch(n, { is_pinned: !n.is_pinned })} />
          )
        }
      />

      <NoteEditor
        note={open}
        userId={session!.user.id}
        allLabels={labels}
        onClose={(changed, msg) => {
          setOpen(null);
          if (msg) toast(msg, { icon: 'document-text' });
          if (changed) {
            rescheduleSoon(profile);
            reload();
          }
        }}
      />
    </Screen>
  );
}

function Section({ title }: { title: string }) {
  const c = useTheme();
  return <Text style={{ color: c.muted, fontSize: 12, fontWeight: '500', marginTop: 4 }}>{title}</Text>;
}

/** Simple masonry: cards go to the shortest column (by an estimate of their height). */
function Masonry({ cols, items, render }: { cols: number; items: Note[]; render: (n: Note) => React.ReactNode }) {
  if (!items.length) return null;
  const est = (n: Note) =>
    40 + (n.note_subject ? 24 : 0) + (n.is_checklist ? Math.min(6, n.checklist.length) * 24 : Math.min(8, Math.ceil((n.note?.length ?? 0) / 28)) * 20) + (n.labels?.length || n.reminder_at ? 28 : 0);
  const columns: Note[][] = Array.from({ length: cols }, () => []);
  const heights = Array(cols).fill(0);
  for (const n of items) {
    const i = heights.indexOf(Math.min(...heights));
    columns[i].push(n);
    heights[i] += est(n);
  }
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      {columns.map((col, i) => (
        <View key={i} style={{ flex: 1, gap: 12 }}>
          {col.map((n) => (
            <React.Fragment key={n.id}>{render(n)}</React.Fragment>
          ))}
        </View>
      ))}
    </View>
  );
}

function NoteCard({
  n,
  onOpen,
  onPin,
  trash,
}: {
  n: Note;
  onOpen: () => void;
  onPin?: () => void;
  trash?: { restore: () => void; forever: () => void };
}) {
  const c = useTheme();
  const bg = noteBg(n.color, c.dark, c.card);
  const items = n.checklist ?? [];
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => ({
        backgroundColor: bg,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: n.color && n.color !== 'default' ? 'transparent' : c.border,
        padding: 12,
        gap: 8,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Row style={{ alignItems: 'flex-start' }}>
        {n.note_subject ? (
          <Text style={{ color: c.text, fontSize: 15, fontWeight: '500', flex: 1 }} numberOfLines={2}>
            {n.note_subject}
          </Text>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        {onPin ? (
          <Pressable onPress={onPin} hitSlop={8} accessibilityLabel={n.is_pinned ? 'Unpin' : 'Pin'}>
            <Ionicons name={n.is_pinned ? 'pin' : 'pin-outline'} size={16} color={n.is_pinned ? c.text : c.muted} />
          </Pressable>
        ) : null}
      </Row>
      {n.is_checklist ? (
        <View style={{ gap: 4 }}>
          {open.slice(0, 6).map((i) => (
            <Row key={i.id} gap={8} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="square-outline" size={16} color={c.muted} style={{ marginTop: 2 }} />
              <Text style={{ color: c.text, fontSize: 14, flex: 1 }} numberOfLines={2}>
                {i.text}
              </Text>
            </Row>
          ))}
          {open.length > 6 ? <Muted>+{open.length - 6} more</Muted> : null}
          {done.length ? <Muted>+{done.length} checked item{done.length > 1 ? 's' : ''}</Muted> : null}
        </View>
      ) : n.note ? (
        <Text style={{ color: c.text, fontSize: 14, lineHeight: 20 }} numberOfLines={10}>
          {n.note}
        </Text>
      ) : null}
      {n.reminder_at || n.labels?.length ? (
        <Row gap={4} style={{ flexWrap: 'wrap' }}>
          {n.reminder_at ? (
            <Tag icon="alarm-outline" text={`${prettyDate(toYMD(new Date(n.reminder_at)))}, ${fmt12(new Date(n.reminder_at).toTimeString().slice(0, 5))}`} strike={new Date(n.reminder_at).getTime() < Date.now()} />
          ) : null}
          {(n.labels ?? []).map((l) => (
            <Tag key={l} text={l} />
          ))}
        </Row>
      ) : null}
      {trash ? (
        <Row gap={4} style={{ justifyContent: 'flex-end' }}>
          <IconBtn name="arrow-undo-outline" color={c.text} onPress={trash.restore} label="Restore" />
          <IconBtn name="trash-outline" color={c.danger} onPress={trash.forever} label="Delete forever" />
        </Row>
      ) : null}
    </Pressable>
  );
}

function Tag({ text, icon, strike }: { text: string; icon?: React.ComponentProps<typeof Ionicons>['name']; strike?: boolean }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: c.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)' }}>
      {icon ? <Ionicons name={icon} size={12} color={c.muted} /> : null}
      <Text style={{ color: c.text, fontSize: 12, textDecorationLine: strike ? 'line-through' : 'none' }}>{text}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Editor: everything saves when you close it, like Keep               */
/* ------------------------------------------------------------------ */

function NoteEditor({
  note,
  userId,
  allLabels,
  onClose,
}: {
  note: Partial<Note> | null;
  userId: string;
  allLabels: string[];
  onClose: (changed: boolean, msg?: string) => void;
}) {
  const c = useTheme();
  const kb = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isList, setIsList] = useState(false);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [pinned, setPinned] = useState(false);
  const [archived, setArchived] = useState(false);
  const [color, setColor] = useState('default');
  const [labels, setLabels] = useState<string[]>([]);
  const [reminder, setReminder] = useState<string | null>(null); // ISO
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
      items: note.checklist?.length ? note.checklist : note.is_checklist ? [{ id: uid(), text: '', done: false }] : [],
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
    setFocusId(note.is_checklist && !note.id ? s.items[0]?.id ?? null : null);
    initial.current = JSON.stringify(s);
  }, [note]);

  const bg = noteBg(color, c.dark, solid(c));
  const cleanItems = items.filter((i) => i.text.trim());
  const empty = !title.trim() && !body.trim() && !cleanItems.length;

  const close = async (extra?: Partial<Note>, msg?: string) => {
    const state = { title, body, isList, items, pinned, archived, color, labels, reminder };
    const changed = JSON.stringify(state) !== initial.current || !!extra;
    if (!changed) return onClose(false);
    if (empty && !note?.id) return onClose(false, 'Empty note discarded');
    const row = {
      note_subject: title.trim(),
      note: isList ? '' : body,
      is_checklist: isList,
      checklist: isList ? cleanItems : [],
      is_pinned: pinned,
      is_archived: archived,
      color,
      labels,
      reminder_at: reminder,
      ...extra,
    };
    const res = note?.id ? await supabase.from('notes').update(row).eq('id', note.id) : await supabase.from('notes').insert({ ...row, user_id: userId });
    if (res.error) return notify('Could not save', res.error.message);
    onClose(true, msg ?? (note?.id ? undefined : 'Note saved'));
  };

  /* checklist helpers */
  const setItem = (id: string, p: Partial<ChecklistItem>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const addAfter = (id: string | null) => {
    const it = { id: uid(), text: '', done: false };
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
      setItems(lines.length ? lines.map((t) => ({ id: uid(), text: t, done: false })) : [{ id: uid(), text: '', done: false }]);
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

  const itemRow = (i: ChecklistItem) => (
    <Row key={i.id} gap={8} style={{ minHeight: 40 }}>
      {!i.done ? (
        <View style={{ gap: 0 }}>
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
        onKeyPress={(e: any) => {
          if (e.nativeEvent.key === 'Backspace' && !i.text && items.length > 1) removeItem(i.id);
        }}
        style={{ flex: 1, color: i.done ? c.muted : c.text, fontSize: 15, paddingVertical: 8, textDecorationLine: i.done ? 'line-through' : 'none' }}
      />
      <IconBtn name="close" size={16} onPress={() => removeItem(i.id)} label="Remove item" />
    </Row>
  );

  return (
    <Modal visible={!!note} animationType="slide" onRequestClose={() => close()}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: bg, paddingTop: insets.top, paddingBottom: Platform.OS === 'ios' ? insets.bottom : kb + insets.bottom }}
      >
        {/* top bar */}
        <Row style={{ paddingHorizontal: 8, height: 56, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <IconBtn name="arrow-back" size={22} color={c.text} onPress={() => close()} label="Save and close" />
          <View style={{ flex: 1 }} />
          <IconBtn name={pinned ? 'pin' : 'pin-outline'} size={20} color={c.text} onPress={() => setPinned(!pinned)} label={pinned ? 'Unpin' : 'Pin'} />
          <IconBtn name="alarm-outline" size={20} color={reminder ? c.text : c.muted} onPress={() => setPanel(panel === 'reminder' ? null : 'reminder')} label="Reminder" />
          <IconBtn
            name={archived ? 'archive' : 'archive-outline'}
            size={20}
            color={c.text}
            onPress={() => close({ is_archived: !archived }, archived ? 'Note unarchived' : 'Note archived')}
            label={archived ? 'Unarchive' : 'Archive'}
          />
        </Row>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 8, width: '100%', maxWidth: 760, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Title"
            placeholderTextColor={c.muted}
            multiline
            style={{ color: c.text, fontSize: 22, fontWeight: '500', paddingVertical: 8 }}
          />
          {isList ? (
            <View>
              {openItems.map(itemRow)}
              <Pressable onPress={() => addAfter(openItems[openItems.length - 1]?.id ?? null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingLeft: 24 }}>
                <Ionicons name="add" size={20} color={c.muted} />
                <Text style={{ color: c.muted, fontSize: 15 }}>List item</Text>
              </Pressable>
              {doneItems.length ? (
                <>
                  <Pressable onPress={() => setShowDone(!showDone)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, marginTop: 8 }}>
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
              placeholder="Note"
              placeholderTextColor={c.muted}
              multiline
              autoFocus={!note?.id && !note?.is_checklist}
              style={{ color: c.text, fontSize: 16, lineHeight: 24, minHeight: 240, textAlignVertical: 'top' }}
            />
          )}

          {reminder || labels.length ? (
            <Row gap={4} style={{ flexWrap: 'wrap', marginTop: 8 }}>
              {reminder ? (
                <Pressable onPress={() => setPanel('reminder')}>
                  <Tag icon="alarm-outline" text={`${prettyDate(reminderYmd!)}, ${fmt12(reminderTime)}`} />
                </Pressable>
              ) : null}
              {labels.map((l) => (
                <Pressable key={l} onPress={() => setPanel('labels')}>
                  <Tag text={l} />
                </Pressable>
              ))}
            </Row>
          ) : null}
          {note?.last_modified ? <Muted style={{ textAlign: 'right', marginTop: 8 }}>Edited {prettyDateTime(note.last_modified)}</Muted> : null}
        </ScrollView>

        {/* panels */}
        {panel ? (
          <View style={{ borderTopWidth: 1, borderColor: c.border, padding: 16, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
            {panel === 'color' ? (
              <ChipRow>
                {NOTE_COLORS.map((col) => {
                  const on = col.id === color;
                  const swatch = col.id === 'default' ? solid(c) : c.dark ? col.dark : col.light;
                  return (
                    <Pressable
                      key={col.id}
                      onPress={() => setColor(col.id)}
                      accessibilityLabel={col.name}
                      style={{ width: 36, height: 36, borderRadius: 16, backgroundColor: swatch, borderWidth: 2, borderColor: on ? c.text : c.border, alignItems: 'center', justifyContent: 'center' }}
                    >
                      {col.id === 'default' ? <Ionicons name="water-outline" size={16} color={c.muted} /> : on ? <Ionicons name="checkmark" size={16} color={c.text} /> : null}
                    </Pressable>
                  );
                })}
              </ChipRow>
            ) : null}
            {panel === 'labels' ? (
              <View style={{ gap: 8 }}>
                <Row gap={8}>
                  <TextInput
                    value={newLabel}
                    onChangeText={setNewLabel}
                    placeholder="New label"
                    placeholderTextColor={c.muted}
                    onSubmitEditing={() => {
                      const l = newLabel.trim();
                      if (l && !labels.includes(l)) setLabels([...labels, l]);
                      setNewLabel('');
                    }}
                    style={{ flex: 1, color: c.text, fontSize: 15, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 12, minHeight: 40 }}
                  />
                  <Btn small title="Add" onPress={() => {
                    const l = newLabel.trim();
                    if (l && !labels.includes(l)) setLabels([...labels, l]);
                    setNewLabel('');
                  }} />
                </Row>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  {[...new Set([...allLabels, ...labels])].map((l) => (
                    <Chip key={l} label={l} icon="pricetag-outline" active={labels.includes(l)} onPress={() => setLabels(labels.includes(l) ? labels.filter((x) => x !== l) : [...labels, l])} />
                  ))}
                </Row>
              </View>
            ) : null}
            {panel === 'reminder' ? (
              <View style={{ gap: 8 }}>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  <Chip label="Later today" onPress={() => setReminderParts(toYMD(new Date()), '18:00')} />
                  <Chip label="Tomorrow morning" onPress={() => setReminderParts(addDays(toYMD(new Date()), 1), '08:00')} />
                  <Chip label="Next week" onPress={() => setReminderParts(addDays(toYMD(new Date()), 7), '08:00')} />
                </Row>
                <Row gap={8}>
                  <DateField value={reminderYmd} onChange={(d) => setReminderParts(d, reminderTime)} placeholder="Date" />
                  <TimeField value={reminderTime} onChange={(t) => setReminderParts(reminderYmd ?? toYMD(new Date()), t)} placeholder="Time" defaultValue="09:00" />
                </Row>
                {reminder ? <Btn small title="Remove reminder" variant="ghost" onPress={() => setReminder(null)} /> : null}
              </View>
            ) : null}
            {panel === 'more' ? (
              <View style={{ gap: 4 }}>
                <MenuRow icon="pricetag-outline" text="Labels" onPress={() => setPanel('labels')} />
                {note?.id ? (
                  <MenuRow
                    icon="copy-outline"
                    text="Make a copy"
                    onPress={async () => {
                      const { error } = await supabase.from('notes').insert({
                        user_id: userId, note_subject: title.trim() ? `${title.trim()} (copy)` : '', note: isList ? '' : body, is_checklist: isList,
                        checklist: isList ? cleanItems.map((x) => ({ ...x, id: uid() })) : [], color, labels,
                      });
                      if (error) return notify('Copy failed', error.message);
                      close(undefined, 'Copy made');
                    }}
                  />
                ) : null}
                {isList && doneItems.length ? (
                  <>
                    <MenuRow icon="square-outline" text="Uncheck all items" onPress={() => setItems((xs) => xs.map((x) => ({ ...x, done: false })))} />
                    <MenuRow icon="remove-circle-outline" text="Delete checked items" onPress={() => setItems((xs) => xs.filter((x) => !x.done))} />
                  </>
                ) : null}
                {note?.id ? (
                  <MenuRow icon="trash-outline" text="Delete" danger onPress={() => close({ deleted_at: new Date().toISOString() }, 'Moved to trash')} />
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* bottom toolbar */}
        <Row style={{ paddingHorizontal: 8, height: 52, borderTopWidth: 1, borderColor: c.border, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <IconBtn name="color-palette-outline" size={20} color={panel === 'color' ? c.text : c.muted} onPress={() => setPanel(panel === 'color' ? null : 'color')} label="Colour" />
          <IconBtn name={isList ? 'document-text-outline' : 'checkbox-outline'} size={20} color={c.muted} onPress={() => { tap(); toggleList(); }} label={isList ? 'Turn into text' : 'Turn into checklist'} />
          <IconBtn name="pricetag-outline" size={20} color={panel === 'labels' ? c.text : c.muted} onPress={() => setPanel(panel === 'labels' ? null : 'labels')} label="Labels" />
          <View style={{ flex: 1 }} />
          <IconBtn name="ellipsis-vertical" size={20} color={panel === 'more' ? c.text : c.muted} onPress={() => setPanel(panel === 'more' ? null : 'more')} label="More" />
        </Row>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function MenuRow({ icon, text, onPress, danger }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string; onPress: () => void; danger?: boolean }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40, paddingHorizontal: 4, borderRadius: 8, backgroundColor: pressed ? c.cardAlt : 'transparent' })}>
      <Ionicons name={icon} size={18} color={danger ? c.danger : c.muted} />
      <Text style={{ color: danger ? c.danger : c.text, fontSize: 15 }}>{text}</Text>
    </Pressable>
  );
}
