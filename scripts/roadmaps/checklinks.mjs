// Checks every resource link in the built roadmaps and removes the ones that are dead,
// so the app never shows a broken link.
//
//   node scripts/roadmaps/checklinks.mjs <out-dir>
//
// Kept: 2xx/3xx, and 401/403/405/429/999 (the page exists but blocks bots).
// Dropped: 404/410, DNS failures, timeouts after one retry.
// Only links written for Kai (topic.resources / roadmap.resources) are checked; source curricula links are left as they are.
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2] ?? 'out';
const dir = path.join(OUT, 'r');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
const docs = files.map((f) => ({ f, d: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }));

const urls = new Set();
for (const { d } of docs) {
  if (d.source === 'roadmapsh') continue; // maintained by roadmap.sh; thousands of links
  for (const r of d.resources ?? []) urls.add(r.url);
  for (const s of d.sections ?? []) for (const t of s.topics ?? []) for (const r of t.resources ?? []) urls.add(r.url);
}

const OK_BLOCKED = new Set([401, 403, 405, 406, 429, 999]);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
async function alive(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': UA } });
      if (res.status === 405 || res.status === 404 || res.status >= 500)
        res = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'user-agent': UA } });
      if (res.ok || OK_BLOCKED.has(res.status)) return true;
      if (res.status === 404 || res.status === 410) return false;
    } catch {
      /* retry once */
    }
  }
  return false;
}

const list = [...urls];
const dead = new Set();
let i = 0;
await Promise.all(
  Array.from({ length: 12 }, async () => {
    while (i < list.length) {
      const u = list[i++];
      if (!(await alive(u))) dead.add(u);
    }
  }),
);

for (const { f, d } of docs) {
  let changed = false;
  if (d.resources) {
    const n = d.resources.filter((r) => !dead.has(r.url));
    if (n.length !== d.resources.length) { d.resources = n; changed = true; }
  }
  for (const s of d.sections ?? [])
    for (const t of s.topics ?? [])
      if (t.resources) {
        const n = t.resources.filter((r) => !dead.has(r.url));
        if (n.length !== t.resources.length) { t.resources = n; changed = true; }
      }
  if (changed) fs.writeFileSync(path.join(dir, f), JSON.stringify(d));
}
console.log(`links checked: ${list.length}, dead and removed: ${dead.size}`);
for (const u of dead) console.log('  dead:', u);
if (list.length && dead.size / list.length > 0.25) {
  console.error('More than 25% of links failed - probably a network problem on the runner. Not publishing.');
  process.exit(1);
}
