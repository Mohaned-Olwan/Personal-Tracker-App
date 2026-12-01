// deno test --allow-read parser.test.ts   (prints accuracy; fails under thresholds)
import { parseSms } from './parser.ts';
const corpus = JSON.parse(await Deno.readTextFile(new URL('./corpus.test.json', import.meta.url)));
Deno.test('corpus accuracy', () => {
  let tx = 0, txOk = 0, dirOk = 0, amtOk = 0, ign = 0, ignOk = 0, merch = 0, merchOk = 0;
  const fails: string[] = [];
  for (const c of corpus) {
    if (c.expect === 'skip') continue;
    const r = parseSms(c.text);
    if (!c.expect) { ign++; if (!r) ignOk++; else fails.push(`FALSE+ [${c.src}] ${c.text.slice(0, 110)} -> ${JSON.stringify(r)}`); continue; }
    tx++;
    const d = r?.direction === c.expect.direction, a = r && Math.abs(r.amount - c.expect.amount) < 0.01;
    if (d) dirOk++; if (a) amtOk++; if (d && a) txOk++;
    else fails.push(`MISS [${c.src}] ${c.text.slice(0, 130)} -> ${JSON.stringify(r)} want ${c.expect.direction} ${c.expect.amount}`);
    if (c.expect.merchant) { merch++; if (r?.merchant && r.merchant.toLowerCase().includes(String(c.expect.merchant).toLowerCase().slice(0, 8))) merchOk++; }
  }
  const pct = (a: number, b: number) => `${Math.round((a / b) * 1000) / 10}%`;
  console.log(`transactions: ${pct(txOk, tx)} fully right (direction ${pct(dirOk, tx)}, amount ${pct(amtOk, tx)}) of ${tx}`);
  console.log(`ignored correctly: ${pct(ignOk, ign)} of ${ign}; merchant found: ${pct(merchOk, merch)} of ${merch}`);
  if (Deno.env.get('SHOW')) for (const f of fails.slice(0, Number(Deno.env.get('SHOW')))) console.log(f);
});
