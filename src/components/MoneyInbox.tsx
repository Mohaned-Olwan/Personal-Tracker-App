// Money → "To review": transactions read from bank SMS. Nothing is added to income/spending until the user taps Add.
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BankSmsSetup } from '@/components/BankSmsSetup';
import { WalletPicker } from '@/components/WalletManager';
import { loadWallets, walletsFor, type Wallet } from '@/lib/wallets';
import { toast } from '@/components/motion';
import { Btn, Card, Empty, Field, H2, IconBtn, Muted, notify, num, Row, Segmented } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { toYMD, prettyDate } from '@/lib/date';
import { uuid } from '@/lib/offline';
import { sendPasted, smsReadable, syncSms } from '@/lib/sms';
import { fmtMoney } from '@/lib/stats';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import type { MoneyInbox as Item } from '@/lib/types';
import { must, useLoader } from '@/lib/useLoader';

const noteOf = (i: Item, merchant?: string) => {
  const m = (merchant ?? i.merchant ?? i.sender ?? '').trim();
  const cur = i.currency && i.currency !== 'EGP' ? ` (${i.currency})` : '';
  return `${m || 'Bank SMS'}${cur}`;
};

export function MoneyInbox({ onChanged }: { onChanged?: (pending: number) => void }) {
  const c = useTheme();
  const { session, profile } = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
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
  const ambiguous = (i: Item) => walletsFor(i.sender, i.card, wallets).length > 1;

  const add = async (i: Item, o?: { amount: number; direction: 'in' | 'out'; note: string }, walletId?: string | null) => {
    const amount = o?.amount ?? Number(i.amount ?? 0);
    const direction = o?.direction ?? i.direction;
    if (!amount || !direction) return notify('Enter the amount and choose money in or out');
    const id = uuid();
    const { error } = await supabase.from('finance').insert({
      id, user_id: session!.user.id, log_date: toYMD(new Date(i.occurred_at)),
      income: direction === 'in' ? amount : 0, expenses: direction === 'out' ? amount : 0, note: o?.note ?? noteOf(i),
      wallet_id: walletId !== undefined ? walletId : autoWallet(i),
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
    // messages that match more than one wallet stay here until the user picks one
    const ready = (items ?? []).filter((i) => i.status === 'pending' && i.amount && i.direction && !ambiguous(i));
    const waiting = (items ?? []).filter((i) => i.status === 'pending' && i.amount && i.direction && ambiguous(i)).length;
    if (!ready.length) return notify('Pick a wallet first', 'These messages match more than one wallet. Choose one on each.');
    const ids = new Set(ready.map((i) => i.id));
    setItems((xs) => {
      const n = (xs ?? []).filter((x) => !ids.has(x.id));
      onChanged?.(n.length);
      return n;
    });
    toast(`Adding ${ready.length} entries in the background${waiting ? `. ${waiting} need a wallet` : ''}`, { icon: 'cloud-upload' });
    (async () => {
      let done = 0;
      try {
        for (let k = 0; k < ready.length; k += 200) {
          const part = ready.slice(k, k + 200);
          const rows = part.map((i) => ({
            id: uuid(), user_id: session!.user.id, log_date: toYMD(new Date(i.occurred_at)),
            income: i.direction === 'in' ? Number(i.amount) : 0, expenses: i.direction === 'out' ? Number(i.amount) : 0, note: noteOf(i),
            wallet_id: autoWallet(i),
          }));
          const { error: e1 } = await supabase.from('finance').insert(rows);
          if (e1) throw e1;
          const { error: e2 } = await supabase.from('money_inbox').upsert(part.map((i, n) => ({ ...i, status: 'added', finance_id: rows[n].id, wallet_id: rows[n].wallet_id })), { onConflict: 'id' });
          if (e2) throw e2;
          done += part.length;
        }
        toast(`Added ${done} entries to Money`, { icon: 'checkmark-done' });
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

  const pending = (items ?? []).filter((i) => i.status === 'pending' && i.amount && i.direction && !ambiguous(i));

  return (
    <>
      {showSetup || !profile?.sms_enabled ? <BankSmsSetup compact /> : null}

      {syncing ? <Muted>Checking new bank messages…</Muted> : null}
      {items && !items.length ? <Empty text="Nothing to review. New bank messages will show up here" icon="checkmark-done-outline" /> : null}
      {pending.length > 1 ? <Btn title={`Add all ${pending.length}`} icon="checkmark-done" onPress={addAll} disabled={busy} /> : null}

      {(items ?? []).slice(0, limit).map((i) => <InboxCard key={i.id} i={i} onAdd={add} onDismiss={dismiss} wallets={wallets} />)}
      {(items?.length ?? 0) > limit ? <Btn variant="ghost" title={`Show ${Math.min(30, items!.length - limit)} more (${items!.length - limit} left)`} onPress={() => setLimit(limit + 30)} /> : null}

      <Card>
        <H2>Paste a bank message</H2>
        <Muted>Copy an SMS or notification from your bank and paste it here. Kai reads the amount for you.</Muted>
        <Field value={paste} onChangeText={setPaste} placeholder="e.g. Your card **1234 was charged EGP 250.00 at TALABAT" multiline />
        <Btn title="Read it" icon="sparkles-outline" variant="ghost" onPress={sendPaste} disabled={busy || !paste.trim()} />
      </Card>
      <Row style={{ justifyContent: 'center' }} gap={24}>
        <Pressable onPress={reload}><Muted>Refresh</Muted></Pressable>
        {profile?.sms_enabled ? <Pressable onPress={() => setShowSetup(!showSetup)}><Muted>{showSetup ? 'Hide setup' : 'Bank SMS setup'}</Muted></Pressable> : null}
      </Row>
    </>
  );
}

function InboxCard({ i, onAdd, onDismiss, wallets }: {
  i: Item; wallets: Wallet[];
  onAdd: (i: Item, o?: { amount: number; direction: 'in' | 'out'; note: string }, walletId?: string | null) => Promise<void>;
  onDismiss: (i: Item) => void;
}) {
  const c = useTheme();
  const matches = walletsFor(i.sender, i.card, wallets);
  const [wallet, setWallet] = useState<string | null>(matches.length === 1 ? matches[0].id : null);
  const needPick = matches.length > 1 && !wallet;
  React.useEffect(() => {
    if (matches.length === 1) setWallet(matches[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets.length]);
  const addIt = (o?: { amount: number; direction: 'in' | 'out'; note: string }) =>
    needPick ? notify('Which wallet?', `This message matches ${matches.map((m) => m.name).join(' and ')}. Pick one.`) : onAdd(i, o, wallets.length ? wallet : undefined);
  const unread = i.status === 'unparsed' || !i.amount || !i.direction;
  const [edit, setEdit] = useState(unread);
  const [amount, setAmount] = useState(i.amount ? String(i.amount) : '');
  const [dir, setDir] = useState<'in' | 'out'>(i.direction ?? 'out');
  const [note, setNote] = useState(noteOf(i));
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
      {edit ? (
        <>
          <Segmented<'in' | 'out'> value={dir} onChange={setDir} options={[{ value: 'out', label: 'Money out' }, { value: 'in', label: 'Money in' }]} />
          <Row gap={8}>
            <Field containerStyle={{ flex: 1 }} value={amount} onChangeText={setAmount} placeholder="Amount" keyboardType="decimal-pad" />
            <Field containerStyle={{ flex: 2 }} value={note} onChangeText={setNote} placeholder="Note" />
          </Row>
          <Row gap={8}>
            <Btn small title="Add" icon="add" style={{ flex: 1 }} onPress={() => addIt({ amount: num(amount), direction: dir, note: note.trim() || noteOf(i) })} />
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
