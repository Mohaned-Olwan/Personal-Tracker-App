import React, { useState } from 'react';
import { Text, View } from 'react-native';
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
import { useTheme } from '@/lib/theme';
import type { FinanceRow } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Period = '7d' | '30d' | 'month' | 'all';

function periodStart(p: Period): string | null {
  const t = today();
  if (p === '7d') return addDays(t, -6);
  if (p === '30d') return addDays(t, -29);
  if (p === 'month') return startOfMonth(t);
  return null;
}

export default function Finance() {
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
  };

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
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
    </Screen>
  );
}
