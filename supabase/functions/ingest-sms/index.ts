// =====================================================================
// ingest-sms — bank/wallet SMS → "To review" inbox (Money tab)
//
// Callers:
//   Android app : Authorization: Bearer <user JWT>, JSON { messages: [{ sender, body, at }] }
//   iPhone      : Shortcuts automation → POST ?k=<personal key>, JSON { body, sender? } or plain text
//   App         : { action: "new_key" } with JWT → returns a fresh personal key (shown once)
//
// Parsing order (cheapest first): built-in rules → formats learned before → AI (once per format).
// When the AI reads a new format it also returns a template; if the template re-parses the same
// message to the same amount, it's saved in sms_patterns so that format never needs the AI again.
// Raw SMS text is never stored: only the parsed fields and a short masked preview.
// verify_jwt is off because the iPhone uses a personal key instead; every request is authenticated here.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import { applyTemplate, looksFinancial, normalise, parseSms, templateToRegex, type Parsed } from './parser.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const URL_ = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const sha256 = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('');
const senderKey = (s?: string | null) => (s ?? '').toLowerCase().replace(/^[a-z]{2}-/, '').replace(/[^a-z0-9؀-ۿ]/g, '').slice(0, 40) || 'unknown';
/** Short preview with long digit runs (accounts, phones, refs) masked. */
const preview = (s: string) => normalise(s).replace(/\d{5,}/g, (m) => '•'.repeat(Math.min(4, m.length - 2)) + m.slice(-2)).slice(0, 220);

const AI_DAILY_LIMIT = 40;

async function callLLM(messages: { role: string; content: string }[]): Promise<string> {
  const providers = [1, 2, 3]
    .map((i) => ({ key: Deno.env.get(`AI_KEY_${i}`), url: Deno.env.get(`AI_URL_${i}`), model: Deno.env.get(`AI_MODEL_${i}`) }))
    .filter((p) => p.key && p.url && p.model);
  let last = '';
  for (const p of providers) {
    try {
      const res = await fetch(p.url!, {
        method: 'POST', signal: AbortSignal.timeout(25_000),
        headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: p.model, messages, temperature: 0, response_format: { type: 'json_object' } }),
      });
      if (res.ok) {
        const c = (await res.json())?.choices?.[0]?.message?.content;
        if (typeof c === 'string' && c.trim()) return c;
      }
      last = `${p.model}: ${res.status}`;
    } catch (e) {
      last = (e as Error).message;
    }
  }
  throw new Error(`AI unavailable (${last})`);
}

type AiOut = { is_transaction: boolean; direction?: 'in' | 'out'; amount?: number; currency?: string; merchant?: string; card_last4?: string; template?: string };

async function askAi(body: string, sender: string): Promise<AiOut | null> {
  const raw = await callLLM([
    {
      role: 'system',
      content: `You read bank, card and mobile-wallet SMS from any country and language. Decide if the message reports money that actually moved.
Not transactions: OTPs, promotions, declined/failed payments, statements, due-date reminders, balance-only messages, login alerts.
Return ONLY JSON:
{"is_transaction": bool, "direction": "in"|"out", "amount": number, "currency": "ISO code", "merchant": string|null, "card_last4": string|null,
 "template": the SAME message text with the variable parts replaced by placeholders:
   {amount} (the transaction amount), {currency} (its currency word if it varies), {merchant} (merchant / person / payee),
   {card} (card or account digits), {balance} (balance or limit amounts), {date} (dates/times), {ref} (reference numbers), {any} (anything else that changes)}
"out" = money left the user (purchase, withdrawal, transfer sent, bill, fee). "in" = money arrived (salary, transfer received, refund, deposit).
If it is not a transaction, still return a template of the message so the format can be recognised later.`,
    },
    { role: 'user', content: `Sender: ${sender}\nMessage: ${body}` },
  ]);
  try {
    return JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? raw) as AiOut;
  } catch {
    return null;
  }
}

async function userFromRequest(req: Request, url: URL, body: Record<string, unknown>) {
  const key = url.searchParams.get('k') ?? (typeof body.key === 'string' ? body.key : null);
  if (key) {
    const { data } = await admin.from('sms_keys').select('user_id').eq('key_hash', await sha256(key)).maybeSingle();
    if (!data) return null;
    admin.from('sms_keys').update({ last_used_at: new Date().toISOString() }).eq('user_id', data.user_id).then(() => {});
    return { id: data.user_id as string, via: 'key' as const };
  }
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  const sb = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data } = await sb.auth.getUser();
  return data.user ? { id: data.user.id, via: 'jwt' as const } : null;
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text) return {};
  try {
    const j = JSON.parse(text);
    return typeof j === 'object' && j ? j : { body: String(j) };
  } catch {
    // Shortcuts "Request Body: Form" or plain text
    const f = new URLSearchParams(text);
    if (f.has('body')) return Object.fromEntries(f);
    return { body: text };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = new URL(req.url);
    const body = await readBody(req);
    const user = await userFromRequest(req, url, body);
    if (!user) return json({ error: 'Not signed in or the key is wrong. Make a new key in Kai → Settings → Bank SMS.' }, 401);

    // ---- personal key for the iPhone (JWT only) ----
    if (body.action === 'new_key') {
      if (user.via !== 'jwt') return json({ error: 'forbidden' }, 403);
      const key = `kai_${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
      await admin.from('sms_keys').upsert({ user_id: user.id, key_hash: await sha256(key), created_at: new Date().toISOString(), last_used_at: null });
      return json({ key, url: `${URL_}/functions/v1/ingest-sms?k=${key}` });
    }

    const source = user.via === 'key' ? 'ios' : body.source === 'paste' ? 'paste' : 'android';
    const list: { sender?: string; body: string; at?: number | string }[] = Array.isArray(body.messages)
      ? (body.messages as { sender?: string; body: string; at?: number }[]).slice(0, 300)
      : body.body
        ? [{ sender: String(body.sender ?? url.searchParams.get('s') ?? ''), body: String(body.body), at: body.at as string | undefined }]
        : [];
    if (!list.length) return json({ error: 'No message text received' }, 400);

    // AI budget for this user today
    const since = new Date(Date.now() - 86400_000).toISOString();
    const { count: aiToday } = await admin.from('money_inbox').select('id', { count: 'exact', head: true }).eq('user_id', user.id).like('parser', 'ai%').gte('created_at', since);
    let aiLeft = AI_DAILY_LIMIT - (aiToday ?? 0);

    const debug = url.searchParams.get('debug') === '1';
    const results: { status: string; amount?: number; direction?: string; merchant?: string; tpl?: string }[] = [];
    const hashes: string[] = [];
    const patternCache = new Map<string, { id: string; regex: string | null; direction: string; currency: string | null; hits: number }[]>();

    for (const m of list) {
      const text = String(m.body ?? '').slice(0, 1500);
      if (!text.trim()) continue;
      const sk = senderKey(m.sender);
      const at = m.at ? new Date(typeof m.at === 'number' ? m.at : Date.parse(String(m.at))) : new Date();
      const occurred = Number.isNaN(at.getTime()) ? new Date() : at;
      const hash = await sha256(`${user.id}|${normalise(text)}|${m.at ? Math.floor(occurred.getTime() / 60000) : ''}`);
      hashes.push(hash);

      let parsed: Parsed | null = parseSms(text);
      let parser = parsed ? 'rule' : '';
      let ignoredByPattern = false;

      // learned formats for this sender
      if (!parsed) {
        if (!patternCache.has(sk)) {
          const { data } = await admin.from('sms_patterns').select('id,regex,direction,currency,hits').in('sender_key', [sk, 'any']).limit(200);
          patternCache.set(sk, data ?? []);
        }
        for (const p of patternCache.get(sk)!) {
          if (!p.regex) continue;
          let re: RegExp;
          try { re = new RegExp(p.regex, 'i'); } catch { continue; }
          if (p.direction === 'none') {
            if (re.test(normalise(text))) { ignoredByPattern = true; admin.from('sms_patterns').update({ hits: p.hits + 1 }).eq('id', p.id).then(() => {}); break; }
            continue;
          }
          const r = applyTemplate(re, text, p.direction as 'in' | 'out', p.currency ?? 'EGP');
          if (r) { parsed = r; parser = 'learned'; admin.from('sms_patterns').update({ hits: p.hits + 1 }).eq('id', p.id).then(() => {}); break; }
        }
      }

      // AI, once per new format
      if (!parsed && !ignoredByPattern && looksFinancialLoose(text) && aiLeft > 0) {
        aiLeft--;
        try {
          const ai = await askAi(text, m.sender ?? '');
          if (ai && debug) results.push({ status: 'debug', tpl: ai.template });
          if (ai) {
            const tplRe = ai.template ? templateToRegex(ai.template) : null;
            if (ai.is_transaction && ai.direction && ai.amount && ai.amount > 0) {
              parsed = { direction: ai.direction, amount: Number(ai.amount), currency: (ai.currency || 'EGP').toUpperCase().slice(0, 3), merchant: ai.merchant ?? undefined, card: ai.card_last4 ?? undefined };
              parser = 'ai';
              // keep the format only if it re-reads this message to the same amount
              const check = tplRe ? applyTemplate(tplRe, text, ai.direction, parsed.currency) : null;
              if (tplRe && check && Math.abs(check.amount - parsed.amount) < 0.01) {
                await admin.from('sms_patterns').upsert({ sender_key: sk, template: ai.template!.slice(0, 600), regex: tplRe.source, direction: ai.direction, currency: parsed.currency }, { onConflict: 'sender_key,template' });
                patternCache.delete(sk);
                parser = 'ai+learned';
              }
            } else if (tplRe && tplRe.test(normalise(text))) {
              await admin.from('sms_patterns').upsert({ sender_key: sk, template: ai.template!.slice(0, 600), regex: tplRe.source, direction: 'none' }, { onConflict: 'sender_key,template' });
              patternCache.delete(sk);
              await admin.from('money_inbox').upsert({ user_id: user.id, source, sender: m.sender ?? null, body_hash: hash, status: 'ignored', parser: 'ai-ignore', occurred_at: occurred.toISOString() }, { onConflict: 'user_id,body_hash', ignoreDuplicates: true });
              results.push({ status: 'ignored' });
              continue;
            }
          }
        } catch {
          /* AI down: falls through to "unparsed" so the user can fill it in */
        }
      }

      if (!parsed) {
        // money-looking but unreadable → let the user fill it in; anything else is skipped silently
        if (looksFinancialLoose(text) && !ignoredByPattern) {
          await admin.from('money_inbox').upsert(
            { user_id: user.id, source, sender: m.sender ?? null, body_hash: hash, preview: preview(text), status: 'unparsed', parser: 'none', occurred_at: occurred.toISOString() },
            { onConflict: 'user_id,body_hash', ignoreDuplicates: true },
          );
          results.push({ status: 'unparsed' });
        } else results.push({ status: 'skipped' });
        continue;
      }

      const { error } = await admin.from('money_inbox').upsert(
        {
          user_id: user.id, source, sender: m.sender ?? null, body_hash: hash, preview: preview(text),
          direction: parsed.direction, amount: parsed.amount, currency: parsed.currency, merchant: parsed.merchant ?? null,
          card: parsed.card ?? null, to_card: parsed.to_card ?? null, kind: parsed.kind ?? null, occurred_at: occurred.toISOString(), parser, status: 'pending',
        },
        { onConflict: 'user_id,body_hash', ignoreDuplicates: true },
      );
      results.push(error ? { status: 'error' } : { status: 'pending', amount: parsed.amount, direction: parsed.direction, merchant: parsed.merchant });
    }
    // "Import past messages": bring back items that were dismissed, or added and then deleted from Entries
    let restored = 0;
    if (body.reimport === true && hashes.length) {
      const back = 'status.eq.dismissed,and(status.eq.added,finance_id.is.null)';
      for (let i = 0; i < hashes.length; i += 50) {
        const hs = hashes.slice(i, i + 50);
        const r1 = await admin.from('money_inbox').update({ status: 'pending', finance_id: null }).eq('user_id', user.id).in('body_hash', hs).not('amount', 'is', null).or(back).select('id');
        const r2 = await admin.from('money_inbox').update({ status: 'unparsed', finance_id: null }).eq('user_id', user.id).in('body_hash', hs).is('amount', null).or(back).select('id');
        restored += (r1.data?.length ?? 0) + (r2.data?.length ?? 0);
      }
    }
    const added = results.filter((r) => r.status === 'pending').length;
    // Shortcuts shows this text when "Show result" is on
    return json({ ok: true, added, restored, unparsed: results.filter((r) => r.status === 'unparsed').length, results: user.via === 'key' && !debug ? undefined : results });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

/** Money-ish message (amount + any action word), used to decide whether the AI is worth asking. */
function looksFinancialLoose(t: string) {
  if (looksFinancial(t)) return true;
  const s = normalise(t);
  return /\d[\d,.]*\s?(egp|usd|eur|gbp|aed|sar|inr|kes|ngn|rs\.?|ksh|le|جم|جنيه|ريال|درهم|₹|\$|€|£)|(egp|usd|eur|gbp|aed|sar|inr|kes|ngn|rs\.?|ksh|le|₹|\$|€|£)\s?\d/i.test(s) &&
    !/(otp|verification|رمز التحقق|كود)/i.test(s);
}
