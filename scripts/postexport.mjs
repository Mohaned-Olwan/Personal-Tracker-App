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
fs.copyFileSync(path.join(dist, 'index.html'), path.join(dist, '404.html'));
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
// Cloudflare Pages: serve the app for every route (refresh / deep links) with status 200
fs.writeFileSync(path.join(dist, '_redirects'), `${base || ''}/*  ${base || ''}/index.html  200\n`);
console.log(`postexport: baseUrl="${base}", wrote 404.html and .nojekyll`);
