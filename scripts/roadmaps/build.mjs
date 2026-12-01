// Builds Kai's learning catalog from outside sources into ONE format.
// Runs nightly in GitHub Actions (.github/workflows/roadmaps.yml); output is pushed to the `roadmaps-data` branch
// and read by the app from raw.githubusercontent.com. The app never parses source repos itself.
//
//   node scripts/roadmaps/build.mjs <sources-dir> <out-dir>
//
// <sources-dir> holds shallow clones: ossu-computer-science, ossu-math, ossu-data-science, and roadmap-sh
// (a blob-less sparse clone, used ONLY to list roadmap names: roadmap.sh's license forbids republishing its content,
// so those entries are link-outs to roadmap.sh with no topics).
//
// Format:
//   catalog.json  { version, generated_at, roadmaps: CatalogEntry[] }
//   r/<id>.json   Roadmap { id, title, description, source, source_name, license, url, kind, sections:[{ id, title, note?, topics:[{ id, title, url?, meta? }] }] }
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [, , SRC = 'sources', OUT = 'out'] = process.argv;
const here = path.dirname(new URL(import.meta.url).pathname);

const slug = (s) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const clean = (s) => s.replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/;

/* ---------------- OSSU: markdown tables / link lines under "Curriculum" ---------------- */
const STOP = /^(code of conduct|congratulations|how to|community|team|contribut|license|stay tuned|which programming)/i;

function parseOssu(readme, { repo, branch }) {
  const lines = readme.split(/\r?\n/);
  const abs = (u) => (/^https?:/.test(u) ? u : `https://github.com/ossu/${repo}/blob/${branch}/${u.replace(/^\.\//, '')}`);
  let inCurr = false, currLevel = 0;
  let sec = null;
  const sections = [];
  let header = null; // current table header cells
  const used = new Set();

  for (const raw of lines) {
    const line = raw.trim();
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const level = h[1].length, title = clean(h[2]);
      header = null;
      if (/^curriculum$/i.test(title)) { inCurr = true; currLevel = level; continue; }
      if (!inCurr) continue;
      if (level <= currLevel || STOP.test(title)) { inCurr = false; sec = null; continue; }
      let id = slug(title) || `s${sections.length}`;
      while (used.has(id)) id += '-x';
      used.add(id);
      sec = { id, title, topics: [] };
      sections.push(sec);
      continue;
    }
    if (!inCurr || !sec) continue;

    // section note: first italic line
    if (!sec.note && /^_[^_].*_$/.test(line)) { sec.note = clean(line.replace(/^_|_$/g, '')); continue; }

    if (line.includes('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
      if (cells.every((x) => /^:?-+:?$/.test(x))) continue; // separator row
      if (!LINK.test(line) && !header) { header = cells.map((x) => x.toLowerCase()); continue; }
      const linkCell = cells.findIndex((x) => LINK.test(x));
      if (linkCell < 0) continue;
      const m = cells[linkCell].match(LINK);
      const meta = {};
      (header ?? []).forEach((name, i) => {
        if (i === linkCell || !cells[i] || /^-+$/.test(cells[i])) return;
        const v = clean(cells[i].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
        if (/duration/.test(name)) meta.duration = v;
        else if (/effort/.test(name)) meta.effort = v;
        else if (/prereq/.test(name) && v.toLowerCase() !== 'none') meta.prerequisites = v;
        else if (/^code$/.test(name)) meta.code = v;
      });
      addTopic(sec, clean(m[1]), abs(m[2]), meta);
      continue;
    }
    header = null;
    // a line that is just a link, or a bullet with a link
    const lm = line.match(/^(?:[-*]\s+)?\[([^\]]+)\]\(([^)\s]+)\)\s*$/);
    if (lm) addTopic(sec, clean(lm[1]), abs(lm[2]), {});
  }
  return sections.filter((s) => s.topics.length);
}

function addTopic(sec, title, url, meta) {
  let id = slug(title) || `t${sec.topics.length}`;
  while (sec.topics.some((t) => t.id === id)) id += '-x';
  const t = { id, title, url };
  if (Object.keys(meta).length) t.meta = meta;
  sec.topics.push(t);
}

const OSSU = [
  { id: 'ossu-computer-science', dir: 'ossu-computer-science', repo: 'computer-science', title: 'Computer Science', field: 'Technology',
    description: 'A complete university-level computer science education using free online courses from MIT, Harvard, Princeton and others.', license: 'MIT' },
  { id: 'ossu-math', dir: 'ossu-math', repo: 'math', title: 'Mathematics', field: 'Science',
    description: 'An undergraduate mathematics education from free courses: calculus, linear algebra, analysis, algebra and more.', license: 'MIT' },
  { id: 'ossu-data-science', dir: 'ossu-data-science', repo: 'data-science', title: 'Data Science', field: 'Technology',
    description: 'A full data science path: programming, statistics, databases, machine learning, all from free courses.', license: 'CC BY-SA 4.0' },
];

/* ---------------- roadmap.sh: names only, link out (license forbids reusing content) ---------------- */
const RS_NAMES = {
  cpp: 'C++', 'ai-engineer': 'AI Engineer', 'ai-agents': 'AI Agents', 'ai-data-scientist': 'AI Data Scientist', 'ai-red-teaming': 'AI Red Teaming',
  'aspnet-core': 'ASP.NET Core', aws: 'AWS', 'api-design': 'API Design', css: 'CSS', html: 'HTML', ios: 'iOS', javascript: 'JavaScript',
  typescript: 'TypeScript', nodejs: 'Node.js', nextjs: 'Next.js', 'postgresql-dba': 'PostgreSQL DBA', sql: 'SQL', mongodb: 'MongoDB', graphql: 'GraphQL',
  devops: 'DevOps', devsecops: 'DevSecOps', devrel: 'Developer Relations', mlops: 'MLOps', ux: 'UX', 'ux-design': 'UX Design', seo: 'SEO', qa: 'QA',
  'react-native': 'React Native', 'ruby-on-rails': 'Ruby on Rails', 'spring-boot': 'Spring Boot', 'swift-ui': 'SwiftUI', php: 'PHP', 'power-bi': 'Power BI',
  'bi-analyst': 'BI Analyst', 'r-programming': 'R Programming', r: 'R', 'shell-bash': 'Shell / Bash', 'git-github': 'Git & GitHub',
  'git-github-beginner': 'Git & GitHub (beginner)', 'datastructures-and-algorithms': 'Data Structures & Algorithms', leetcode: 'LeetCode',
  'cyber-security': 'Cyber Security', 'full-stack': 'Full Stack', 'python-data-analysis': 'Python Data Analysis', 'prompt-engineering': 'Prompt Engineering',
  'system-design': 'System Design', 'software-design-architecture': 'Software Design & Architecture',
};
const titleize = (s) => RS_NAMES[s] ?? s.split('-').map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ');

function roadmapShEntries() {
  const dir = path.join(SRC, 'roadmap-sh');
  if (!fs.existsSync(dir)) return [];
  const out = execSync('git ls-tree -d --name-only HEAD roadmaps/', { cwd: dir }).toString().split('\n').filter(Boolean);
  return out.map((p) => p.replace(/^roadmaps\//, '')).filter((s) => /^[a-z0-9-]+$/.test(s)).map((s) => ({
    id: `roadmap-sh-${s}`, title: titleize(s), source: 'roadmap.sh', source_name: 'roadmap.sh', license: 'Link only',
    url: `https://roadmap.sh/${s}`, kind: 'link', field: 'Technology', topics: 0,
    description: `Interactive ${titleize(s)} roadmap on roadmap.sh. Opens on their site; track it in Kai as a goal.`,
  }));
}

/* ---------------- build ---------------- */
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'r'), { recursive: true });
const catalog = [];
const errors = [];

const write = (r) => {
  fs.writeFileSync(path.join(OUT, 'r', `${r.id}.json`), JSON.stringify(r));
  const topics = r.sections.reduce((a, s) => a + s.topics.length, 0);
  const { sections: _s, ...entry } = r;
  catalog.push({ ...entry, topics, sections: r.sections.length });
};

// 1) Kai's own templates (written for this app)
const tdir = path.join(here, 'templates');
for (const f of fs.readdirSync(tdir).filter((f) => f.endsWith('.json')).sort()) {
  const t = JSON.parse(fs.readFileSync(path.join(tdir, f), 'utf8'));
  for (const s of t.sections) {
    s.id ??= slug(s.title);
    for (const tp of s.topics) tp.id ??= slug(tp.title);
  }
  write({ source: 'kai', source_name: 'Kai', license: 'Kai', kind: 'path', ...t });
}

// 2) OSSU
for (const o of OSSU) {
  try {
    const dir = path.join(SRC, o.dir);
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: dir }).toString().trim();
    const sections = parseOssu(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), { repo: o.repo, branch });
    const n = sections.reduce((a, s) => a + s.topics.length, 0);
    if (n < 5) throw new Error(`only ${n} topics parsed - format probably changed`);
    write({
      id: o.id, title: o.title, description: o.description, field: o.field, source: 'ossu', source_name: 'OSSU (Open Source Society University)',
      license: o.license, url: `https://github.com/ossu/${o.repo}`, kind: 'path', sections,
    });
  } catch (e) {
    errors.push(`${o.id}: ${e.message}`);
  }
}

// 3) roadmap.sh (link-outs)
try {
  catalog.push(...roadmapShEntries());
} catch (e) {
  errors.push(`roadmap.sh: ${e.message}`);
}

const out = { version: 1, generated_at: new Date().toISOString(), roadmaps: catalog };
fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(out));
fs.writeFileSync(
  path.join(OUT, 'README.md'),
  `# Kai learning catalog (generated)\n\nBuilt by \`scripts/roadmaps/build.mjs\` on ${out.generated_at}. Do not edit by hand.\n\n` +
    `Sources: OSSU curricula (MIT / CC BY-SA 4.0, © Open Source Society University, https://github.com/ossu); ` +
    `roadmap.sh entries are links only (© Kamran Ahmed, content not reproduced); Kai templates.\n`,
);
console.log(`catalog: ${catalog.length} roadmaps (${catalog.filter((c) => c.kind === 'path').length} with topics)`);
for (const c of catalog.filter((c) => c.kind === 'path')) console.log(`  ${c.id}: ${c.sections} sections, ${c.topics} topics`);
if (errors.length) {
  console.error('ERRORS:\n' + errors.join('\n'));
  process.exit(1); // fails the job (GitHub emails you); the last good catalog stays live
}
