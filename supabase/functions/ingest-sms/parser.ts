// Bank / wallet SMS → transaction. Works worldwide on wording + currency, with extra care for
// Arabic/English Egyptian formats. Pure functions (no I/O) so they can be tested on the corpus.
//
// Result: null = not a transaction (OTP, promo, declined, statement, …)
//         { direction, amount, currency, merchant?, card? }

export type Parsed = { direction: 'in' | 'out'; amount: number; currency: string; merchant?: string; card?: string; kind?: string; to_card?: string };

/* ---------- moving money between your own accounts/cards ---------- */
// e.g. "Transfer from 025-172***-013 EGP 229.00- to your Credit Card ending with 2087"
//      "Payment of EGP 500 from your account ***4321 to your credit card ending 2087"
//      "تم تحويل مبلغ ... من حسابك رقم ***013 إلى بطاقتك الائتمانية المنتهية ب 2087"
const lastDigits = (s?: string) => (s ? (s.match(/(\d{3,4})\D*$/)?.[1] ?? undefined) : undefined);
const SELF_TO = /\bto your (?:own )?(?:credit |debit |prepaid )?(?:card|a\/c|acct|account|wallet)(?: no\.?)?\s*(?:ending|ending with|ending in|no\.?|number)?\s*[x*]*\s*(\d{3,4})\b|(?:إلى|الى)\s*(?:بطاقتك|حسابك)[^\d]{0,40}?(\d{3,4})/i;
const SELF_FROM = /\bfrom\s+(?:your\s+)?(?:a\/c|acct|account|card)?(?:\s*no\.?)?\s*([\dxX*][\dxX*\- ]{2,24}\d)|من\s*(?:حسابك|بطاقتك)[^\d]{0,20}?([\dxX*][\dxX*\- ]{2,24}\d)/i;
function selfTransfer(s: string): { from?: string; to: string } | null {
  const to = s.match(SELF_TO);
  if (!to) return null;
  const from = s.match(SELF_FROM);
  // needs a "from" side, or explicit own-account wording
  if (!from && !/(as per your instruction|own account|between your accounts|card payment from your account|بين حساباتك)/i.test(s)) return null;
  return { from: lastDigits(from?.[1] ?? from?.[2]), to: (to[1] ?? to[2])! };
}

const AR_DIGITS: Record<string, string> = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '٫': '.', '٬': ',' };
export const normalise = (s: string) =>
  s.replace(/[٠-٩٫٬]/g, (d) => AR_DIGITS[d]).replace(/[\u200e\u200f\u061c]/g, '').replace(/\s+/g, ' ').trim();

/* ---------- currencies ---------- */
const CUR: [RegExp, string][] = [
  [/^(EGP|E£|L\.?E\.?|LE|جم|ج\.م\.?|جنيه(?:ا|اً)?(?: مصري)?|جنية)$/i, 'EGP'],
  [/^(USD|US\$|\$)$/i, 'USD'], [/^(EUR|€)$/i, 'EUR'], [/^(GBP|£)$/i, 'GBP'],
  [/^(AED|درهم)$/i, 'AED'], [/^(SAR|SR|ر\.س\.?|ريال(?: سعودي)?)$/i, 'SAR'], [/^(KWD|د\.ك)$/i, 'KWD'], [/^QAR$/i, 'QAR'], [/^BHD$/i, 'BHD'],
  [/^OMR$/i, 'OMR'], [/^JOD$/i, 'JOD'], [/^(INR|Rs\.?|₹)$/i, 'INR'], [/^(KES\.?|Kshs?\.?|KSh)$/i, 'KES'], [/^(NGN|₦)$/i, 'NGN'],
  [/^(PKR)$/i, 'PKR'], [/^(ZAR|R)$/, 'ZAR'], [/^(GHS|GH₵)$/i, 'GHS'], [/^(UGX)$/i, 'UGX'], [/^(TZS)$/i, 'TZS'], [/^(TRY|TL|₺)$/i, 'TRY'],
  [/^(MAD)$/i, 'MAD'], [/^(CAD)$/i, 'CAD'], [/^(AUD)$/i, 'AUD'], [/^(SGD)$/i, 'SGD'], [/^(MYR|RM)$/i, 'MYR'], [/^(PHP|₱)$/i, 'PHP'],
];
const CUR_TOKEN =
  "EGP|E£|L\\.?E\\.?|LE|جم|ج\\.م\\.?|جنيه(?:ا|اً)?(?: مصري)?|جنية|USD|US\\$|\\$|EUR|€|GBP|£|AED|درهم|SAR|SR|ر\\.س\\.?|ريال(?: سعودي)?|KWD|د\\.ك|QAR|BHD|OMR|JOD|INR|Rs\\.?|₹|KES\\.?|Kshs?\\.?|KSh|NGN|₦|PKR|GHS|GH₵|UGX|TZS|TRY|TL|₺|MAD|CAD|AUD|SGD|MYR|RM|PHP|₱";
const NUM = '(\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d{1,3})?|\\d{1,3}(?: \\d{3})+(?:\\.\\d{1,3})?|\\d*\\.\\d{1,3}|\\d+(?:\\.\\d{1,3})?)';
const AMT_RE = new RegExp(`(?:(${CUR_TOKEN})\\s?${NUM}|${NUM}\\s?(${CUR_TOKEN})(?![A-Za-z]))`, 'gi');
const curOf = (t: string) => CUR.find(([re]) => re.test(t.trim()))?.[1] ?? 'EGP';
const num = (s: string) => parseFloat(s.replace(/[,\s]/g, ''));

/* ---------- ignore ---------- */
const IGNORE = [
  /\b(otp|one[- ]?time (pass(word|code)?|pin)|verification code|security code|passcode|auth(entication)? code|do not share)\b/i,
  /(رمز التحقق|رمز التفعيل|كود التحقق|كود التفعيل|الرقم السري المؤقت|كلمة المرور|لا تشارك|رمزك)/,
  /\b(declined|failed|unsuccessful|was not (completed|successful)|could not be (processed|completed)|insufficient funds|rejected|blocked|reversed due to failure)\b/i,
  /(مرفوضة|رفض(ت)? العملية|لم تتم|فشل(ت)?|غير ناجحة|رصيد غير كاف)/,
  /\b(statement (is )?(ready|generated|available)|minimum (amount|payment) due|amount due|payment due|due date|bill generated|e-?statement|will be debited|is due)\b/i,
  /(كشف الحساب|الحد الأدنى للسداد|تاريخ الاستحقاق|المبلغ المستحق|مستحق السداد|سيتم خصم)/,
  /\b(win|offer|discount|% off|cashback (on|offer|until)|exclusive|promo|apply now|pre-?approved|eligible for|limited time|get \d+%|enjoy|congratulations|request(ed)? (a|for)|has been requested)\b/i,
  /(عرض|خصم \d+ ?%|اكسب|استمتع|فرصة|مؤهل ل|تهانينا|اربح|احصل على|عائد يصل|وديعة لأجل|تقسيط|بقسط شهري)/,
  /\b(login|logged in|password (changed|reset)|new device|card (is|has been) (activated|blocked|issued|ready)|kyc|update your)\b/i,
];

/* ---------- direction ---------- */
const OUT = [
  /\b(debited|debit(?!\s*card)|spent|charged|purchase[ds]?|paid|payment of|withdrawn|withdrawal|withdrew|sent|transferred to|transfer(?:red)? .{0,20}\bto\b|deducted|used for|pos\b|atm\b|bought|dr\b|txn of|has been used)\b/i,
  /(خصم|شراء|سحب|تحويل .{0,25}(إلى|الى|لـ|ل )|دفع|سداد|شحن|تم إرسال|تم ارسال|أرسلت|صرف|عملية شراء|مدين|تم تنفيذ تحويل|إلى رقم|الى رقم)/,
];
const IN = [
  /\b(credited|credit(?!\s*(card|limit))|received|receive[ds]?|deposit(ed)?|refund(ed)?|reversal|reversed|cashback (of|credited)|added to|salary|has paid you|paid you|sent you|top[- ]?up of|loaded|cr\b|has been sent to your wallet|inward)\b/i,
  /(إيداع|ايداع|استلام|تم استلام|وصلك|إضافة|اضافة|تمت إضافة|رد مبلغ|تم رد|استرداد|تحويل وارد|دائن|أضيف|اضيف|من رقم|مرتب|راتب)/,
];
/** Phrases that decide direction on their own (checked before the general word lists). */
const PRIORITY: [RegExp, 'in' | 'out'][] = [
  [/\b(fee|charges?) of\b.{0,40}\bcharged\b|\bcharged to your\b/i, 'out'],
  [/\b(sent you|paid you|has paid you|you (have )?received|incoming transfer|inward)\b/i, 'in'],
  [/\bpayment\b.{0,80}\b(has been |was )?received\b(?!.{0,20}\byour payment)/i, 'in'],
  [/\b(received your payment|we received your payment|your order of|is confirmed in \d+ instal|settled from your)\b/i, 'out'],
  [/(تم استلام دفعتك|تم تأكيد طلبك|طلبك بقيمة)/, 'out'],
  [/سداد مبلغ.{0,40}(في|فى)\s*بطاق/, 'in'],
  [/(إلى|الى)\s*(حسابك|محفظتك)|\b(to|into) your (wallet|account|a\/c)\b(?!.{0,15}\bfrom your)/i, 'in'],
  [/\b(outgoing transfer|transferred from your|has been transferred from|recharged?|recharge of|mobile recharge|transaction (of|made)|made a .{0,20}transaction|debited by|used (rs|inr|₹)|used\b)/i, 'out'],
  [/(تم تحويل مبلغ .{0,40}من حساب|تم تحويل \d|تم شحن|شحن رصيد)/, 'out'],
  [/\b(credited by|topped up .{0,30}from your)\b/i, 'in'],
];
const firstIndex = (res: RegExp[], s: string) => {
  let best = -1;
  for (const re of res) {
    const m = s.match(re);
    if (m && m.index !== undefined && (best < 0 || m.index < best)) best = m.index;
  }
  return best;
};

/* ---------- merchant / card ---------- */
const STOP = '(?=\\s+(?:on|at|using|via|with|for|ref|reference|avl|avail|available|bal|balance|in|dated|date|txn|card|thru|through|from|to|has|have|is|was|into|a/c|ac|acct|account|\\d{6,}|في|فى|بتاريخ|يوم|المتاح|الرصيد|رصيد|رقم|بطاقة|إلى|الى|على|عن طريق|برقم|بقيمة|بمبلغ|ببطاقة|بالبطاقة|ببطاقتك|نقدا|نقداً|ref)\\b|\\.(?=\\s|$)|[,;!؛\\n]|\\s+-\\s|\\s*\\d{1,2}[/-]\\d{1,2}|\\s+\\d{1,2}:\\d{2}|$)';
const MERCH_OUT = [
  new RegExp(`\\b(?:at|@)\\s+(.{2,60}?)${STOP}`, 'i'),
  new RegExp(`\\b(?:to|towards|paid to|sent to|transferred to)\\s+(.{2,60}?)${STOP}`, 'i'),
  new RegExp(`(?:لدى|لدي|عند|إلى|الى|لصالح)\\s+(.{2,60}?)${STOP}`),
  new RegExp(`(?:فاتورة|سداد)\\s+(.{2,50}?)(?=\\s+(?:بمبلغ|بقيمة|عن طريق|بنجاح)|[.,،]|$)`),
  new RegExp(`\\bfor\\s+(.{2,50}?)\\s+bill\\b`, 'i'),
  new RegExp(`\\b(?:payment|bill payment|recharged?)\\b.{0,30}?\\bfor\\s+(.{2,50}?)(?=\\s+(?:of|was|has|is|mobile|\\d)|[.,]|$)`, 'i'),
  new RegExp(`(?:من ماكينة(?: الصراف)?|من)\\s+(.{2,50}?)${STOP}`),
  new RegExp(`(?:لـ|المسجل باسم|باسم|لطلب|في)\\s+(.{2,50}?)${STOP}`),
  new RegExp(`\\bfrom\\s+(.{2,50}?)\\s+using\\b`, 'i'),
  new RegExp(`^[A-Za-z ]+-\\s*(?:${CUR_TOKEN})?\\s*[\\d.,]+\\s*-\\s*(.{2,50}?)\\s+-`, 'i'),
];
const MERCH_IN = [
  new RegExp(`\\b(?:from|by)\\s+(.{2,60}?)${STOP}`, 'i'),
  new RegExp(`^(?:[A-Za-z-]+:\\s*)?(.{2,40}?)\\s+(?:has paid you|sent you|paid you)`, 'i'),
  new RegExp(`(?:من|المسجل باسم|باسم)\\s+(.{2,60}?)${STOP}`),
];
const CARD = /(?:ending(?: with| in)?|end(?:ing)?\s*no\.?|card(?: no\.?)?\s*[x*]+|a\/?c(?:count)?(?: no\.?)?\s*[x*]*|\*{2,}|[xX]{2,}|المنتهي(?:ة)? ب(?:ـ)?\s*\**|رقم\s*\*+|ب\s*\*+)\s*(\d{3,4})\b/i;

const MASKED_ACCT = /\b\d{2,}[\d-]*[*xX]{2,}[-\s]?(\d{3,4})\b/;
const SALARY = /\b(salary|payroll|wages)\b|مرتب|راتب/i;

const clean = (s?: string) => {
  if (!s) return undefined;
  let m = s.replace(/[*]+\d+/g, '').replace(/\s{2,}/g, ' ').replace(/^[\s:،,-]+|[\s:،,.-]+$/g, '').trim();
  if (/^(your|you|the|a\/c|account|acct|card|wallet|withdraw|pay|buy|محفظتك|حسابك|بطاقتك|بطاقة|حساب|محفظة)\b/i.test(m)) return undefined;
  if (/^\+?\d[\d\sX]{6,}$/i.test(m) || /^010X+$/i.test(m)) return undefined; // phone numbers aren't merchants
  m = m.replace(/\s+(في|فى|من|على|بنجاح)$/, '').trim();
  if (m.length < 2 || /^\d/.test(m) || /^(القسط|مبلغ|بمبلغ)$/.test(m)) return undefined;
  if (m.length > 48) m = m.slice(0, 48).trim();
  return m;
};

const BAL_BEFORE = /(balance|bal\.?|avl\.?|avail(?:able)?|limit|المتاح|الرصيد|(?<!شحن )رصيد|رصيدك|الحد|شعيد)\s*(?:is|:|-|of|now|stays at|الحالي|المتاح|محفظتك الحالي|الحالي هو)?\s*(?:is)?\s*$/i;

export function parseSms(raw: string): Parsed | null {
  const s = normalise(raw);
  if (!/\d/.test(s)) return null;
  if (IGNORE.some((re) => re.test(s))) return null;

  // amounts with a currency, skipping balance/limit figures
  const amounts: { v: number; cur: string; at: number }[] = [];
  const re = new RegExp(AMT_RE.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const cur = m[1] ?? m[4];
    const v = num(m[2] ?? m[3]);
    const before = s.slice(Math.max(0, m.index - 28), m.index);
    // "…***-013 EGP 229.00": digits right after a mask are the end of an account number, not an amount.
    // Step one character on so the currency can still pair with the real amount after it.
    if (m[3] && /[*xX\-]$/.test(before)) {
      re.lastIndex = m.index + m[3].length;
      continue;
    }
    if (!Number.isFinite(v) || v <= 0) continue;
    if (BAL_BEFORE.test(before)) continue;
    amounts.push({ v, cur: curOf(cur), at: m.index });
  }
  // labelled amounts without currency: "Amt: 245,000.00 CR", "بمبلغ 200", "amount 500"
  if (!amounts.length) {
    const m = s.match(new RegExp(`(?:amt|amount|مبلغ|بمبلغ|بقيمة|قيمة|debited by|credited by|debited with|credited with)\\s*[:.]?\\s*${NUM}`, 'i'));
    if (m) amounts.push({ v: num(m[1]), cur: 'EGP', at: m.index ?? 0 });
  }
  if (!amounts.length) return null;
  const amt = amounts[0];

  // money moving between your own account and card: out of one, into the other (the app adds both sides)
  const self = selfTransfer(s);
  if (self) return { direction: 'out', amount: Math.round(amt.v * 100) / 100, currency: amt.cur, card: self.from, to_card: self.to, kind: 'self_transfer', merchant: `Transfer to •${self.to}` };

  const o = firstIndex(OUT, s);
  const i = firstIndex(IN, s);
  let direction: 'in' | 'out' | null = PRIORITY.find(([re]) => re.test(s))?.[1] ?? null;
  if (direction) { /* decided by a specific phrase */ }
  else if (/\bCR\b/.test(s) && !/\bDR\b/.test(s)) direction = 'in';
  else if (/\bDR\b/.test(s) && !/\bCR\b/.test(s)) direction = 'out';
  else if (o >= 0 && (i < 0 || o <= i)) direction = 'out';
  else if (i >= 0) direction = 'in';
  // "received … sent you" etc. handled by order; refund/reversal always in
  if (/\b(refund|reversal|reversed|cashback)\b|(تم رد|استرداد|رد مبلغ)/i.test(s)) direction = 'in';
  if (!direction) return null;

  const pats = direction === 'out' ? MERCH_OUT : MERCH_IN;
  let merchant: string | undefined;
  let bestAt = Infinity;
  for (const re of pats) {
    for (const src of [s.slice(amt.at), s]) {
      const m = src.match(re);
      const c = clean(m?.[1]);
      if (!c || new RegExp(`^(${CUR_TOKEN})\\b`, 'i').test(c) || /^\d{1,2}:\d{2}/.test(c) || /^(مبلغ|بمبلغ|amount)\b/i.test(c)) continue;
      const at = (src === s ? 0 : amt.at) + (m?.index ?? 0);
      if (at < bestAt) { bestAt = at; merchant = c; }
      break;
    }
  }
  // masked account numbers like "to 025-172***-013": the digits after the mask are the account ending
  const card = s.match(CARD)?.[1] ?? s.match(MASKED_ACCT)?.[1];
  if (SALARY.test(s) && direction === 'in') return { direction, amount: Math.round(amt.v * 100) / 100, currency: amt.cur, merchant: 'Salary', card, kind: 'salary' };
  const kind = /\b(atm|withdraw)|سحب/i.test(s) ? 'atm' : /\b(transfer|instapay|ipn|upi|sent|received)\b|تحويل|استلام|وصلك/i.test(s) ? 'transfer' : /فاتورة|\bbill\b|سداد/i.test(s) ? 'bill' : 'purchase';
  return { direction, amount: Math.round(amt.v * 100) / 100, currency: amt.cur, merchant, card, kind };
}

/* ---------- learned templates (from the AI, saved once) ---------- */
// A template is the message with {amount} {merchant} {card} {balance} {date} {ref} {any} placeholders.
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function templateToRegex(template: string): RegExp | null {
  // {currency} is often misplaced by the AI (and may repeat), so drop it: {amount} reads a currency on either side itself
  const t = normalise(template).replace(/\s*\{currency\}\s*/g, ' ').replace(/\s+([।.,!])/g, '$1').replace(/\s+/g, ' ').trim();
  if (!t.includes('{amount}')) return null;
  const parts = t.split(/(\{amount\}|\{merchant\}|\{card\}|\{balance\}|\{date\}|\{ref\}|\{any\}|\{currency\})/);
  let src = '';
  for (const p of parts) {
    // the AI sometimes puts the currency inside the placeholder ("₹{amount}" vs "{amount}" = "₹250.00"), so allow it either way
    if (p === '{amount}' && !src.includes('(?<amount>')) src += `(?:(?<cur1>${CUR_TOKEN})\\s?)?(?<amount>${NUM})(?:\\s?(?<cur2>${CUR_TOKEN}))?`;
    else if (p === '{amount}') src += `(?:(?:${CUR_TOKEN})\\s?)?${NUM}(?:\\s?(?:${CUR_TOKEN}))?`;
    else if (p === '{merchant}') src += src.includes('(?<merchant>') ? '.+?' : '(?<merchant>.+?)';
    else if (p === '{card}') src += src.includes('(?<card>') ? '[\\dXx*]{3,}' : '(?<card>[\\dXx*]{3,})';
    else if (p === '{balance}') src += `(?:(?:${CUR_TOKEN})\\s?)?${NUM}(?:\\s?(?:${CUR_TOKEN}))?`;
    else if (p === '{date}' || p === '{ref}' || p === '{any}') src += '.*?';
    else src += esc(p).replace(/\d/g, '\\d').replace(/\s+/g, '\\s*');
  }
  try {
    return new RegExp(`^${src}$`, 'i');
  } catch {
    return null;
  }
}
export function applyTemplate(re: RegExp, raw: string, direction: 'in' | 'out', currency: string): Parsed | null {
  const m = normalise(raw).match(re);
  if (!m?.groups?.amount) return null;
  const v = num(m.groups.amount);
  if (!Number.isFinite(v) || v <= 0) return null;
  return {
    direction, amount: v,
    currency: m.groups.cur1 || m.groups.cur2 ? curOf((m.groups.cur1 || m.groups.cur2)!) : currency,
    merchant: clean(m.groups.merchant), card: m.groups.card?.replace(/\D/g, '').slice(-4) || undefined,
  };
}
/** Cheap pre-check: worth asking the AI about? (mentions money and a bank-ish action) */
export function looksFinancial(raw: string): boolean {
  const s = normalise(raw);
  if (IGNORE.some((re) => re.test(s))) return false;
  return new RegExp(`(${CUR_TOKEN})\\s?\\d|\\d\\s?(${CUR_TOKEN})|amount|amt|مبلغ|بمبلغ`, 'i').test(s) && (firstIndex(OUT, s) >= 0 || firstIndex(IN, s) >= 0);
}
