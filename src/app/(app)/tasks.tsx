import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from 'react-native';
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
import { addDays, isValidYMD, prettyDate, today } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import type { Priority, Task } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Filter = 'today' | 'upcoming' | 'completed';
const PRI_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

function sortTasks(a: Task, b: Task) {
  const ad = a.due_date ?? '9999-12-31';
  const bd = b.due_date ?? '9999-12-31';
  if (ad !== bd) return ad < bd ? -1 : 1;
  return PRI_RANK[a.priority] - PRI_RANK[b.priority];
}

export default function Tasks() {
  const c = useTheme();
  const { session } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<Filter>('today');
  const [editing, setEditing] = useState<Partial<Task> | null>(null);
  const t = today();

  const { refreshing, reload } = useLoader(async () => {
    const res = await supabase.from('tasks').select('*').order('created_at', { ascending: false }).limit(500);
    setTasks(must(res));
  }, []);

  const shown = tasks
    .filter((x) => {
      if (filter === 'completed') return x.is_completed;
      if (x.is_completed) return false;
      if (filter === 'today') return !x.due_date || x.due_date <= t;
      return !!x.due_date && x.due_date > t;
    })
    .sort(
      filter === 'completed'
        ? (a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')
        : sortTasks,
    );

  const toggle = async (task: Task) => {
    const is_completed = !task.is_completed;
    const completed_at = is_completed ? new Date().toISOString() : null;
    setTasks((ts) => ts.map((x) => (x.id === task.id ? { ...x, is_completed, completed_at } : x)));
    const { error } = await supabase.from('tasks').update({ is_completed, completed_at }).eq('id', task.id);
    if (error) notify('Update failed', error.message);
  };

  const counts = {
    today: tasks.filter((x) => !x.is_completed && (!x.due_date || x.due_date <= t)).length,
    upcoming: tasks.filter((x) => !x.is_completed && !!x.due_date && x.due_date > t).length,
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <Segmented<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'today', label: `Today${counts.today ? ` (${counts.today})` : ''}` },
          { value: 'upcoming', label: `Upcoming${counts.upcoming ? ` (${counts.upcoming})` : ''}` },
          { value: 'completed', label: 'Completed' },
        ]}
      />
      <Btn title="New task" icon="add" onPress={() => setEditing({ priority: 'medium', due_date: t })} />

      {shown.length === 0 ? (
        <Card>
          <Empty
            text={filter === 'completed' ? 'Nothing completed yet.' : filter === 'today' ? 'Clear for today. Plan tomorrow.' : 'Nothing scheduled ahead.'}
            icon="checkmark-done-outline"
          />
        </Card>
      ) : null}

      {shown.map((task) => {
        const overdue = !task.is_completed && task.due_date && task.due_date < t;
        const priColor = task.priority === 'high' ? c.danger : task.priority === 'medium' ? c.warn : c.muted;
        return (
          <Card key={task.id} onPress={() => setEditing(task)} style={{ paddingVertical: 12 }}>
            <Row gap={12}>
              <Check checked={task.is_completed} onPress={() => toggle(task)} />
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: task.is_completed ? c.muted : c.text,
                    fontWeight: '700',
                    fontSize: 15,
                    textDecorationLine: task.is_completed ? 'line-through' : 'none',
                  }}
                >
                  {task.title}
                </Text>
                <Row gap={8} style={{ marginTop: 3, flexWrap: 'wrap' }}>
                  <Text style={{ color: priColor, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' }}>{task.priority}</Text>
                  {task.due_date ? (
                    <Text style={{ color: overdue ? c.danger : c.muted, fontSize: 12, fontWeight: overdue ? '700' : '400' }}>
                      {overdue ? 'Overdue · ' : ''}
                      {prettyDate(task.due_date)}
                    </Text>
                  ) : (
                    <Muted style={{ fontSize: 12 }}>No date</Muted>
                  )}
                  {task.category ? <Muted style={{ fontSize: 12 }}>#{task.category}</Muted> : null}
                </Row>
                {task.notes ? <Muted numberOfLines={2}>{task.notes}</Muted> : null}
              </View>
            </Row>
          </Card>
        );
      })}

      <TaskEditor
        task={editing}
        userId={session!.user.id}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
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
  onSaved: () => void;
}) {
  const c = useTheme();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (!task) return;
    setTitle(task.title ?? '');
    setNotes(task.notes ?? '');
    setCategory(task.category ?? '');
    setPriority(task.priority ?? 'medium');
    setDue(task.due_date ?? '');
  }, [task]);

  const t = today();

  const save = async () => {
    if (!title.trim()) return notify('Title is required');
    if (due && !isValidYMD(due)) return notify('Due date must be YYYY-MM-DD');
    setBusy(true);
    const row = {
      title: title.trim(),
      notes: notes.trim() || null,
      category: category.trim() || null,
      priority,
      due_date: due || null,
    };
    const res = task?.id
      ? await supabase.from('tasks').update(row).eq('id', task.id)
      : await supabase.from('tasks').insert({ ...row, user_id: userId, is_completed: false });
    setBusy(false);
    if (res.error) return notify('Save failed', res.error.message);
    onSaved();
  };

  const remove = async () => {
    if (!task?.id || !(await confirmAsync('Delete this task?'))) return;
    const { error } = await supabase.from('tasks').delete().eq('id', task.id);
    if (error) return notify('Delete failed', error.message);
    onSaved();
  };

  return (
    <Modal visible={!!task} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }}
      >
        <View
          style={{
            backgroundColor: c.bg,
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
          <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>{task?.id ? 'Edit task' : 'New task'}</H2>
              <IconBtn name="close" onPress={onClose} color={c.text} label="Close" />
            </Row>
            <Field label="Title" value={title} onChangeText={setTitle} placeholder="What has to get done?" autoFocus={!task?.id} />
            <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional details" multiline />
            <Field label="Category" value={category} onChangeText={setCategory} placeholder="work, study, gym…" autoCapitalize="none" />
            <View style={{ gap: 6 }}>
              <Muted>Priority</Muted>
              <Segmented<Priority>
                value={priority}
                onChange={setPriority}
                options={[
                  { value: 'high', label: 'High' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'low', label: 'Low' },
                ]}
              />
            </View>
            <Field label="Due date" value={due} onChangeText={setDue} placeholder="YYYY-MM-DD" autoCorrect={false} />
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Chip label="Today" active={due === t} onPress={() => setDue(t)} />
              <Chip label="Tomorrow" active={due === addDays(t, 1)} onPress={() => setDue(addDays(t, 1))} />
              <Chip label="Next week" active={due === addDays(t, 7)} onPress={() => setDue(addDays(t, 7))} />
              <Chip label="No date" active={!due} onPress={() => setDue('')} />
            </Row>
            <Btn title="Save" onPress={save} loading={busy} />
            {task?.id ? <Btn title="Delete task" variant="danger" icon="trash-outline" onPress={remove} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
