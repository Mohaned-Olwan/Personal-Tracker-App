// Money settings → Wallets: create wallets (e.g. Spending, Savings) and pick which bank SMS go to each,
// by sender and card ending (several cards per wallet allowed).
import { ChipRow } from '@/components/ChipRow';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/typography';
import { toast } from '@/components/motion';
import { Btn, Chip, confirmAsync, Field, Muted, notify, Row } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { tint, useTheme } from '@/lib/theme';
import { knownCards, WALLET_COLORS, type SmsRule, type Wallet } from '@/lib/wallets';

export function WalletDot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

/** Chip row to pick one wallet (or none). */
export function WalletPicker({ wallets, value, onChange, allowNone = true }: { wallets: Wallet[]; value: string | null; onChange: (id: string | null) => void; allowNone?: boolean }) {
  const c = useTheme();
  if (!wallets.length) return null;
  return (
    <ChipRow fadeColor={c.gradient ? undefined : c.card}>
      {allowNone ? <Chip label="No wallet" active={value === null} onPress={() => onChange(null)} /> : null}
      {wallets.map((w) => <Chip key={w.id} label={w.name} active={value === w.id} onPress={() => onChange(w.id)} />)}
    </ChipRow>
  );
}

export function WalletManager({ wallets, onChanged, startNew }: { wallets: Wallet[]; onChanged: () => void; startNew?: boolean }) {
  const c = useTheme();
  const fresh = (n: number): Partial<Wallet> => ({ name: '', color: WALLET_COLORS[n % WALLET_COLORS.length], sms_rules: [] });
  const [editing, setEditing] = useState<Partial<Wallet> | null>(startNew ? fresh(0) : null);

  if (editing) return <WalletEditor bare={startNew} w={editing} onClose={() => (startNew ? onChanged() : setEditing(null))} onSaved={() => { setEditing(null); onChanged(); }} />;

  return (
    <View style={{ gap: 8 }}>
      <Muted>Split your money, e.g. Spending and Savings. Each wallet can take bank SMS from its own senders or cards.</Muted>
      {wallets.map((w) => (
        <Pressable key={w.id} onPress={() => setEditing(w)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: c.cardAlt }}>
          <WalletDot color={w.color} size={10} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '500' }}>{w.name}</Text>
            <Muted style={{ fontSize: 12 }} numberOfLines={1}>
              {w.sms_rules?.length ? w.sms_rules.map((r) => `${r.sender}${r.cards?.length ? ` •${r.cards.join(' •')}` : ''}`).join(' · ') : 'Manual entries only'}
            </Muted>
          </View>
          <Ionicons name="chevron-forward" size={16} color={c.muted} />
        </Pressable>
      ))}
      <Btn small variant="ghost" icon="add" title="New wallet" onPress={() => setEditing(fresh(wallets.length))} />
    </View>
  );
}

function WalletEditor({ w, onClose, onSaved, bare }: { w: Partial<Wallet>; onClose: () => void; onSaved: () => void; bare?: boolean }) {
  const c = useTheme();
  const { profile, session } = useAuth();
  const [name, setName] = useState(w.name ?? '');
  const [color, setColor] = useState(w.color ?? WALLET_COLORS[0]);
  const [rules, setRules] = useState<SmsRule[]>(w.sms_rules ?? []);
  const [sources, setSources] = useState<{ sender: string; cards: string[] }[] | null>(null);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    knownCards(profile?.sms_senders ?? []).then(setSources).catch(() => setSources([]));
  }, [profile?.sms_senders]);

  const ruleOf = (s: string) => rules.find((r) => r.sender === s);
  const toggleSender = (s: string) => setRules((rs) => (ruleOf(s) ? rs.filter((r) => r.sender !== s) : [...rs, { sender: s, cards: [] }]));
  const toggleCard = (s: string, card: string | null) =>
    setRules((rs) => rs.map((r) => {
      if (r.sender !== s) return r;
      if (card === null) return { ...r, cards: [] }; // all cards
      const has = r.cards.includes(card);
      return { ...r, cards: has ? r.cards.filter((x) => x !== card) : [...r.cards, card] };
    }));

  const save = async () => {
    if (!name.trim()) return notify('Give the wallet a name');
    setBusy(true);
    const row = { name: name.trim(), color, sms_rules: rules };
    const { error } = w.id
      ? await supabase.from('wallets').update(row).eq('id', w.id)
      : await supabase.from('wallets').insert({ ...row, user_id: session!.user.id });
    setBusy(false);
    if (error) return notify('Could not save', error.message);
    toast(`${row.name} saved`, { icon: 'wallet' });
    onSaved();
  };

  const remove = async () => {
    if (!w.id || !(await confirmAsync(`Delete the ${w.name} wallet?`, 'Its entries stay in Money, they just won’t belong to a wallet.'))) return;
    const { error } = await supabase.from('wallets').delete().eq('id', w.id);
    if (error) return notify('Delete failed', error.message);
    onSaved();
  };

  return (
    <View style={{ gap: 12 }}>
      {bare ? null : (
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: c.text, fontWeight: '600' }}>{w.id ? 'Edit wallet' : 'New wallet'}</Text>
          <Btn small variant="ghost" title="Cancel" onPress={onClose} />
        </Row>
      )}
      <Field label="Name" value={name} onChangeText={setName} placeholder="Spending, Savings, Business…" />
      <Row gap={10}>
        {WALLET_COLORS.map((col) => (
          <Pressable key={col} onPress={() => setColor(col)} accessibilityLabel={`Colour ${col}`}
            style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: col, borderWidth: 2, borderColor: color === col ? c.text : 'transparent' }} />
        ))}
      </Row>

      <Text style={{ color: c.text, fontWeight: '600' }}>Bank SMS for this wallet</Text>
      {sources === null ? <Muted>Loading senders…</Muted> : null}
      {sources && !sources.length ? <Muted>No bank senders yet. Turn on Bank SMS (Money → To review) and import some messages first.</Muted> : null}
      {(sources ?? []).map((src) => {
        const r = ruleOf(src.sender);
        return (
          <View key={src.sender} style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: r ? tint(color, 0.1) : c.cardAlt }}>
            <Pressable onPress={() => toggleSender(src.sender)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name={r ? 'checkbox' : 'square-outline'} size={20} color={r ? c.accent : c.muted} />
              <Text style={{ color: c.text, fontWeight: '500', flex: 1 }}>{src.sender}</Text>
            </Pressable>
            {r ? (
              src.cards.length ? (
                <>
                  <Muted style={{ fontSize: 12 }}>Which cards? Pick one or more</Muted>
                  <Row gap={8} style={{ flexWrap: 'wrap' }}>
                    <Chip label="All cards" active={!r.cards.length} onPress={() => toggleCard(src.sender, null)} />
                    {src.cards.map((card) => <Chip key={card} label={`•${card}`} active={r.cards.includes(card)} onPress={() => toggleCard(src.sender, card)} />)}
                  </Row>
                </>
              ) : (
                <Muted style={{ fontSize: 12 }}>Every message from {src.sender} goes here. Card endings show up once messages with cards are imported.</Muted>
              )
            ) : null}
          </View>
        );
      })}
      <Muted style={{ fontSize: 12 }}>If one message matches more than one wallet, Kai asks you which one in To review.</Muted>
      <Btn title="Save wallet" onPress={save} loading={busy} />
      {w.id ? <Btn small variant="ghost" title="Delete wallet" onPress={remove} /> : null}
    </View>
  );
}
