# Akechi

A study and life tracker for students, "almost like in Persona": exams, a study calendar, flashcards, focus sessions that block distracting apps and sites, and account sync. Tauri 2 desktop app (Windows, macOS) plus the same UI in any browser, phone or PC. Version **0.1.0**.

The blocker is ported from Togami (`tisdanidev/togami`): `src-tauri/src/blocker.rs`, `rules.rs`, `macos.rs` are Togami's with names changed. Port fixes both ways when they apply.

## Features (spec: `app spec.txt`)

- **Exams**: date, time, place, subject; countdowns on Today and Exams; shown on the calendar.
- **Calendar**: a month of exams, planned study (subject, topic, minutes) and time studied; a day panel to plan blocks.
- **Focus**: a timer on a subject/topic or a planned block; blocking is on until it ends; the time goes to the calendar. Ending early still logs the time, marked "ended early". No Togami-style penalties yet.
- **Blocking**: one list of sites and apps, locked during a session. Same rules as Togami (5 s grace for tabs, then Ctrl+W / ⌘W; apps get closed). Browser build only simulates.
- **Flashcards**: decks (optionally per subject), cards, SM-2-style review (`srs.js`: again/hard/good/easy).
- **Accounts and sync**: Supabase over plain fetch (`sync.js`), one `records` table (`supabase/schema.sql`), last write wins per record. Local-first: works signed out; data made before signing in is uploaded to the account; signing into a different account clears the other account's local data.

## Layout

- `app/` vanilla ES modules, no framework, no build step (Tauri embeds it as is).
  - `js/store.js` records + tombstones + dirty tracking; `js/sync.js` auth and push/pull; `js/config.js` Supabase URL and anon key (empty = no sync; Account page can set one per device for testing).
  - `js/dates.js`, `js/srs.js`, `js/focus.js` pure logic, tested in `test/logic.test.js`.
  - `js/platform.js` the boundary to native code, with browser stand-ins.
  - `js/main.js` shell, routing (`#/today`, `#/calendar`, ...), focus clock, blocked-attempt screen, sync scheduling. `js/views/*.js` one file per page; each renders the whole page from the store.
  - `js/ui.js` the `h()` DOM helper, dialogs, toasts.
- `src-tauri/` blocker thread, tray (closing hides the window; sessions keep blocking), notifications, macOS Accessibility.

## Commands

```bash
npm install
npm run dev          # Vite on the whole network (http://<pc-ip>:5173), for phones too
npm test             # node:test logic tests
npm run test:rules   # blocker rule tests (Rust)
npx tauri dev        # desktop app
npx tauri build      # Windows installer
```

## Rules and preferences

- **Menus and look are placeholders for testing**: generic menus, minimal animations. The owner will provide a private repo with the real menu philosophy (Persona-style); restyle then, not before.
- **Phone and PC**: the UI must work from 320 px up, touch and mouse. **Nothing may scroll sideways**: grid tracks are `minmax(0, 1fr)`, flex children `min-width: 0`, long text wraps. Check every page at 320/360/390/768/1024/1440 after UI changes.
- Not yet: Android app (Togami's `gen/android` Kotlin: `BlockService.kt`, `TogamiPlugin.kt`, `android.rs`; `blocker.rs` already has the `droid` module waiting for `android.rs`), auto-updates, Togami's quit penalties.
- Never commit secrets. The Supabase anon key is public by design; the service-role key must never be in the app.
