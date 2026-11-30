import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { toast } from '@/components/motion';
import { DateField } from '@/components/pickers';
import {
  Btn,
  Card,
  confirmAsync,
  DateStepper,
  Divider,
  Empty,
  Field,
  H2,
  IconBtn,
  Muted,
  notify,
  num,
  Row,
  Screen,
  Segmented,
  Stat,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { addDays, prettyDate, startOfMonth, today } from '@/lib/date';
import { fmtMoney, sum } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import type { Debt, FinanceRow } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Period = '7d' | '30d' | 'month' | 'all';

function periodStart(p: Period): string | null {
  const t = today();
  if (p === '7d') return addDays(t, -6);
  if (p === '30d') return addDays(t, -29);
  if (p === 'month') return startOfMonth(t);
  return null;
}

type Tab = 'money' | 'debts';

export default function FinanceScreen() {
  const [tab, setTab] = useState<Tab>('money');
  return (
    <Screen>
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'money', label: 'Income & spending' },
          { value: 'debts', label: 'Debts' },
        ]}
      />
      {tab === 'money' ? <Finance /> : <Debts />}
    </Screen>
  );
}

function Finance() {
  const c = useTheme();
  const { session } = useAuth();
  const [period, setPeriod] = useState<Period>('month');
  const [rows, setRows] = useState<FinanceRow[]>([]);
  const [date, setDate] = useState(today());
  const [income, setIncome] = useState('');
  const [expenses, setExpenses] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const { refreshing, reload } = useLoader(async () => {
    let q = supabase.from('finance').select('*').order('log_date', { ascending: false }).order('created_at', { ascending: false });
    const s = periodStart(period);
    if (s) q = q.gte('log_date', s);
    setRows(must(await q.limit(1000)));
  }, [period]);

  const totalIn = sum(rows, (r) => r.income);
  const totalOut = sum(rows, (r) => r.expenses);
  const net = totalIn - totalOut;

  const save = async () => {
    const i = num(income);
    const e = num(expenses);
    if (!i && !e) return notify('Enter income or an expense');
    setBusy(true);
    const { error } = await supabase
      .from('finance')
      .insert({ user_id: session!.user.id, log_date: date, income: i, expenses: e, note: note.trim() || null });
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    toast(i ? `+${fmtMoney(i)} income logged` : `-${fmtMoney(e)} expense logged`, { icon: 'wallet' });
    setIncome('');
    setExpenses('');
    setNote('');
    reload();
  };

  const remove = async (r: FinanceRow) => {
    if (!(await confirmAsync('Delete this entry?'))) return;
    const { error } = await supabase.from('finance').delete().eq('id', r.id);
    if (error) return notify('Delete failed', error.message);
    setRows((rs) => rs.filter((x) => x.id !== r.id));
    toast('Deleted', { icon: 'trash' });
  };
  void refreshing;

  return (
    <>
      <Segmented<Period>
        value={period}
        onChange={setPeriod}
        options={[
          { value: '7d', label: '7 days' },
          { value: '30d', label: '30 days' },
          { value: 'month', label: 'This month' },
          { value: 'all', label: 'All' },
        ]}
      />
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        <Stat label="Income" value={fmtMoney(totalIn)} icon="arrow-down-circle-outline" tone="good" />
        <Stat label="Expenses" value={fmtMoney(totalOut)} icon="arrow-up-circle-outline" tone="bad" />
        <Stat label="Net balance" value={fmtMoney(net)} icon="wallet-outline" tone={net >= 0 ? 'good' : 'bad'} />
      </Row>

      <Card>
        <H2>Add entry</H2>
        <DateStepper date={date} onChange={setDate} />
        <Row gap={10}>
          <Field containerStyle={{ flex: 1 }} label="Income" value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder="0" />
          <Field containerStyle={{ flex: 1 }} label="Expenses" value={expenses} onChangeText={setExpenses} keyboardType="decimal-pad" placeholder="0" />
        </Row>
        <Field label="Note" value={note} onChangeText={setNote} placeholder="Salary, groceries, delivery…" />
        <Btn title="Save" onPress={save} loading={busy} />
      </Card>

      <Card>
        <H2>Entries</H2>
        {rows.length === 0 ? <Empty text="No entries in this period." icon="cash-outline" /> : null}
        {rows.map((r, i) => (
          <View key={r.id}>
            {i > 0 ? <Divider /> : null}
            <Row>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700' }}>{r.note || (r.income ? 'Income' : 'Expense')}</Text>
                <Muted>{prettyDate(r.log_date)}</Muted>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {r.income ? <Text style={{ color: c.accent, fontWeight: '800' }}>+{fmtMoney(r.income)}</Text> : null}
                {r.expenses ? <Text style={{ color: c.danger, fontWeight: '800' }}>-{fmtMoney(r.expenses)}</Text> : null}
              </View>
              <IconBtn name="trash-outline" color={c.danger} onPress={() => remove(r)} label="Delete entry" />
            </Row>
          </View>
        ))}
      </Card>
      <Btn title="Refresh" variant="ghost" icon="refresh" onPress={reload} />
    </>
  );
}

/* ---------------- Debts: who owes me, who I owe ---------------- */
function Debts() {
  const c = useTheme();
  const { session } = useAuth();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [showSettled, setShowSettled] = useState(false);
  const [dir, setDir] = useState<Debt['direction']>('owed_to_me');
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [due, setDue] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { reload } = useLoader(async () => {
    const res = await supabase.from('debts').select('*').order('created_at', { ascending: false });
    setDebts(must(res));
  }, []);

  const open = debts.filter((d) => !d.is_settled);
  const owedToMe = sum(open.filter((d) => d.direction === 'owed_to_me'), (d) => d.amount);
  const iOwe = sum(open.filter((d) => d.direction === 'i_owe'), (d) => d.amount);
  // per-person net: + they owe me, - I owe them
  const people = new Map<string, number>();
  for (const d of open) people.set(d.person, (people.get(d.person) ?? 0) + (d.direction === 'owed_to_me' ? 1 : -1) * Number(d.amount));

  const reset = () => {
    setPerson('');
    setAmount('');
    setNote('');
    setDue(null);
    setEditingId(null);
  };

  const save = async () => {
    const a = num(amount);
    if (!person.trim()) return notify('Who is it?');
    if (a <= 0) return notify('Enter an amount');
    setBusy(true);
    const row = { person: person.trim(), amount: a, direction: dir, note: note.trim() || null, due_date: due };
    const res = editingId
      ? await supabase.from('debts').update(row).eq('id', editingId)
      : await supabase.from('debts').insert({ ...row, user_id: session!.user.id });
    setBusy(false);
    if (res.error) return notify('Save failed', res.error.message);
    toast(dir === 'owed_to_me' ? `${person.trim()} owes you ${fmtMoney(a)}` : `You owe ${person.trim()} ${fmtMoney(a)}`, { icon: 'swap-horizontal' });
    reset();
    reload();
  };

  const settle = async (d: Debt) => {
    const is_settled = !d.is_settled;
    setDebts((ds) => ds.map((x) => (x.id === d.id ? { ...x, is_settled } : x)));
    const { error } = await supabase.from('debts').update({ is_settled, settled_at: is_settled ? new Date().toISOString() : null }).eq('id', d.id);
    if (error) return notify('Failed', error.message);
    if (is_settled) toast('Settled ✓', { icon: 'checkmark-done' });
  };
  const remove = async (d: Debt) => {
    if (!(await confirmAsync(`Delete this debt with ${d.person}?`))) return;
    const { error } = await supabase.from('debts').delete().eq('id', d.id);
    if (error) return notify('Delete failed', error.message);
    setDebts((ds) => ds.filter((x) => x.id !== d.id));
  };
  const edit = (d: Debt) => {
    setEditingId(d.id);
    setDir(d.direction);
    setPerson(d.person);
    setAmount(String(d.amount));
    setNote(d.note ?? '');
    setDue(d.due_date);
  };

  const t = today();
  const list = debts.filter((d) => showSettled || !d.is_settled);

  return (
    <>
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        <Stat label="Owed to me" value={fmtMoney(owedToMe)} icon="arrow-down-circle-outline" tone="good" />
        <Stat label="I owe" value={fmtMoney(iOwe)} icon="arrow-up-circle-outline" tone={iOwe ? 'bad' : 'neutral'} />
        <Stat label="Net" value={fmtMoney(owedToMe - iOwe)} icon="swap-horizontal-outline" tone={owedToMe - iOwe >= 0 ? 'good' : 'bad'} />
      </Row>

      {people.size ? (
        <Card>
          <H2>By person</H2>
          {[...people.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([name, v]) => (
            <Row key={name} style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: c.text, fontWeight: '700' }}>{name}</Text>
              <Text style={{ color: v >= 0 ? c.accent : c.danger, fontWeight: '800' }}>
                {v >= 0 ? `owes you ${fmtMoney(v)}` : `you owe ${fmtMoney(-v)}`}
              </Text>
            </Row>
          ))}
        </Card>
      ) : null}

      <Card>
        <H2>{editingId ? 'Edit debt' : 'New debt'}</H2>
        <Segmented<Debt['direction']>
          value={dir}
          onChange={setDir}
          options={[
            { value: 'owed_to_me', label: 'Someone owes me' },
            { value: 'i_owe', label: 'I owe someone' },
          ]}
        />
        <Row gap={10}>
          <Field containerStyle={{ flex: 1.4 }} label="Person" value={person} onChangeText={setPerson} placeholder="Name" autoCapitalize="words" />
          <Field containerStyle={{ flex: 1 }} label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" />
        </Row>
        {people.size ? (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {[...people.keys()].slice(0, 8).map((n) => (
              <Pressable key={n} onPress={() => setPerson(n)} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, backgroundColor: c.cardAlt }}>
                <Text style={{ color: c.text, fontSize: 12, fontWeight: '600' }}>{n}</Text>
              </Pressable>
            ))}
          </Row>
        ) : null}
        <Field label="Note" value={note} onChangeText={setNote} placeholder="What for? e.g. dinner, rent share" />
        <DateField label="Pay back by (optional)" value={due} onChange={setDue} placeholder="No deadline" clearable />
        <Row>
          <Btn title={editingId ? 'Update' : 'Save'} icon="checkmark" onPress={save} loading={busy} style={{ flex: 1 }} />
          {editingId ? <Btn title="Cancel" variant="secondary" onPress={reset} /> : null}
        </Row>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Debts</H2>
          <Pressable onPress={() => setShowSettled(!showSettled)}>
            <Text style={{ color: c.accent, fontWeight: '700', fontSize: 13 }}>{showSettled ? 'Hide settled' : 'Show settled'}</Text>
          </Pressable>
        </Row>
        {list.length === 0 ? <Empty text="No open debts. Clean slate." icon="happy-outline" /> : null}
        {list.map((d, i) => {
          const mine = d.direction === 'owed_to_me';
          const col = mine ? c.accent : c.danger;
          const late = !d.is_settled && d.due_date && d.due_date < t;
          return (
            <View key={d.id}>
              {i > 0 ? <Divider /> : null}
              <Row gap={10} style={{ opacity: d.is_settled ? 0.5 : 1 }}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: tint(col, 0.15), alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={mine ? 'arrow-down' : 'arrow-up'} size={17} color={col} />
                </View>
                <Pressable onPress={() => edit(d)} style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '800', textDecorationLine: d.is_settled ? 'line-through' : 'none' }}>
                    {mine ? `${d.person} owes you` : `You owe ${d.person}`}
                  </Text>
                  <Muted>
                    {d.note ? `${d.note} · ` : ''}
                    {d.due_date ? `${late ? 'overdue · ' : 'by '}${prettyDate(d.due_date)}` : prettyDate(d.created_at.slice(0, 10))}
                  </Muted>
                </Pressable>
                <Text style={{ color: col, fontWeight: '900' }}>{fmtMoney(Number(d.amount))}</Text>
                <IconBtn name={d.is_settled ? 'arrow-undo-outline' : 'checkmark-done-outline'} color={c.accent} onPress={() => settle(d)} label="Settle" />
                <IconBtn name="trash-outline" color={c.danger} onPress={() => remove(d)} label="Delete" />
              </Row>
            </View>
          );
        })}
      </Card>
    </>
  );
}
