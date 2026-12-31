# Akechi

> **Future sessions: keep this file current.** When you add a feature, change how something works, hit a bug, or abandon an approach, update the matching section below in the same change: Status and history, Known issues, or Dead ends and gotchas. Add new sections when needed. Keep it accurate, not long: replace anything that's out of date rather than adding to it.

## Synopsis

Akechi is a study and life tracker for students, "almost like in Persona". Its default look is the plain black, rounded **Simple** design; the Persona 3 look is still available in Settings. It covers:

- **Exams:** a tracker with countdowns.
- **Planner:** picks which subjects to study on each day before an exam series.
- **Study calendar:** plan topics and minutes for each day.
- **Flashcards:** with spaced repetition.
- **Focus sessions:** they block distracting apps and sites until the timer ends.
- **Accounts:** sync data between devices.
- **Pet:** a desktop pet from Togami, using the same pet packs.

It ships three ways. The desktop build is a Tauri 2 app for Windows and macOS, and the same Tauri project builds an Android app (APK). The same UI also runs in any browser, phone or PC, served by Vite on the local network. GitHub: `tisdanidev/akechi` (public); installers are on its Releases tab. Version **0.1.7**. The feature list comes from `app spec.txt`.

**Togami origin.** The blocker, the auto-updater, the Android app and the pet are ported from the owner's earlier app, Togami (`tisdanidev/togami`, local copy in `../togami`). `src-tauri/src/blocker.rs`, `rules.rs`, `macos.rs` and `android.rs`, `pet.rs`, `app/js/pet.js`, `app/pet.html`, `blank_pet/` and `scripts/check-pack.mjs`, and `BlockService.kt` / `Updater.kt` are Togami's files with names changed (the pet also lost Togami's AI chat parts); `AkechiPlugin.kt` is `TogamiPlugin.kt` without now playing. When a fix applies to both apps, port it both ways.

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
  - `edit(ctx, exam, defaults)` is exported; the planner uses it to add an exam with a pre-filled date.
- **Planner** (`views/planner.js`, `#/planner?series=id&days=all`; logic in `js/planner.js`, tested):
  - An **exam series** (`series` records) has a name, a date range (`from`/`to`), the day studying starts (`start`), subjects a day (`perDay`, 1–4, default 2) and minutes each (default 60).
  - Its exams are **every exam dated from..to** minus `excluded` (the × on an exam takes it out; "Put back" undoes). So exams added later, on the Exams page or with the planner's Add exam, join by themselves.
  - Subjects come from those exams. An exam without a subject is planned under its own title (key `x:<examId>`; subjects are `s:<subjectId>`).
  - Each exam has a priority, Less / Normal / Extra (`priority: { examId: 'less'|'extra' }`, normal isn't stored). A subject's weight uses the priority of its *next* exam.
  - `buildPlan`, day by day from `start` to the day before the last exam: a subject with an exam **tomorrow is always studied** (listed first, "exam tomorrow"; if several exams fall on the same day, every one gets studied even beyond `perDay`). The other slots use **smooth weighted round-robin**: each slot, every subject with an exam still to come gains its weight in credit, and the one with the most credit is picked and pays back the total. Weight = priority (0.5 / 1 / 2) × a nearness boost `1 + 7/(daysAway + 6)` (×2 the day before, ×1.5 a week out). Forced picks pay back too. Ties go to the earlier exam.
  - The plan is computed, never stored: it only depends on the series and its exams, so past days stay the same unless those change.
  - The page shows a series switcher (when there's more than one; current/upcoming first), the settings line, stats, the exams with priority tabs, days per subject (Summary's bar rows), and the schedule: by default 3 days back to 4 weeks ahead, plus a "Show all N days" button. A ✓ marks a planned subject that had a focus session that day.
  - **Today** shows the selected day's part as a "Study today" card (`dayCard`). "Add to plan" makes a normal study block (topic `Revision for <exam>`, the series' minutes) so Focus, done and the calendar work as usual. Items already planned for that subject that day show "Planned".
- **Calendar:**
  - A month grid (Monday first) showing exams, planned study and done marks.
  - A day panel for adding study blocks (subject, topic, minutes).
  - `planRow()` is exported from `calendar.js` and reused by Today.
- **Focus:**
  - A timer on a subject and topic, or on a planned block (`#/focus?plan=id`).
  - Blocking stays on until the timer ends, and the time goes to the calendar.
  - Ending early still logs the time, marked "ended early". Sessions under 1 minute are dropped.
  - Finishing a planned block marks it done automatically.
- **Summary** (`views/summary.js`, `#/summary?range=day|week|month|all&at=YYYY-MM-DD`):
  - Time studied on each subject, from the `sessions` records, with shoulder tabs for Day, Week (Monday first), Month and All time. Default: this week.
  - ‹ › step to earlier periods; › is disabled on the current one. `at` is any day in the period and is clamped to today.
  - Stats (total, sessions, days studied or subjects) and one coloured bar per subject, longest first. Sessions without a subject show as "No subject", deleted subjects as "Removed subject".
  - Logic: `periodRange`/`shiftPeriod` in `dates.js`, `minutesBySubject` in `focus.js`.
- **Blocking:**
  - One list of sites and apps, plus an allowlist. The list is locked during a session.
  - Rules are the same as Togami: tabs get a 5 s grace, then Ctrl+W / ⌘W; apps get WM_CLOSE; then a 30 s cooldown.
  - The browser build only simulates blocking (buttons on the running focus screen).
- **Flashcards:**
  - Decks (optionally in a folder and tied to a subject) and cards.
  - Folders are their own record kind (`folders`, just a name). The deck list has shoulder tabs to group decks by **Folders** or **Subjects** (`#/cards?by=folder|subject`, last choice saved per device under `akechi.cards.by`). Ungrouped decks go under "No folder" / "No subject" at the end. Empty folders still show. Each group has "Add deck" (pre-fills that folder or subject); folders also have "Edit folder". Deleting a folder keeps its decks and leaves them without a folder. Grouping logic: `groupDecks` in `views/cards.js`.
  - **The deck page is the card editor**, Quizlet-style (`deckPage`/`editorKeys` in `views/cards.js`): every card is a numbered Front/Back pair you type into directly (no Edit button), with a × to delete. Edits save 600 ms after typing stops, or on blur, through `ctx.quietly()` so the page doesn't re-render; a half-empty card isn't saved and keeps its old text.
    - A blank **New card** sits at the end (module-level `draft`, so re-renders keep its text). Tab: Front → Back → next card's Front; Tab on the blank card's filled Back adds it and opens a new blank right under it; Tab on the last card's Back jumps to the blank. Shift+Tab goes back the same way (Back → Front → the card above's Back). Ctrl/⌘+Enter adds the blank card, or on any other card moves the blank right under it; an inserted card gets a `createdAt` between its neighbours (that's what orders the deck). An empty blank left mid-deck goes back to the end once focus leaves it.
    - The × buttons have `tabindex=-1` so Tab only visits fields. The key hint hides on touch-only devices (`.key-hint`).
  - **Review** (`views/study.js`, `#/cards?deck=&study=1`): one card at a time, Quizlet-style. Tap/click/Space flips it (3D flip), and you sort it into one of three piles: **Bad** (swipe left, ←), **Kinda** (swipe straight up or down, ↑/↓), **Good** (swipe right, →), or tap the pile buttons. **Undo** (button, Z or Backspace) puts the last card back on top with its old schedule.
    - Swipe rules (constants at the top of `study.js`): left/right sort after 30% of the card's width (80–140 px) or a quick flick. Kinda is made deliberately harder: the swipe must stay within about ±25° of vertical (`KINDA_CONE`) and go 1.3× as far (`KINDA_REACH`), so taps and sloppy diagonals never land in it. Less than 8 px of movement is a tap (flip). While dragging, a stamp on the card and the lit pile button show where it will go.
    - Piles map onto the SM-2 grades in `srs.js` (`PILE_GRADE`: bad → again, kinda → hard, good → good; `easy` is no longer offered). Old schedules carry on unchanged.
    - **Only due cards are rescheduled.** Sorting a card that isn't due is practice and writes nothing. So **Practise** (`&all=1`: every card in the deck, shuffled) can redo a finished deck without moving its real reviews. Decks with nothing due show Practise instead of Review.
    - **Shuffle** (header button next to Stop, or S): `shuffleRest` reshuffles only the cards still to sort (`queue` from `pos` on). Sorted cards keep their places, so Undo still works. The top card always changes, and a toast confirms. It's disabled with fewer than 2 left.
    - The done screen shows the three pile counts, and offers Undo, "Go again with the N Bad cards" (round 2: those cards aren't due any more, so it's practice), Practise all, and Back to deck.
    - Animation: Motion (`app/vendor/motion.js`) motion values for the card's x/y/tilt/scale and flip; springs for snap-back and arrival, a 0.38 s spring to throw the card off. `reduceMotion()` turns these off (the card still follows your finger).
    - While a drag or throw is running, `busy()` (exported through `cards.js`) makes `main.js` hold back re-renders from remote sync; any later render picks them up.
- **Subjects:** a name and colour, used by exams, plans and decks.
- **Pet** (from Togami; `app/pet.html` + `app/js/pet.js`, `src-tauri/src/pet.rs`, the app side in `main.js`'s pet section, the card in `views/settings.js`):
  - **The same pet packs as Togami, unchanged**: a zip with `pet.json`, `style.css`, `layout.html`, frames and fonts. Format reference: `blank_pet/README.md` (copied from Togami, with an Akechi note on top). `npm run check-pack -- <folder>` validates one. Checked with the real Ralsei pack from `../togami/packs/current`.
  - **Keep `pet.js`, `pet.rs` and `check-pack.mjs` in step with Togami's.** A pack that works in one app must work in the other; a format change goes into both.
  - Settings › Desktop pet (Pet on Android): import/replace (zip, up to 64 MB, into the app data folder `pets/current`), On/Off, remove. Both the pack and On/Off (`akechi.pet.on`) are per device, not synced. Tray: "Show or hide the pet".
  - Desktop: its own transparent, always-on-top `pet` window (capability `default.json`; it must pass `tray::BROWSER_ARGS`, which must match the main window's `additionalBrowserArgs`). Clicks pass through except over the pack's hit rects. Position saved in `akechi.pet.pos`. Android and the browser: an iframe (`.pet-frame`, above the phone dock button, under the open wheel), scaled to 90% of the width; Android lays tap targets (`.pet-taps`) over it.
  - Moments Akechi sends (from Togami's list): `hello`, `workStart` (`{intention}` = topic or subject name, `{min}`), `sessionEnd`, `quit` (ended early), `blockWarn`/`block` (`{target}`), `update` (`{version}`, from the `akechi:update` event in `update.js`), `idle` (every 30 min with no session), `late` (before 5 am), `poke`. Togami's break, pause, lockout and pardon moments are never sent; `personality` is ignored.
  - The pet's menu: Start focus lists today's undone planned blocks (up to 4) and a Quick focus; the timer badge opens `#/focus` (Akechi has no pause). The state goes to the pet through `sendPetState()` only when it changes.
  - Browser build: put an unzipped pack in `packs/current/` at the repo root (gitignored, outside `app/` so Tauri never bundles it); `vite.config.js` serves it at `/packs/`.
- **Auto-update** (`js/update.js`, `system.rs`):
  - Checked once each time Akechi starts (`update.checkOnStart()` at the end of `main.js`). Offline or no release: nothing happens.
  - **Settings › Updates › Check for updates** (`checkNow()` in `update.js`) checks by hand: it opens the same prompt when there's a newer version (even after "Not now"), or says "You have the latest version (x)" / that GitHub couldn't be reached. Disabled in the browser build. To try it there, stub `updater` from `/js/platform.js` in the console (`available = true`, `check`, `version`).
  - A newer version covers the app with a full-screen prompt (a `<dialog>`): **Update now** or **Not now** (until the next start). A running focus session survives the restart because it's saved.
  - **Windows:** `tauri-plugin-updater` reads `releases/latest/download/latest.json`, checks the installer's signature against `plugins.updater.pubkey` in `tauri.conf.json`, installs (NSIS, passive) and restarts.
  - **Android:** `AkechiPlugin.updateLatest` fetches `latest-android.json` ({ version, notes, url }); Rust compares versions; `Updater.kt` downloads the APK and hands it to PackageInstaller. The first time Android asks to allow *Install unknown apps*; the update carries on when Akechi is back in front. Android only installs it if it's signed with the same key.
  - The browser build can show the prompt with `akechiUpdatePreview()` in the console.
- **Designs** (Settings › Appearance › Design, saved per device under `akechi.design`):
  - **Simple** (`simple`, **the default**: `DEFAULT_DESIGN` in `ui.js`, `boot.js` and `data-design` in `index.html`): plain black, rounded and quiet, in the spirit of the all-black study apps. `app/simple/simple.css` restyles the same markup under `<html data-design="simple">`: it overrides the kit tokens (black page, grey surfaces, `--p3-skew: 0`, no cut corners), uses Nunito (bundled in `app/simple/fonts/`), and gives buttons a pressable ledge. The colour theme only picks the accent there (labelled Blue / Pink / Green).
  - **Persona** (`p3`): the P3 Kit look described under Rules. It's only used when someone picks it in Settings, which saves `p3`.
  - Simple has no abyss, no cover transition and no shatter (`main.js` `onHash` and `ui.js` `applyTheme` check the design). Page changes use a **screen wipe** instead (`app/simple/wipe.js`, same `onCovered`/`onDone` contract as `screenTransition`):
    - A black panel with rounded ends sweeps across, with an accent band leading and a dimmer band trailing. It takes 230 ms to cover; the page swaps; then 340 ms to clear.
    - It sweeps right-to-left when the new page is further down `ROUTES`, left-to-right going back.
    - It only covers the content area (`wipeRect()` in `main.js`): right of the sidebar on desktop, between the top bar and the tab bar on phones. The tab bar, title and menu update immediately.
    - A new wipe finishes the one in flight. Reduced motion swaps instantly. `reduceMotion()` reads a value cached in `p3.js`, so in tests change it with `setMotionPref`, not by writing localStorage.
    - Phones keep the **revolver wheel** in Simple too (the owner asked for it), restyled in `simple.css`: grey cylinder and chambers, the accent on the chamber at the pin, an accent hub button with a ledge. (Simple used to have a bottom tab bar and a More sheet; they were removed.) The desktop sidebar adds page icons (`ICONS` in `main.js`, hidden in Persona).
  - `js/boot.js` runs in `<head>` and sets `data-design` and `data-p3-theme` before the first paint, so Simple doesn't flash blue on start.
  - `ui.js` exports `DESIGNS`, `getDesign` and `applyDesign`. `applyDesign` re-runs `applyTheme`, so the status-bar colour follows the page background.
- **Account and sync:**
  - Supabase project `dyvgtjkiuksvqrzqvogs` over plain `fetch` (`sync.js`), no SDK.
  - **Sign-in is one passphrase**, no email. `passphrase.js` normalises it (NFKC, trim, collapse spaces, lowercase) and runs PBKDF2-SHA256 (salt `akechi/passphrase/v1`, 100k iterations, 48 bytes): 16 bytes → `<hex>@akechi.invalid`, 32 bytes → the password. Same passphrase = same account on desktop, Android and browser. **Changing the salt, iterations or normalisation locks everyone out of their account.**
  - All of this lives on the **Settings** page (`views/settings.js`, `#/settings`; it was called Account, and `#/account` still opens it through `ALIASES` in `main.js`).
  - Sign in = GoTrue password grant. On `invalid_credentials` the Settings page asks "New account?", then `createAccount` calls the `passphrase` edge function (creates the user already confirmed, so no mail goes to the fake address; only accepts hex ids) and signs in. A 409 there means it already exists, which is fine.
  - The Settings page shows an account code (`XXXX-XXXX`, from the email) so you can see two devices are on the same account. "Suggest one" makes 5 random words. Minimum 12 characters. There's no reset.
  - Local-first: the app works signed out, and anything made before signing in is uploaded.
  - Signing into a different account clears the other account's local data.

## Layout

- **`app/`** holds vanilla ES modules: no framework, no build step. Tauri embeds the folder as it is (`frontendDist: ../app`).
  - **`js/store.js`:** records, tombstones and dirty tracking, saved in localStorage under `akechi.state.v1`.
    - Kinds: subjects, exams, plans, sessions, folders, decks, cards, settings, series. A new kind needs no schema change (`kind` is free text); older app versions just skip rows of kinds they don't know.
    - `put` merges, and `updatedAt` always increases.
    - `applyRemote`: the newer record wins.
    - `claim(userId)`: wipes data that belongs to another account.
  - **`js/sync.js`:** GoTrue auth (`/auth/v1/signup`, `/auth/v1/token`).
    - Pushes through PostgREST upsert (`on_conflict=user_id,kind,id`, `Prefer: resolution=merge-duplicates`).
    - Pulls by `synced_at` with a 10 s overlap.
    - Works in pages of 500, and refreshes the token 60 s before it expires.
  - **`js/config.js`:** the Supabase URL and publishable key (`sb_publishable_…`, public by design). The Settings page can set another server per device for testing.
  - **`js/passphrase.js`:** passphrase → credentials, with a pure-JS PBKDF2 fallback (same bytes) because `crypto.subtle` doesn't exist on the plain-http LAN dev build. Also `accountCode` and `suggest`.
  - **Pure logic:** `js/dates.js`, `js/srs.js`, `js/focus.js` and `js/planner.js`, tested in `test/logic.test.js`.
  - **`js/platform.js`:** the boundary to native code (blocker, notify, Accessibility on macOS and Android, updater, Android system bars, tray/heartbeat), with browser stand-ins.
  - **`js/update.js`:** the update check and the full-screen update prompt.
  - **`js/main.js`:** the app shell and the rest of the wiring.
    - The shell has a fixed sidebar (command menu) at ≥900 px. Below that there's a topbar plus the **dock** (both designs): a round button in the bottom-right corner opens the menu as a revolver wheel tucked into that corner (`p3kit/revolver.js`, pin at 225°, tap a chamber to open its page). Chambers use `ROUTES[].short` labels. The wheel is 380 px so ten 92 px chambers don't overlap; `--dock-size` in `styles.css` must match `size` in `main.js`. An 11th page needs a bigger wheel or smaller chambers.
    - Number keys: 1–9, then 0 for the tenth page (`keyOf` in `main.js`).
    - Hash routing covers `#/today`, `#/calendar?month=&day=`, `#/exams`, `#/planner?series=`, `#/cards?deck=&study=1`, `#/focus?plan=`, `#/summary?range=&at=`, `#/blocking`, `#/subjects` and `#/settings` (`#/account` is an alias).
    - `render()` keeps focus and the caret across a re-render of the same page for any field with a `data-key` attribute (found again by that key). `ctx.quietly(fn)` runs store writes without re-rendering, for edits the page already shows.
    - It also runs the focus clock, shows the blocked-attempt screen, and schedules sync: debounced 2.5 s, every 60 s, and on online/visibility events.
  - **`js/views/*.js`:** one file per page. Each re-renders the whole page from the store. `study.js` is the review screen, used by `cards.js`. A view can export `busy()` to hold back remote re-renders (see Review), and call `ctx.settle()` when it's done.
- **`app/vendor/motion.js`:** Motion 14.14.0 (motion.dev, Framer Motion's vanilla build; MIT, licence next to it), bundled by `npm run vendor:motion` (`scripts/vendor-motion.mjs`, esbuild) down to `animate`, `motionValue` and `spring`. Committed, because Tauri embeds `app/` as it is and can't resolve npm imports. To upgrade, bump `motion` in `package.json` (exact version, at least two weeks old) and re-run the script.
  - **`js/ui.js`:** the `h('tag.class', props, ...children)` DOM helper, plus `dialog` (a `p3-modal` panel), `confirmBox`, `toast(text, tag)` (a `p3-toast` banner), `choice` (shoulder tabs) and the theme helpers (`THEMES`, `getTheme`, `applyTheme`; saved per device under `akechi.theme`).
  - **`styles.css`:** maps every page onto the P3 Kit tokens (`--p3-*`); mobile first. Plain `<button>`s get the `p3-btn` look through a `:where(button:not([class*='p3-']))` base, so classed buttons (`.week-tile`, `.cal-day`, `.stat`, `.deck-open`, `.dock-toggle`) reset it. Review-pile colours: `--bad` (`--p3-danger`), `--good` (`--p3-hp`) and `--kinda`, a new colour set per theme at the top of the file.
- **`app/p3kit/`:** the P3 Kit from `tisdanidev/persona-uis` (`p3/src/p3kit`).
  - `tokens.css` and `p3kit.css` are copied **unchanged**; re-copy them to pick up kit updates.
  - `fonts.css` + `fonts/`: Saira Variable (wdth axis) and Silkscreen woff2 files bundled from fontsource, so the desktop app needs no network. OFL licences are next to them.
  - `revolver.js`: a vanilla port of the kit's `Revolver` with the same coast/settle/spring physics (no framer-motion); used for the phone menu.
  - `p3.js`: a vanilla port of the React-only parts: motion preference (`p3-motion` in localStorage), `abyss()` + `fizz()`, `screenTransition()`, `shatter()`, `dayHud()`, `gauge()`, `keys()` and `roving()` (the light-bar cursor).
- **`app/simple/`:** the Simple design. `wipe.js` (the page-change wipe), `simple.css` (loaded after `styles.css`, only active under `data-design="simple"`), `fonts.css` + `fonts/`: Nunito Variable (weight axis) from `@fontsource-variable/nunito` 5.3.1, OFL licence next to it. The browser only downloads the font when Simple is on.
- **`src-tauri/`:**
  - `blocker.rs`: a native thread that polls the foreground window every 400 ms. On Windows it reads browser address bars with UI Automation. It emits `blocked-attempt` and is configured with `blocker_sync`.
  - `rules.rs`: the match rules and the never-block list ("akechi"/"akechidev").
  - `tray.rs`: closing the window hides it so sessions keep blocking. Quit goes through the UI so it can confirm during a session. Sends a 1 s heartbeat.
  - `system.rs`: notifications, app version, the update commands (`update_check`, `update_install`, `update_progress`), Accessibility (macOS, Android), App info and system bars (Android), show and exit, and the 1 s heartbeat on Android.
  - `macos.rs`: macOS-specific code from Togami.
  - `android.rs`: the bridge to the Kotlin plugin `AkechiPlugin` (`run_mobile_plugin`).
  - `pet.rs`: pet packs (import from zip, read for `pet.html` as data URLs), the desktop pet window and its click-through thread. From Togami.
  - `gen/android/`: the Android project (Gradle), committed. Akechi's Kotlin is in `app/src/main/java/dev/tisdani/akechi/`: `AkechiPlugin.kt`, `BlockService.kt` (Accessibility service: the app in front, the browser's address bar, pushing it away), `Updater.kt` (+ `UpdateReceiver`), `MainActivity.kt` (insets, back button, notification permission). The CLI regenerates `generated/`, `jniLibs`, `tauri.*` and `assets/tauri.conf.json` (all gitignored).
- **`.github/workflows/release.yml`:** builds Windows and Android in CI and publishes a release with `latest.json` and `latest-android.json` (needs the four secrets below).
- **`scripts/latest-json.mjs`, `scripts/latest-android.mjs`:** write the two update manifests (CI uses the Android one; the Windows one is for releases built on this PC).
- **`supabase/functions/passphrase/index.ts`:** the edge function that creates accounts. Deployed with `verify_jwt: false` because the publishable key isn't a JWT; it uses the service-role key from its own env.
- **`supabase/schema.sql`** (applied to the project as migration `akechi_records`):
  - One `records` table with primary key `(user_id, kind, id)`.
  - RLS limits rows to `(select auth.uid())`. Only `authenticated` has table grants, so anon reads get 401.
  - The `records_newer_wins` trigger keeps the newer `updated_at` and stamps `synced_at`.
- **`blank_pet/`:** the template pet pack and the format docs (`README.md`, `AI_PACK_GUIDE.md`), from Togami. **`scripts/check-pack.mjs`** validates a pack.
- **`test/logic.test.js`:** node:test tests for dates, SRS, focus, the store and sync (with a mock fetch).

## Commands

```bash
npm install
npm run dev -- --host   # what the owner uses: Vite on the whole network (http://<pc-ip>:5173), for phones too
npm test                # node:test logic tests
npm run test:rules      # blocker rule tests (Rust, compiles rules.rs alone)
npm run vendor:motion   # rebuild app/vendor/motion.js after changing the motion version
npm run check-pack -- packs/current   # validate a pet pack folder (default: blank_pet)
npx tauri dev           # desktop app
npx tauri build         # Windows installer (nsis); signs updates if TAURI_SIGNING_PRIVATE_KEY is set
cargo check             # in src-tauri/, should pass with no warnings
# Android (SDK, NDK 27.2 and a JDK are in C:/Users/dani/.android-toolchain):
#   ANDROID_HOME=…/sdk NDK_HOME=…/sdk/ndk/27.2.12479018 JAVA_HOME=…/jdk
#   npx tauri android build --apk --target aarch64 --target armv7
#   -> src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

## Tools (MCP servers)

- **Supabase** (project scope, in `.mcp.json`, committed): the hosted Supabase MCP for project ref `dyvgtjkiuksvqrzqvogs` (docs, account, database, debugging, development, functions, branching). Sign in with `/mcp` → supabase (OAuth); no key is stored in the repo. Use it to run `supabase/schema.sql`, read the project URL and anon key, and check sync against the real database.
- **Playwright** (user scope, all projects): `@playwright/mcp` for driving a real browser. Prefer it for UI checks over the puppeteer scratch scripts.
- **GitHub CLI:** `C:/Program Files/GitHub CLI/gh.exe`, signed in as `tisdanidev`. It isn't on the Bash PATH; call it by full path.

## Releasing

The keys live in `C:/Users/dani/Documents/akechi-signing/` (README.txt there), **never in the repo**: the updater key pair (`akechi-updater.key`, no password) and the Android keystore (`akechi-release.jks`, alias `akechi`). If either is lost, installed copies on that platform can never update again. For local Android builds, copy its `keystore.properties` to `src-tauri/gen/android/` (gitignored).

1. Bump the version in `package.json`, `package-lock.json` (two places), `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, then `cargo update -p akechi` so `Cargo.lock` follows. Installed copies only update to a **higher** version.
2. Commit and push to `main`.
3. Either run the **Release** workflow (Actions tab, or push a `v*` tag; needs the repository secrets `TAURI_SIGNING_PRIVATE_KEY`, `ANDROID_KEYSTORE`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), or build both here and upload with `gh release create v<version>`: the `Akechi_<v>_x64-setup.exe`, `latest.json` (`scripts/latest-json.mjs`), `Akechi_<v>_android.apk` and `latest-android.json` (`scripts/latest-android.mjs`).
4. Check that `releases/latest/download/latest.json` and `latest-android.json` show the new version.

## Rules and preferences

- **Dev server:** start it with exactly `npm run dev -- --host`, not `npx vite`.
- **Two designs.** Simple is the default; Persona stays as the alternative in Settings. Every UI change has to look right in both. Write the Persona styles in `styles.css`, then check whether `simple/simple.css` needs a matching rule: anything with a cut corner (`clip-path`), a skew, italic or wide type, an outlined title or a glow does. Simple's own rules are listed at the top of `simple.css`.
- **Look (Persona design): the P3 Kit** (Persona 3 style, from `tisdanidev/persona-uis`). Follow its rules (the `persona3-ui-architect` skill and the kit's `DESIGN.md`):
  - `var(--p3-*)` colours only; a new colour becomes a token in all three themes (`sees`, `portable`, `darkhour`). Subject colours are user data and the only exception.
  - Radius 0, one cut corner per panel, skew `--p3-skew`. Black text only on `--p3-hi`.
  - The skewed highlight is the only selection state (menu cursor, selected week tile, selected calendar day).
  - Top-level page changes use `screenTransition` (swap in `onCovered`); in-page changes have no transition; `shatter` is only for theme changes.
  - Keyboard: ↑/↓ moves in the menu, Enter/→ opens, Esc toggles between page and menu (on phones it opens and closes the wheel; ←/→ turn it), 1–9 and 0 jump to a page.
- **Phone and PC:** the UI must work from 320 px up, with touch and mouse.
- **Nothing may scroll sideways:**
  - Grid tracks use `minmax(0, 1fr)`.
  - Flex children get `min-width: 0`.
  - Long text wraps (`overflow-wrap: anywhere`).
  - html/body have `overflow-x: clip`.
  - After UI changes, check every page at 320/360/390/768/1024/1440.
- **Never commit game art.** Pet packs with character sprites (Ralsei and so on) stay in the gitignored `packs/` folder and out of releases; users import them. Only `blank_pet/` (placeholder art, OFL font) is in the repo.
- **Secrets:** never commit them. The Supabase anon key is public by design; the service-role key must never be in the app.
- **Git:** author is `tisdanidev`, set in the repo's local config. End commits with the Co-Authored-By line.

## Status and history

1. **`1d88ade`: Akechi 0.1.0.** Exams, study calendar, flashcards, focus with blocking, account sync, desktop shell and tray. Verified with no sideways overflow on every page at 320–1440 px, including dialogs, the drawer, a running focus session and the block screen.
2. **`1db1550`: week tiles on Today.** 7 tiles, today first. Verified at 320–1440 px.
3. **This file** was expanded into the project handbook.
4. **P3 restyle.** The UI now uses the P3 Kit from `tisdanidev/persona-uis` (copied from its `p3-motion-animations` branch): command-menu sidebar, abyss background, cover/reveal screen transitions, day HUD and plan gauge on Today, a gauge on the focus timer, and an Appearance card on Account (theme and motion). Verified with no sideways overflow at 320–1440 px in all three themes, including dialogs, the drawer and a running focus session.
5. **`6be102e`: auto-updater and the Android app.** Released as **v0.1.0** (built on this PC, uploaded with `gh release create`): installer, `.sig`, APK, `latest.json`, `latest-android.json`. Both `releases/latest/download/*.json` resolve. The CI secrets aren't set yet.
6. **Phone menu wheel.** The left drawer is replaced by the kit's mobile dock: a round button bottom-right that opens a revolver wheel. Verified at 320/390/768 px (keyboard, tap, flick; no sideways scroll). Not on a real phone yet. Shipped in v0.1.1.

7. **Passphrase accounts and live sync.** Schema applied, `passphrase` edge function deployed, config filled in. Verified against the real project:
   - Two devices with the same passphrase (different case and spacing) got the same user and each other's data.
   - Another passphrase sees nothing, and anon reads get 401.
   - The Account page works at 320–1440 px with no sideways scroll, including sign-in from the plain-http LAN build (JS PBKDF2 path, ~1.3 s in Edge).
   - Test accounts were deleted afterwards.
   - Released as **v0.1.1** together with the phone menu wheel (built on this PC, uploaded with `gh release create`). The APK's signing certificate matches v0.1.0's. Not tried inside the installed desktop or Android apps yet.

8. **Summary page** (v0.1.2): hours per subject for a day, week, month or all time. Also fixed `h()` in `ui.js`: `style: { '--c': … }` was silently dropped by `Object.assign(el.style, …)`, so subject tag colours and the menu's `--i` were never applied; it now uses `setProperty` for custom properties. Tested with the Playwright MCP: every range and the arrows give the right totals, no sideways scroll on any page at 320–1440 px, the phone wheel fits 9 chambers. Released as **v0.1.2** (built on this PC, uploaded with `gh release create`); the APK certificate matches v0.1.1's and both `releases/latest/download/*.json` show 0.1.2.

9. **`7d208d1`: flashcard folders.** A `folders` kind, a Folder field on decks, and Folders | Subjects tabs that group the deck list. Verified with no sideways scroll at 320–1440 px. Released in v0.1.3.
10. **`20485ab`: three-pile review and Practise** (v0.1.3): the review screen in `views/study.js` with swipe/keys/buttons, Undo, Motion animations, and Practise for decks with nothing due. Verified with the Playwright MCP: every swipe case (including flicks via dispatched pointer events), keys, Undo, practice leaving schedules untouched, no sideways scroll at 320–1440 px in all three themes, no console errors. Not tried on a real touch device yet. Released as **v0.1.3** together with folders (built on this PC, uploaded with `gh release create`): the installer's signature key ID matches the updater pubkey, the APK certificate matches v0.1.2's, and both `releases/latest/download/*.json` show 0.1.3. Afterwards the build caches were cleared (`cargo clean`, Android build outputs, the old `release/` folder), so the next build starts cold (~8 min for Windows).

11. **`cbab3ba`, `acb5d33`: Simple design (now the default), Settings, shuffle** (v0.1.4): Tab/Ctrl+Enter shortcuts on Add a card; Account renamed Settings; Settings › Appearance › Design switches between Simple (default) and Persona; Shuffle while reviewing; Simple's screen wipe between pages; an unslop polish pass on Simple (accent only on actions and the open page, weights 800/700/600, sentence case, keycaps, 4px grid, Nunito digits sized so they don't wrap at 320 px). Checked with the Playwright MCP: every page in both designs at 320–1440 px with no sideways scroll, plus the phone tab bar and More sheet, Settings, and the review screen. Released as **v0.1.4** (built on this PC, uploaded with `gh release create`): the installer's signature key ID matches the updater pubkey, the APK certificate matches v0.1.3's, and both `releases/latest/download/*.json` show 0.1.4. Not tried on a real phone or inside the installed apps yet. The build caches were kept this time, so the next Windows build is incremental.

12. **`32bb39c`: study planner and the revolver in Simple** (v0.1.5): the Planner page after Exams, the "Study today" card on Today, and Simple's phone tab bar replaced by the revolver wheel. Tested with the Playwright MCP: the planner test in `logic.test.js`; creating a series, adding an exam from it, priorities, "Add all" on Today; tapping a chamber; no sideways scroll on all 10 pages at 320–1440 px in both designs; no console errors. Not tried on a real phone yet. Released as **v0.1.5** (built on this PC, uploaded with `gh release create`): the installer's signature key ID matches the updater pubkey, the APK certificate matches v0.1.4's, and both `releases/latest/download/*.json` show 0.1.5.

13. **`8c16736`: inline card editor and Check for updates** (v0.1.6): the deck page's Add a card form and Edit dialog are replaced by the Quizlet-style editor; Settings gets an Updates card. Tested with the Playwright MCP: adding by Tab, Shift+Tab back through cards, in-place saves without a re-render, Ctrl+Enter inserting under a card, the blank card returning to the end, delete; the update check's latest/new paths with a stubbed updater; no sideways scroll on the deck page and Settings at 320–1440 px in both designs; no console errors. Released as **v0.1.6** (built on this PC, uploaded with `gh release create`): the installer's signature key ID matches the updater pubkey, the APK certificate matches v0.1.5's, and both `releases/latest/download/*.json` show 0.1.6.

14. **`6122c2b`: the pet from Togami** (v0.1.7): Togami's pet engine and pack format, with Settings › Desktop pet, the tray item and Akechi's moments. Tested with the Playwright MCP in the browser build with Togami's real Ralsei pack: it loads unchanged, says hello, starts a quick focus and a planned block from its menu, shows the timer badge, reacts to a blocked site (its `worried` expression) and to ending early, and Hide turns the setting off; no sideways scroll on all 10 pages at 320/768/1440 px in both designs; no console errors. `cargo check` passes with no warnings. Import is covered by `cargo test --lib pet` (`install`/`read_pack` in `pet.rs`, split out of Togami's `pet_import`/`pet_pack` for this): blank_pet zipped in a folder, Togami's real `ralsei-pet.zip`, bad zips leaving the installed pack alone, subfolders and `../` entries ignored, replacing. Also checked end to end in the desktop dev build through the Settings file input: Ralsei imports and its window opens at the pack's size, a zip without style.css is refused with Ralsei kept, a replacement reloads and resizes the open window, Remove closes it. **Not tried yet: dragging and click-through on the desktop, and Android.** Released as **v0.1.7** (built on this PC, uploaded with `gh release create`): the installer's signature key ID matches the updater pubkey, the APK certificate matches v0.1.6's, and both `releases/latest/download/*.json` show 0.1.7.

**Not done yet:**

- **Planner ideas not built:** planner marks on the calendar grid; telling the user when a day has more exam-eve subjects than `perDay`.

- **Sync in the native builds:** the Tauri desktop and Android builds haven't signed in yet. Both load from `http://tauri.localhost`, Supabase allows any origin, and the Android manifest has INTERNET. Installed 0.1.0 copies should get it through the auto-updater.
- **Supabase advisor warnings:** `public.rls_auto_enable()` was in the project before Akechi's schema. It's a SECURITY DEFINER function that anon and authenticated can call. Leaked-password protection is off, which doesn't matter here because passwords are derived.
- **CI secrets:** `TAURI_SIGNING_PRIVATE_KEY`, `ANDROID_KEYSTORE`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` aren't set on the repo, so the Release workflow can't run yet (values in the signing folder's README.txt).
- **Later features:** Togami's quit penalties; macOS in the Release workflow (the updater already supports it).
- **Android on a real phone:** the APK builds, but blocking and the updater haven't been tried on a device in this project.
- **Real-device testing:** the desktop blocker hasn't been run on real hardware in this project; `cargo check` only.

## Known issues

- **Review sessions carry over.** The session in `views/study.js` (queue, piles, undo history, flipped) is module-level, so leaving with Stop and coming back by URL resumes it. Review/Practise buttons always start a new one, and a reload starts fresh. Surprising in tests: seed data, then reload.
- **Remote changes wait.** Re-rendering after a remote sync is deferred while an input has focus, so remote changes appear only after you leave the field.
- **Unrecognised day param.** On Today, `?day=` values outside the 7-day window quietly fall back to today.

## Dead ends and gotchas

- **No Python on this machine.** Use `node -e` or the editor tools for scripted edits.
- **Togami files use CRLF.** Normalise `\r\n` → `\n` before matching them with a regex, or the matches fail.
- **Test command.** `node --test test/` doesn't work here; use `node --test test/*.test.js`, which is what `npm test` runs.
- **Stale Vite servers.** Stopping the background task doesn't always kill Vite, and old servers keep ports 5173/5174 so the new one moves to another port. Find them with `Get-NetTCPConnection -LocalPort 5173` and `Stop-Process` the PID.
- **Git identity.** The repo had no git identity. `user.name`/`user.email` are set locally in the repo config.
- **Playwright MCP needs Chrome** at `%LOCALAPPDATA%/Google/Chrome/Application/chrome.exe`. Installing real Chrome fails (needs admin), so that folder is a junction to Playwright's Chromium (`%LOCALAPPDATA%/ms-playwright/chromium-1259/chrome-win64`, from `npx playwright install chromium`). If the MCP says Chrome is missing again, re-point the junction to the newest `chromium-*`. It can only write screenshots inside the repo (`.playwright-mcp/`, gitignored).
- **Backticks in `node -e` via Bash** get run as shell commands. Edit Markdown with the Edit tool.
- **UI checks.** The overflow checks use puppeteer-core driving the installed Edge (`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`) from a scratch folder; puppeteer isn't a project dependency.
  - Set `p3-motion` to `reduce` in localStorage before checking layouts, or the screen transition covers the page for ~0.8 s after each navigation.
  - The phone menu opens with `.dock-toggle`; Esc closes it. Chambers that sit off screen can't be tapped, so press arrow keys or tap visible ones.
  - To end a running focus session, use `.focus-run .row button`.
  - Seed data by writing `akechi.state.v1` to localStorage, then reload.
- **Bash heredocs.** One that contained `rm` was blocked by the safety check, and a long JS heredoc failed with an unmatched-quote error. Write files with the Write tool instead.
- **`h()` and read-only properties.** `h()` assigns any prop that exists on the element (`el[k] = v`), so `dataset: {...}` throws in a module (it's read-only). Use `'data-x': value` attributes instead.
- **`gh release create --target`** needs a full commit hash or a branch name; a short hash fails with "target_commitish is invalid". Checking `releases/latest/download/*` straight after uploading can cache a 404 or the old version for a few minutes; add `?t=<now>` to see the real state.
- **Iframe overflow checks.** Changing only the hash of an iframe's `src` doesn't fire `onload`, so a loop over pages hangs. Add a changing query string (`/?w=320&p=today#/today`). With that, one design at 6 widths × 11 pages runs in well under 120 s.
- **Vite reloads mid-test.** Editing a file under `app/` makes Vite reload the page, which kills a running `browser_evaluate`. Finish editing before running long checks. A check over every page at every width takes more than 120 s, so the MCP moves it to the background; run one design per call.
- **Testing swipes.** Playwright's `page.mouse` is too slow between moves to register a flick; dispatch `PointerEvent`s from `browser_evaluate` about 8 ms apart instead. Synthetic pointers log a harmless `setPointerCapture` NotFoundError (it's in a try now).
- **Revolver taps on touch.** `revolver.js` calls `preventDefault()` on pointerdown. Without it, a tap that fires and closes the phone menu gets a follow-up mousedown on the now-inert wheel, and focus drops to `<body>` instead of the new page.
- **Driving the desktop app.** `npx tauri dev` with the same identifier as the installed Akechi hands off to it (single instance) and shares its data. Run it with a `--config` file that sets another `identifier` (own data folder and lock), and with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223` so `http://127.0.0.1:9223/json` lists the windows (main and `pet.html`). Drive them over CDP with Node's built-in WebSocket (`Runtime.evaluate`; `DOM.setFileInputFiles` fills a file input, e.g. Settings › Import pet pack). Delete `%APPDATA%/<test identifier>` afterwards.
- **Android resources.** XML comments can't contain `--`, so writing a token name like `--p3-abyss` in `colors.xml` breaks the APK build.
