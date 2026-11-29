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

type Due = { slot: string; title: string; body: string; url: string };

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
    .select("user_id,name,religion,timezone,notif_prayers,notif_food,notif_weight,food_reminder_times,wake_time,latitude,longitude")
    .in("user_id", userIds);

  const now = new Date();
  let sent = 0;

  for (const p of profiles ?? []) {
    const tz = p.timezone || "Africa/Cairo";
    const { ymd, minutes } = localParts(now, tz);
    const inWindow = (m: number) => m <= minutes && m > minutes - WINDOW_MIN;
    const first = (p.name ?? "").split(" ")[0] || "there";
    const due: Due[] = [];

    // --- prayers (Egyptian General Authority method) ---
    if (p.religion === "muslim" && p.notif_prayers) {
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
    if (p.notif_food) {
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
    if (p.notif_weight) {
      const m = hm(p.wake_time ?? "08:00");
      if (m != null && inWindow(m)) {
        const { count } = await sb.from("body_logs").select("id", { count: "exact", head: true })
          .eq("user_id", p.user_id).eq("log_date", ymd).not("weight_kg", "is", null);
        if (!count) due.push({ slot: `${ymd}:weight`, title: "⚖️ Kai · weigh-in", body: "Morning weigh-in: after the bathroom, before food or water.", url: "/body" });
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
            JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.slot }),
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
