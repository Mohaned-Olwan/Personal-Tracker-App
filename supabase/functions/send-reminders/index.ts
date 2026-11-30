// =====================================================================
// send-reminders — called every 5 minutes by pg_cron.
// For every user with a browser/PWA push subscription it works out which
// reminders fell due in the last few minutes (prayers, food, weigh-in) in
// THEIR timezone, skips ones that no longer make sense, and sends Web Push.
// (The Android APK schedules its own local notifications on the phone.)
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { CalculationMethod, Coordinates, PrayerTimes } from "npm:adhan@4.4.3";

const WINDOW_MIN = 6; // cron runs every 5 min; 6 gives a small overlap (dedupe makes it safe)
const CAIRO = { lat: 30.0444, lng: 31.2357 };

type Due = { slot: string; title: string; body: string; url: string; alarm?: boolean };
const addDaysYMD = (ymd: string, n: number) => {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const MED_REPEAT_MIN = 10, MED_REPEATS = 5;

/** Local calendar date + minutes-since-midnight for an instant in a timezone. */
function localParts(at: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
const hm = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(s ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const fmt = (d: Date, tz: string) => d.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Only pg_cron (which knows the shared secret) may trigger this.
  const { data: cronSecret } = await sb.rpc("get_app_secret", { secret_name: "cron_secret" });
  if (!cronSecret || req.headers.get("x-cron-secret") !== cronSecret) return new Response("forbidden", { status: 403 });

  const [{ data: pub }, { data: priv }] = await Promise.all([
    sb.rpc("get_app_secret", { secret_name: "vapid_public_key" }),
    sb.rpc("get_app_secret", { secret_name: "vapid_private_key" }),
  ]);
  webpush.setVapidDetails("mailto:kai-tracker@users.noreply.github.com", pub, priv);

  const { data: subs } = await sb.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth");
  if (!subs?.length) return Response.json({ users: 0, sent: 0 });

  const userIds = [...new Set(subs.map((s) => s.user_id))];
  const { data: profiles } = await sb
    .from("profiles")
    .select("user_id,name,religion,gender,timezone,notif_prayers,notif_food,notif_weight,food_reminder_times,wake_time,latitude,longitude,hidden_tabs,water_goal_ml,water_interval_min,notif_water,notif_tasks,notif_habits,notif_meds,period_length_days")
    .in("user_id", userIds);

  const now = new Date();
  let sent = 0;

  for (const p of profiles ?? []) {
    const tz = p.timezone || "Africa/Cairo";
    const { ymd, minutes } = localParts(now, tz);
    const inWindow = (m: number) => m <= minutes && m > minutes - WINDOW_MIN;
    const first = (p.name ?? "").split(" ")[0] || "there";
    const due: Due[] = [];
    const hidden = new Set<string>(p.hidden_tabs ?? []);
    const on = (k: string) => !hidden.has(k);

    // period days excuse prayers
    let onPeriod = false;
    if (p.gender === "female") {
      const { data: cy } = await sb.from("period_cycles").select("start_date,end_date").eq("user_id", p.user_id)
        .lte("start_date", ymd).order("start_date", { ascending: false }).limit(1);
      const c0 = cy?.[0];
      if (c0) onPeriod = ymd <= (c0.end_date ?? addDaysYMD(c0.start_date, Math.max(1, p.period_length_days ?? 5) - 1));
    }

    // --- prayers (Egyptian General Authority method) ---
    if (p.religion === "muslim" && p.notif_prayers && on("prayers") && !onPeriod) {
      const [y, mo, d] = ymd.split("-").map(Number);
      const coords = new Coordinates(Number(p.latitude ?? CAIRO.lat), Number(p.longitude ?? CAIRO.lng));
      const pt = new PrayerTimes(coords, new Date(y, mo - 1, d), CalculationMethod.Egyptian());
      for (const [key, label, at] of [
        ["fajr", "Fajr", pt.fajr], ["duhr", "Dhuhr", pt.dhuhr], ["asr", "Asr", pt.asr],
        ["maghreb", "Maghrib", pt.maghrib], ["ishaa", "Isha", pt.isha],
      ] as const) {
        const diffMin = (now.getTime() - at.getTime()) / 60000;
        if (diffMin >= 0 && diffMin < WINDOW_MIN) {
          due.push({ slot: `${ymd}:prayer:${key}`, title: `🕌 ${label} · ${fmt(at, tz)}`, body: `It's ${label} time. Tap to mark it once you've prayed.`, url: "/prayers" });
        }
      }
    }

    // --- food check-ins (skip if a meal was logged in the last 3 hours) ---
    if (p.notif_food && on("nutrition")) {
      for (const t of p.food_reminder_times ?? []) {
        const m = hm(t);
        if (m == null || !inWindow(m)) continue;
        const { count } = await sb.from("calories").select("id", { count: "exact", head: true })
          .eq("user_id", p.user_id).gte("created_at", new Date(now.getTime() - 3 * 3600_000).toISOString());
        if ((count ?? 0) > 0) continue;
        due.push({ slot: `${ymd}:food:${t}`, title: "🍽️ Kai · food check-in", body: `${first}, log what you ate — honest numbers, honest progress.`, url: "/nutrition" });
      }
    }

    // --- morning weigh-in at wake time (skip if already logged today) ---
    const wake = hm(p.wake_time ?? "08:00");
    if (p.notif_weight && on("body")) {
      const m = wake;
      if (m != null && inWindow(m)) {
        const { count } = await sb.from("body_logs").select("id", { count: "exact", head: true })
          .eq("user_id", p.user_id).eq("log_date", ymd).not("weight_kg", "is", null);
        if (!count) due.push({ slot: `${ymd}:weight`, title: "⚖️ Kai · weigh-in", body: "Morning weigh-in: after the bathroom, before food or water.", url: "/body" });
      }
    }

    // --- water breaks: every N min for 16 waking hours, until the goal is hit ---
    if (p.notif_water && on("water") && wake != null) {
      const step = Math.max(30, p.water_interval_min ?? 120);
      for (let k = step; k <= 16 * 60; k += step) {
        const m = (wake + k) % 1440;
        if (!inWindow(m)) continue;
        const { data: w } = await sb.from("water_logs").select("amount_ml").eq("user_id", p.user_id).eq("log_date", ymd);
        const total = (w ?? []).reduce((a, r) => a + (r.amount_ml ?? 0), 0);
        const goal = p.water_goal_ml ?? 2500;
        if (total >= goal) break;
        due.push({ slot: `${ymd}:water:${m}`, title: "💧 Water break", body: `${(total / 1000).toFixed(1)} of ${(goal / 1000).toFixed(1)} L so far. Have a glass now.`, url: "/water" });
      }
    }

    // --- habit alarms (+ optional heads-up) ---
    if (p.notif_habits && on("habits")) {
      const { data: hs } = await sb.from("habits").select("id,habit_name,reminder_time,reminder_offset_min,frequency,times_per_week,days_of_week")
        .eq("user_id", p.user_id).eq("is_active", true).not("reminder_time", "is", null);
      const dow = new Date(ymd + "T12:00:00Z").getUTCDay(); // 0 = Sunday
      const monday = addDaysYMD(ymd, -((dow + 6) % 7));
      for (const h of hs ?? []) {
        const m = hm(h.reminder_time);
        if (m == null) continue;
        // follow the habit's schedule: specific weekdays, or N× a week until the target is met
        if (h.frequency === "days" && (h.days_of_week ?? []).length && !(h.days_of_week ?? []).includes(dow)) continue;
        if (h.frequency === "weekly") {
          const { count: wk } = await sb.from("habit_logs").select("id", { count: "exact", head: true })
            .eq("habit_id", h.id).eq("completed", true).gte("log_date", monday).lte("log_date", ymd);
          if ((wk ?? 0) >= (h.times_per_week ?? 3)) continue;
        }
        const off = h.reminder_offset_min ?? 0;
        if (off > 0 && inWindow((m - off + 1440) % 1440))
          due.push({ slot: `${ymd}:habit-pre:${h.id}`, title: `⏳ ${h.habit_name} in ${off} min`, body: "Heads up — get ready.", url: "/habits" });
        if (inWindow(m)) {
          const { count } = await sb.from("habit_logs").select("id", { count: "exact", head: true })
            .eq("habit_id", h.id).eq("log_date", ymd).eq("completed", true);
          if (!count) due.push({ slot: `${ymd}:habit:${h.id}`, title: `⏰ ${h.habit_name} — now`, body: `${first}, it's time. Do it, then tick it off.`, url: "/habits", alarm: true });
        }
      }
    }

    // --- tasks: 30-min warning, deadline, and a morning summary ---
    if (p.notif_tasks && on("tasks")) {
      const { data: ts } = await sb.from("tasks").select("id,title,due_time,important,urgent")
        .eq("user_id", p.user_id).eq("is_completed", false).eq("due_date", ymd);
      for (const t of ts ?? []) {
        const m = hm(t.due_time ?? "");
        if (m == null) continue;
        if (inWindow((m - 30 + 1440) % 1440))
          due.push({ slot: `${ymd}:task-pre:${t.id}`, title: `📌 Due in 30 min: ${t.title}`, body: t.important ? "Important — finish it or reschedule it on purpose." : "Wrap it up or push it.", url: "/tasks" });
        if (inWindow(m)) due.push({ slot: `${ymd}:task:${t.id}`, title: `⏰ Deadline: ${t.title}`, body: "This is due now.", url: "/tasks", alarm: !!(t.important && t.urgent) });
      }
      const untimed = (ts ?? []).filter((t) => !t.due_time);
      if (untimed.length && wake != null && inWindow((wake + 20) % 1440))
        due.push({ slot: `${ymd}:tasks-today`, title: `📋 ${untimed.length} task${untimed.length > 1 ? "s" : ""} due today`, body: untimed.slice(0, 3).map((t) => t.title).join(" · "), url: "/tasks" });
    }

    // --- medicines: ring at the dose, then every 10 min until ticked ---
    if (p.notif_meds && on("meds")) {
      const { data: ms } = await sb.from("medications").select("id,name,dose,times,start_date,end_date")
        .eq("user_id", p.user_id).eq("is_active", true).lte("start_date", ymd);
      const live = (ms ?? []).filter((m) => !m.end_date || m.end_date >= ymd);
      if (live.length) {
        const { data: taken } = await sb.from("med_logs").select("med_id,slot_time").eq("user_id", p.user_id).eq("log_date", ymd);
        const tk = new Set((taken ?? []).map((t) => `${t.med_id}|${t.slot_time}`));
        for (const m of live) {
          for (const t of m.times ?? []) {
            const base = hm(t);
            if (base == null || tk.has(`${m.id}|${t}`)) continue;
            for (let r = 0; r <= MED_REPEATS; r++) {
              if (!inWindow((base + r * MED_REPEAT_MIN) % 1440)) continue;
              due.push({
                slot: `${ymd}:med:${m.id}:${t}:${r}`,
                title: r ? `💊 Still need to take ${m.name}` : `💊 Time for ${m.name}`,
                body: r ? "Tap and tick it off so I stop reminding you." : `${m.dose ? `${m.dose} — ` : ""}take it now, then mark it taken.`,
                url: "/meds",
                alarm: true,
              });
            }
          }
        }
      }
    }

    // --- note reminders (Keep-style) ---
    if (on("notes")) {
      const { data: ns } = await sb.from("notes").select("id,note_subject,note,checklist").eq("user_id", p.user_id).is("deleted_at", null)
        .gt("reminder_at", new Date(now.getTime() - WINDOW_MIN * 60_000).toISOString()).lte("reminder_at", now.toISOString());
      for (const n of ns ?? []) {
        const title = n.note_subject || (n.note ?? "").split("\n")[0].slice(0, 60) || n.checklist?.[0]?.text || "Note reminder";
        due.push({ slot: `note:${n.id}:${ymd}`, title, body: "Tap to open the note", url: "/notes" });
      }
    }

    for (const n of due) {
      // claim the slot first — if it already exists, another run sent it
      const { data: claimed } = await sb.from("notification_log")
        .upsert({ user_id: p.user_id, slot: n.slot, title: n.title, body: n.body, url: n.url }, { onConflict: "user_id,slot", ignoreDuplicates: true })
        .select("id");
      if (!claimed?.length) continue;

      for (const s of subs.filter((x) => x.user_id === p.user_id)) {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.slot, alarm: !!n.alarm }),
            { TTL: 3600, urgency: "high" },
          );
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await sb.from("push_subscriptions").delete().eq("id", s.id); // device unsubscribed
          else console.error("push failed", code, (e as Error).message);
        }
      }
    }
  }

  return Response.json({ users: profiles?.length ?? 0, sent });
});
