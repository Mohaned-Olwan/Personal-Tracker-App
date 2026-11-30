// Runs after `expo export --platform web`:
//  - fills %BASE_URL% in index.html + manifest.json from app.json experiments.baseUrl
//  - copies index.html -> 404.html so GitHub Pages serves the SPA on deep links / refresh
//  - adds .nojekyll (Expo emits files starting with "_")
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
const envBase = process.env.EXPO_BASE_URL;
const base = (envBase === undefined ? app.expo?.experiments?.baseUrl ?? '' : envBase === '/' ? '' : envBase).replace(/\/$/, '');

for (const f of ['index.html', 'manifest.json']) {
  const p = path.join(dist, f);
  if (fs.existsSync(p)) fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('%BASE_URL%', base));
}
// Cloudflare never uploads folders named "node_modules" — Expo puts the icon fonts in
// dist/assets/node_modules/..., so the site shipped without icons. Rename the folder and
// rewrite every reference to it.
const nmDir = path.join(dist, 'assets', 'node_modules');
if (fs.existsSync(nmDir)) {
  fs.renameSync(nmDir, path.join(dist, 'assets', 'nm'));
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  let n = 0;
  for (const f of walk(dist)) {
    if (!/\.(js|html|css|json)$/.test(f)) continue;
    const txt = fs.readFileSync(f, 'utf8');
    if (txt.includes('/assets/node_modules/')) {
      fs.writeFileSync(f, txt.replaceAll('/assets/node_modules/', '/assets/nm/'));
      n++;
    }
  }
  console.log(`postexport: moved assets/node_modules -> assets/nm (${n} files rewritten)`);
}

// Offline: give the service worker the list of every app file so it can save them all on first visit
// (otherwise screens you never opened while online wouldn't open offline). The version changes with
// every build, so old copies are replaced.
{
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = walk(dist)
    .map((f) => path.relative(dist, f).split(path.sep).join('/'))
    .filter((f) => /^(_expo\/static\/|assets\/|icons\/)/.test(f) || f === 'manifest.json' || f === 'favicon.ico');
  const version = Date.now().toString(36);
  const swPath = path.join(dist, 'sw.js');
  if (fs.existsSync(swPath)) {
    const sw = fs
      .readFileSync(swPath, 'utf8')
      .replace("const PRECACHE = [];", `const PRECACHE = ${JSON.stringify(files)};`)
      .replace("const SHELL = 'kai-shell-v1';", `const SHELL = 'kai-shell-${version}';`);
    fs.writeFileSync(swPath, sw);
    console.log(`postexport: service worker precaches ${files.length} files (version ${version})`);
  }
}

fs.copyFileSync(path.join(dist, 'index.html'), path.join(dist, '404.html'));
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
// Cloudflare: SPA fallback is configured in wrangler.jsonc (Workers) / automatic on Pages (no _redirects needed)
console.log(`postexport: baseUrl="${base}", wrote 404.html and .nojekyll`);
