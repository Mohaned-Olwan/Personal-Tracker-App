# Personal Tracker

Cross-platform personal tracker: **Android APK** + **Web / iPhone PWA**, built with Expo (SDK 58, Expo Router) on an existing Supabase backend.

Nutrition (with AI macro estimates) · Prayers · Training & PRs · Sleep · Habits to build / stop · Tasks · Finance · Notes · AI Coach · Dashboard with 7-day trends.

- **Web:** `https://mohaned-olwan.github.io/Personal-Tracker-App/`
- **Android APK (always latest):** https://github.com/Mohaned-Olwan/Personal-Tracker-App/releases/latest/download/PersonalTracker.apk
  Built automatically by `.github/workflows/build-apk.yml` on every push to `main` (≈25 min). EAS / local builds below are optional.

---

## v2 features

- **Side menu** (☰ top-left, animated; pinned on desktop) instead of bottom tabs
- **6 themes** (Onyx, Midnight, Graphite, Ocean, Paper, Blush) — Settings → Theme, saved to your profile
- **Onboarding → AI goal coach**: weight, target, deadline, activity → the coach negotiates a realistic plan; server computes BMI/BMR/TDEE and safety-checks the targets
- **Settings**: manual target override, re-run coach, day-start hour (night shifts), timezone, measurements on/off
- **Weight & Body**: daily weight, optional measurements (arms, chest, waist, thighs), trend chart, 7-day average
- **Cycle** (shown for female profiles): period logging, predictions, fertile window, symptoms/mood
- **Habits redesign**: icons, colours, yes/no or counted habits, 17-week grid, streaks (DB view), per-day journal
- Prayers shown only when religion = Muslim

## Supabase

`supabase/migrations/` holds every schema change; `supabase/functions/ai-assistant/` is the deployed edge function source.

## Security model

- The only values in this repo are `SUPABASE_URL` and the **publishable (anon) key** in `src/lib/supabase.ts`. That key is designed to be public; Row-Level Security (`auth.uid() = user_id`) on every table is what protects data.
- **No** `service_role` / secret keys and **no** AI provider keys live here. AI runs in the `ai-assistant` Edge Function, which holds its keys server-side and is called with the user's JWT.
- Because of that, making this repo **public** is safe.

---

## Project layout

```
src/
  app/                    Expo Router routes
    _layout.tsx           auth gate (login → onboarding → app) via Stack.Protected
    login.tsx             Google sign-in
    login-callback.tsx    Android deep-link fallback for OAuth
    onboarding.tsx        first-run profile
    (tabs)/               Today · Food · Habits · Tasks · Coach · More
    prayers.tsx  training.tsx  finance.tsx  notes.tsx  profile.tsx
  components/ui.tsx       design system (cards, inputs, progress, bar charts, date stepper)
  lib/
    supabase.ts           client (AsyncStorage on Android, localStorage on web, PKCE)
    auth.tsx              session + profile context, Google OAuth for both platforms
    ai.ts                 ai-assistant Edge Function calls
    date.ts stats.ts types.ts theme.ts useLoader.ts
public/                   PWA index.html (iOS meta tags), manifest.json, icons
scripts/postexport.mjs    fills base URL, writes 404.html + .nojekyll for GitHub Pages
assets/brand/             icon SVG sources + make_icons.py (regenerates every icon size)
```

---

## Run locally (Windows PowerShell)

Requires Node.js 20+ (22 recommended) and Git.

```powershell
git clone https://github.com/Mohaned-Olwan/Personal-Tracker-App.git
cd Personal-Tracker-App
npm ci
npx expo start --web        # opens http://localhost:8081/Personal-Tracker-App
```

> Google sign-in on localhost only works if `http://localhost:8081/**` is in Supabase → Authentication → URL Configuration → Redirect URLs. Add it if you want to develop locally.
>
> **Expo Go cannot do the Google login** (it uses an `exp://` redirect, not `personaltracker://`). Test auth on web or on the real APK.

---

## Web / iPhone PWA — GitHub Pages

The workflow `.github/workflows/deploy-web.yml` builds on every push to `main`:
`npm ci → tsc → npx expo export --platform web → node scripts/postexport.mjs → deploy dist/ to Pages`.

**One-time setup:**
1. Repo → **Settings → Pages → Build and deployment → Source: _GitHub Actions_**.
2. Push to `main` (or Actions tab → *Deploy web* → *Run workflow*).
3. Open `https://mohaned-olwan.github.io/Personal-Tracker-App/`.

**GitHub Free plan:** Pages only works on **public** repos. Options:
- Make the repo public (safe — zero secrets in it), **or**
- Keep it private and deploy `dist/` with **Vercel** or **Cloudflare Pages** instead (build command `npx expo export --platform web && node scripts/postexport.mjs`, output `dist`). If hosted at a domain root, set `"baseUrl": ""` in `app.json`, and add that domain to Supabase Redirect URLs.

**If you rename the repo**, update `experiments.baseUrl` in `app.json` to `/<new-repo-name>`.

**iPhone install:** open the site in **Safari → Share → Add to Home Screen**. It launches full-screen with the app icon.

---

## Android APK — Option A: EAS Build (cloud, easiest)

No Android Studio needed. Free Expo account required.

```powershell
cd Personal-Tracker-App
npm ci
npm install -g eas-cli
eas login
eas init                                   # links the project; writes extra.eas.projectId into app.json
git add app.json; git commit -m "Link EAS project"; git push
eas build --platform android --profile preview
```

When it finishes (~10–20 min) you get a link + QR code to download the `.apk`. Send that link to friends; they install it after allowing "Install unknown apps".

`eas.json` profiles:
- `preview` → **APK** (share directly)
- `production` → AAB (for Google Play)

To ship an update, bump `"version"` and `android.versionCode` in `app.json`, then rebuild.

## Android APK — Option B: local build (no Expo account)

Requires **JDK 17** and **Android Studio** (Android SDK). Set `ANDROID_HOME` (usually `C:\Users\<you>\AppData\Local\Android\Sdk`).

```powershell
cd Personal-Tracker-App
npm ci
npx expo prebuild --platform android --clean
cd android
.\gradlew.bat assembleRelease
```

APK output: `android\app\build\outputs\apk\release\app-release.apk`

> This release APK is signed with the default debug keystore — fine for sharing with friends, **not** for the Play Store. `android/` is generated; don't edit it by hand (configure via `app.json`).

---

## Auth flow details

| Platform | `redirectTo` | How the session is captured |
|---|---|---|
| Android | `personaltracker://login-callback` | `expo-web-browser` auth session returns the URL → `exchangeCodeForSession(code)` (PKCE). If Android delivers it as a deep link instead, `src/app/login-callback.tsx` finishes it. |
| Web / iOS PWA | `window.location.origin + window.location.pathname` | Supabase redirects back with `?code=`; `detectSessionInUrl` exchanges it. |

Sessions persist in AsyncStorage (Android) / localStorage (web). After login the app reads `profiles` for `auth.uid()`: no row → onboarding; row → dashboard.

---

## Behaviour notes

- **Dates** are local calendar dates (`YYYY-MM-DD`), never UTC — a night-shift log at 2 AM Cairo time stays on the correct day.
- **Prayer streak** = consecutive days with all five prayers; an unfinished today doesn't break it.
- **Clean streak** (habits to stop) = days since the last day marked *Slipped* (or since tracking began).
- **Habit completion %** = check-offs ÷ (active habits × 7) over the last 7 days.
- **Upserts** use the unique constraints: prayers & sleep on `user_id,log_date`; habit logs on `habit_id,log_date`.
- AI coach history is kept on-device only (last 60 messages).

## Regenerating icons

Edit `assets/brand/make_icons.py` and run `python assets/brand/make_icons.py` (needs `rsvg-convert`). It writes the app icon, Android adaptive layers, splash, favicon and PWA icons.
