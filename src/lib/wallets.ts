// Wallets: split Money into e.g. Spending and Savings. Bank SMS are routed by sender + card ending.
import { supabase } from './supabase';

export type SmsRule = { sender: string; cards: string[] }; // cards empty = every card from this sender
export type Wallet = { id: string; name: string; color: string; icon: string; sms_rules: SmsRule[]; sort_order: number; created_at: string };

export const WALLET_COLORS = ['#FACC15', '#34D399', '#38BDF8', '#A78BFA', '#F472B6', '#FB923C', '#94A3B8'];

export async function loadWallets(): Promise<Wallet[]> {
  const { data } = await supabase.from('wallets').select('*').order('sort_order').order('created_at');
  return (data ?? []) as Wallet[];
}

const norm = (s?: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');

/** Wallets whose SMS rules match this message (sender, and card ending when the rule lists cards). */
export function walletsFor(sender: string | null, card: string | null, wallets: Wallet[]): Wallet[] {
  const s = norm(sender);
  if (!s) return [];
  return wallets.filter((w) =>
    (w.sms_rules ?? []).some((r) => norm(r.sender) === s && (!r.cards?.length || (!!card && r.cards.includes(card)))),
  );
}

/** What an ending is, read from the message wording (account vs card). */
export type EndingKind = 'account' | 'card';
const kindIn = (text: string, digits: string): EndingKind | undefined => {
  const i = text.indexOf(digits);
  if (i < 0) return undefined;
  const before = text.slice(Math.max(0, i - 40), i).toLowerCase();
  const lastAcct = Math.max(before.lastIndexOf('account'), before.lastIndexOf('a/c'), before.lastIndexOf('acct'), before.lastIndexOf('حساب'), before.lastIndexOf('transfer from'));
  const lastCard = Math.max(before.lastIndexOf('card'), before.lastIndexOf('بطاق'));
  if (lastAcct < 0 && lastCard < 0) return undefined;
  return lastAcct > lastCard ? 'account' : 'card';
};

/** Senders and the account/card endings seen in their messages, for the wallet setup. */
export async function knownCards(extraSenders: string[] = []): Promise<{ sender: string; cards: string[]; kinds: Record<string, EndingKind> }[]> {
  const { data } = await supabase.from('money_inbox').select('sender,card,to_card,kind,preview').not('sender', 'is', null).limit(3000);
  const map = new Map<string, { cards: Set<string>; kinds: Record<string, EndingKind> }>();
  const get = (s: string) => map.get(s) ?? (map.set(s, { cards: new Set(), kinds: {} }), map.get(s)!);
  for (const s of extraSenders) get(s);
  for (const r of (data ?? []) as { sender: string; card: string | null; to_card: string | null; kind: string | null; preview: string | null }[]) {
    const e = get(r.sender);
    for (const d of [r.card, r.to_card]) {
      if (!d) continue;
      e.cards.add(d); // the receiving side of an own transfer is your account/card too
      const k = r.kind === 'self_transfer' && d === r.card ? 'account' : kindIn(r.preview ?? '', d);
      if (k && !e.kinds[d]) e.kinds[d] = k;
    }
  }
  return [...map.entries()]
    .map(([sender, e]) => ({ sender, cards: [...e.cards].sort(), kinds: e.kinds }))
    .sort((a, b) => a.sender.localeCompare(b.sender));
}
