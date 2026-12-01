import { applyTemplate, templateToRegex, parseSms } from './parser.ts';
Deno.test('learned template re-reads the same format with new values', () => {
  const tpl = 'आपके खाते {card} से ₹{amount} का भुगतान {merchant} को किया गया। उपलब्ध शेष ₹{balance}।';
  const re = templateToRegex(tpl)!;
  const a = applyTemplate(re, 'आपके खाते XX1234 से ₹250.00 का भुगतान TEST STORE को किया गया। उपलब्ध शेष ₹9750.00।', 'out', 'INR')!;
  const b = applyTemplate(re, 'आपके खाते XX9876 से ₹1,499.50 का भुगतान BIG BAZAAR को किया गया। उपलब्ध शेष ₹120.00।', 'out', 'INR')!;
  if (a.amount !== 250 || b.amount !== 1499.5 || b.merchant !== 'BIG BAZAAR') throw new Error(JSON.stringify({ a, b }));
  const tpl2 = 'Transaction Alert Acct: {card} Amt: {amount} CR Desc: {merchant} Bal: {balance} Date: {date}';
  const re2 = templateToRegex(tpl2)!;
  const c = applyTemplate(re2, 'Transaction Alert\nAcct: 0123456789\nAmt: 245,000.00 CR\nDesc: SALARY JANUARY\nBal: 250,340.12\nDate: 2026-01-15 9:36AM', 'in', 'NGN')!;
  if (c.amount !== 245000 || c.merchant !== 'SALARY JANUARY') throw new Error(JSON.stringify(c));
  console.log('ok', a, b, c);
});
Deno.test('spot checks', () => {
  const cases: [string, string, number][] = [
    ['تم خصم 250.00جم من بطاقة الخصم المباشر رقم ****1234 لدى TALABAT EGYPT في 14/10 13:45 المتاح 9,750.00جم', 'out', 250],
    ['HSBC: A purchase of EGP 799.00 was made on your credit card ending 1234 at CARREFOUR on 14/10/2026. Available credit EGP 39,201.00', 'out', 799],
    ['You have received EGP 1,200.00 from OMAR via InstaPay', 'in', 1200],
    ['Your Al Rajhi card ending 1234 purchase SAR 150.00 at JARIR BOOKSTORE on 12/10', 'out', 150],
    ['AED 245.50 spent on your Emirates NBD Card ending 1234 at CARREFOUR MOE', 'out', 245.5],
  ];
  for (const [t, d, a] of cases) { const r = parseSms(t); if (r?.direction !== d || r.amount !== a) throw new Error(t + ' -> ' + JSON.stringify(r)); }
  if (parseSms('Your OTP is 482913. Do not share it.')) throw new Error('otp');
});
Deno.test('placeholders tolerate the currency inside them', () => {
  const re = templateToRegex('आपके खाते {card} से {amount} का भुगतान {merchant} को किया गया। उपलब्ध शेष {balance}।')!;
  const r = applyTemplate(re, 'आपके खाते XX1234 से ₹250.00 का भुगतान TEST STORE को किया गया। उपलब्ध शेष ₹9750.00।', 'out', 'INR');
  if (r?.amount !== 250) throw new Error(JSON.stringify(r));
});
Deno.test('misplaced / repeated {currency}', () => {
  const re = templateToRegex('आपके खाते {card} से {amount} {currency} का भुगतान {merchant} को किया गया। उपलब्ध शेष {balance} {currency}।')!;
  const r = applyTemplate(re, 'आपके खाते XX9876 से ₹1,499.00 का भुगतान OTHER SHOP को किया गया। उपलब्ध शेष ₹500.00।', 'out', 'EGP');
  if (r?.amount !== 1499 || r.currency !== 'INR' || r.merchant !== 'OTHER SHOP') throw new Error(JSON.stringify(r));
});
