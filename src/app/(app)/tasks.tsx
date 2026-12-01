import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/typography';
import { toast } from '@/components/motion';
import { DateField, fmt12, TimeField } from '@/components/pickers';
import {
  Btn,
  Card,
  Check,
  Chip,
  confirmAsync,
  Empty,
  Field,
  H2,
  IconBtn,
  Muted,
  notify,
  Row,
  Screen,
  Segmented,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useKeyboardHeight } from '@/lib/keyboard';
import { addDays, prettyDate, today } from '@/lib/date';
import { rescheduleSoon } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { solid, tint, useTheme } from '@/lib/theme';
import { hhmm, type Priority, type Task } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type View_ = 'matrix' | 'list' | 'done';
type Quad = 'do' | 'schedule' | 'delegate' | 'drop';

/** The Eisenhower matrix: important × urgent. */
const QUADS: { key: Quad; title: string; hint: string; icon: React.ComponentProps<typeof Ionicons>['name']; important: boolean; urgent: boolean; color: string }[] = [
  { key: 'do', title: 'Do now', hint: 'Important · Urgent', icon: 'flash', important: true, urgent: true, color: '#FF5A5F' },
  { key: 'schedule', title: 'Schedule', hint: 'Important · Not urgent', icon: 'calendar', important: true, urgent: false, color: '#38BDF8' },
  { key: 'delegate', title: 'Delegate / quick', hint: 'Not important · Urgent', icon: 'people', important: false, urgent: true, color: '#FF9F0A' },
  { key: 'drop', title: 'Later / drop', hint: 'Not important · Not urgent', icon: 'archive', important: false, urgent: false, color: '#94A3B8' },
];
const quadOf = (t: Pick<Task, 'important' | 'urgent'>) => QUADS.find((q) => q.important === !!t.important && q.urgent === !!t.urgent)!;
const priorityFor = (important: boolean, urgent: boolean): Priority => (important ? 'high' : urgent ? 'medium' : 'low');

function sortTasks(a: Task, b: Task) {
  const ad = `${a.due_date ?? '9999-12-31'} ${a.due_time ?? '99'}`;
  const bd = `${b.due_date ?? '9999-12-31'} ${b.due_time ?? '99'}`;
  if (ad !== bd) return ad < bd ? -1 : 1;
  return Number(b.important) - Number(a.important) || Number(b.urgent) - Number(a.urgent);
}

export default function Tasks() {
  const c = useTheme();
  const { session, profile } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [view, setView] = useState<View_>('matrix');
  const [editing, setEditing] = useState<Partial<Task> | null>(null);
  const t = today();

  const { refreshing, reload, loading } = useLoader(async () => {
    const res = await supabase.from('tasks').select('*').order('created_at', { ascending: false }).limit(500);
    setTasks((must(res) as Task[]).map((x) => ({ ...x, due_time: hhmm(x.due_time) })));
  }, []);

  const open = tasks.filter((x) => !x.is_completed).sort(sortTasks);
  const done = tasks.filter((x) => x.is_completed).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));

  const toggle = async (task: Task) => {
    const is_completed = !task.is_completed;
    const completed_at = is_completed ? new Date().toISOString() : null;
    setTasks((ts) => ts.map((x) => (x.id === task.id ? { ...x, is_completed, completed_at } : x)));
    const { error } = await supabase.from('tasks').update({ is_completed, completed_at }).eq('id', task.id);
    if (error) return notify('Update failed', error.message);
    if (is_completed) toast('Task done', { icon: 'checkmark-done' });
    rescheduleSoon(profile);
  };

  const move = async (task: Task, q: (typeof QUADS)[number]) => {
    setTasks((ts) => ts.map((x) => (x.id === task.id ? { ...x, important: q.important, urgent: q.urgent } : x)));
    await supabase.from('tasks').update({ important: q.important, urgent: q.urgent, priority: priorityFor(q.important, q.urgent) }).eq('id', task.id);
  };

  const row = (task: Task, compact = false) => {
    const overdue = !task.is_completed && task.due_date && task.due_date < t;
    const q = quadOf(task);
    return (
      <Pressable key={task.id} onPress={() => setEditing(task)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
        <Row gap={12} style={{ paddingVertical: compact ? 6 : 8, alignItems: 'flex-start' }}>
          <Check checked={task.is_completed} onPress={() => toggle(task)} size={22} color={q.color} />
          <View style={{ flex: 1 }}>
            <Text
              style={{ color: task.is_completed ? c.muted : c.text, fontWeight: '500', fontSize: 15, textDecorationLine: task.is_completed ? 'line-through' : 'none' }}
            >
              {task.title}
            </Text>
            <Row gap={8} style={{ marginTop: 2, flexWrap: 'wrap' }}>
              {!compact ? <Text style={{ color: q.color, fontSize: 11, fontWeight: '600' }}>{q.title}</Text> : null}
              {task.due_date ? (
                <Text style={{ color: overdue ? c.danger : c.muted, fontSize: 12, fontWeight: overdue ? '500' : '400' }}>
                  {overdue ? 'Overdue · ' : ''}
                  {task.due_date === t ? 'Today' : prettyDate(task.due_date)}
                  {task.due_time ? ` · ${fmt12(task.due_time)}` : ''}
                </Text>
              ) : null}
              {task.category ? <Muted style={{ fontSize: 12 }}>#{task.category}</Muted> : null}
            </Row>
          </View>
        </Row>
      </Pressable>
    );
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload} loading={loading}>
      <Segmented<View_>
        value={view}
        onChange={setView}
        options={[
          { value: 'matrix', label: 'Matrix' },
          { value: 'list', label: `List${open.length ? ` (${open.length})` : ''}` },
          { value: 'done', label: 'Done' },
        ]}
      />
      <Btn title="New task" icon="add" onPress={() => setEditing({ important: true, urgent: false, due_date: t })} />

      {view === 'matrix' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {QUADS.map((q) => {
            const items = open.filter((x) => quadOf(x).key === q.key);
            return (
              <Card key={q.key} style={{ flexBasis: '47%', flexGrow: 1, minWidth: 260, borderColor: tint(q.color, 0.45), backgroundColor: tint(q.color, c.dark ? 0.07 : 0.05) }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={8}>
                    <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: tint(q.color, 0.2), alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={q.icon} size={15} color={q.color} />
                    </View>
                    <View>
                      <Text style={{ color: c.text, fontWeight: '600' }}>{q.title}</Text>
                      <Text style={{ color: c.muted, fontSize: 11 }}>{q.hint}</Text>
                    </View>
                  </Row>
                  <IconBtn name="add" color={q.color} label={`Add to ${q.title}`} onPress={() => setEditing({ important: q.important, urgent: q.urgent, due_date: q.urgent ? t : null })} />
                </Row>
                {items.length ? items.map((x) => row(x, true)) : <Muted>{q.key === 'do' ? 'Nothing urgent' : 'Empty'}</Muted>}
              </Card>
            );
          })}
        </View>
      ) : null}

      {view === 'list' ? (
        <Card>
          {open.length ? open.map((x) => row(x)) : <Empty text="Clear. Plan tomorrow." icon="checkmark-done-outline" />}
        </Card>
      ) : null}

      {view === 'done' ? (
        <Card>{done.length ? done.slice(0, 100).map((x) => row(x)) : <Empty text="Nothing completed yet" icon="trophy-outline" />}</Card>
      ) : null}

      <TaskEditor
        task={editing}
        userId={session!.user.id}
        onClose={() => setEditing(null)}
        onMove={move}
        onSaved={(msg) => {
          setEditing(null);
          toast(msg, { icon: 'checkbox' });
          rescheduleSoon(profile);
          reload();
        }}
      />
    </Screen>
  );
}

function TaskEditor({
  task,
  userId,
  onClose,
  onSaved,
}: {
  task: Partial<Task> | null;
  userId: string;
  onClose: () => void;
  onSaved: (msg: string) => void;
  onMove: (t: Task, q: (typeof QUADS)[number]) => void;
}) {
  const c = useTheme();
  const kb = useKeyboardHeight();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState('');
  const [important, setImportant] = useState(true);
  const [urgent, setUrgent] = useState(false);
  const [due, setDue] = useState<string | null>(null);
  const [dueTime, setDueTime] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (!task) return;
    setTitle(task.title ?? '');
    setNotes(task.notes ?? '');
    setCategory(task.category ?? '');
    setImportant(task.important ?? true);
    setUrgent(task.urgent ?? false);
    setDue(task.due_date ?? null);
    setDueTime(hhmm(task.due_time ?? null));
  }, [task]);

  const t = today();

  const save = async () => {
    if (!title.trim()) return notify('Title is required');
    setBusy(true);
    const row = {
      title: title.trim(),
      notes: notes.trim() || null,
      category: category.trim() || null,
      important,
      urgent,
      priority: priorityFor(important, urgent),
      due_date: due,
      due_time: due ? dueTime : null,
    };
    const res = task?.id
      ? await supabase.from('tasks').update(row).eq('id', task.id)
      : await supabase.from('tasks').insert({ ...row, user_id: userId, is_completed: false });
    setBusy(false);
    if (res.error) return notify('Save failed', res.error.message);
    onSaved(task?.id ? 'Task updated' : 'Task added');
  };

  const remove = async () => {
    if (!task?.id || !(await confirmAsync('Delete this task?'))) return;
    const { error } = await supabase.from('tasks').delete().eq('id', task.id);
    if (error) return notify('Delete failed', error.message);
    onSaved('Task deleted');
  };

  return (
    <Modal visible={!!task} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)', paddingBottom: Platform.OS === 'ios' ? 0 : kb }}
      >
        <View
          style={{
            backgroundColor: solid(c),
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            maxHeight: '92%',
            width: '100%',
            maxWidth: 760,
            alignSelf: 'center',
            borderWidth: 1,
            borderColor: c.border,
          }}
        >
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>{task?.id ? 'Edit task' : 'New task'}</H2>
              <IconBtn name="close" onPress={onClose} color={c.text} label="Close" />
            </Row>
            <Field label="Title" value={title} onChangeText={setTitle} placeholder="What has to get done?" autoFocus={!task?.id} />

            <View style={{ gap: 8 }}>
              <Muted>Where does it belong?</Muted>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {QUADS.map((q) => {
                  const on = q.important === important && q.urgent === urgent;
                  return (
                    <Pressable
                      key={q.key}
                      onPress={() => {
                        setImportant(q.important);
                        setUrgent(q.urgent);
                      }}
                      style={{
                        flexBasis: '47%', flexGrow: 1, padding: 12, borderRadius: 12, gap: 2,
                        borderWidth: 1.5, borderColor: on ? q.color : c.border, backgroundColor: on ? tint(q.color, 0.14) : c.cardAlt,
                      }}
                    >
                      <Row gap={8}>
                        <Ionicons name={q.icon} size={14} color={q.color} />
                        <Text style={{ color: c.text, fontWeight: '600' }}>{q.title}</Text>
                      </Row>
                      <Text style={{ color: c.muted, fontSize: 11 }}>{q.hint}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Row gap={12}>
              <DateField label="Due date" value={due} onChange={setDue} placeholder="No date" clearable />
              <TimeField label="Deadline time" value={dueTime} onChange={setDueTime} placeholder="Optional" clearable defaultValue="17:00" />
            </Row>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Chip label="Today" active={due === t} onPress={() => setDue(t)} />
              <Chip label="Tomorrow" active={due === addDays(t, 1)} onPress={() => setDue(addDays(t, 1))} />
              <Chip label="Next week" active={due === addDays(t, 7)} onPress={() => setDue(addDays(t, 7))} />
              <Chip label="No date" active={!due} onPress={() => setDue(null)} />
            </Row>
            {due && dueTime ? <Muted>You'll get a heads-up 30 minutes before and an alert at the deadline.</Muted> : null}
            <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional details" multiline />
            <Field label="Category" value={category} onChangeText={setCategory} placeholder="work, study, home…" autoCapitalize="none" />
            <Btn title="Save" icon="checkmark" onPress={save} loading={busy} />
            {task?.id ? <Btn title="Delete task" variant="danger" icon="trash-outline" onPress={remove} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
