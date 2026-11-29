# Nutrition Tracer — Claude Context

## What this app is
A personal nutrition tracking PWA (React + Vite) deployed to GitHub Pages. It is a **single-user app** built for one person (Will Rodriguez, wrodriguez@spinifexit.com) who lives in Australia (UTC+10/11). The app is pinned to a phone home screen and used daily to track meals, macros, weight, and progress.

Live URL: `https://spinwrodriguez.github.io/Nutrition-Tracer/`
Repo: GitHub Pages deployment via `.github/workflows/deploy.yml`

---

## Tech stack
- **React + Vite** — SPA, no router, single `App.jsx` entry
- **Lucide React** — all icons
- **Supabase** — auth (email OTP, 6-digit code) + database (JSONB) + photo storage
- **IndexedDB** — local photo cache (`nt-media` DB, `photos` store)
- **localStorage** — text data cache (key: `nt-v2`)
- **GitHub Actions** — builds and deploys on push to `main`
- **FatSecret API** — food database for nutrition search (replaces USDA/AFCD)
- **Oracle Cloud VM** — Node.js proxy server to forward FatSecret requests (required because FatSecret uses IP whitelisting and browsers can't call it directly)

---

## Architecture

### Data storage (two-layer)
Text data (meals, checks, weights, waist, goals, savedMeals, exercise, markers):
- Written to `localStorage` key `nt-v2` on every change
- Debounced 2s upsert to Supabase `nutrition_data` table (JSONB column `data`, keyed by `userId`)

Photos (meal slot photos + saved meal photos):
- Stored in IndexedDB (`nt-media` / `photos` store) as base64
- Synced to Supabase Storage bucket `photos` — path: `{userId}/{urlSafeBase64(idbKey)}`
- IDB keys: `slot:{date}:{slotKey}` and `meal:{mealId}`
- Downloaded from Supabase Storage to IndexedDB on login (only missing ones)

### Auth
- Supabase email OTP (6-digit code, NOT magic link — magic links broke PWA home screen flow)
- Session lasts 60 days, auto-refreshes — user logs in once per device
- `useAuth.js` hook — `signIn(email)` sends code, `verifyOtp(email, token)` confirms
- DEV bypass: in `npm run dev`, login screen is skipped (`import.meta.env.DEV` check in `App.jsx`)

### State
- `useAppData(userId)` — the single source of truth, lives in `App.jsx`
- Selections keyed by ISO date string (e.g. `2026-06-22`) not day-id — **critical** after old format migration
- `localDateISO()` used everywhere for current date — **never** `new Date().toISOString()` (would give UTC date, wrong for Australian users early morning). Date arithmetic goes through `shiftISO(iso, n)` / `dateToLocalISO(d)` for the same reason.

---

## File map

| File | Purpose |
|------|---------|
| `src/App.jsx` | Root component, auth gate, tab routing, passes props down |
| `src/constants.js` | Design tokens `T`, `NF`, `SLOTS`, `DAYS`, `DEFAULTS`, `OPT` catalog, helpers |
| `src/data.js` | `freshData()`, `normalizeData()`, `extractOldPhotos()` (migration) |
| `src/hooks/useAppData.js` | All app state + mutations, Supabase sync, photo management |
| `src/hooks/useAuth.js` | Supabase auth — `signIn`, `verifyOtp`, `signOut`, session state |
| `src/hooks/useItemSheet.js` | Add/edit item bottom sheet logic |
| `src/components/App.jsx` | — |
| `src/components/LoginScreen.jsx` | Two-step login: email → 6-digit code |
| `src/components/MealCard.jsx` | One meal of the day (Workout style, redesign 2026-11-29): uppercase label, meal total, `⋯` (copy meal, AI photo wand, add/change/remove photo) and `+`. One row per item; tapping a row reveals Edit / Save / Ask AI / Remove. The slot photo is a 56px thumbnail. **No eaten-tick** (see `toggleCheck`): a slot with food but unchecked (written by the AI day/week plan) shows "Planned, not eaten yet · Mark eaten". Also exports `SnackChips` — empty optional snack slots fold into a row of "+ snack" chips under the meals |
| `src/components/AddItemSheet.jsx` | Bottom sheet to add/edit a meal item |
| `src/components/SettingsTab.jsx` | Workout-style fold-away sections: Goals (incl. "Daily burn without exercise" = `goals.maintenance` and the "Is this number right?" calibration check), Weight chart markers, Appearance (System/Light/Dark), Backup, Account. Weight + waist logging moved to Progress (`BodyCard`, 2026-11-29) |
| `src/components/ProgressTab.jsx` | Progress, cut to what the user uses (2026-11-29, second pass at their request): one THIS WEEK card — a plain sentence ("1,743 kcal a day on average · 57 under your 1,800 target", or protein when focus is protein), "On target N of M days" and the other macro, then the daily bars (redesigned at the user's invitation: no Y axis, exact value on each bar, orange under / red over the target — protein: teal at target, faded short of it — today drawn lighter and marked "so far", labelled target line, tap a bar to open that day on Today via `onOpenDay`) — then the Body card (`BodyCard.jsx`: weight + waist logging and the weight stats, moved from Settings at the user's request) — and the weight trend card (unchanged: week/month/all, daily faint + 7-day avg purple, marker lines, 4-wk rate). The deficit card, weekly-average bars, weekday/weekend split, streak, AI insights and "Reading the scale" are gone; don't bring them back without asking. `weeklyDeficit` / `splitAvg` still feed the Coach chat context |
| `src/components/BodyCard.jsx` | Weight and waist logging with Current / Change / 4-wk rate stats, on Progress above the weight trend. Logs for the day open on Today (`app.day`). Props arrive from App as one `body` object plus `wStats` |
| `src/components/SavedMealsTab.jsx` | Saved meals library (star favourites) |
| `src/components/AiChat.jsx` | "Coach" chat sheet, opened from the black centre nav button (controlled `open`/`onClose` from App). Two action chips under the header replace the old Progress AI buttons: "Summarise my week" (`aiWeeklySummary`, formatted into a coach message) and "Plan <day>'s empty meals" (`aiGenerateDayPlan` → `applyDayPlan`; the slots show as Planned until marked eaten). `aiDayChat` (gpt-4o, temp 0.4) runs a sports-dietitian persona with the full picture: today's meals + what is LEFT of the targets, today's exercise entries and the explicit NET (burn + exercise − eaten), a day-by-day table for the visible week (eaten, protein, exercise entries, deficit), every exercise entry from the two weeks before, this week's averages/deficit/pace, weekday vs weekend split, weight 7-day avg + 4-wk rate, waist, markers, the saved-meal list and ingredient facts (built in App.jsx `dayContext`). Persona is deliberately strict and blunt at the user's request (2026-09-26). The prompt is principle-based, NOT rule-based, at the user's explicit request (2026-09-27): it explains what each number means (burn setting, logged exercise, eyeballed items, water-shift markers, weekday/weekend split) and tells the model to form its own dietitian's judgement, give verdicts, notice patterns, think in weeks. Do not reintroduce numeric thresholds or scripted verdicts; the user wants the model free to decide from the data |
| `src/components/ActivityCard.jsx` | Exercise log on Today (moved from the removed Coach tab, 2026-11-29). Preset chips fill the form (kcal adjustable) rather than logging straight away. The Coach *tab* no longer exists; `tab === 'guide'` from old state is redirected to Today. The Coach *chat* (AiChat) opens from the black centre button in the nav |
| `src/components/AnalyzeSheet.jsx` | Photo nutrition analysis sheet |
| `src/components/ui.jsx` | Shared Workout-style pieces: `ScreenTitle` (big uppercase Archivo title), `RoundBtn`, `Ring` (progress ring showing what is LEFT), `Fold` (fold-away card, open state remembered in `nt-fold-<id>`), `Segmented` (pill filter), `StatCard`, `MacroGauge`, `NavBtn` |
| `src/api.js` | OpenAI (GPT-4o-mini) for nutrition lookup + photo analysis + AI chat; FatSecret search via proxy |
| `src/hooks/useUpdateCheck.js` | Polls `version.json` (emitted by the Vite plugin in `vite.config.js`, stamped with `__BUILD_ID__`) on focus/visibility; App shows an "Update available" toast when a newer deploy is live. There is no service worker, so this is the only update signal |
| `server/fatsecret-proxy.js` | Node.js HTTP server — proxies FatSecret API calls, handles OAuth token, serves `/api/fatsecret/search` and `/api/fatsecret/food` |
| `src/pastMeals.js` | `pastMealIndex(selections, excludeDate)` — every item logged on other days, one entry per lower-cased name (latest macros, date, slot, idx, count); `searchPastMeals(index, query, { limit, exclude })` — all query words must appear, most recent first. Powers "Logged before" in AddItemSheet: under the search box while typing (ahead of FatSecret), 5 most recent below the form otherwise. Saved-meal names are excluded (they have their own list). Picking copies the item whole (`pickPastItem` in useItemSheet keeps `_portionBase`, AI chat and tags) and brings that day's slot photo only when the item was the slot's first (idx 0) |
| `src/db.js` | IndexedDB wrapper — `photoSet`, `photoDel`, `photoClear`, `photoGetAll` |
| `src/storage.js` | Supabase Storage wrapper — `storageUpload`, `storageDelete`, `storageSync`, `storageUploadAll` |
| `src/supabase.js` | Supabase client init |

---

## Design system
The Workout app's design (redesign 2026-11-29, at the user's request — the two apps should read as one). Tokens live in `index.html`, copied from Workout-Tracer `src/index.css`:
- Light: cool grey page `#e9edf6`, white cards, `--surface-2` `#dde3f1` for inputs/chips, black pill buttons. Dark: near-black page, elevation by lightness. No drop shadows anywhere.
- Appearance is System / Light / Dark (Settings → Appearance, stored in `nt-appearance`): `data-theme="light"|"dark"` on `<html>`, or no attribute = follow the phone. The dark palette is written twice (media query + `[data-theme="dark"]`). The old Forest/Teal `nt-theme` value is ignored.
- Colour meaning is shared with Workout: `T.kcal` orange = calories (Workout's volume), `T.protein` teal = protein (strength), `T.weight` purple = body weight. `T.gold` is now an amber used for EST tags and warnings.
- Old token names still work: `T.accent` is the button fill (black in light, white in dark) and **text on it must be `T.accentInk`, never `'#fff'`**, or it disappears in dark mode. `T.accentLight` = surface-2. `T.scrim` for sheet backdrops.
- Fonts: `NF` = Archivo (display/numbers), `sf` = Inter, both from `@fontsource-variable` (bundled, as in Workout). `TITLE` and `LABEL` in constants.js are Workout's screen title and small uppercase label.
- Layout: every tab opens with `ScreenTitle`; nav is Today · Progress · (black Coach chat button) · Saved · Settings.

---

## Meal structure
6 slots per day: `breakfast`, `morningSnack`, `lunch`, `afternoonSnack`, `dinner`, `snack`
Morning/afternoon/evening snacks are optional slots.

Each slot holds an array of items. Items can be:
- A string key into `OPT` catalog (e.g. `"b_eggs"`)
- A custom object `{ custom:true, n, k, p, c, f }`

`one(v)` resolves either form to `{ n, k, p, c, f }`.
`sumSlot(items)` returns totals `{ k, p, c, f }`.

AI-analyzed items (and saved meals) also carry `analysis` (last AI reply text), `aiChat` (`[{ role, text }]` full conversation), `conf` (`'weighed' | 'labelled' | 'estimated'` — how the portions were determined) and `basis` (`'cooked' | 'raw' | 'labelled' | 'mixed'`). `aiAnalyzeFood` returns `confidence`/`basis` in its JSON; AnalyzeSheet shows them as chips and stamps them on the item. MealCard shows an `EST` tag for `conf:'estimated'`; `weeklyAvg.kPlusMinus` treats those items as ±25% and Progress surfaces it. Tapping an item/meal name that has `analysis` reopens AnalyzeSheet in continue mode (seeded with `aiChat` history + the slot/meal photo) so the conversation can resume; confirming updates the item in place. **Gotcha:** any code that rebuilds an item from its fields (edit sheet drafts, save-to-library, add-from-library) must copy these through — use `pickItemMeta(item)` (keys in `ITEM_META_KEYS`), or the history and tags are silently lost.

## Ingredient library
Ingredients are `savedMeals` entries with `kind: 'ingredient'` and `per` (free-form basis string, e.g. `"60 g"`, `"1 slice (22 g)"`); macros are for exactly that amount. They render in their own section of the Saved tab (same card/features as meals) and are added to slots as one serving named `"Arepa (60 g)"`.
- **Basis validation**: `parseBasis(per)` requires `<number> <unit…>`; the add/edit sheet blocks saving an ingredient otherwise, and offers "Make it per 1 <unit>" (divides macros) when a countable unit has n > 1 (e.g. "2 slices"). Mass/volume units (g, ml, cup…) are never normalised. Saved tab flags entries that fail either check.
- **Manual only**: ingredients are added/edited by the user in the Saved tab (Add ingredient button → same add sheet with an extra `per` input). There is deliberately NO auto-learning from AI analyses — it was built and removed (2026-07-17) because the model renamed components, creating duplicate entries; don't reintroduce without solving name matching.
- **AI injection**: `aiAnalyzeFood(messages, learned)` gets the library as priority tier 3 in its system prompt; `aiDayChat` gets it via `ctx.ingredients`. `groundedEstimate` deliberately does NOT.
- **Kind-scoped filters (gotcha)**: name lookups over savedMeals must exclude ingredients where meal semantics are meant — star toggle (`savedMealNames` in App.jsx, `saveMeal` in useAppData), `applyWeekPlan`/`applyDayPlan`, `syncPhotoToMealLib`, and the savedMeals list passed to `aiGenerateDayPlan`.

---

## Key mutations in useAppData
- `addItem(slotKey, item)` — adds item to current day slot
- `removeItem(slotKey, idx)` — removes item by index
- `replaceItem(slotKey, idx, item)` — replaces item (edit)
- `toggleCheck(slotKey)` — marks slot eaten/uneaten. **There is no tick in the UI any more** (the user ticked 755/755 logged meals): `addItem` / `replaceItem` / `setSlotItems` mark the slot eaten, and emptying it via `removeItem` clears the flag. Every eaten-based figure (`eaten`, `weeklyAvg`, `splitAvg`, `calibration`) still reads `checked`. Only the AI day/week plan writes food without checking — MealCard's "Mark eaten" calls this
- `logWeight(kg)` — adds weight entry for current day. `wStats` also exposes `avg7` (trailing 7-day mean) and `recentPerWk` (4-week rate from 7-day-averaged endpoints, null until there is enough data). Progress draws daily weights faint and the 7-day average bold.
- `logWaist(cm)` — `data.waist` = `[{ date, cm }]`; `waistStats` gives current, overall and 4-week change. Logged from Settings under the weight input.
- `splitAvg` — weekday vs weekend average kcal over the last 28 logged days (Progress weekly-averages card).
- `calibration` — `{ w4, w8, w12 }` implied maintenance from Σeaten − Σexercise − Δkg×7700 over each window (Δkg from 7-day-averaged weight); null when <14 logged days or too few weigh-ins. Shown in Settings → Goals as a plain-language verdict ("looks right" / "looks about N too high"), no Apply button. **Refuses to report** when any `markers` entry falls inside the window (`cal.from`..`cal.to`), because water shifts (creatine, new block) make the scale misread fat change — this is deliberate after the 1777 incident (2026-09-20).
- `weeklyDeficit` — `{ total, days, kg, avgEaten, avgEx, avgDeficit, paceKgWk }` over logged days of the visible week; drives the THIS WEEK card on Progress.
- `addMarker(date, label)` / `removeMarker(idx)` — `data.markers` = `[{ date, label }]`, drawn as labelled dashed vertical lines on the Progress weight chart (week/month: first point on or after the date; all: the month's point). Managed in Settings → "Weight chart markers". `normalizeData` seeds `[{ 2026-08-31, "Creatine start" }]` once when the field is absent; an empty array is preserved (never re-seeded).
- `addExercise(name, kcal)` / `removeExercise(idx)` — exercise log for current day. `EXERCISE_PRESETS` in constants.js are chips in the Activity card on Today that prefill the inputs (Golf 18 holes walking = 1000, etc.). (`data.exercise[date]` = `[{ n, k }]`). Powers the deficit display on Progress: deficit = `goals.maintenance` (default 2200) + exercise − eaten. **Deficit-display model** — exercise never raises the eating target or macros, it only deepens the shown deficit. `weeklyDeficit` memo rolls it up across logged days of the week.
- `saveMeal(item, photo?)` — saves to savedMeals library
- `removeSavedMeal(id)` — removes from library
- `setSlotPhoto(slotKey, base64)` — sets photo for current day slot
- `setSlotPhotoIfEmpty(slotKey, base64)` — same, but no-op when the slot already has a photo. **All item adds use this** (AnalyzeSheet confirm, saved-meal/ingredient add, add sheet) so a second item (a Coke after the chicken) never replaces the meal photo. Only an edit/re-analysis of item index 0 calls `setSlotPhoto` directly (2026-09-25).
- `removeSlotPhoto(slotKey)` — removes slot photo
- `clearLocalData()` — sign-out cleanup (clears localStorage + IndexedDB)
- `getFullBackup()` async — returns `{ ...data, _photos: { slots, meals } }` for download
- `importData(raw)` async — restores from backup JSON including photos

---

## Environment variables
Set in `.env.local` (gitignored) locally and as GitHub Secrets for CI:
```
VITE_SUPABASE_URL           = https://zjmymkptouwyuntqcage.supabase.co
VITE_SUPABASE_ANON_KEY      = sb_publishable_...
VITE_OPENAI_KEY             = sk-...
VITE_GEMINI_KEY             = ...
VITE_FATSECRET_PROXY_URL    = https://nutrition-proxy.duckdns.org
```

The proxy server on Oracle Cloud reads its own `.env` file (not committed):
```
FATSECRET_CLIENT_ID     = 6a80b94a249942a58c77846aee22c542
FATSECRET_CLIENT_SECRET = 45bbad83bb924f2081c26902f71eeec3
FATSECRET_REGION        = AU
FATSECRET_LANGUAGE      = en
PORT                    = 3000
```

---

## Supabase setup
- **Table**: `nutrition_data` — columns `id` (uuid, PK = user id), `data` (jsonb)
- **Bucket**: `photos` — private, RLS: users can only access their own folder (`{userId}/...`)
- **Auth**: Email OTP enabled, Site URL = `https://spinwrodriguez.github.io/Nutrition-Tracer/`
- **RLS policies**: users read/write only their own row in `nutrition_data` and their own folder in `storage.objects`

---

## Deployment

### Frontend (GitHub Pages)
Push to `main` → GitHub Actions builds (`npm run build`) → deploys to GitHub Pages.
Build emits `version.json` and stamps `__BUILD_ID__`; `recharts` is split into its own chunk and ProgressTab and AiChat are `React.lazy`, so the initial bundle stays ~340 kB.
Workflow: `.github/workflows/deploy.yml` — injects all `VITE_*` secrets at build time.

### FatSecret Proxy (Oracle Cloud VM)
- **VM**: Oracle Cloud Always Free — Ubuntu 20.04, `ap-melbourne-1`
- **IP**: `169.224.231.149`
- **Domain**: `nutrition-proxy.duckdns.org` (DuckDNS free subdomain)
- **HTTPS**: nginx reverse proxy + Let's Encrypt certificate (certbot)
- **Process manager**: PM2 — auto-starts on reboot (`pm2 startup` + `pm2 save`)
- **Port**: 3000 (internal Node.js), 443 (HTTPS via nginx), 80 (redirects to 443)
- **Repo on VM**: `/home/ubuntu/Nutrition-Tracer` (cloned from GitHub)
- **Firewall**: Oracle Security List has ports 22, 80, 443, 3000 open inbound (Destination Port, Source = All)
- **nginx config**: `/etc/nginx/sites-available/fatsecret` — terminates SSL, proxies to localhost:3000
- **SSL cert**: Let's Encrypt via certbot, expires 2026-09-21, stored at `/etc/letsencrypt/live/nutrition-proxy.duckdns.org/`
- **Auto-renew**: run `sudo certbot renew` before expiry (or set up a cron)

To SSH into the VM (from OCI Cloud Shell):
```bash
ssh ubuntu@169.224.231.149
```

To update the proxy after code changes:
```bash
cd ~/Nutrition-Tracer && git pull && pm2 restart fatsecret-proxy
```

To renew SSL certificate (before 2026-09-21):
```bash
sudo systemctl stop nginx && sudo certbot renew && sudo systemctl start nginx
```

### FatSecret IP whitelist
The VM's IP `169.224.231.149` must be whitelisted in FatSecret:
**platform.fatsecret.com → Account → API Keys → IP Restrictions**

---

## Known decisions & gotchas
- **UTC date bug**: `new Date().toISOString()` returns UTC — wrong date for Australian users before 10am. Always use `localDateISO()`.
- **Magic links don't work with PWA home screen** (iOS): opening a link in email opens Safari, not the home screen app — separate localStorage contexts. Switched to 6-digit OTP code to keep the user in-app.
- **Photos not in localStorage**: moved to IndexedDB to avoid QuotaExceededError. Old format had photos in `data.photos` and `savedMeals[].photo` — `extractOldPhotos()` handles migration.
- **Selections keyed by ISO date, not day-id**: old format used `mon/tue/etc`. `normalizeData()` detects and migrates.
- **DEV login bypass**: `if (!session && !import.meta.env.DEV)` in App.jsx — production always requires login, local dev skips it.
- **Star toggle**: filled star means meal is already in savedMeals — tapping removes it (`removeSavedMeal`). Outline star adds it (`saveMeal`).
- **No lint or tests run in CI**: a JSX tag or icon that is used but not imported builds fine and only fails at render, unmounting the whole app (2026-11-29: a removed `ScanSearch` import blanked the edit and Saved sheets). `main.jsx` wraps the app in `CrashScreen` so a render error shows the message and a Reload button instead of a blank page. After removing imports, check every remaining use.
- **`savedMealNames`**: computed as `new Set(app.savedMeals.map(m => m.n.toLowerCase()))` in App.jsx and passed to MealCard for O(1) lookup.
