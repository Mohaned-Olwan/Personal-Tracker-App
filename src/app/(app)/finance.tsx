import Ionicons from '@expo/vector-icons/Ionicons';
import { ChipRow } from '@/components/ChipRow';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/typography';
import { chooseAsync } from '@/components/ChoiceHost';
import { BankSmsSetup } from '@/components/BankSmsSetup';
import { MoneyInbox } from '@/components/MoneyInbox';
import { SettingsSheet, WithGear } from '@/components/SettingsSheet';
import { WalletDot, WalletManager, WalletPicker } from '@/components/WalletManager';
import { loadWallets, type Wallet } from '@/lib/wallets';
import { CURRENCIES } from '@/lib/fx';
import { toast } from '@/components/motion';
import { DateField } from '@/components/pickers';
import {
  Btn,
  Card,
  Chip,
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
import { addDays, fiscalMonth, prettyDate, today } from '@/lib/date';
import { fmtMoney, sum } from '@/lib/stats';
import { uuid } from '@/lib/offline';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import type { Debt, FinanceRow } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

type Period = '7d' | '30d' | 'month' | 'all';

function periodStart(p: Period, monthStart: number): string | null {
  const t = today();
  if (p === '7d') return addDays(t, -6);
  if (p === '30d') return addDays(t, -29);
  if (p === 'month') return fiscalMonth(monthStart, t).start;
  return null;
}
const ord = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const short = (ymd: string) => new Date(ymd + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

type Tab = 'money' | 'inbox' | 'debts';

export default function FinanceScreen() {
  const { profile, updateProfile } = useAuth();
  const [tab, setTab] = useState<Tab>('money');
  const [inboxCount, setInboxCount] = useState(0);
  const [sheet, setSheet] = useState<null | 'settings' | 'newWallet'>(null);
  const [version, setVersion] = useState(0); // bumps after settings change, so lists reload
  const bump = () => setVersion((v) => v + 1);
  useLoader(async () => {
    const { count } = await supabase.from('money_inbox').select('id', { count: 'exact', head: true }).in('status', ['pending', 'unparsed']);
    setInboxCount(count ?? 0);
  }, []);
  return (
    <Screen>
      <WithGear onGear={() => setSheet('settings')}>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'money', label: 'Entries' },
            { value: 'inbox', label: inboxCount ? `To review · ${inboxCount}` : profile?.sms_enabled ? 'To review' : 'From SMS' },
            { value: 'debts', label: 'Debts' },
          ]}
        />
      </WithGear>
      {tab === 'money' ? <Finance key={version} onAddWallet={() => setSheet('newWallet')} /> : tab === 'inbox' ? <MoneyInbox key={version} onChanged={setInboxCount} /> : <Debts />}
      <SettingsSheet visible={!!sheet} onClose={() => { setSheet(null); bump(); }} title={sheet === 'newWallet' ? 'New wallet' : 'Money settings'}>
        {sheet ? (
          <MoneySettings
            startNewWallet={sheet === 'newWallet'}
            onWalletSaved={sheet === 'newWallet' ? () => { setSheet(null); bump(); } : undefined}
            monthStart={profile?.money_month_start ?? 1}
            setMonthStart={(n) => updateProfile({ money_month_start: n }).catch((e) => notify('Could not save', e?.message))}
            onDeleted={bump}
          />
        ) : null}
      </SettingsSheet>
    </Screen>
  );
}

function Finance({ onAddWallet }: { onAddWallet: () => void }) {
  const c = useTheme();
  const { session, profile } = useAuth();
  const monthStart = profile?.money_month_start ?? 1;
  const fm = fiscalMonth(monthStart);
  const [period, setPeriod] = useState<Period>('month');
  const [rows, setRows] = useState<FinanceRow[]>([]);
  const [date, setDate] = useState(today());
  const [income, setIncome] = useState('');
  const [expenses, setExpenses] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<FinanceRow | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [wf, setWf] = useState<string>('all'); // wallet filter: 'all' | 'none' | wallet id
  const [formWallet, setFormWallet] = useState<string | null>(null);
  const [listLimit, setListLimit] = useState(50); // long lists render in pages so scrolling stays smooth

  const { refreshing, reload } = useLoader(async () => {
    loadWallets().then(setWallets).catch(() => {});
    let q = supabase.from('finance').select('*').order('log_date', { ascending: false }).order('created_at', { ascending: false });
    const s = periodStart(period, monthStart);
    if (s) q = q.gte('log_date', s);
    if (period === 'month') q = q.lte('log_date', fm.end);
    setRows(must(await q.limit(1000)));
  }, [period, monthStart]);

  const shown = wf === 'all' ? rows : rows.filter((r) => (wf === 'none' ? !r.wallet_id : r.wallet_id === wf));
  const walletOf = (id?: string | null) => wallets.find((w) => w.id === id);
  const totalIn = sum(shown, (r) => r.income);
  const totalOut = sum(shown, (r) => r.expenses);
  const net = totalIn - totalOut;

  const save = async () => {
    const i = num(income);
    const e = num(expenses);
    if (!i && !e) return notify('Enter income or an expense');
    setBusy(true);
    const row = { log_date: date, income: i, expenses: e, note: note.trim() || null, wallet_id: wallets.length ? formWallet : (editing?.wallet_id ?? null) };
    const { error } = editing
      ? await supabase.from('finance').update(row).eq('id', editing.id)
      : await supabase.from('finance').insert({ ...row, user_id: session!.user.id });
    setBusy(false);
    if (error) return notify('Save failed', error.message);
    toast(editing ? 'Entry updated' : i ? `+${fmtMoney(i)} income logged` : `-${fmtMoney(e)} expense logged`, { icon: 'wallet' });
    clearForm();
    reload();
  };

  const clearForm = () => {
    setEditing(null);
    setIncome('');
    setExpenses('');
    setNote('');
    setDate(today());
    setFormWallet(wf !== 'all' && wf !== 'none' ? wf : null);
  };
  const startEdit = (r: FinanceRow) => {
    setEditing(r);
    setDate(r.log_date);
    setIncome(r.income ? String(r.income) : '');
    setExpenses(r.expenses ? String(r.expenses) : '');
    setNote(r.note ?? '');
    setFormWallet(r.wallet_id ?? null);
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
      <ChipRow>
        {wallets.length ? <Chip label="All wallets" active={wf === 'all'} onPress={() => setWf('all')} /> : null}
        {wallets.map((w) => <Chip key={w.id} label={w.name} active={wf === w.id} onPress={() => { setWf(w.id); if (!editing) setFormWallet(w.id); }} />)}
        {wallets.length && rows.some((r) => !r.wallet_id) ? <Chip label="No wallet" active={wf === 'none'} onPress={() => setWf('none')} /> : null}
        <Chip label={wallets.length ? 'Wallet' : 'Add wallet'} icon="add" onPress={onAddWallet} />
      </ChipRow>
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
      <Muted>
        {period === 'month' ? `Money month: ${short(fm.start)} – ${short(fm.end)}${monthStart === 1 ? '' : ` (starts on the ${ord(monthStart)})`} · ` : ''}Amounts in {profile?.currency ?? 'EGP'}
      </Muted>
      <Row gap={12} style={{ flexWrap: 'wrap' }}>
        <Stat label="Income" value={fmtMoney(totalIn)} icon="arrow-down-circle-outline" tone="good" />
        <Stat label="Expenses" value={fmtMoney(totalOut)} icon="arrow-up-circle-outline" tone="bad" />
        <Stat label="Net balance" value={fmtMoney(net)} icon="wallet-outline" tone={net >= 0 ? 'good' : 'bad'} />
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{editing ? 'Edit entry' : 'Add entry'}</H2>
          {editing ? <Btn small title="Cancel" variant="ghost" onPress={clearForm} /> : null}
        </Row>
        <DateStepper date={date} onChange={setDate} />
        <Row gap={12}>
          <Field containerStyle={{ flex: 1 }} label="Income" value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder="0" />
          <Field containerStyle={{ flex: 1 }} label="Expenses" value={expenses} onChangeText={setExpenses} keyboardType="decimal-pad" placeholder="0" />
        </Row>
        <Field label="Note" value={note} onChangeText={setNote} placeholder="Salary, groceries, delivery…" />
        <WalletPicker wallets={wallets} value={formWallet} onChange={setFormWallet} />
        <Btn title={editing ? 'Save changes' : 'Save'} onPress={save} loading={busy} />
      </Card>

      <Card>
        <H2>Entries</H2>
        {shown.length ? <Muted>Tap an entry to edit it</Muted> : null}
        {shown.length === 0 ? <Empty text="No entries in this period" icon="cash-outline" /> : null}
        {shown.slice(0, listLimit).map((r, i) => (
          <View key={r.id}>
            {i > 0 ? <Divider /> : null}
            <Row style={editing?.id === r.id ? { backgroundColor: tint(c.accent, 0.08), borderRadius: 8 } : undefined}>
              <Pressable style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }} onPress={() => startEdit(r)} accessibilityLabel="Edit entry">
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '500' }}>{r.note || (r.income ? 'Income' : 'Expense')}</Text>
                <Row gap={6}>
                  {walletOf(r.wallet_id) ? <WalletDot color={walletOf(r.wallet_id)!.color} /> : null}
                  <Muted>{prettyDate(r.log_date)}{walletOf(r.wallet_id) && wf === 'all' ? ` · ${walletOf(r.wallet_id)!.name}` : ''}</Muted>
                </Row>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {r.income ? <Text style={{ color: c.accent, fontWeight: '600' }}>+{fmtMoney(r.income)}</Text> : null}
                {r.expenses ? <Text style={{ color: c.danger, fontWeight: '600' }}>-{fmtMoney(r.expenses)}</Text> : null}
              </View>
              </Pressable>
              <IconBtn name="trash-outline" color={c.danger} onPress={() => remove(r)} label="Delete entry" />
            </Row>
          </View>
        ))}
        {shown.length > listLimit ? <Btn small variant="ghost" title={`Show more (${shown.length - listLimit} left)`} onPress={() => setListLimit(listLimit + 50)} /> : null}
      </Card>
      <Btn title="Refresh" variant="ghost" icon="refresh" onPress={reload} />
    </>
  );
}

/* ---------------- Money settings (gear sheet): wallets, money month, bulk delete, bank SMS ---------------- */
function MoneySettings({ monthStart, setMonthStart, onDeleted, startNewWallet, onWalletSaved }: {
  monthStart: number; setMonthStart: (n: number) => void; onDeleted: () => void; startNewWallet?: boolean; onWalletSaved?: () => void;
}) {
  const c = useTheme();
  const { session, profile, updateProfile } = useAuth();
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fm = fiscalMonth(monthStart);
  useLoader(async () => setWallets(await loadWallets()), []);
  const walletsChanged = () => (onWalletSaved ? onWalletSaved() : loadWallets().then(setWallets));

  const del = async (all: boolean) => {
    if (!all && (!from || !to)) return notify('Pick both dates first');
    const a = !all && from! > to! ? to! : from!;
    const b = !all && from! > to! ? from! : to!;
    let cq = supabase.from('finance').select('id', { count: 'exact', head: true }).eq('user_id', session!.user.id);
    if (!all) cq = cq.gte('log_date', a).lte('log_date', b);
    const { count } = await cq;
    if (!count) return notify(all ? 'No entries to delete' : 'No entries in that range');
    const what = all ? `all ${count} money entries` : `${count} ${count === 1 ? 'entry' : 'entries'} from ${prettyDate(a)} to ${prettyDate(b)}`;
    if (!(await confirmAsync(`Delete ${what}?`, 'This can’t be undone. Debts linked to these entries stay, they just lose the link.', 'Delete'))) return;
    setBusy(true);
    let dq = supabase.from('finance').delete().eq('user_id', session!.user.id);
    if (!all) dq = dq.gte('log_date', a).lte('log_date', b);
    const { error } = await dq;
    setBusy(false);
    if (error) return notify('Delete failed', error.message);
    toast(`Deleted ${count} ${count === 1 ? 'entry' : 'entries'}`, { icon: 'trash' });
    setFrom(null);
    setTo(null);
    onDeleted();
  };

  if (startNewWallet) return <WalletManager wallets={wallets} onChanged={walletsChanged} startNew />;
  const cur = profile?.currency ?? 'EGP';
  return (
    <>
      <Card>
        <H2>Main currency</H2>
        <Muted>Totals are in this currency. Bank messages in another currency are converted at that day's rate, and you can change the amount before adding.</Muted>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {CURRENCIES.map((k) => (
            <Chip key={k} label={k} active={cur === k} onPress={() => updateProfile({ currency: k }).then(() => toast(`Main currency ${k}`, { icon: 'cash' })).catch((e) => notify('Could not save', e?.message))} />
          ))}
        </Row>
      </Card>
      <Card>
        <H2>Wallets</H2>
        <WalletManager wallets={wallets} onChanged={walletsChanged} />
      </Card>
      <Card>
        <H2>Your money month</H2>
        <Muted>Start your month on payday so "This month" matches your salary cycle.</Muted>
        <Row style={{ justifyContent: 'center' }} gap={20}>
          <IconBtn name="remove-circle-outline" size={30} color={c.text} onPress={() => monthStart > 1 && setMonthStart(monthStart - 1)} label="Earlier day" />
          <View style={{ minWidth: 150, alignItems: 'center' }}>
            <Text style={{ color: c.text, fontSize: 22, fontWeight: '600' }}>Starts on the {ord(monthStart)}</Text>
            <Muted>{short(fm.start)} – {short(fm.end)}</Muted>
          </View>
          <IconBtn name="add-circle-outline" size={30} color={c.text} onPress={() => monthStart < 28 && setMonthStart(monthStart + 1)} label="Later day" />
        </Row>
        {monthStart !== 1 ? <Btn small variant="ghost" title="Back to calendar month (1st)" onPress={() => setMonthStart(1)} /> : null}
      </Card>
      <Card>
        <H2>Delete entries</H2>
        <Row gap={8}>
          <View style={{ flex: 1 }}><DateField label="From" value={from} onChange={setFrom} /></View>
          <View style={{ flex: 1 }}><DateField label="To" value={to} onChange={setTo} /></View>
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Btn small variant="ghost" title="This money month" onPress={() => { setFrom(fm.start); setTo(fm.end); }} />
          <Btn small variant="ghost" title="Last money month" onPress={() => { const p = fiscalMonth(monthStart, addDays(fm.start, -1)); setFrom(p.start); setTo(p.end); }} />
        </Row>
        <Btn title="Delete entries in this range" icon="trash-outline" variant="danger" onPress={() => del(false)} disabled={busy || !from || !to} />
        <Btn small title="Delete ALL money entries" variant="ghost" onPress={() => del(true)} disabled={busy} />
      </Card>
      <BankSmsSetup />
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
    const amt = Number(d.amount);
    // Undo: un-settle, and remove the money entry it created (if any)
    if (d.is_settled) {
      if (d.finance_id) await supabase.from('finance').delete().eq('id', d.finance_id);
      setDebts((ds) => ds.map((x) => (x.id === d.id ? { ...x, is_settled: false, finance_id: null } : x)));
      const { error } = await supabase.from('debts').update({ is_settled: false, settled_at: null, finance_id: null }).eq('id', d.id);
      if (error) return notify('Failed', error.message);
      return toast(d.finance_id ? 'Reopened · balance entry removed' : 'Reopened', { icon: 'arrow-undo' });
    }
    const owedToMe = d.direction === 'owed_to_me';
    const pick = await chooseAsync<'balance' | 'only'>(
      owedToMe ? `${d.person} paid you ${fmtMoney(amt)}?` : `You paid ${d.person} ${fmtMoney(amt)}?`,
      owedToMe ? 'Should this money go into your main balance?' : 'Should this come out of your main balance?',
      [
        owedToMe
          ? { value: 'balance', label: 'Yes, add it to my balance', sub: `Logs +${fmtMoney(amt)} as income today`, primary: true }
          : { value: 'balance', label: 'Yes, take it from my balance', sub: `Logs -${fmtMoney(amt)} as an expense today`, primary: true },
        { value: 'only', label: 'No, just mark it as settled', sub: "Your balance doesn't change" },
      ],
    );
    if (!pick) return;
    let finance_id: string | null = null;
    if (pick === 'balance') {
      finance_id = uuid();
      const { error } = await supabase.from('finance').insert({
        id: finance_id, user_id: session!.user.id, log_date: today(),
        income: owedToMe ? amt : 0, expenses: owedToMe ? 0 : amt,
        note: owedToMe ? `Debt paid back by ${d.person}` : `Paid back ${d.person}`,
      });
      if (error) return notify('Failed', error.message);
    }
    setDebts((ds) => ds.map((x) => (x.id === d.id ? { ...x, is_settled: true, finance_id } : x)));
    const { error } = await supabase.from('debts').update({ is_settled: true, settled_at: new Date().toISOString(), finance_id }).eq('id', d.id);
    if (error) return notify('Failed', error.message);
    toast(pick === 'balance' ? (owedToMe ? `Settled · +${fmtMoney(amt)} to balance` : `Settled · -${fmtMoney(amt)} from balance`) : 'Settled', { icon: 'checkmark-done' });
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
      <Row gap={12} style={{ flexWrap: 'wrap' }}>
        <Stat label="Owed to me" value={fmtMoney(owedToMe)} icon="arrow-down-circle-outline" tone="good" />
        <Stat label="I owe" value={fmtMoney(iOwe)} icon="arrow-up-circle-outline" tone={iOwe ? 'bad' : 'neutral'} />
        <Stat label="Net" value={fmtMoney(owedToMe - iOwe)} icon="swap-horizontal-outline" tone={owedToMe - iOwe >= 0 ? 'good' : 'bad'} />
      </Row>

      {people.size ? (
        <Card>
          <H2>By person</H2>
          {[...people.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([name, v]) => (
            <Row key={name} style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: c.text, fontWeight: '500' }}>{name}</Text>
              <Text style={{ color: v >= 0 ? c.accent : c.danger, fontWeight: '600' }}>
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
        <Row gap={12}>
          <Field containerStyle={{ flex: 1.4 }} label="Person" value={person} onChangeText={setPerson} placeholder="Name" autoCapitalize="words" />
          <Field containerStyle={{ flex: 1 }} label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" />
        </Row>
        {people.size ? (
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {[...people.keys()].slice(0, 8).map((n) => (
              <Pressable key={n} onPress={() => setPerson(n)} style={{ paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8, backgroundColor: c.cardAlt }}>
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
            <Text style={{ color: c.accent, fontWeight: '500', fontSize: 13 }}>{showSettled ? 'Hide settled' : 'Show settled'}</Text>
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
              <Row gap={12} style={{ opacity: d.is_settled ? 0.5 : 1 }}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: tint(col, 0.15), alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={mine ? 'arrow-down' : 'arrow-up'} size={17} color={col} />
                </View>
                <Pressable onPress={() => edit(d)} style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '600', textDecorationLine: d.is_settled ? 'line-through' : 'none' }}>
                    {mine ? `${d.person} owes you` : `You owe ${d.person}`}
                  </Text>
                  <Muted>
                    {d.note ? `${d.note} · ` : ''}
                    {d.due_date ? `${late ? 'overdue · ' : 'by '}${prettyDate(d.due_date)}` : prettyDate(d.created_at.slice(0, 10))}
                  </Muted>
                </Pressable>
                <Text style={{ color: col, fontWeight: '600' }}>{fmtMoney(Number(d.amount))}</Text>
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
