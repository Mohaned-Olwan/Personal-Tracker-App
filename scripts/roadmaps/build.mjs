// Builds Kai's learning catalog from outside sources into ONE format.
// Runs nightly in GitHub Actions (.github/workflows/roadmaps.yml); output is pushed to the `roadmaps-data` branch
// and read by the app from raw.githubusercontent.com. The app never parses source repos itself.
//
//   node scripts/roadmaps/build.mjs <sources-dir> <out-dir>
//
// <sources-dir> holds shallow clones of the open sources listed below.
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
  { id: 'ossu-math', dir: 'ossu-math', repo: 'math', title: 'Mathematics', field: 'Science & Math',
    description: 'An undergraduate mathematics education from free courses: calculus, linear algebra, analysis, algebra and more.', license: 'MIT' },
  { id: 'ossu-data-science', dir: 'ossu-data-science', repo: 'data-science', title: 'Data Science', field: 'Data & AI',
    description: 'A full data science path: programming, statistics, databases, machine learning, all from free courses.', license: 'CC BY-SA 4.0' },
];

/* ---------------- Lesson tables (Microsoft "For Beginners" courses) ---------------- */
const cellText = (x) => clean(String(x ?? '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/<[^>]+>/g, '').replace(/\*\*Learn:\*\*|\*\*Build:\*\*/g, ''));
const firstLink = (x) => String(x ?? '').match(LINK);
const absUrl = (repo, branch, u) => {
  if (/^https?:/.test(u)) return u.split('?WT.')[0];
  return `https://github.com/${repo}/blob/${branch}/${u.replace(/^\.?\//, '').split('?')[0]}`;
};

function parseLessonTables(readme, { repo, branch, cols }) {
  const lines = readme.split(/\r?\n/);
  const sections = [];
  const pick = (header, regs) => {
    for (const re of regs ?? []) {
      const i = header.findIndex((h) => re.test(h));
      if (i >= 0) return i;
    }
    return -1;
  };
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim().startsWith('|') || !lines[i + 1]?.trim().match(/^\|?\s*:?-+/)) {
      i++;
      continue;
    }
    const split = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
    const header = split(lines[i]).map((h) => cellText(h).toLowerCase());
    const ti = pick(header, cols.title), gi = pick(header, cols.group), ni = pick(header, cols.note), ui = pick(header, cols.url);
    i += 2;
    if (ti < 0) continue;
    let sec = null;
    for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
      const cells = split(lines[i]);
      // AI-For-Beginners style section rows: "| IV | **Computer Vision** |"
      if (cols.romanSections && /^[IVX]+$/.test(cells[0]) && /\*\*/.test(cells[1] ?? '')) {
        sec = { id: slug(cellText(cells[1])), title: cellText(cells[1]), topics: [] };
        sections.push(sec);
        continue;
      }
      const title = cellText(cells[ti]);
      if (!title || title === '-') continue;
      const group = gi >= 0 ? cellText(cells[gi]) : cols.defaultSection ?? 'Lessons';
      if (!sec || (gi >= 0 && sec.title !== group)) {
        sec = sections.find((x) => x.title === group) ?? null;
        if (!sec) {
          sec = { id: slug(group) || `s${sections.length}`, title: group, topics: [] };
          sections.push(sec);
        }
      }
      const lk = firstLink(cells[ti]) ?? (ui >= 0 ? firstLink(cells[ui]) : null);
      const t = { id: '', title, url: lk ? absUrl(repo, branch, lk[2]) : undefined };
      const note = ni >= 0 ? cellText(cells[ni]) : '';
      if (note && note !== '-') t.note = note.length > 160 ? note.slice(0, 157) + '…' : note;
      addTopicObj(sec, t);
    }
  }
  return sections.filter((x) => x.topics.length);
}

/* ---------------- Checklists under headings (Coding Interview University, XR course) ---------------- */
function parseChecklist(readme, { repo, branch, start, stop, levels = [2, 3] }) {
  const lines = readme.split(/\r?\n/);
  const sections = [];
  let on = !start, sec = null, parent = null;
  for (const raw of lines) {
    const h = raw.match(/^\s*(?:[-*]\s+)?(#{1,6})\s+(.*)$/); // also "- ### Arrays"
    if (h) {
      const title = cellText(h[2]);
      if (start && start.test(title)) { on = true; continue; }
      if (on && stop && stop.test(title)) { on = false; continue; }
      if (!on || !levels.includes(h[1].length)) continue;
      if (h[1].length === levels[0]) parent = title;
      const full = h[1].length > levels[0] && parent ? `${parent}: ${title}` : title;
      sec = { id: slug(full) || `s${sections.length}`, title: full, topics: [] };
      sections.push(sec);
      continue;
    }
    if (!on || !sec) continue;
    const m = raw.match(/^(\s*)[-*]\s+(\[[ xX]\]\s+)?(.*)$/);
    if (!m) continue;
    const indent = m[1].replace(/\t/g, '    ').length;
    m.splice(1, 1); // -> [full, checkbox, text]
    if (!m[1] && !LINK.test(m[2])) continue; // checkbox items, or bullet links
    sec.base ??= indent;
    if (indent > sec.base) continue; // top-level items only (sub-steps stay in the source)
    const lk = m[2].match(LINK);
    const title = cellText(lk && m[2].trim().startsWith('[') ? lk[1] : m[2]).replace(/:$/, '');
    if (!title || title.length < 3) continue;
    addTopicObj(sec, { id: '', title: title.length > 140 ? title.slice(0, 137) + '…' : title, url: lk ? absUrl(repo, branch, lk[2]) : undefined });
  }
  for (const x of sections) delete x.base;
  return sections.filter((x) => x.topics.length);
}

function addTopicObj(sec, t) {
  let id = slug(t.title) || `t${sec.topics.length}`;
  while (sec.topics.some((x) => x.id === id)) id += '-x';
  t.id = id;
  if (!t.url) delete t.url;
  sec.topics.push(t);
}

const MS = (repo, title, field, description, cols, license = 'MIT') => ({ id: `ms-${slug(repo)}`, dir: `ms-${repo}`, repo: `microsoft/${repo}`, title, field, description, license, kind: 'table', cols });
const STD = { title: [/^topic$/, /concepts taught/, /lesson link/], group: [/lesson grouping/, /project name/, /module name/], note: [/learning objectives/, /description/], url: [/linked lesson/, /lesson link/] };
const EXTRA = [
  MS('Web-Dev-For-Beginners', 'Web Development for Beginners', 'Technology', 'Build websites with HTML, CSS and JavaScript through small projects: a terrarium, a typing game, a browser extension, a space game and a banking app.', STD),
  MS('ML-For-Beginners', 'Machine Learning for Beginners', 'Data & AI', 'Classic machine learning with Python and Scikit-learn: regression, classification, clustering, NLP, time series and reinforcement learning.', STD),
  MS('AI-For-Beginners', 'Artificial Intelligence for Beginners', 'Data & AI', 'From symbolic AI to neural networks, computer vision and natural language processing, with hands-on notebooks.', { ...STD, romanSections: true, defaultSection: 'Getting started' }),
  MS('Data-Science-For-Beginners', 'Data Science for Beginners', 'Data & AI', 'Learn to work with data: ethics, statistics, databases, Python, visualisation and the full data science lifecycle.', STD),
  MS('generative-ai-for-beginners', 'Generative AI for Beginners', 'Data & AI', 'Build apps with large language models: prompt engineering, chat, search, image generation, agents and responsible AI.', STD),
  MS('Security-101', 'Cybersecurity for Beginners', 'Technology', 'Security fundamentals: threats, risk, identity, networks, data protection, cloud security and security operations.', STD, 'CC0 1.0'),
  MS('IoT-For-Beginners', 'Internet of Things for Beginners', 'Technology', 'Build connected devices from sensors to the cloud through farm, transport, manufacturing and retail projects.', STD),
  { id: 'ms-xr-development-for-beginners', dir: 'ms-xr-development-for-beginners', repo: 'microsoft/xr-development-for-beginners', title: 'XR (AR/VR) Development for Beginners', field: 'Technology',
    description: 'Learn augmented and virtual reality development with Unity: realities, spatial design, interactions, C# and a capstone app.', license: 'MIT', kind: 'checklist', opts: { levels: [2] } },
  { id: 'coding-interview-university', dir: 'coding-interview-university', repo: 'jwasham/coding-interview-university', title: 'Coding Interview University', field: 'Technology',
    description: 'A multi-month study plan to become a software engineer at a large company: data structures, algorithms, systems and interview practice.', license: 'CC BY-SA 4.0',
    kind: 'checklist', opts: { start: /^let's get started$/i, stop: /^(final review|update your resume|find a job|interview process|be thinking of for when|have questions|additional books|optional extra|additional learning|supplemental|video series|computer science courses|algorithms implementation|papers|license)/i, levels: [2, 3] } },
];

/* ---------------- Roadmaps written for Kai (scripts/roadmaps/authored/*.md) ----------------
   # Title
   id: frontend
   field: Technology
   desc: one line
   res: Label | https://url            (roadmap-level resources)
   ## Basic                            (levels / sections)
   - Topic title :: explanation shown in the app | https://url | https://url
*/
const HOST_LABEL = [
  [/developer\.mozilla\.org/, 'MDN'], [/freecodecamp\.org/, 'freeCodeCamp'], [/khanacademy\.org/, 'Khan Academy'], [/youtube\.com|youtu\.be/, 'YouTube'],
  [/wikipedia\.org/, 'Wikipedia'], [/learn\.microsoft\.com/, 'Microsoft Learn'], [/docs\.python\.org/, 'Python docs'], [/openstax\.org/, 'OpenStax'],
  [/ocw\.mit\.edu/, 'MIT OpenCourseWare'], [/cs50\.harvard\.edu/, 'Harvard CS50'], [/github\.com/, 'GitHub'], [/web\.dev/, 'web.dev'], [/javascript\.info/, 'javascript.info'],
  [/plato\.stanford\.edu/, 'Stanford Encyclopedia'], [/investopedia\.com/, 'Investopedia'], [/nhs\.uk/, 'NHS'], [/coursera\.org/, 'Coursera'], [/edx\.org/, 'edX'],
  [/kaggle\.com/, 'Kaggle'], [/huggingface\.co/, 'Hugging Face'], [/developers\.google\.com/, 'Google'], [/ted\.com/, 'TED'], [/nngroup\.com/, 'Nielsen Norman Group'],
];
const kindOf = (u) =>
  /youtube\.com|youtu\.be/.test(u) ? 'video'
  : /coursera|edx\.org|khanacademy|freecodecamp\.org\/learn|cs50|ocw\.mit|course|kaggle\.com\/learn|huggingface\.co\/learn|training/.test(u) ? 'course'
  : /docs|developer\.mozilla|learn\.microsoft|\.dev\/learn|handbook|reference|manual|tutorial/.test(u) ? 'docs'
  : /openstax|book/.test(u) ? 'book'
  : 'article';
const labelOf = (u) => HOST_LABEL.find(([re]) => re.test(u))?.[1] ?? new URL(u).hostname.replace(/^www\./, '');
const res = (label, url) => ({ label: label || labelOf(url), url, kind: kindOf(url) });

function parseAuthored(text) {
  const out = [];
  let r = null, sec = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('<!--')) continue;
    let m;
    if ((m = line.match(/^#\s+(.+)$/))) { r = { title: m[1].trim(), sections: [], resources: [] }; out.push(r); sec = null; continue; }
    if (!r) continue;
    if ((m = line.match(/^(id|field|desc):\s*(.+)$/))) { r[m[1] === 'desc' ? 'description' : m[1]] = m[2].trim(); continue; }
    if ((m = line.match(/^res:\s*(.+?)\s*\|\s*(https?:\/\/\S+)$/))) { r.resources.push(res(m[1], m[2])); continue; }
    if ((m = line.match(/^##\s+(.+)$/))) { sec = { id: slug(m[1]), title: m[1].trim(), topics: [] }; r.sections.push(sec); continue; }
    if ((m = line.match(/^-\s+(.+)$/)) && sec) {
      const [head, ...urls] = m[1].split(/\s+\|\s+/);
      const [title, note] = head.split(/\s+::\s+/);
      const t = { id: '', title: title.trim() };
      if (note) t.note = note.trim();
      const rs = urls.map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u)).map((u) => res('', u));
      if (rs.length) t.resources = rs;
      addTopicObj(sec, t);
    }
  }
  return out;
}

/* ---------------- build ---------------- */
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'r'), { recursive: true });
const catalog = [];
const errors = [];

const write = (r) => {
  fs.writeFileSync(path.join(OUT, 'r', `${r.id}.json`), JSON.stringify(r));
  const topics = r.sections.reduce((a, s) => a + s.topics.length, 0);
  const { sections: _s, resources: _r, ...entry } = r;
  const names = [...new Set(r.sections.flatMap((s) => [s.title, ...s.topics.map((t) => t.title)]))].join(' · ');
  catalog.push({ ...entry, topics, sections: r.sections.length, keywords: names.slice(0, 700) });
};

// 1) Kai's own templates (written for this app)
const tdir = path.join(here, 'templates');
for (const f of fs.readdirSync(tdir).filter((f) => f.endsWith('.json')).sort()) {
  const t = JSON.parse(fs.readFileSync(path.join(tdir, f), 'utf8'));
  for (const s of t.sections) {
    s.id ??= slug(s.title);
    for (const tp of s.topics) tp.id ??= slug(tp.title);
  }
  t.resources = (t.resources ?? []).map((x) => res(x.label, x.url));
  write({ source: 'kai', source_name: 'Kai', license: 'Kai', kind: 'path', ...t });
}

// 1b) Roadmaps written for Kai with levels and resources
const adir = path.join(here, 'authored');
for (const f of fs.readdirSync(adir).filter((f) => f.endsWith('.md')).sort()) {
  for (const a of parseAuthored(fs.readFileSync(path.join(adir, f), 'utf8'))) {
    if (!a.id || !a.field) { errors.push(`${f}: "${a.title}" needs id and field`); continue; }
    write({ id: `kai-${a.id}`, title: a.title, description: a.description ?? '', field: a.field, source: 'kai', source_name: 'Kai', license: 'Kai', kind: 'path', resources: a.resources, sections: a.sections });
  }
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

// 3) Microsoft courses + Coding Interview University
for (const x of EXTRA) {
  try {
    const dir = path.join(SRC, x.dir);
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: dir }).toString().trim();
    const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
    const sections = x.kind === 'table' ? parseLessonTables(readme, { repo: x.repo, branch, cols: x.cols }) : parseChecklist(readme, { repo: x.repo, branch, ...x.opts });
    const n = sections.reduce((a, s) => a + s.topics.length, 0);
    if (n < 5) throw new Error(`only ${n} topics parsed - format probably changed`);
    write({
      id: x.id, title: x.title, description: x.description, field: x.field, source: x.repo.startsWith('microsoft/') ? 'microsoft' : 'community',
      source_name: x.repo.startsWith('microsoft/') ? 'Microsoft (open course)' : 'Coding Interview University (jwasham)',
      license: x.license, url: `https://github.com/${x.repo}`, kind: 'path', sections,
    });
  } catch (e) {
    errors.push(`${x.id}: ${e.message}`);
  }
}

// 4) roadmap.sh: roadmap structure (titles, topic and subtopic names, order) and the links each topic lists.
// The roadmap.sh team confirmed the roadmaps themselves may be used; their written explanations may not,
// so no description/explanation text from the content files is copied, only topic names and outbound links.
const RMSH_FIELD = (s) =>
  /^(ai-|machine-learning|mlops|data-|python-data|prompt|bi-analyst|r$|r-programming|sql|postgresql|mongodb|redis|elasticsearch|power-bi|inference)/.test(s) ? 'Data & AI'
  : /^(product-manager|engineering-manager|devrel|seo|technical-writer)$/.test(s) ? 'Business'
  : /^(ux-design|product-design|design-system)$/.test(s) ? 'Creative'
  : 'Technology';
const RMSH_KIND = { video: 'video', course: 'course', book: 'book', official: 'docs', article: 'article', opensource: 'docs', feed: 'article', podcast: 'video' };
const titleCase = (s) => s.split('-').map((w) => (w.length <= 3 && /^(ai|ux|api|qa|sql|ios|php|cpp|bi|r)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ');

async function rmshRoadmaps() {
  const root = path.join(SRC, 'roadmap-sh', 'roadmaps');
  if (!fs.existsSync(root)) { errors.push('roadmap.sh: source not cloned'); return; }
  const slugs = fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'content'))).sort();
  let ok = 0;
  for (const s of slugs) {
    try {
      // links per node id from content/<name>@<nodeId>.md (only the "- [@type@Label](url)" lines are read)
      const links = new Map(), heads = [];
      for (const f of fs.readdirSync(path.join(root, s, 'content')).filter((f) => f.endsWith('.md'))) {
        const id = f.replace(/\.md$/, '').split('@').pop();
        const txt = fs.readFileSync(path.join(root, s, 'content', f), 'utf8');
        const rs = [];
        for (const m of txt.matchAll(/^-\s*\[@(\w+)@([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gm)) {
          if (/roadmap\.sh/.test(m[3])) continue;
          rs.push({ label: clean(m[2]).slice(0, 90), url: m[3], kind: RMSH_KIND[m[1]] ?? 'article' });
        }
        links.set(id, rs.slice(0, 6));
        heads.push({ id, title: clean((txt.match(/^#\s+(.+)$/m) ?? [])[1] ?? f.replace(/@.*$/, '').replace(/-/g, ' ')) });
      }
      let api = null;
      try {
        const r = await fetch(`https://roadmap.sh/api/v1-official-roadmap/${s}`, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'kai-catalog-builder' } });
        if (r.ok) api = await r.json();
      } catch { /* fall back to the content files */ }

      const label = (n) => clean(String(n?.data?.label ?? '').replace(/\n/g, ' '));
      const topicOf = (n, sec) => ({ id: '', title: label(n) || n.title, url: `https://roadmap.sh/${s}`, ...(links.get(n.id)?.length ? { resources: links.get(n.id) } : {}) });
      let sections = [];
      if (api?.nodes?.length) {
        const nodes = api.nodes.filter((n) => (n.type === 'topic' || n.type === 'subtopic') && label(n));
        const byId = new Map(nodes.map((n) => [n.id, n]));
        const tops = nodes.filter((n) => n.type === 'topic').sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
        const kids = new Map(tops.map((t) => [t.id, []]));
        // parent = topic linked by an edge, or reached through other linked subtopics; else the nearest topic
        const adj = new Map();
        for (const e of api.edges ?? []) for (const [x, y] of [[e.source, e.target], [e.target, e.source]]) adj.set(x, [...(adj.get(x) ?? []), y]);
        const linkedTopic = (start) => {
          const seen = new Set([start]); let q = [start];
          for (let d = 0; d < 4 && q.length; d++) {
            const nq = [];
            for (const id of q) for (const o of adj.get(id) ?? []) {
              if (seen.has(o)) continue; seen.add(o);
              const t = byId.get(o)?.type;
              if (t === 'topic') return o;
              if (t === 'subtopic') nq.push(o);
            }
            q = nq;
          }
          return null;
        };
        for (const sub of nodes.filter((n) => n.type === 'subtopic')) {
          let parent = linkedTopic(sub.id);
          if (!parent && tops.length) parent = tops.reduce((b, t) => (Math.hypot(t.position.x - sub.position.x, t.position.y - sub.position.y) < Math.hypot(b.position.x - sub.position.x, b.position.y - sub.position.y) ? t : b)).id;
          kids.get(parent)?.push(sub);
        }
        for (const t of tops) {
          const sec = { id: '', title: label(t), topics: [] };
          let sid = slug(sec.title) || `s${sections.length}`;
          while (sections.some((x) => x.id === sid)) sid += '-x';
          sec.id = sid;
          addTopicObj(sec, topicOf(t));
          for (const k of kids.get(t.id).sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)) addTopicObj(sec, topicOf(k));
          sections.push(sec);
        }
      } else {
        const sec = { id: 'topics', title: 'Topics', topics: [] };
        for (const h of heads.sort((a, b) => a.title.localeCompare(b.title))) addTopicObj(sec, topicOf(h));
        sections = [sec];
      }
      const n = sections.reduce((a, x) => a + x.topics.length, 0);
      if (n < 3) continue;
      const title = clean(api?.title?.card ?? api?.title?.page ?? titleCase(s)).replace(/\s*roadmap$/i, '');
      write({
        id: `rmsh-${s}`, title, field: RMSH_FIELD(s), kind: 'path', source: 'roadmapsh', source_name: 'roadmap.sh',
        description: `The ${title} roadmap from roadmap.sh: ${sections.length} areas, ${n} topics, with links to learn each one.`,
        license: 'roadmap.sh (structure used with permission; links only)', url: `https://roadmap.sh/${s}`, sections,
      });
      ok++;
    } catch (e) {
      errors.push(`rmsh-${s}: ${e.message}`);
    }
  }
  if (ok < 20) errors.push(`roadmap.sh: only ${ok} roadmaps built`);
}
await rmshRoadmaps();

const out = { version: 1, generated_at: new Date().toISOString(), roadmaps: catalog };
fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(out));
fs.writeFileSync(
  path.join(OUT, 'README.md'),
  `# Kai learning catalog (generated)\n\nBuilt by \`scripts/roadmaps/build.mjs\` on ${out.generated_at}. Do not edit by hand.\n\n` +
    `Sources: OSSU curricula (MIT / CC BY-SA 4.0, © Open Source Society University, https://github.com/ossu); ` +
    `Microsoft open courses (MIT / CC0); Coding Interview University (CC BY-SA 4.0); roadmap.sh roadmap structure and links (https://roadmap.sh, used with permission); roadmaps written for Kai.\n`,
);
console.log(`catalog: ${catalog.length} roadmaps (${catalog.filter((c) => c.kind === 'path').length} with topics)`);
for (const c of catalog.filter((c) => c.kind === 'path')) console.log(`  ${c.id}: ${c.sections} sections, ${c.topics} topics`);
if (errors.length) {
  console.error('ERRORS:\n' + errors.join('\n'));
  process.exit(1); // fails the job (GitHub emails you); the last good catalog stays live
}
