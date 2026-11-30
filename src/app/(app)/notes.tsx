import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from 'react-native';
import { Btn, Card, confirmAsync, Empty, Field, H2, IconBtn, Muted, notify, Row, Screen } from '@/components/ui';
import { toast } from '@/components/motion';
import { useAuth } from '@/lib/auth';
import { useKeyboardHeight } from '@/lib/keyboard';
import { prettyDateTime } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import type { Note } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

export default function Notes() {
  const c = useTheme();
  const { session } = useAuth();
  const [notes, setNotes] = useState<Note[]>([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Partial<Note> | null>(null);

  const { refreshing, reload } = useLoader(async () => {
    const res = await supabase.from('notes').select('*').order('last_modified', { ascending: false }).limit(1000);
    setNotes(must(res));
  }, []);

  const needle = q.trim().toLowerCase();
  const shown = needle
    ? notes.filter((n) => n.note_subject?.toLowerCase().includes(needle) || n.note?.toLowerCase().includes(needle))
    : notes;

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <Row>
        <Field containerStyle={{ flex: 1 }} value={q} onChangeText={setQ} placeholder="Search notes…" autoCapitalize="none" />
        <Btn title="New" icon="add" onPress={() => setOpen({})} />
      </Row>
      {shown.length === 0 ? (
        <Card>
          <Empty text={needle ? 'No matches.' : 'No notes yet.'} icon="document-text-outline" />
        </Card>
      ) : null}
      {shown.map((n) => (
        <Card key={n.id} onPress={() => setOpen(n)} style={{ gap: 6 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }} numberOfLines={1}>
            {n.note_subject || 'Untitled'}
          </Text>
          {n.note ? <Muted numberOfLines={3}>{n.note}</Muted> : null}
          <Muted style={{ fontSize: 11 }}>
            Created {prettyDateTime(n.date_created)} · Edited {prettyDateTime(n.last_modified)}
          </Muted>
        </Card>
      ))}
      <NoteEditor
        note={open}
        userId={session!.user.id}
        onClose={() => setOpen(null)}
        onSaved={() => {
          setOpen(null);
          reload();
        }}
      />
    </Screen>
  );
}

function NoteEditor({
  note,
  userId,
  onClose,
  onSaved,
}: {
  note: Partial<Note> | null;
  userId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const c = useTheme();
  const kb = useKeyboardHeight();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (!note) return;
    setSubject(note.note_subject ?? '');
    setBody(note.note ?? '');
  }, [note]);

  const save = async () => {
    if (!subject.trim() && !body.trim()) return notify('Note is empty');
    setBusy(true);
    const row = { note_subject: subject.trim() || 'Untitled', note: body };
    const res = note?.id
      ? await supabase.from('notes').update(row).eq('id', note.id) // last_modified set by DB trigger
      : await supabase.from('notes').insert({ ...row, user_id: userId });
    setBusy(false);
    if (res.error) return notify('Save failed', res.error.message);
    toast('Note saved', { icon: 'document-text' });
    onSaved();
  };

  const remove = async () => {
    if (!note?.id || !(await confirmAsync('Delete this note?', 'This cannot be undone.'))) return;
    const { error } = await supabase.from('notes').delete().eq('id', note.id);
    if (error) return notify('Delete failed', error.message);
    onSaved();
  };

  return (
    <Modal visible={!!note} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg, paddingBottom: Platform.OS === 'ios' ? 0 : kb }}>
        <ScrollView contentContainerStyle={{ padding: 18, paddingTop: Platform.OS === 'web' ? 18 : 52, gap: 14, width: '100%', maxWidth: 760, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>{note?.id ? 'Edit note' : 'New note'}</H2>
            <IconBtn name="close" onPress={onClose} color={c.text} label="Close" />
          </Row>
          <Field value={subject} onChangeText={setSubject} placeholder="Subject" style={{ fontSize: 18, fontWeight: '700' }} />
          <Field value={body} onChangeText={setBody} placeholder="Write…" multiline style={{ minHeight: 320 }} />
          {note?.id ? (
            <Muted>
              Created {prettyDateTime(note.date_created)} · Edited {prettyDateTime(note.last_modified)}
            </Muted>
          ) : null}
          <Btn title="Save" onPress={save} loading={busy} />
          {note?.id ? <Btn title="Delete note" variant="danger" icon="trash-outline" onPress={remove} /> : null}
          <View style={{ height: 30 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
