// Money → "To review": transactions read from bank SMS. Nothing is added to income/spending until the user taps Add.
import { ChipRow } from '@/components/ChipRow';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { Text } from '@/components/typography';
import { BankSmsSetup } from '@/components/BankSmsSetup';
import { WalletPicker } from '@/components/WalletManager';
import { loadWallets, walletsFor, type Wallet } from '@/lib/wallets';
import { toast } from '@/components/motion';
import { Btn, Card, Chip, Empty, Field, H2, IconBtn, Muted, notify, num, Row, Segmented } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { toYMD, prettyDate } from '@/lib/date';
import { rateOn, round2 } from '@/lib/fx';
import { uuid } from '@/lib/offline';
import { sendPasted, smsReadable, syncSms } from '@/lib/sms';
import { fmtMoney } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import type { MoneyInbox as Item } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

const noteOf = (i: Item, base = 'EGP', merchant?: string) => {
  const m = (merchant ?? i.merchant ?? i.sender ?? '').trim();
  const cur = i.currency && i.currency !== base && i.amount ? ` (${i.currency} ${fmtMoney(Number(i.amount))})` : '';
  return `${m || 'Bank SMS'}${cur}`;
};
const isForeign = (i: Item, base: string) => !!i.currency && i.currency !== base && !!i.amount;
/** Money moved between two of your own accounts/cards (e.g. account → credit card). */
const isSelf = (i: Item) => i.kind === 'self_transfer' && !!i.to_card;
const oneWallet = (sender: string | null, card: string | null | undefined, ws: Wallet[]) => {
  const m = walletsFor(sender, card ?? null, ws);
  return m.length === 1 ? m[0].id : null;
};
/** Both sides of an own transfer: money out of the source, money in to the destination (they cancel in one wallet). */
const selfRows = (i: Item, uid: string, amount: number, from: string | null, to: string | null, fx?: Fx) => [
  { id: uuid(), user_id: uid, log_date: toYMD(new Date(i.occurred_at)), income: 0, expenses: amount, note: `Transfer to •${i.to_card}${i.card ? ` from •${i.card}` : ''}`, wallet_id: from, ...(fx ?? {}) },
  { id: uuid(), user_id: uid, log_date: toYMD(new Date(i.occurred_at)), income: amount, expenses: 0, note: `Transfer from •${i.card ?? 'account'} to •${i.to_card}`, wallet_id: to, ...(fx ?? {}) },
];

type Fx = { orig_amount: number; orig_currency: string; fx_rate: number | null };
type AddOpts = { amount: number; direction: 'in' | 'out'; note: string; fx?: Fx };

export function MoneyInbox({ onChanged }: { onChanged?: (pending: number) => void }) {
  const c = useTheme();
  const { session, profile } = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const base = profile?.currency ?? 'EGP';
  const [wf, setWf] = useState<string>('all'); // wallet filter
  const [syncing, setSyncing] = useState(false);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSetup, setShowSetup] = useState(!profile?.sms_enabled);
  const [wallets, setWallets] = useState<Wallet[]>([]);

  const load = async () => {
    const rows = must(
      await supabase.from('money_inbox').select('*').in('status', ['pending', 'unparsed']).order('occurred_at', { ascending: false }).limit(300),
    ) as Item[];
    setItems(rows);
    onChanged?.(rows.length);
  };

  const { reload } = useLoader(async () => {
    loadWallets().then(setWallets).catch(() => {});
    await load();
    if (smsReadable && profile?.sms_enabled && profile.sms_senders?.length) {
      setSyncing(true);
      try {
        const r = await syncSms(profile.sms_senders);
        if (r.read) await load();
      } catch {
        /* offline: try next time */
      } finally {
        setSyncing(false);
      }
    }
  }, []);

  const drop = (id: string) => setItems((xs) => {
    const n = (xs ?? []).filter((x) => x.id !== id);
    onChanged?.(n.length);
    return n;
  });

  /** The wallet a message belongs to by its sender/card rules; null if none or more than one match. */
  const autoWallet = (i: Item) => {
    const m = walletsFor(i.sender, i.card, wallets);
    return m.length === 1 ? m[0].id : null;
  };
  const ambiguous = (i: Item) => (isSelf(i) ? false : walletsFor(i.sender, i.card, wallets).length > 1);

  const addSelf = async (i: Item, amount: number, from: string | null, to: string | null, fx?: Fx) => {
    const rows = selfRows(i, session!.user.id, amount, from, to, fx);
    const { error } = await supabase.from('finance').insert(rows);
    if (error) return notify('Could not add', error.message);
    await supabase.from('money_inbox').update({ status: 'added', finance_id: rows[0].id, wallet_id: from }).eq('id', i.id);
    drop(i.id);
    toast(from && from === to ? 'Transfer added (same wallet, nets to zero)' : `Transfer of ${fmtMoney(amount)} added to both sides`, { icon: 'swap-horizontal' });
  };

  const add = async (i: Item, o?: AddOpts, walletId?: string | null) => {
    const amount = o?.amount ?? Number(i.amount ?? 0);
    const direction = o?.direction ?? i.direction;
    if (!amount || !direction) return notify('Enter the amount and choose money in or out');
    const id = uuid();
    const { error } = await supabase.from('finance').insert({
      id, user_id: session!.user.id, log_date: toYMD(new Date(i.occurred_at)),
      income: direction === 'in' ? amount : 0, expenses: direction === 'out' ? amount : 0, note: o?.note ?? noteOf(i, base),
      wallet_id: walletId !== undefined ? walletId : autoWallet(i),
      ...(o?.fx ?? {}),
    });
    if (error) return notify('Could not add', error.message);
    await supabase.from('money_inbox').update({ status: 'added', finance_id: id, wallet_id: walletId !== undefined ? walletId : autoWallet(i) }).eq('id', i.id);
    drop(i.id);
    toast(direction === 'in' ? `+${fmtMoney(amount)} income added` : `-${fmtMoney(amount)} expense added`, { icon: 'wallet' });
  };

  const dismiss = async (i: Item) => {
    await supabase.from('money_inbox').update({ status: 'dismissed' }).eq('id', i.id);
    drop(i.id);
  };

  /** Adds every readable item at once: the list clears right away and saving happens in the background. */
  const addAll = () => {
    // only what the wallet filter shows; messages that match more than one wallet wait for a choice
    const ready = shown.filter((i) => i.status === 'pending' && i.amount && i.direction && !ambiguous(i));
    const waiting = shown.filter((i) => i.status === 'pending' && i.amount && i.direction && ambiguous(i)).length;
    if (!ready.length) return notify('Pick a wallet first', 'These messages match more than one wallet. Choose one on each.');
    const ids = new Set(ready.map((i) => i.id));
    setItems((xs) => {
      const n = (xs ?? []).filter((x) => !ids.has(x.id));
      onChanged?.(n.length);
      return n;
    });
    toast(`Adding ${ready.length} entries in the background${waiting ? `. ${waiting} need a wallet` : ''}`, { icon: 'cloud-upload' });
    (async () => {
      let done = 0, noRate = 0;
      try {
        // other currencies are converted to the main one at that day's rate (default); no rate = stays for review
        const prepared: { i: Item; row: Record<string, unknown> }[] = [];
        for (const i of ready) {
          let amount = Number(i.amount), fx: Fx | undefined;
          if (isForeign(i, base)) {
            try {
              const r = await rateOn(i.currency!, base, toYMD(new Date(i.occurred_at)));
              fx = { orig_amount: amount, orig_currency: i.currency!, fx_rate: r };
              amount = round2(amount * r);
            } catch {
              noRate++;
              continue;
            }
          }
          if (isSelf(i)) {
            const [a, b] = selfRows(i, session!.user.id, amount, oneWallet(i.sender, i.card, wallets), oneWallet(i.sender, i.to_card, wallets), fx);
            prepared.push({ i, row: a }, { i: { ...i, id: '' } as Item, row: b });
            continue;
          }
          prepared.push({
            i,
            row: {
              id: uuid(), user_id: session!.user.id, log_date: toYMD(new Date(i.occurred_at)),
              income: i.direction === 'in' ? amount : 0, expenses: i.direction === 'out' ? amount : 0, note: noteOf(i, base),
              wallet_id: autoWallet(i), ...(fx ?? {}),
            },
          });
        }
        for (let k = 0; k < prepared.length; k += 200) {
          const part = prepared.slice(k, k + 200);
          const { error: e1 } = await supabase.from('finance').insert(part.map((p) => p.row));
          if (e1) throw e1;
          const marks = part.filter((p) => p.i.id); // the second side of a transfer has no inbox row of its own
          const { error: e2 } = await supabase.from('money_inbox').upsert(marks.map((p) => ({ ...p.i, status: 'added', finance_id: p.row.id, wallet_id: p.row.wallet_id })), { onConflict: 'id' });
          if (e2) throw e2;
          done += part.filter((p) => p.i.id).length;
        }
        toast(`Added ${done} entries to Money${noRate ? `. ${noRate} need an exchange rate, check To review` : ''}`, { icon: 'checkmark-done' });
        if (noRate) load().catch(() => {});
      } catch (e: any) {
        notify(done ? `Added ${done} of ${ready.length}` : 'Add all failed', `${e?.message ?? e}. The rest are back in To review.`);
        load().catch(() => {});
      }
    })();
  };
  const [limit, setLimit] = useState(30);

  const sendPaste = async () => {
    if (!paste.trim()) return;
    setBusy(true);
    try {
      const r = await sendPasted(paste.trim());
      setPaste('');
      toast(r.added ? 'Read it. Check it below' : r.unparsed ? "Couldn't read the amount. Fill it in below" : 'That doesn’t look like a transaction', { icon: 'mail-unread' });
      await load();
    } catch (e: any) {
      notify('Could not send', e?.message);
    } finally {
      setBusy(false);
    }
  };

  const matchIds = (i: Item) => [...new Set([...walletsFor(i.sender, i.card, wallets), ...(isSelf(i) ? walletsFor(i.sender, i.to_card ?? null, wallets) : [])].map((w) => w.id))];
  const shown = (items ?? []).filter((i) => (wf === 'all' ? true : wf === 'none' ? !matchIds(i).length : matchIds(i).includes(wf)));
  const pending = shown.filter((i) => i.status === 'pending' && i.amount && i.direction && !ambiguous(i));
  const countFor = (k: string) => (items ?? []).filter((i) => (k === 'none' ? !matchIds(i).length : matchIds(i).includes(k))).length;

  return (
    <>
      {showSetup || !profile?.sms_enabled ? <BankSmsSetup compact /> : null}

      {syncing ? <Muted>Checking new bank messages…</Muted> : null}
      {wallets.length && items?.length ? (
        <ChipRow>
          <Chip label={`All · ${items.length}`} active={wf === 'all'} onPress={() => setWf('all')} />
          {wallets.map((w) => <Chip key={w.id} label={`${w.name} · ${countFor(w.id)}`} active={wf === w.id} onPress={() => setWf(w.id)} />)}
          {countFor('none') ? <Chip label={`No wallet · ${countFor('none')}`} active={wf === 'none'} onPress={() => setWf('none')} /> : null}
        </ChipRow>
      ) : null}
      {items && !items.length ? <Empty text="Nothing to review. New bank messages will show up here" icon="checkmark-done-outline" /> : null}
      {items?.length && !shown.length ? <Empty text="Nothing to review in this wallet" icon="checkmark-done-outline" /> : null}
      {pending.length > 1 ? <Btn title={`Add all ${pending.length}`} icon="checkmark-done" onPress={addAll} disabled={busy} /> : null}

      {shown.slice(0, limit).map((i) => isSelf(i) ? <SelfCard key={i.id} i={i} wallets={wallets} base={base} onAdd={addSelf} onDismiss={dismiss} /> : <InboxCard key={i.id} i={i} onAdd={add} onDismiss={dismiss} wallets={wallets} base={base} />)}
      {shown.length > limit ? <Btn variant="ghost" title={`Show ${Math.min(30, shown.length - limit)} more (${shown.length - limit} left)`} onPress={() => setLimit(limit + 30)} /> : null}

      <Card>
        <H2>Paste a bank message</H2>
        <Muted>Copy an SMS or notification from your bank and paste it here. Kai reads the amount for you.</Muted>
        <Field value={paste} onChangeText={setPaste} placeholder="e.g. Your card **1234 was charged EGP 250.00 at TALABAT" multiline />
        <Btn title="Read it" icon="sparkles-outline" variant="ghost" onPress={sendPaste} disabled={busy || !paste.trim()} />
      </Card>
      <Pressable onPress={reload}><Muted style={{ textAlign: 'center' }}>Refresh</Muted></Pressable>
    </>
  );
}

function InboxCard({ i, onAdd, onDismiss, wallets, base }: {
  i: Item; wallets: Wallet[]; base: string;
  onAdd: (i: Item, o?: AddOpts, walletId?: string | null) => Promise<void>;
  onDismiss: (i: Item) => void;
}) {
  const c = useTheme();
  // another currency: convert to the main one (default on) at that day's rate, or type your own amount
  const foreign = isForeign(i, base);
  const day = toYMD(new Date(i.occurred_at));
  const [convert, setConvert] = useState(true);
  const [rate, setRate] = useState<number | null>(null);
  const [rateErr, setRateErr] = useState(false);
  const [conv, setConv] = useState('');
  const [custom, setCustom] = useState(false);
  React.useEffect(() => {
    if (!foreign) return;
    let live = true;
    rateOn(i.currency!, base, day)
      .then((r) => { if (live) { setRate(r); setConv((v) => (custom && v ? v : String(round2(Number(i.amount) * r)))); } })
      .catch(() => live && setRateErr(true));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foreign, base, day]);
  const matches = walletsFor(i.sender, i.card, wallets);
  const [wallet, setWallet] = useState<string | null>(matches.length === 1 ? matches[0].id : null);
  const needPick = matches.length > 1 && !wallet;
  React.useEffect(() => {
    if (matches.length === 1) setWallet(matches[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets.length]);
  const addIt = (o?: AddOpts) => {
    if (needPick) return notify('Which wallet?', `This message matches ${matches.map((m) => m.name).join(' and ')}. Pick one.`);
    let opts = o;
    if (foreign) {
      const orig = o?.amount ?? Number(i.amount);
      if (convert) {
        const v = num(conv);
        if (!v) return notify(rateErr ? 'Type the amount' : 'Getting the rate…', rateErr ? `Couldn't get the ${i.currency} rate. Type how much it was in ${base}.` : 'One second, then tap Add again.');
        opts = { amount: v, direction: o?.direction ?? i.direction!, note: o?.note ?? noteOf(i, base), fx: { orig_amount: orig, orig_currency: i.currency!, fx_rate: round2((v / orig) * 10000) / 10000 } };
      } else opts = { amount: orig, direction: o?.direction ?? i.direction!, note: o?.note ?? noteOf(i, base) };
    }
    return onAdd(i, opts, wallets.length ? wallet : undefined);
  };
  const unread = i.status === 'unparsed' || !i.amount || !i.direction;
  const [edit, setEdit] = useState(unread);
  const [amount, setAmount] = useState(i.amount ? String(i.amount) : '');
  const [dir, setDir] = useState<'in' | 'out'>(i.direction ?? 'out');
  const [note, setNote] = useState(noteOf(i, base));
  const [open, setOpen] = useState(false);
  const col = (i.direction ?? dir) === 'in' ? c.accent : c.danger;

  return (
    <Card>
      <Row gap={10}>
        <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(unread ? c.muted : col, 0.15) }}>
          <Ionicons name={unread ? 'help' : i.direction === 'in' ? 'arrow-down' : 'arrow-up'} size={18} color={unread ? c.muted : col} />
        </View>
        <View style={{ flex: 1 }}>
          {unread ? (
            <Text style={{ color: c.text, fontWeight: '600' }}>Couldn’t read this one</Text>
          ) : (
            <Text style={{ color: col, fontWeight: '700', fontSize: 17 }}>
              {i.direction === 'in' ? '+' : '-'}{fmtMoney(Number(i.amount))} {i.currency ?? ''}
            </Text>
          )}
          <Muted numberOfLines={1}>
            {(i.merchant || i.sender || 'Bank SMS')}{i.card ? ` · •${i.card}` : ''} · {prettyDate(toYMD(new Date(i.occurred_at)))}
          </Muted>
        </View>
        <IconBtn name={open ? 'chevron-up' : 'chevron-down'} size={20} color={c.muted} onPress={() => setOpen(!open)} label="Show message" />
      </Row>
      {open || unread ? <Text style={{ color: c.muted, fontSize: 12, backgroundColor: c.cardAlt, padding: 10, borderRadius: 10 }}>{i.preview ?? ''}</Text> : null}
      {wallets.length ? (
        <View style={{ gap: 6 }}>
          {matches.length > 1 ? <Text style={{ color: c.warn, fontSize: 12, fontWeight: '600' }}>Which wallet? {i.card ? `Card •${i.card}` : i.sender} is linked to more than one</Text> : null}
          <WalletPicker wallets={matches.length > 1 ? matches : wallets} value={wallet} onChange={setWallet} allowNone={matches.length <= 1} />
        </View>
      ) : null}
      {foreign && !unread ? (
        <View style={{ gap: 8, backgroundColor: c.cardAlt, borderRadius: 12, padding: 12 }}>
          <Row gap={12}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '500' }}>Convert to {base}</Text>
              <Muted style={{ fontSize: 12 }}>{convert ? 'Adds the converted amount' : `Adds ${fmtMoney(Number(i.amount))} as it is`}</Muted>
            </View>
            <Switch value={convert} onValueChange={setConvert} trackColor={{ true: c.accent, false: c.card }} thumbColor={c.dark ? '#fff' : undefined} />
          </Row>
          {convert ? (
            <>
              <Field value={conv} onChangeText={(v) => { setConv(v); setCustom(true); }} placeholder={rateErr ? `Amount in ${base}` : 'Getting the rate…'} keyboardType="decimal-pad" />
              <Muted style={{ fontSize: 12 }}>
                {rate
                  ? `1 ${i.currency} = ${rate.toFixed(rate < 1 ? 4 : 2)} ${base} on ${prettyDate(day)}${custom ? ' · your amount' : ''}`
                  : rateErr ? `Couldn't get the rate. Type how much it was in ${base}` : 'Getting the rate for that day…'}
              </Muted>
            </>
          ) : null}
        </View>
      ) : null}
      {edit ? (
        <>
          <Segmented<'in' | 'out'> value={dir} onChange={setDir} options={[{ value: 'out', label: 'Money out' }, { value: 'in', label: 'Money in' }]} />
          <Row gap={8}>
            <Field containerStyle={{ flex: 1 }} value={amount} onChangeText={setAmount} placeholder="Amount" keyboardType="decimal-pad" />
            <Field containerStyle={{ flex: 2 }} value={note} onChangeText={setNote} placeholder="Note" />
          </Row>
          <Row gap={8}>
            <Btn small title="Add" icon="add" style={{ flex: 1 }} onPress={() => addIt({ amount: num(amount), direction: dir, note: note.trim() || noteOf(i, base) })} />
            <Btn small title="Dismiss" variant="ghost" style={{ flex: 1 }} onPress={() => onDismiss(i)} />
          </Row>
        </>
      ) : (
        <Row gap={8}>
          <Btn small title="Add" icon="add" style={{ flex: 1 }} onPress={() => addIt()} />
          <Btn small title="Edit" variant="ghost" icon="create-outline" style={{ flex: 1 }} onPress={() => setEdit(true)} />
          <Btn small title="Dismiss" variant="ghost" style={{ flex: 1 }} onPress={() => onDismiss(i)} />
        </Row>
      )}
    </Card>
  );
}

/** Own transfer (account → card): one card, two sides. Pick which wallet each side belongs to. */
function SelfCard({ i, wallets, base, onAdd, onDismiss }: {
  i: Item; wallets: Wallet[]; base: string;
  onAdd: (i: Item, amount: number, from: string | null, to: string | null, fx?: Fx) => Promise<void>;
  onDismiss: (i: Item) => void;
}) {
  const c = useTheme();
  const [from, setFrom] = useState<string | null>(oneWallet(i.sender, i.card, wallets));
  const [to, setTo] = useState<string | null>(oneWallet(i.sender, i.to_card, wallets));
  React.useEffect(() => {
    setFrom(oneWallet(i.sender, i.card, wallets));
    setTo(oneWallet(i.sender, i.to_card, wallets));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets.length]);
  const amount = Number(i.amount ?? 0);
  const same = !!from && from === to;
  return (
    <Card>
      <Row gap={10}>
        <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(c.info, 0.15) }}>
          <Ionicons name="swap-horizontal" size={18} color={c.info} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 17 }}>{fmtMoney(amount)} {i.currency ?? base}</Text>
          <Muted numberOfLines={1}>Between your accounts · •{i.card ?? '?'} → •{i.to_card} · {prettyDate(toYMD(new Date(i.occurred_at)))}</Muted>
        </View>
      </Row>
      {wallets.length ? (
        <>
          <Muted style={{ fontSize: 12 }}>Out of (•{i.card ?? 'account'})</Muted>
          <WalletPicker wallets={wallets} value={from} onChange={setFrom} />
          <Muted style={{ fontSize: 12 }}>Into (•{i.to_card})</Muted>
          <WalletPicker wallets={wallets} value={to} onChange={setTo} />
        </>
      ) : null}
      <Muted style={{ fontSize: 12 }}>
        {same ? 'Same wallet: the two entries cancel out, so your total stays right.' : 'Adds money out of one side and money in to the other.'}
      </Muted>
      <Row gap={8}>
        <Btn small title="Add both sides" icon="swap-horizontal" style={{ flex: 1 }} onPress={() => onAdd(i, amount, from, to)} />
        <Btn small title="Dismiss" variant="ghost" style={{ flex: 1 }} onPress={() => onDismiss(i)} />
      </Row>
    </Card>
  );
}
