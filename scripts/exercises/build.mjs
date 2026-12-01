// Builds Kai's exercise library into the catalog output (runs in the same nightly job as the roadmaps).
//
//   node scripts/exercises/build.mjs <sources-dir> <out-dir>
//
// Sources:
//  - hasaneyldrm/exercises-dataset (data: MIT). Its GIFs/images are © Gym visual and NOT licensed for reuse,
//    so we never copy or embed them: exercises link out to the GIF on that repo's GitHub page instead.
//  - yuhonas/free-exercise-db (public domain, Unlicense): data + 2 photos per exercise, used as the visuals.
// Exercises found in both are merged (one entry, with photos). Output:
//   out/ex/index.json  { version, generated_at, exercises: [[id, name, target, bodyPart, equipment, hasPhotos], ...] }
//   out/ex/d/<id>.json { id, name, target, bodyPart, equipment, secondary[], steps[], photos?[2], animation?, credit }
import fs from 'node:fs';
import path from 'node:path';

const [, , SRC = 'sources', OUT = 'out'] = process.argv;
const HASAN = path.join(SRC, 'exercises-dataset');
const FEDB = path.join(SRC, 'free-exercise-db');
const FEDB_RAW = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

const STOP = new Set(['the', 'a', 'with', 'on', 'and', 'to', 'of', 'version', 'v', 'medium', 'grip', 'normal']);
const SYN = { dumbbell: 'db', dumbbells: 'db', barbell: 'bb', 'e-z': 'ez', ez: 'ez', curl: 'curl', curls: 'curl', 'pull-up': 'pullup', pullups: 'pullup', 'push-up': 'pushup', pushups: 'pushup', 'sit-up': 'situp', situps: 'situp', 'chin-up': 'chinup', raises: 'raise', presses: 'press', rows: 'row', extensions: 'extension', flyes: 'fly', flys: 'fly', flye: 'fly', crunches: 'crunch', lunges: 'lunge', squats: 'squat' };
const key = (name) =>
  name.toLowerCase().replace(/[()\/,]/g, ' ').split(/\s+/).map((w) => SYN[w] ?? w.replace(/[^a-z0-9]/g, '')).filter((w) => w && !STOP.has(w)).sort().join(' ');
const title = (s) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bEz\b/g, 'EZ').replace(/\bV\.? ?/g, 'V ');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// free-exercise-db → common taxonomy
const FE_PART = {
  quadriceps: 'upper legs', hamstrings: 'upper legs', glutes: 'upper legs', adductors: 'upper legs', abductors: 'upper legs',
  calves: 'lower legs', chest: 'chest', shoulders: 'shoulders', biceps: 'upper arms', triceps: 'upper arms', forearms: 'lower arms',
  abdominals: 'waist', lats: 'back', 'middle back': 'back', 'lower back': 'back', traps: 'back', neck: 'neck',
};
const FE_EQUIP = { 'body only': 'body weight', kettlebells: 'kettlebell', bands: 'band', machine: 'leverage machine', 'e-z curl bar': 'ez barbell', 'exercise ball': 'stability ball', other: 'other' };

const hasan = JSON.parse(fs.readFileSync(path.join(HASAN, 'data/exercises.json'), 'utf8'));
const fedb = JSON.parse(fs.readFileSync(path.join(FEDB, 'dist/exercises.json'), 'utf8'));
const feByKey = new Map(fedb.map((f) => [key(f.name), f]));

const out = [];
const usedFe = new Set();
for (const h of hasan) {
  const f = feByKey.get(key(h.name));
  if (f) usedFe.add(f.id);
  const steps = h.instruction_steps?.en?.length ? h.instruction_steps.en : f?.instructions ?? [];
  out.push({
    id: `h${h.id}`,
    name: title(h.name),
    target: h.target,
    bodyPart: h.body_part,
    equipment: h.equipment,
    secondary: (h.secondary_muscles ?? []).filter((m) => m !== h.target),
    steps,
    ...(f?.images?.length >= 2 ? { photos: f.images.slice(0, 2).map((p) => FEDB_RAW + p) } : {}),
    animation: `https://github.com/hasaneyldrm/exercises-dataset/blob/main/${h.gif_url}`,
    credit: f ? 'Data: exercises-dataset (MIT) · Photos: free-exercise-db (public domain)' : 'Data: exercises-dataset (MIT)',
  });
}
for (const f of fedb) {
  if (usedFe.has(f.id) || !f.images?.length) continue;
  const m = f.primaryMuscles?.[0] ?? '';
  out.push({
    id: `f${slug(f.id)}`,
    name: f.name,
    target: m,
    bodyPart: f.category === 'cardio' ? 'cardio' : FE_PART[m] ?? 'other',
    equipment: FE_EQUIP[f.equipment] ?? f.equipment ?? 'body weight',
    secondary: f.secondaryMuscles ?? [],
    steps: f.instructions ?? [],
    photos: f.images.slice(0, 2).map((p) => FEDB_RAW + p),
    credit: 'free-exercise-db (public domain)',
  });
}
out.sort((a, b) => a.name.localeCompare(b.name));

if (out.length < 500) {
  console.error(`only ${out.length} exercises - a source format probably changed`);
  process.exit(1);
}
fs.mkdirSync(path.join(OUT, 'ex', 'd'), { recursive: true });
for (const e of out) fs.writeFileSync(path.join(OUT, 'ex', 'd', `${e.id}.json`), JSON.stringify(e));
fs.writeFileSync(
  path.join(OUT, 'ex', 'index.json'),
  JSON.stringify({ version: 1, generated_at: new Date().toISOString(), exercises: out.map((e) => [e.id, e.name, e.target, e.bodyPart, e.equipment, e.photos ? 1 : 0]) }),
);
console.log(`exercises: ${out.length} (${out.filter((e) => e.photos).length} with photos, ${usedFe.size} merged)`);
