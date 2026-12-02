// Wallets: split Money into e.g. Spending and Savings. Bank SMS are routed by sender + card ending.
import { supabase } from './supabase';

export type SmsRule = { sender: string; cards: string[] }; // cards empty = every card from this sender
export type Wallet = { id: string; name: string; color: string; icon: string; sms_rules: SmsRule[]; sort_order: number; created_at: string };

export const WALLET_COLORS = ['#FACC15', '#34D399', '#38BDF8', '#A78BFA', '#F472B6', '#FB923C', '#94A3B8'];

export async function loadWallets(): Promise<Wallet[]> {
  const { data } = await supabase.from('wallets').select('*').order('sort_order').order('created_at');
  return (data ?? []) as Wallet[];
}

/**
 * Same account/card? Banks show different lengths of the same ending ("…8013" in one SMS, "…-013" in another),
 * so the shorter one only has to match the end of the longer one (3 digits at least).
 */
export const sameEnding = (a?: string | null, b?: string | null) => {
  const x = (a ?? '').replace(/\D/g, ''), y = (b ?? '').replace(/\D/g, '');
  if (x.length < 3 || y.length < 3) return false;
  return x.length <= y.length ? y.endsWith(x) : x.endsWith(y);
};

const norm = (s?: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');

/** Wallets whose SMS rules match this message (sender, and card ending when the rule lists cards). */
export function walletsFor(sender: string | null, card: string | null, wallets: Wallet[]): Wallet[] {
  const s = norm(sender);
  if (!s) return [];
  return wallets.filter((w) =>
    (w.sms_rules ?? []).some((r) => norm(r.sender) === s && (!r.cards?.length || (!!card && r.cards.some((c) => sameEnding(c, card))))),
  );
}

/** Senders and the card endings seen in their messages, for the wallet setup. */
export async function knownCards(extraSenders: string[] = []): Promise<{ sender: string; cards: string[] }[]> {
  const { data } = await supabase.from('money_inbox').select('sender,card,to_card').not('sender', 'is', null).limit(3000);
  const map = new Map<string, Set<string>>();
  for (const s of extraSenders) map.set(s, map.get(s) ?? new Set());
  for (const r of (data ?? []) as { sender: string; card: string | null; to_card: string | null }[]) {
    const set = map.get(r.sender) ?? new Set<string>();
    if (r.card) set.add(r.card);
    if (r.to_card) set.add(r.to_card); // the receiving side of an own transfer is your account/card too
    map.set(r.sender, set);
  }
  // "013" and "8013" are the same account: keep the longer ending only
  const merge = (cards: Set<string>) => [...cards].filter((c) => ![...cards].some((o) => o !== c && o.length > c.length && sameEnding(o, c))).sort();
  return [...map.entries()].map(([sender, cards]) => ({ sender, cards: merge(cards) })).sort((a, b) => a.sender.localeCompare(b.sender));
}
