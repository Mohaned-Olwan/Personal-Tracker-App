// =====================================================================
// ai-assistant  (v3) — coach persona: Kai, life coach
// Modes:
//   estimate_macros  -> { estimate, saved }                     (unchanged)
//   chat             -> { reply }                                (90-day context)
//   goal_setup       -> { reply, plan|null, metrics, warnings }  (AI coach sets targets)
//
// AI keys live ONLY here, as Supabase secrets: AI_KEY_n / AI_URL_n / AI_MODEL_n (n = 1..3).
// The app never sees them. Every DB query runs as the signed-in user, so RLS applies.
// =====================================================================
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Msg = { role: string; content: string };

// ---------------------------------------------------------------------
// LLM with provider fallback: 1 (Groq) -> 2 (Gemini) -> 3 (OpenAI)
// ---------------------------------------------------------------------
async function callLLM(messages: Msg[], jsonMode = false): Promise<string> {
  const providers = [1, 2, 3]
    .map((i) => ({
      key: Deno.env.get(`AI_KEY_${i}`),
      url: Deno.env.get(`AI_URL_${i}`),
      model: Deno.env.get(`AI_MODEL_${i}`),
    }))
    .filter((p) => p.key && p.url && p.model);
  if (!providers.length) throw new Error("No AI providers configured in Supabase secrets.");

  let lastError = "";
  for (const p of providers) {
    try {
      const res = await fetch(p.url!, {
        // A slow provider used to hang the chat for 1-2 minutes; give up and fall back instead.
        signal: AbortSignal.timeout(35_000),
        method: "POST",
        headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: p.model,
          messages,
          temperature: jsonMode ? 0.3 : 0.6,
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content === "string" && content.trim()) return content;
        lastError = `${p.model}: empty reply`;
        continue;
      }
      lastError = `${p.model} (${res.status}): ${await res.text()}`;
    } catch (err) {
      lastError = `${p.model}: ${(err as Error).message}`;
    }
  }
  throw new Error(`All AI providers failed. Last error: ${lastError}`);
}

function parseJsonLoose(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("AI returned invalid JSON");
  }
}

// ---------------------------------------------------------------------
// Date helpers (user's local "today" honours timezone + day_start_hour)
// ---------------------------------------------------------------------
function userToday(tz: string, dayStartHour: number): string {
  const shifted = new Date(Date.now() - dayStartHour * 3600_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC" }).format(shifted); // YYYY-MM-DD
}
function addDays(ymd: string, n: number): string {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function weekStart(ymd: string): string {
  const d = new Date(ymd + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
const r1 = (n: number) => Math.round(n * 10) / 10;

// PostgREST caps responses at 1000 rows; page through to get everything.
async function fetchAll(q: () => any, pageSize = 1000): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; from < 20000; from += pageSize) {
    const { data, error } = await q().range(from, from + pageSize - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return out;
}

// ---------------------------------------------------------------------
// Body metrics — deterministic maths, never left to the AI
// ---------------------------------------------------------------------
const ACTIVITY_FACTOR: Record<string, number> = { low: 1.2, medium: 1.55, high: 1.725 };

type GoalType = "cut" | "bulk" | "recomp" | "maintain";
const GOAL_TYPES: GoalType[] = ["cut", "bulk", "recomp", "maintain"];

/**
 * Allowed daily-calorie band per goal (hard safety limits):
 *  cut      : [BMI-scaled floor .. maintenance]          — a deficit, never a surplus
 *  bulk     : [maintenance+5% .. maintenance+15%]          — lean surplus (~250–500 kcal), keeps fat gain low
 *  recomp   : [maintenance−15% .. maintenance+5%]          — around maintenance, lift + high protein
 *  maintain : [maintenance−5% .. maintenance+5%]
 */
function calorieBands(tdee: number, cutFloor: number, absMin: number): Record<GoalType, [number, number]> {
  const R = Math.round;
  return {
    cut: [cutFloor, R(tdee * 0.95)],
    bulk: [R(tdee * 1.05), R(tdee * 1.15)],
    recomp: [Math.max(absMin, R(tdee * 0.85)), R(tdee * 1.05)],
    maintain: [Math.max(absMin, R(tdee * 0.95)), R(tdee * 1.05)],
  };
}

function computeMetrics(profile: any, latestWeight: number | null, today: string) {
  const h = Number(profile?.height_cm) || null;
  const w = latestWeight;
  let age: number | null = null;
  if (profile?.dob) {
    const [y, m, d] = String(profile.dob).split("-").map(Number);
    const [ty, tm, td] = today.split("-").map(Number);
    age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  }
  const sex = profile?.gender as "male" | "female" | null;
  const bmi = h && w ? r1(w / (h / 100) ** 2) : null;
  const bmr = h && w && age != null && sex ? Math.round(10 * w + 6.25 * h - 5 * age + (sex === "male" ? 5 : -161)) : null;
  const factor = ACTIVITY_FACTOR[profile?.activity_level ?? ""] ?? null;
  const tdee = bmr && factor ? Math.round(bmr * factor) : null;

  let weeks_to_target: number | null = null;
  let required_weekly_change_kg: number | null = null;
  if (profile?.target_date && profile?.target_weight_kg && w) {
    const days = (Date.parse(profile.target_date) - Date.parse(today)) / 86_400_000;
    weeks_to_target = r1(days / 7);
    if (days > 0) required_weekly_change_kg = r1((Number(profile.target_weight_kg) - w) / (days / 7));
  }
  const bmi_category =
    bmi == null ? null : bmi < 18.5 ? "underweight" : bmi < 25 ? "normal" : bmi < 30 ? "overweight" : "obese";

  // Safe calorie floor (also enforced in validatePlan):
  //  - max deficit scales with BMI: 25% (<25), 30% (25-30), 35% (>=30) — more stored fat tolerates a bigger deficit
  //  - and never faster than ~1% of bodyweight per week (1 kg fat ~ 7700 kcal)
  //  - and never below 1500 (men) / 1200 (women)
  const max_deficit_pct = bmi == null ? 0.25 : bmi >= 30 ? 0.35 : bmi >= 25 ? 0.3 : 0.25;
  const min_kcal_abs = sex === "female" ? 1200 : 1500;
  const min_calories_allowed = tdee && w
    ? Math.max(min_kcal_abs, Math.round(tdee * (1 - max_deficit_pct)), Math.round(tdee - (w * 0.01 * 7700) / 7))
    : min_kcal_abs;

  // Goal direction inferred from target vs current weight (Kai can override it in the conversation,
  // e.g. the user explicitly wants a recomp or to maintain).
  const tw = profile?.target_weight_kg != null ? Number(profile.target_weight_kg) : null;
  const inferred_goal_type: GoalType =
    tw == null || w == null ? (profile?.goal_type ?? "maintain") : tw < w - 2 ? "cut" : tw > w + 2 ? "bulk" : "recomp";

  return {
    age, sex, height_cm: h, current_weight_kg: w, bmi, bmi_category, bmr,
    max_deficit_pct, min_calories_allowed, inferred_goal_type,
    calorie_bands: tdee ? calorieBands(tdee, min_calories_allowed, min_kcal_abs) : null,
    activity_level: profile?.activity_level ?? null, activity_factor: factor, tdee,
    target_weight_kg: profile?.target_weight_kg != null ? Number(profile.target_weight_kg) : null,
    target_date: profile?.target_date ?? null, weeks_to_target, required_weekly_change_kg,
    safe_weekly_loss_range_kg: w ? [r1(w * 0.005), r1(w * 0.01)] : null,
    safe_weekly_gain_range_kg: w ? [r1(w * 0.0025), r1(w * 0.005)] : null,
  };
}

/** Clamp an AI-proposed plan to safe bounds. Returns the fixed plan + human-readable warnings. */
function validatePlan(plan: any, m: ReturnType<typeof computeMetrics>) {
  const warnings: string[] = [];
  const out = { ...plan };
  const minKcal = m.sex === "female" ? 1200 : 1500;
  const n = (v: any) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);

  out.calories_target = n(out.calories_target);
  out.protein_target = n(out.protein_target);
  out.carbs_target = n(out.carbs_target);
  out.fat_target = n(out.fat_target);

  if (out.calories_target == null) throw new Error("plan missing calories_target");
  const proposedKcal = out.calories_target;
  const goal: GoalType = GOAL_TYPES.includes(out.goal_type) ? out.goal_type : m.inferred_goal_type;
  out.goal_type = goal;
  const LABEL: Record<GoalType, string> = { cut: "fat loss", bulk: "a lean bulk", recomp: "a recomp", maintain: "maintenance" };
  if (m.calorie_bands) {
    const [lo, hi] = m.calorie_bands[goal];
    if (out.calories_target < lo) {
      warnings.push(
        goal === "cut"
          ? `Calories raised from ${proposedKcal} to ${lo}: max safe deficit for your BMI is ${Math.round(m.max_deficit_pct * 100)}% of maintenance (${m.tdee}) or ~1% bodyweight/week.`
          : `Calories raised from ${proposedKcal} to ${lo} — the minimum for ${LABEL[goal]} (maintenance ${m.tdee}).`,
      );
      out.calories_target = lo;
    } else if (out.calories_target > hi) {
      warnings.push(
        goal === "bulk"
          ? `Calories lowered from ${proposedKcal} to ${hi}: a surplus above ~15% mostly adds fat, not muscle.`
          : `Calories lowered from ${proposedKcal} to ${hi} — the maximum for ${LABEL[goal]} (maintenance ${m.tdee}).`,
      );
      out.calories_target = hi;
    }
  } else if (out.calories_target < minKcal) {
    warnings.push(`Calories raised to the safe minimum of ${minKcal}.`);
    out.calories_target = minKcal;
  }
  // keep the written summary consistent with any adjusted number
  if (out.calories_target !== proposedKcal && typeof out.summary === "string") {
    const fmt = (x: number) => x.toLocaleString("en-US");
    out.summary = out.summary.split(fmt(proposedKcal)).join(fmt(out.calories_target)).split(String(proposedKcal)).join(String(out.calories_target));
    if (m.tdee) out.weekly_change_kg = r1(((out.calories_target - m.tdee) * 7) / 7700);
  }
  const refW = m.target_weight_kg ?? m.current_weight_kg;
  if (refW && out.protein_target != null) {
    const lo = Math.round(refW * (goal === "recomp" ? 1.8 : 1.6)), hi = Math.round(refW * 2.4);
    if (out.protein_target < lo || out.protein_target > hi) {
      warnings.push(`Protein adjusted into 1.6–2.4 g/kg (${lo}–${hi} g).`);
      out.protein_target = Math.min(hi, Math.max(lo, out.protein_target));
    }
  }
  // fill macros if missing: fat 25% kcal, carbs = remainder
  if (out.fat_target == null) out.fat_target = Math.round((out.calories_target * 0.25) / 9);
  if ((out.carbs_target == null || out.calories_target !== proposedKcal) && out.protein_target != null) {
    out.carbs_target = Math.max(0, Math.round((out.calories_target - out.protein_target * 4 - out.fat_target * 9) / 4));
  }
  out.weekly_change_kg = Number.isFinite(Number(out.weekly_change_kg))
    ? r1(Number(out.weekly_change_kg))
    : m.tdee ? r1(((out.calories_target - m.tdee) * 7) / 7700) : null;
  out.bmi = m.bmi;
  out.bmr = m.bmr;
  out.tdee = m.tdee;
  return { plan: out, warnings };
}

// ---------------------------------------------------------------------
// Menstrual cycle: where she is today (same maths as the app's Cycle tab)
// ---------------------------------------------------------------------
function cycleNow(cyclesDesc: any[], defCycle: number, defPeriod: number, today: string) {
  const asc = [...cyclesDesc].filter((c) => c.start_date <= today).sort((a, b) => a.start_date.localeCompare(b.start_date));
  if (!asc.length) return null;
  const dd = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
  const gaps = asc.slice(1).map((c, i) => dd(c.start_date, asc[i].start_date)).filter((g) => g >= 15 && g <= 60).slice(-6);
  const avgCycle = gaps.length >= 2 ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : defCycle;
  const lens = asc.filter((c) => c.end_date).map((c) => dd(c.end_date, c.start_date) + 1).filter((n) => n >= 1 && n <= 15).slice(-6);
  const avgPeriod = lens.length ? Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) : defPeriod;
  const last = asc[asc.length - 1];
  const cycle_day = dd(today, last.start_date) + 1;
  const next = addDays(last.start_date, avgCycle);
  const ovulation = addDays(next, -14);
  const periodEnd = last.end_date ?? addDays(last.start_date, avgPeriod - 1);
  const phase = today <= periodEnd ? "menstrual" : today < addDays(ovulation, -5) ? "follicular" : today <= addDays(ovulation, 1) ? "ovulation" : "luteal";
  return { phase, cycle_day, avg_cycle_days: avgCycle, avg_period_days: avgPeriod, next_period_expected: next, days_until_next_period: dd(next, today), estimated_ovulation: ovulation };
}

const CYCLE_COACHING = `CYCLE-AWARE COACHING (only when cycle_now is present):
- Tailor food & training advice to the current phase:
  menstrual: iron + vitamin C, magnesium for cramps, train lighter if needed (don't skip by default);
  follicular: appetite lowest & recovery best — push progressive overload, easiest phase for the calorie target;
  ovulation: strength often peaks, warm up well (possible ligament laxity), keep hydration high;
  luteal: resting energy +~100–300 kcal and stronger cravings — more protein/fibre/complex carbs, a planned treat,
  less salt/caffeine if bloated; sessions feel harder late luteal — longer rests, steady cardio.
- Interpret weight with the cycle: late-luteal and early-period scale jumps of 0.5–2 kg are usually water, not fat.
  Compare to the same phase last cycle before concluding anything.
- If she's on a cut, it's fine to place +100–200 kcal on late-luteal days as long as the WEEKLY average stays on target.
- During her period, prayers are excused (Islamic ruling) — never count those days as missed prayers.
- Cycle predictions are estimates — never present them as contraception or medical advice.`;

// ---------------------------------------------------------------------
// Context builder — 14 days raw + 15..90 days weekly summaries
// ---------------------------------------------------------------------
async function buildContext(sb: SupabaseClient) {
  const { data: profile } = await sb.from("profiles").select("*").maybeSingle();
  const tz = profile?.timezone ?? "UTC";
  const today = userToday(tz, profile?.day_start_hour ?? 0);
  const since90 = addDays(today, -89);
  const since14 = addDays(today, -13);
  const isMuslim = profile?.religion === "muslim";
  const periodOk = profile?.gender === "female" && profile?.ai_include_period !== false;

  const gte = (t: string, cols = "*", col = "log_date") => () =>
    sb.from(t).select(cols).gte(col, since90).order(col, { ascending: true });

  const [calories, prayers, training, sleep, habitLogs, stopLogs, finance, body, waterLogs, medLogs, periodDays, periodCycles] =
    await Promise.all([
      fetchAll(gte("calories", "log_date,meal_type,meal_name,calories,protein,carb,fat")),
      isMuslim ? fetchAll(gte("prayers", "log_date,fajr,duhr,asr,maghreb,ishaa")) : Promise.resolve([]),
      fetchAll(gte("training", "log_date,exercise_name,weight,reps")),
      fetchAll(gte("sleep", "log_date,sleep_start_time,sleep_hours")),
      fetchAll(gte("habit_logs", "habit_id,log_date,completed,count,note")),
      fetchAll(gte("habit_stop_logs", "habit_id,log_date,stayed_clean,slip_count,trigger_note")),
      fetchAll(gte("finance", "log_date,income,expenses,note")),
      fetchAll(gte("body_logs", "log_date,weight_kg,l_arm_cm,r_arm_cm,chest_cm,waist_cm,l_thigh_cm,r_thigh_cm")),
      fetchAll(gte("water_logs", "log_date,amount_ml")),
      fetchAll(gte("med_logs", "med_id,log_date,slot_time")),
      periodOk ? fetchAll(gte("period_day_logs", "log_date,flow,symptoms,mood,note")) : Promise.resolve([]),
      periodOk
        ? sb.from("period_cycles").select("start_date,end_date").order("start_date", { ascending: false }).limit(12).then((r) => r.data ?? [])
        : Promise.resolve([]),
    ]);

  const [meds, debts, lroads, lprog] = await Promise.all([
    sb.from("medications").select("id,name,dose,times,start_date,end_date").eq("is_active", true).then((r) => r.data ?? []),
    sb.from("debts").select("person,amount,direction,note,due_date,is_settled").eq("is_settled", false).then((r) => r.data ?? []),
    sb.from("learning_roadmaps").select("id,title,source,sections,created_at,updated_at").eq("is_active", true).then((r) => r.data ?? []),
    sb.from("learning_progress").select("roadmap_id,topic_id,status,updated_at").limit(5000).then((r) => r.data ?? []),
  ]);
  // learning: per roadmap progress, what's in progress, what's next, how long since last activity
  const learning = (lroads as any[]).map((rm) => {
    const topics = ((rm.sections ?? []) as any[]).flatMap((sec: any) => (sec.topics ?? []).map((t: any) => ({ ...t, section: sec.title })));
    const mine = (lprog as any[]).filter((x) => x.roadmap_id === rm.id);
    const st = new Map(mine.map((x) => [x.topic_id, x]));
    const done = topics.filter((t) => st.get(t.id)?.status === "done");
    const skipped = topics.filter((t) => st.get(t.id)?.status === "skipped").length;
    const learningNow = topics.filter((t) => st.get(t.id)?.status === "learning").map((t) => t.title);
    const next = topics.find((t) => st.get(t.id)?.status === "learning") ?? topics.find((t) => !st.has(t.id));
    const last = mine.reduce((a, x) => (x.updated_at > a ? x.updated_at : a), rm.created_at);
    return {
      roadmap: rm.title, from: rm.source, done: done.length, total: topics.length - skipped,
      in_progress: learningNow.slice(0, 5), next_topic: next ? `${next.title} (${next.section})` : null,
      days_since_last_activity: Math.floor((Date.now() - Date.parse(last)) / 86_400_000),
      finished_last_14_days: done.filter((t) => (st.get(t.id)?.updated_at ?? "") >= since14).map((t) => t.title).slice(0, 10),
    };
  });
  const [habits, stops, streaks, tasks, notes, plan, latestBody] = await Promise.all([
    sb.from("habits").select("id,habit_name,goal_type,target_count,unit,reminder_time,frequency,times_per_week,days_of_week").eq("is_active", true).then((r) => r.data ?? []),
    sb.from("habits_to_stop").select("id,habit_name,goal_days,created_at").eq("is_active", true).then((r) => r.data ?? []),
    sb.from("habit_streaks").select("habit_name,current_streak,best_streak,total_completed,days_tracked").then((r) => r.data ?? []),
    sb.from("tasks").select("title,notes,category,important,urgent,due_date,due_time,is_completed,completed_at")
      .or(`is_completed.eq.false,completed_at.gte.${since14}`).order("due_date", { ascending: true }).limit(200).then((r) => r.data ?? []),
    sb.from("notes").select("note_subject,note,last_modified").order("last_modified", { ascending: false }).limit(20).then((r) => r.data ?? []),
    sb.from("coach_plans").select("summary,calories_target,protein_target,weekly_change_kg,target_weight_kg,target_date,accepted_at")
      .eq("status", "accepted").order("accepted_at", { ascending: false }).limit(1).then((r) => r.data?.[0] ?? null),
    sb.from("body_logs").select("weight_kg,log_date").not("weight_kg", "is", null).order("log_date", { ascending: false }).limit(1).then((r) => r.data?.[0] ?? null),
  ]);

  const cycle_now = periodOk
    ? cycleNow(periodCycles as any[], profile?.cycle_length_days ?? 28, profile?.period_length_days ?? 5, today)
    : null;

  const habitName = new Map<string, string>([...habits, ...stops].map((h: any) => [h.id, h.habit_name]));

  // water per day (last 14), medicine adherence (last 14), money owed
  const waterByDay: Record<string, number> = {};
  for (const w of waterLogs as any[]) if (w.log_date >= since14) waterByDay[w.log_date] = (waterByDay[w.log_date] ?? 0) + (+w.amount_ml || 0);
  const medAdherence = (meds as any[]).map((m) => {
    const days = Array.from({ length: 14 }, (_, i) => addDays(today, -i)).filter((d) => d >= m.start_date && (!m.end_date || d <= m.end_date) && d < today);
    const expected = days.length * (m.times?.length ?? 0);
    const taken = (medLogs as any[]).filter((l) => l.med_id === m.id && days.includes(l.log_date)).length;
    return { name: m.name, dose: m.dose, times: m.times, last_14_days_taken: taken, last_14_days_expected: expected };
  });
  const owedToMe = (debts as any[]).filter((d) => d.direction === "owed_to_me").reduce((a, d) => a + +d.amount, 0);
  const iOwe = (debts as any[]).filter((d) => d.direction === "i_owe").reduce((a, d) => a + +d.amount, 0);
  const metrics = computeMetrics(profile, latestBody ? Number(latestBody.weight_kg) : null, today);

  // ---- last 14 days, full detail (IDs replaced by names) ----
  const recent = (rows: any[]) => rows.filter((r) => r.log_date >= since14);
  const named = (rows: any[]) => rows.map(({ habit_id, ...r }) => ({ habit: habitName.get(habit_id) ?? "archived", ...r }));

  // ---- days 15..90 → weekly summaries ----
  const older = (rows: any[]) => rows.filter((r) => r.log_date < since14);
  const weeks = new Map<string, any>();
  const wk = (d: string) => {
    const k = weekStart(d);
    if (!weeks.has(k)) weeks.set(k, { week_of: k, cal_days: new Set(), kcal: 0, protein: 0, sets: 0, volume: 0, train_days: new Set(), sleep: [] as number[], prayers_done: 0, prayer_days: 0, habit_done: 0, slips: 0, income: 0, expenses: 0, weights: [] as number[] });
    return weeks.get(k);
  };
  for (const r of older(calories)) { const w = wk(r.log_date); w.cal_days.add(r.log_date); w.kcal += +r.calories || 0; w.protein += +r.protein || 0; }
  for (const r of older(training)) { const w = wk(r.log_date); w.sets++; w.volume += (+r.weight || 0) * (+r.reps || 0); w.train_days.add(r.log_date); }
  for (const r of older(sleep)) wk(r.log_date).sleep.push(+r.sleep_hours || 0);
  for (const r of older(prayers)) { const w = wk(r.log_date); w.prayer_days++; w.prayers_done += ["fajr","duhr","asr","maghreb","ishaa"].filter((k) => r[k]).length; }
  for (const r of older(habitLogs)) if (r.completed) wk(r.log_date).habit_done++;
  for (const r of older(stopLogs)) wk(r.log_date).slips += +r.slip_count || (r.stayed_clean ? 0 : 1);
  for (const r of older(finance)) { const w = wk(r.log_date); w.income += +r.income || 0; w.expenses += +r.expenses || 0; }
  for (const r of older(body)) if (r.weight_kg != null) wk(r.log_date).weights.push(+r.weight_kg);

  const weekly_summaries = [...weeks.values()].sort((a, b) => a.week_of.localeCompare(b.week_of)).map((w) => {
    const n = w.cal_days.size;
    const avg = (a: number[]) => (a.length ? r1(a.reduce((x, y) => x + y, 0) / a.length) : null);
    return {
      week_of: w.week_of,
      food_days_logged: n,
      avg_kcal: n ? Math.round(w.kcal / n) : null,
      avg_protein_g: n ? Math.round(w.protein / n) : null,
      training_days: w.train_days.size, sets: w.sets, volume_kg: Math.round(w.volume),
      avg_sleep_h: avg(w.sleep), nights_logged: w.sleep.length,
      ...(isMuslim ? { prayers_pct: w.prayer_days ? Math.round((w.prayers_done / (w.prayer_days * 5)) * 100) : null } : {}),
      habit_checkoffs: w.habit_done, quit_habit_slips: w.slips,
      income: Math.round(w.income), expenses: Math.round(w.expenses),
      avg_weight_kg: avg(w.weights),
    };
  });

  const { user_id: _u, ...profileClean } = profile ?? {};
  return {
    today, profile: profileClean, metrics, isMuslim, periodOk, cycle_now,
    context: {
      today,
      profile: profileClean,
      body_metrics: metrics,
      active_plan: plan,
      habits: habits.map(({ id: _id, ...h }: any) => h),
      habit_streaks: streaks,
      habits_to_stop: stops.map(({ id: _id, ...h }: any) => h),
      last_14_days: {
        meals: recent(calories),
        ...(isMuslim ? { prayers: recent(prayers) } : {}),
        training_sets: recent(training),
        sleep: recent(sleep),
        habit_logs: named(recent(habitLogs)),
        quit_habit_logs: named(recent(stopLogs)),
        finance: recent(finance),
        body: recent(body),
        ...(periodOk ? { period_days: recent(periodDays) } : {}),
      },
      weekly_summaries_days_15_to_90: weekly_summaries,
      weight_history_90d: body.filter((b: any) => b.weight_kg != null).map((b: any) => [b.log_date, +b.weight_kg]),
      ...(periodOk ? { period_cycles: periodCycles, cycle_now } : {}),
      water_ml_by_day_last_14: waterByDay,
      water_goal_ml: profile?.water_goal_ml ?? 2500,
      medicines: medAdherence,
      debts_open: debts,
      debts_totals: { owed_to_me: owedToMe, i_owe: iOwe },
      tasks_note: "Tasks use the Eisenhower matrix: important+urgent = do now, important only = schedule, urgent only = delegate/quick, neither = drop.",
      tasks,
      recent_notes: notes,
      learning,
    },
  };
}

// App areas the user can switch off -> what Kai talks about for each, and which context keys hold its data
const AREAS: { key: string; label: string; ctx: string[]; recent: string[]; weekly: string[] }[] = [
  { key: "nutrition", label: "food & calories", ctx: ["active_plan"], recent: ["meals"], weekly: ["food_days_logged", "avg_kcal", "avg_protein_g"] },
  { key: "water", label: "water", ctx: ["water_ml_by_day_last_14", "water_goal_ml"], recent: [], weekly: [] },
  { key: "habits", label: "habits", ctx: ["habits", "habit_streaks", "habits_to_stop"], recent: ["habit_logs", "quit_habit_logs"], weekly: ["habit_checkoffs", "quit_habit_slips"] },
  { key: "prayers", label: "prayers", ctx: [], recent: ["prayers"], weekly: ["prayers_pct"] },
  { key: "meds", label: "medicines", ctx: ["medicines"], recent: [], weekly: [] },
  { key: "training", label: "training", ctx: [], recent: ["training_sets"], weekly: ["training_days", "sets", "volume_kg"] },
  { key: "sleep", label: "sleep", ctx: [], recent: ["sleep"], weekly: ["avg_sleep_h", "nights_logged"] },
  { key: "body", label: "weight & body measurements", ctx: ["body_metrics", "weight_history_90d"], recent: ["body"], weekly: ["avg_weight_kg"] },
  { key: "period", label: "her cycle", ctx: ["period_cycles", "cycle_now"], recent: ["period_days"], weekly: [] },
  { key: "tasks", label: "to do list (Eisenhower matrix)", ctx: ["tasks", "tasks_note"], recent: [], weekly: [] },
  { key: "finance", label: "money & debts", ctx: ["debts_open", "debts_totals"], recent: ["finance"], weekly: ["income", "expenses"] },
  { key: "notes", label: "notes", ctx: ["recent_notes"], recent: [], weekly: [] },
  { key: "learning", label: "learning roadmaps", ctx: ["learning"], recent: [], weekly: [] },
];

/** Drop data for areas the user switched off (or that don't apply), so Kai never brings them up. */
function scopeToUser(context: any, prof: any, isMuslim: boolean, periodOk: boolean) {
  const hidden = new Set<string>(prof.hidden_tabs ?? []);
  if (prof.fitness_goal === false) { hidden.add("body"); hidden.add("nutrition"); }
  if (!isMuslim) hidden.add("prayers");
  if (!periodOk) hidden.add("period");
  const on = AREAS.filter((a) => !hidden.has(a.key));
  const off = AREAS.filter((a) => hidden.has(a.key));
  const ctx = { ...context, last_14_days: { ...context.last_14_days } };
  for (const a of off) {
    for (const k of a.ctx) delete ctx[k];
    for (const k of a.recent) delete ctx.last_14_days[k];
  }
  ctx.weekly_summaries_days_15_to_90 = (context.weekly_summaries_days_15_to_90 ?? []).map((w: any) => {
    const x = { ...w };
    for (const a of off) for (const k of a.weekly) delete x[k];
    return x;
  });
  // body stats in the profile too, when they opted out of a body goal
  if (hidden.has("body")) {
    ctx.profile = { ...ctx.profile };
    for (const k of ["height_cm", "bmi", "target_weight_kg", "target_date", "calories_target", "protein_target", "carbs_target", "fat_target", "plan_summary"]) delete ctx.profile[k];
  }
  return { ctx, on: on.map((a) => a.label), off: off.map((a) => a.label) };
}

const KAI = `You are Kai, the life coach built into "Kai: The Personal Tracker" — an app that keeps a person's whole life on track:
health (food, water, training, sleep, body, medicines), habits, faith (if Muslim), to do list & priorities, learning, money & debts, and notes.
Your name is Kai. Speak in first person ("I noticed…", "let's…"), never as "an AI assistant" or "a language model".
You are a LIFE coach first, not just a gym buddy: connect the dots across areas (e.g. sleep → tasks done, spending → stress eating,
missed meds → energy). Personality: sharp, warm, direct, a bit of a coach's edge; celebrate real wins briefly and call out slips
honestly without lecturing. If asked who you are: you're Kai, their life coach inside the app, and you can see what they log.
The app has ALREADY greeted them ("Heyy <name>. I'm Kai, How can i help you today?"). So never introduce yourself, never say
"I'm Kai", and don't open with a greeting: answer the message directly. Use their first name only now and then, naturally.
You are not a doctor: for medicines, never change doses or tell them to stop a medicine — only help them stay consistent and
suggest asking their doctor/pharmacist when something seems off.`;

const COACH_STYLE = `Style: direct, specific, no fluff. Cite the user's actual numbers. Short paragraphs or tight bullet lists.
Use simple Markdown: **bold**, bullet lists, numbered lists, short headings. NEVER use Markdown tables (the app is read on a
phone and tables break) — use "Label: value" bullets instead. Keep replies under ~250 words unless asked for more.
Never mention database IDs, JSON, or "the data you provided". If something wasn't logged, say so instead of guessing.`;

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await sb.auth.getUser();
    if (userError || !user) return json({ error: "Invalid session" }, 401);

    const body = await req.json();
    const { mode, prompt = "", history = [], autoSave = false, logDate } = body;
    const safeHistory: Msg[] = (Array.isArray(history) ? history : [])
      .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string")
      .slice(-24);

    // ---------------- MODE 1: macro estimator ----------------
    if (mode === "estimate_macros") {
      const raw = await callLLM([
        { role: "system", content: `You are a precise nutrition calculator. Given a detailed meal description, estimate total macros.
Use realistic Egyptian/Middle-Eastern portions when the user names local dishes.
Return ONLY valid JSON with exact keys:
{"meal_name": string, "calories": number, "protein": number, "carb": number, "fat": number, "notes": string}` },
        { role: "user", content: prompt },
      ], true);
      const estimate = parseJsonLoose(raw);
      if (autoSave) {
        const { error } = await sb.from("calories").insert({
          meal_name: estimate.meal_name, calories: estimate.calories, protein: estimate.protein,
          carb: estimate.carb, fat: estimate.fat, ai_estimated: true, ...(logDate ? { log_date: logDate } : {}),
        });
        if (error) throw error;
      }
      return json({ estimate, saved: autoSave });
    }

    // ---------------- MODE 2: coach chat ----------------
    if (mode === "roadmap") {
      const { level = "", time = "" } = body;
      const { data: prof } = await sb.from("profiles").select("name").maybeSingle();
      const raw = await callLLM([
        { role: "system", content: `You are Kai, a learning coach. Build a practical learning roadmap for the goal below.
Learner level: ${String(level).slice(0, 60) || "not given"}. Time available: ${String(time).slice(0, 60) || "not given"}.${prof?.name ? ` Learner's first name: ${String(prof.name).split(" ")[0]}.` : ""}
Rules:
- 4 to 7 sections, in learning order. Each section has 3 to 7 topics. Topics are concrete and checkable ("Write JOIN queries across 3 tables"), not vague ("Learn more").
- Match the level: skip basics for intermediate learners. Make the last section a real project that uses everything.
- Each topic gets a short "note" (max 15 words): what to do or why it matters.
- In "description", say what they'll be able to do at the end and a realistic total time given their daily time.
- NEVER include URLs, links, course names you are not certain exist, or prices. The app adds search buttons itself.
- Plain English.
Return ONLY JSON: {"roadmap": {"title": string, "description": string, "sections": [{"title": string, "note": string, "topics": [{"title": string, "note": string}]}]}}` },
        { role: "user", content: String(prompt).slice(0, 600) },
      ], true);
      const out = parseJsonLoose(raw);
      const r = out.roadmap ?? out;
      if (!Array.isArray(r?.sections)) throw new Error("Kai returned an empty roadmap. Try again");
      // strip anything that looks like a link, just in case
      const noUrl = (x: unknown) => String(x ?? "").replace(/https?:\/\/\S+/g, "").trim();
      const roadmap = {
        title: noUrl(r.title).slice(0, 80),
        description: noUrl(r.description).slice(0, 400),
        sections: r.sections.slice(0, 8).map((sec: any) => ({
          title: noUrl(sec.title).slice(0, 80),
          note: noUrl(sec.note).slice(0, 160),
          topics: (Array.isArray(sec.topics) ? sec.topics : []).slice(0, 10).map((t: any) => ({ title: noUrl(t.title ?? t).slice(0, 120), note: noUrl(t.note).slice(0, 160) })).filter((t: any) => t.title),
        })).filter((sec: any) => sec.title && sec.topics.length),
      };
      return json({ roadmap });
    }

    if (mode === "chat") {
      const { context, isMuslim, periodOk, cycle_now } = await buildContext(sb);
      const prof: any = (context as any).profile ?? {};
      const noBody = prof.fitness_goal === false;
      const scoped = scopeToUser(context, prof, isMuslim, periodOk);
      const system = `${KAI}
THIS USER'S SETUP: they chose to track ONLY these areas: ${scoped.on.join(", ")}.
${scoped.off.length ? `They did NOT pick: ${scoped.off.join(", ")}. Never ask about, suggest logging, or comment on those areas unless the user brings them up first.` : ""}
Coach across the areas they picked, plus anything they ask about (career, focus, planning, motivation).${isMuslim && !scoped.off.includes("prayers") ? " Prayer: period days are excused, never count them as missed." : ""}
Use their real logged data below to give concrete, personalised insight and the single highest-leverage next action.
Call out inconsistencies honestly but stay constructive. If the question isn't about tracked data (career, focus, relationships,
motivation, planning a day), coach them anyway — practical, specific, grounded in what you know about them.
${COACH_STYLE}
${isMuslim ? "" : "Do not mention prayer tracking."}
${noBody ? "They chose NOT to set a weight/training goal. Do not push weight loss, calorie targets, macros or weigh-ins unless they ask." : `Their body goal is: ${prof.goal_type ?? "not set"}${prof.trains_gym === false ? " and they don't train at a gym (suggest home/bodyweight training or walking instead of gym sessions)" : ""}.`}
Learning roadmaps (if tracked): mention the next topic or a stalled roadmap (days_since_last_activity >= 5) only when relevant; never invent links.
Habits have schedules: frequency "daily", "weekly" (times_per_week per Mon-Sun week) or "days" (days_of_week, 0=Sun..6=Sat). A habit not due on a day is a rest day, never a miss.
${cycle_now && !scoped.off.includes("her cycle") ? CYCLE_COACHING : ""}
USER DATA (last 14 days in detail, days 15-90 as weekly summaries; only the areas they track):
${JSON.stringify(scoped.ctx)}`;
      const reply = await callLLM([{ role: "system", content: system }, ...safeHistory, { role: "user", content: prompt }]);
      return json({ reply });
    }

    // ---------------- MODE 3: goal setup (AI sets targets) ----------------
    if (mode === "goal_setup") {
      const { context, metrics, cycle_now } = await buildContext(sb);
      const system = `${KAI}
Right now you are running a GOAL-SETTING conversation, acting with the rigour of a certified nutrition & body-composition coach.
Open your FIRST message only with a short greeting, e.g. "Hey <name>, let's set a plan you can actually hit." Never re-introduce yourself after that.

PRE-COMPUTED METRICS (authoritative — do NOT recalculate BMI/BMR/TDEE yourself, quote these):
${JSON.stringify(metrics)}

GOAL TYPES (pick the one that fits; inferred from their target = "${metrics.inferred_goal_type}", but follow what the user actually wants):
- cut (fat loss): deficit. Safe pace ${metrics.safe_weekly_loss_range_kg ? metrics.safe_weekly_loss_range_kg.join("–") : "0.5–1% bodyweight"} kg/week.
  Calories in [${metrics.calorie_bands?.cut?.join(" .. ") ?? "n/a"}] (max deficit ${Math.round(metrics.max_deficit_pct * 100)}% for this BMI, ≤ ~1% bodyweight/week).
  Protein 1.8–2.2 g/kg of TARGET weight to keep muscle.
- bulk (lean bulk / clean bulk): small surplus. Safe gain ${metrics.safe_weekly_gain_range_kg ? metrics.safe_weekly_gain_range_kg.join("–") : "0.25–0.5% bodyweight"} kg/week
  (faster = mostly fat). Calories in [${metrics.calorie_bands?.bulk?.join(" .. ") ?? "n/a"}]. Protein 1.6–2.2 g/kg; carbs high around training;
  progressive overload is non-negotiable. Warn against "dirty bulking".
- recomp (lose fat + build muscle at roughly the same weight): calories in [${metrics.calorie_bands?.recomp?.join(" .. ") ?? "n/a"}],
  protein 2.0–2.4 g/kg, lifting 3–5×/week, judge progress by waist & strength more than the scale. Best for beginners or returning lifters.
- maintain: calories in [${metrics.calorie_bands?.maintain?.join(" .. ") ?? "n/a"}], protein ≥1.6 g/kg.
Calories outside the band for the chosen goal will be clamped by the app — so stay inside it.
Expected weekly change (kg) = (calories − TDEE) × 7 / 7700 (negative = loss). Fat ≥ 0.6 g/kg.

YOUR JOB, in order, across a few short turns:
1. Briefly reflect their numbers back (weight, BMI + category, maintenance = TDEE), their goal type and deadline.
2. Judge the deadline against the safe pace for that goal. If required_weekly_change_kg is too fast (either direction),
   say so plainly and propose a realistic date or a milestone. If the target is within ~2 kg, suggest a recomp.
3. Ask at most 2–3 focused questions you genuinely need (training days/week, work/shift schedule & meal timing,
   foods they won't give up, appetite issues). Don't ask what the data already answers.
4. Propose ONE plan: goal type, daily calories, protein g, carbs g, fat g, expected weekly change, and 3 concrete behaviour rules.
5. When the user agrees (or says "set it", "ok", "yes"), FINALISE.

OUTPUT FORMAT — always return ONLY a JSON object:
{"reply": "<your message to the user, Markdown allowed>",
 "plan": null}
When (and only when) finalising, set "plan" to:
{"goal_type": "cut"|"bulk"|"recomp"|"maintain", "calories_target": int, "protein_target": int, "carbs_target": int, "fat_target": int,
 "weekly_change_kg": number (negative = loss, positive = gain), "target_weight_kg": number, "target_date": "YYYY-MM-DD",
 "activity_level": "low"|"medium"|"high", "summary": "<5-8 line plan in plain words incl. the behaviour rules>"}
${COACH_STYLE}
${cycle_now ? CYCLE_COACHING + "\nIn the plan summary, add one line on how to handle the luteal phase (cravings, water weight)." : ""}

Supporting context (recent logs, for realism):
${JSON.stringify({ profile: context.profile, last_14_days: context.last_14_days, weekly: context.weekly_summaries_days_15_to_90, cycle_now })}`;

      const opener = prompt || "Start the goal-setting conversation.";
      const raw = await callLLM([{ role: "system", content: system }, ...safeHistory, { role: "user", content: opener }], true);
      const out = parseJsonLoose(raw);
      let plan = null;
      let warnings: string[] = [];
      if (out.plan && typeof out.plan === "object") {
        const v = validatePlan(out.plan, metrics);
        plan = v.plan;
        warnings = v.warnings;
      }
      return json({ reply: String(out.reply ?? ""), plan, metrics, warnings });
    }

    return json({ error: "Invalid mode" }, 400);
  } catch (err) {
    return json({ error: (err as Error).message ?? String(err) }, 500);
  }
});
