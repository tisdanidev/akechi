# Akechi

> **Future sessions: keep this file current.** When you add a feature, change how something works, hit a bug, or abandon an approach, update the matching section below in the same change: Status and history, Known issues, or Dead ends and gotchas. Add new sections when needed. Keep it accurate, not long: replace anything that's out of date rather than adding to it.

## Synopsis

Akechi is a study and life tracker for students, "almost like in Persona". It covers:

- **Exams:** a tracker with countdowns.
- **Study calendar:** plan topics and minutes for each day.
- **Flashcards:** with spaced repetition.
- **Focus sessions:** they block distracting apps and sites until the timer ends.
- **Accounts:** sync data between devices.

It ships three ways. The desktop build is a Tauri 2 app for Windows and macOS, and the same Tauri project builds an Android app (APK). The same UI also runs in any browser, phone or PC, served by Vite on the local network. GitHub: `tisdanidev/akechi` (public); installers are on its Releases tab. Version **0.1.0**. The feature list comes from `app spec.txt`.

**Togami origin.** The blocker, the auto-updater and the Android app are ported from the owner's earlier app, Togami (`tisdanidev/togami`, local copy in `../togami`). `src-tauri/src/blocker.rs`, `rules.rs`, `macos.rs` and `android.rs`, and `BlockService.kt` / `Updater.kt` are Togami's files with names changed; `AkechiPlugin.kt` is `TogamiPlugin.kt` without now playing. When a fix applies to both apps, port it both ways.

## Features

- **Today:**
  - A row of 7 tiles across the top. The leftmost is "Today", the last is six days later (Tuesday → next Monday).
  - Choosing a tile goes to `#/today?day=YYYY-MM-DD`. It switches the big date, the countdown to the next exam (counted from that day), studied and planned time, and that day's plan list.
  - For a future day the cards figure means "cards due by the end of that day".
  - Tile dots: orange for an exam, blue for planned study.
- **Exams:**
  - Each exam has a date, time, place and subject.
  - Upcoming and past lists with countdowns. Exams due within 7 days are highlighted (`.count.soon`).
  - Exams also show on the calendar.
- **Calendar:**
  - A month grid (Monday first) showing exams, planned study and done marks.
  - A day panel for adding study blocks (subject, topic, minutes).
  - `planRow()` is exported from `calendar.js` and reused by Today.
- **Focus:**
  - A timer on a subject and topic, or on a planned block (`#/focus?plan=id`).
  - Blocking stays on until the timer ends, and the time goes to the calendar.
  - Ending early still logs the time, marked "ended early". Sessions under 1 minute are dropped.
  - Finishing a planned block marks it done automatically.
- **Blocking:**
  - One list of sites and apps, plus an allowlist. The list is locked during a session.
  - Rules are the same as Togami: tabs get a 5 s grace, then Ctrl+W / ⌘W; apps get WM_CLOSE; then a 30 s cooldown.
  - The browser build only simulates blocking (buttons on the running focus screen).
- **Flashcards:**
  - Decks (optionally tied to a subject) and cards.
  - Review uses an SM-2 variant in `srs.js` with again/hard/good/easy grades.
- **Subjects:** a name and colour, used by exams, plans and decks.
- **Auto-update** (`js/update.js`, `system.rs`):
  - Checked once each time Akechi starts (`update.checkOnStart()` at the end of `main.js`). Offline or no release: nothing happens.
  - A newer version covers the app with a full-screen prompt (a `<dialog>`): **Update now** or **Not now** (until the next start). A running focus session survives the restart because it's saved.
  - **Windows:** `tauri-plugin-updater` reads `releases/latest/download/latest.json`, checks the installer's signature against `plugins.updater.pubkey` in `tauri.conf.json`, installs (NSIS, passive) and restarts.
  - **Android:** `AkechiPlugin.updateLatest` fetches `latest-android.json` ({ version, notes, url }); Rust compares versions; `Updater.kt` downloads the APK and hands it to PackageInstaller. The first time Android asks to allow *Install unknown apps*; the update carries on when Akechi is back in front. Android only installs it if it's signed with the same key.
  - The browser build can show the prompt with `akechiUpdatePreview()` in the console.
- **Account and sync:**
  - Supabase over plain `fetch` (`sync.js`), no SDK.
  - Local-first: the app works signed out, and anything made before signing in is uploaded.
  - Signing into a different account clears the other account's local data.

## Layout

- **`app/`** holds vanilla ES modules: no framework, no build step. Tauri embeds the folder as it is (`frontendDist: ../app`).
  - **`js/store.js`:** records, tombstones and dirty tracking, saved in localStorage under `akechi.state.v1`.
    - Kinds: subjects, exams, plans, sessions, decks, cards, settings.
    - `put` merges, and `updatedAt` always increases.
    - `applyRemote`: the newer record wins.
    - `claim(userId)`: wipes data that belongs to another account.
  - **`js/sync.js`:** GoTrue auth (`/auth/v1/signup`, `/auth/v1/token`).
    - Pushes through PostgREST upsert (`on_conflict=user_id,kind,id`, `Prefer: resolution=merge-duplicates`).
    - Pulls by `synced_at` with a 10 s overlap.
    - Works in pages of 500, and refreshes the token 60 s before it expires.
  - **`js/config.js`:** the Supabase URL and anon key. Both are **empty for now**, which means no sync. The Account page can set a server per device for testing.
  - **Pure logic:** `js/dates.js`, `js/srs.js` and `js/focus.js`, tested in `test/logic.test.js`.
  - **`js/platform.js`:** the boundary to native code (blocker, notify, Accessibility on macOS and Android, updater, Android system bars, tray/heartbeat), with browser stand-ins.
  - **`js/update.js`:** the update check and the full-screen update prompt.
  - **`js/main.js`:** the app shell and the rest of the wiring.
    - The shell has a topbar, a drawer sidebar on mobile, and a fixed sidebar at ≥900 px.
    - Hash routing covers `#/today`, `#/calendar?month=&day=`, `#/exams`, `#/cards?deck=&study=1`, `#/focus?plan=`, `#/blocking`, `#/subjects` and `#/account`.
    - It also runs the focus clock, shows the blocked-attempt screen, and schedules sync: debounced 2.5 s, every 60 s, and on online/visibility events.
  - **`js/views/*.js`:** one file per page. Each re-renders the whole page from the store.
  - **`js/ui.js`:** the `h('tag.class', props, ...children)` DOM helper, plus `dialog` (a `p3-modal` panel), `confirmBox`, `toast(text, tag)` (a `p3-toast` banner), `choice` (shoulder tabs) and the theme helpers (`THEMES`, `getTheme`, `applyTheme`; saved per device under `akechi.theme`).
  - **`styles.css`:** maps every page onto the P3 Kit tokens (`--p3-*`); mobile first. Plain `<button>`s get the `p3-btn` look through a `:where(button:not([class*='p3-']))` base, so classed buttons (`.week-tile`, `.cal-day`, `.stat`, `.deck-open`) reset it.
- **`app/p3kit/`:** the P3 Kit from `tisdanidev/persona-uis` (`p3/src/p3kit`).
  - `tokens.css` and `p3kit.css` are copied **unchanged**; re-copy them to pick up kit updates.
  - `fonts.css` + `fonts/`: Saira Variable (wdth axis) and Silkscreen woff2 files bundled from fontsource, so the desktop app needs no network. OFL licences are next to them.
  - `p3.js`: a vanilla port of the React-only parts: motion preference (`p3-motion` in localStorage), `abyss()` + `fizz()`, `screenTransition()`, `shatter()`, `dayHud()`, `gauge()`, `keys()` and `roving()` (the light-bar cursor).
- **`src-tauri/`:**
  - `blocker.rs`: a native thread that polls the foreground window every 400 ms. On Windows it reads browser address bars with UI Automation. It emits `blocked-attempt` and is configured with `blocker_sync`.
  - `rules.rs`: the match rules and the never-block list ("akechi"/"akechidev").
  - `tray.rs`: closing the window hides it so sessions keep blocking. Quit goes through the UI so it can confirm during a session. Sends a 1 s heartbeat.
  - `system.rs`: notifications, app version, the update commands (`update_check`, `update_install`, `update_progress`), Accessibility (macOS, Android), App info and system bars (Android), show and exit, and the 1 s heartbeat on Android.
  - `macos.rs`: macOS-specific code from Togami.
  - `android.rs`: the bridge to the Kotlin plugin `AkechiPlugin` (`run_mobile_plugin`).
  - `gen/android/`: the Android project (Gradle), committed. Akechi's Kotlin is in `app/src/main/java/dev/tisdani/akechi/`: `AkechiPlugin.kt`, `BlockService.kt` (Accessibility service: the app in front, the browser's address bar, pushing it away), `Updater.kt` (+ `UpdateReceiver`), `MainActivity.kt` (insets, back button, notification permission). The CLI regenerates `generated/`, `jniLibs`, `tauri.*` and `assets/tauri.conf.json` (all gitignored).
- **`.github/workflows/release.yml`:** builds Windows and Android in CI and publishes a release with `latest.json` and `latest-android.json` (needs the four secrets below).
- **`scripts/latest-json.mjs`, `scripts/latest-android.mjs`:** write the two update manifests (CI uses the Android one; the Windows one is for releases built on this PC).
- **`supabase/schema.sql`:**
  - One `records` table with primary key `(user_id, kind, id)`.
  - RLS limits rows to `auth.uid()`.
  - The `records_newer_wins` trigger keeps the newer `updated_at` and stamps `synced_at`.
- **`test/logic.test.js`:** node:test tests for dates, SRS, focus, the store and sync (with a mock fetch).

## Commands

```bash
npm install
npm run dev -- --host   # what the owner uses: Vite on the whole network (http://<pc-ip>:5173), for phones too
npm test                # node:test logic tests
npm run test:rules      # blocker rule tests (Rust, compiles rules.rs alone)
npx tauri dev           # desktop app
npx tauri build         # Windows installer (nsis); signs updates if TAURI_SIGNING_PRIVATE_KEY is set
cargo check             # in src-tauri/, should pass with no warnings
# Android (SDK, NDK 27.2 and a JDK are in C:/Users/dani/.android-toolchain):
#   ANDROID_HOME=…/sdk NDK_HOME=…/sdk/ndk/27.2.12479018 JAVA_HOME=…/jdk
#   npx tauri android build --apk --target aarch64 --target armv7
#   -> src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

## Releasing

The keys live in `C:/Users/dani/Documents/akechi-signing/` (README.txt there), **never in the repo**: the updater key pair (`akechi-updater.key`, no password) and the Android keystore (`akechi-release.jks`, alias `akechi`). If either is lost, installed copies on that platform can never update again. For local Android builds, copy its `keystore.properties` to `src-tauri/gen/android/` (gitignored).

1. Bump the version in `package.json`, `package-lock.json` (two places), `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, then `cargo update -p akechi` so `Cargo.lock` follows. Installed copies only update to a **higher** version.
2. Commit and push to `main`.
3. Either run the **Release** workflow (Actions tab, or push a `v*` tag; needs the repository secrets `TAURI_SIGNING_PRIVATE_KEY`, `ANDROID_KEYSTORE`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), or build both here and upload with `gh release create v<version>`: the `Akechi_<v>_x64-setup.exe`, `latest.json` (`scripts/latest-json.mjs`), `Akechi_<v>_android.apk` and `latest-android.json` (`scripts/latest-android.mjs`).
4. Check that `releases/latest/download/latest.json` and `latest-android.json` show the new version.

## Rules and preferences

- **Dev server:** start it with exactly `npm run dev -- --host`, not `npx vite`.
- **Look: the P3 Kit** (Persona 3 style, from `tisdanidev/persona-uis`). Follow its rules (the `persona3-ui-architect` skill and the kit's `DESIGN.md`):
  - `var(--p3-*)` colours only; a new colour becomes a token in all three themes (`sees`, `portable`, `darkhour`). Subject colours are user data and the only exception.
  - Radius 0, one cut corner per panel, skew `--p3-skew`. Black text only on `--p3-hi`.
  - The skewed highlight is the only selection state (menu cursor, selected week tile, selected calendar day).
  - Top-level page changes use `screenTransition` (swap in `onCovered`); in-page changes have no transition; `shatter` is only for theme changes.
  - Keyboard: ↑/↓ moves in the menu, Enter/→ opens, Esc toggles between page and menu (on phones it opens the drawer), 1–8 jump to a page.
- **Phone and PC:** the UI must work from 320 px up, with touch and mouse.
- **Nothing may scroll sideways:**
  - Grid tracks use `minmax(0, 1fr)`.
  - Flex children get `min-width: 0`.
  - Long text wraps (`overflow-wrap: anywhere`).
  - html/body have `overflow-x: clip`.
  - After UI changes, check every page at 320/360/390/768/1024/1440.
- **Secrets:** never commit them. The Supabase anon key is public by design; the service-role key must never be in the app.
- **Git:** author is `tisdanidev`, set in the repo's local config. End commits with the Co-Authored-By line.

## Status and history

1. **`1d88ade`: Akechi 0.1.0.** Exams, study calendar, flashcards, focus with blocking, account sync, desktop shell and tray. Verified with no sideways overflow on every page at 320–1440 px, including dialogs, the drawer, a running focus session and the block screen.
2. **`1db1550`: week tiles on Today.** 7 tiles, today first. Verified at 320–1440 px.
3. **This file** was expanded into the project handbook.
4. **P3 restyle.** The UI now uses the P3 Kit from `tisdanidev/persona-uis` (copied from its `p3-motion-animations` branch): command-menu sidebar, abyss background, cover/reveal screen transitions, day HUD and plan gauge on Today, a gauge on the focus timer, and an Appearance card on Account (theme and motion). Verified with no sideways overflow at 320–1440 px in all three themes, including dialogs, the drawer and a running focus session.
5. **`6be102e`: auto-updater and the Android app.** Released as **v0.1.0** (built on this PC, uploaded with `gh release create`): installer, `.sig`, APK, `latest.json`, `latest-android.json`. Both `releases/latest/download/*.json` resolve. The CI secrets aren't set yet.

**Not done yet:**

- **Owner setup:** the owner must create a Supabase project, run `supabase/schema.sql`, and fill in `app/js/config.js`. Sync has only been tested against a mock fetch, never a real Supabase project.
- **Later features:** Togami's quit penalties; macOS in the Release workflow (the updater already supports it).
- **Android on a real phone:** the APK builds, but blocking and the updater haven't been tried on a device in this project.
- **Real-device testing:** the desktop blocker hasn't been run on real hardware in this project; `cargo check` only.

## Known issues

- **Study state carries over.** In `views/cards.js`, study-mode state (`revealed`, `reviewedThisRun`) is module-level, so it persists across hash navigation. A revealed answer stays revealed when you come back. This is intended for now, but surprising in tests.
- **Remote changes wait.** Re-rendering after a remote sync is deferred while an input has focus, so remote changes appear only after you leave the field.
- **Unrecognised day param.** On Today, `?day=` values outside the 7-day window quietly fall back to today.

## Dead ends and gotchas

- **No Python on this machine.** Use `node -e` or the editor tools for scripted edits.
- **Togami files use CRLF.** Normalise `\r\n` → `\n` before matching them with a regex, or the matches fail.
- **Test command.** `node --test test/` doesn't work here; use `node --test test/*.test.js`, which is what `npm test` runs.
- **Stale Vite servers.** Stopping the background task doesn't always kill Vite, and old servers keep ports 5173/5174 so the new one moves to another port. Find them with `Get-NetTCPConnection -LocalPort 5173` and `Stop-Process` the PID.
- **Git identity.** The repo had no git identity. `user.name`/`user.email` are set locally in the repo config.
- **UI checks.** The overflow checks use puppeteer-core driving the installed Edge (`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`) from a scratch folder; puppeteer isn't a project dependency.
  - Set `p3-motion` to `reduce` in localStorage before checking layouts, or the screen transition covers the page for ~0.8 s after each navigation.
  - To close the mobile drawer, click the scrim at `(width-5, 400)`, because the drawer covers the scrim's left side.
  - To end a running focus session, use `.focus-run .row button`.
  - Seed data by writing `akechi.state.v1` to localStorage, then reload.
- **Bash and `rm`.** A Bash heredoc that contained `rm` was blocked by the safety check. Write scratch files with the Write tool instead.
