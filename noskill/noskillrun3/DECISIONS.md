# Decisions

Significant choices made while building the first release, and why. The requirements document is the source of truth; this file records how ambiguities were resolved.

## Architecture and stack

| # | Decision | Reason |
| --- | --- | --- |
| D1 | **Expo (React Native) SDK 58 + TypeScript + Expo Router** for the app. | One codebase for iOS, Android **and** web (hard requirement: local web version). Expo is the best-supported way to get a real web target from React Native. TR-2 allows a cross-platform framework. |
| D2 | **Node.js (≥ 24) + Express 5 + built-in `node:sqlite`** for the backend, written in TypeScript and run directly with Node's type stripping. | Simple, no native compile step, no separate database server to install, so a fresh clone runs with `npm install`. The data layer is small and isolated (`server/src/db.ts`) so it can move to PostgreSQL later (NFR-34). |
| D3 | **Pure domain logic in `app/src/core/`** (no React/RN imports): logging, history, stats, 1RM, prediction, sync merge, export. | Testable with plain Vitest (NFR-32), reusable, and keeps UI thin. |
| D4 | **Own lightweight state store** (`useSyncExternalStore`) instead of Redux/Zustand. | The data model is small; avoiding a dependency keeps the code easy to follow. Selectors return stable slices. |
| D5 | **Charts drawn with `react-native-svg`** (own `LineChart` / `BarChart`). | Works identically on iOS, Android and web; lets us meet accessibility needs (text summary, data table, dash/marker styles) that chart libraries don't give out of the box. |
| D6 | **Web async routes disabled** (`asyncRoutes: { web: false }`). | One bundle, so the service worker can cache the whole app and the web version opens offline. |

## Offline-first and data

| # | Decision | Reason |
| --- | --- | --- |
| D7 | **The device is the primary store; the server is backup/sync.** All features read from local data. No account is ever required (FR-31). | NFR-12 / hard requirement 2. |
| D8 | **Local persistence:** IndexedDB on web, JSON files in the app's document directory on iOS/Android (written to a temp file then moved). One key per collection. | IndexedDB avoids localStorage's 5 MB limit (years of history must fit, NFR-10). Atomic file replace avoids corrupt saves (NFR-13). SQLite on web would need extra WASM/COOP headers; not worth it at this data size. |
| D9 | **The in-progress workout is saved on every change**, and on web it is also written synchronously to localStorage. Clearing it on finish waits until history is written. | FR-13 / NFR-13. Found in browser testing: a tap just before closing the tab could be lost with async IndexedDB writes only. |
| D10 | **Weights are stored in kg** with full precision; conversion to lb only for display/input. | FR-33 without rounding drift (135 lb stays 135 lb). |
| D11 | **Only completed sets with reps count** toward history, previous results and statistics. When finishing with unticked sets, the user chooses "mark all done" or "finish without them". | FR-10 makes "completed" meaningful; asking avoids silently dropping or counting sets. |
| D12 | **Previous results:** the last finished session containing the exercise (completed sets only). New sets are pre-filled with those values; set count comes from the template's planned sets if set, otherwise last time's count, otherwise 3. | FR-18/19. Template planning (FR-5) takes priority for *how many* sets, history for *what values*. |
| D13 | **Custom exercises are archived, not deleted.** | Past workouts must keep showing the exercise name. |
| D14 | **Deleting a template never touches workouts** (they keep `templateId` as a plain reference). | TR-10. |
| D15 | **One bodyweight entry per date** (logging the same date replaces the value). | Keeps the graph meaningful. |
| D16 | **Past workouts are edited in place, autosaved.** Start time and duration can be corrected. | FR-21 with fewer taps; confirmation is required for deletes (NFR-5). |

## Sync

| # | Decision | Reason |
| --- | --- | --- |
| D17 | **Record-level sync with a server sequence cursor.** Client pushes pending changes (and tombstones for deletes), then receives everything after its cursor. Runs 1.5 s after a change, every 60 s, on reconnect and on app focus. | Simple, predictable, works with long offline periods (NFR-12, TR-3). |
| D18 | **Conflicts: last writer wins by modification time, per record. The losing version is archived in `record_history` on the server.** A newer local pending edit is never overwritten by an older server copy. | NFR-14 asks for predictable resolution *without silently losing data*. Workouts are edited mostly on one device, so record-level LWW is understandable; the archive makes any overwritten version recoverable. Field-level merging was judged too complex for v1. |
| D19 | **The active workout is not synced**; it syncs once finished. | It changes every few seconds and is device-specific. |
| D20 | **First sign-in merges local no-account data into the account. Signing in as a *different* account first clears the previous account's data.** Sign-out removes synced data from the device (it stays in the account) and warns if changes are unsynced. | Users can start without an account and later back up (FR-31) without leaking one person's data to another account on a shared device. |

## Accounts and security

| # | Decision | Reason |
| --- | --- | --- |
| D21 | **Own email/password auth with scrypt hashing** (Node crypto), opaque random session tokens stored as SHA-256 hashes, 30-day idle expiry, revocation on logout, password reset and account deletion. | NFR-19/22. A managed auth provider would need external accounts and secrets, which a fresh-clone local build can't have. scrypt is a proven memory-hard KDF. The auth module is small and replaceable. |
| D22 | **Password reset by emailed single-use link/code (60 min).** Email delivery is a **console stand-in** that prints the email in the server log. Same response whether or not the email exists. | FR-32 working locally without an email provider; no account enumeration. |
| D23 | **Apple/Google sign-in is a mock in development** (enter an email; server accepts `mock:<email>` tokens). Real token verification is not implemented, and the server refuses to start in production with the mock on. | NFR-20 flow is demonstrable locally; real providers need developer accounts and native config. |
| D24 | **Record data encrypted at rest with AES-256-GCM** (key from `DATA_ENCRYPTION_KEY`; a dev key is generated into `server/data/`, which is gitignored). | NFR-18 without secrets in the repo. |
| D25 | **TLS is terminated by the hosting platform / reverse proxy**, not by the Node process. The server sends HSTS in production; the app's API URL must be `https://` in production. | Standard deployment practice (NFR-17). Local development uses `http://localhost`. |
| D26 | **Auth endpoints are rate-limited in memory; every data endpoint requires a session and is scoped to the session's user.** | NFR-21 / OWASP basics. In-memory limiter is enough for one instance; use a shared store when scaling out. |

## Prediction and statistics

| # | Decision | Reason |
| --- | --- | --- |
| D27 | **Estimated 1RM uses the Epley formula** `w × (1 + reps/30)`; sets over 15 reps are ignored for e1RM. | Most common, easy to explain; high-rep estimates are unreliable. |
| D28 | **Prediction = least-squares trend line** over the last 180 days, projected 8 weeks ahead, separately for e1RM and top-set weight. Shown only with **≥ 4 sessions spanning ≥ 21 days**, and not if the last session is older than 90 days. Values are clamped at ≥ 0; fit quality (R²) is reported in words. | TR-6/TR-7 and FR-29. Thresholds match "several sessions over a few weeks". |
| D29 | **Predictor is an interface** (`Predictor` in `core/prediction.ts`) and the UI only uses its result. | TR-8: swap the model without UI changes. |
| D30 | **Time ranges** week / month / 6 months / year / all time, with automatic bucket size (day / week / month / year). All stats computed on device. | FR-30, TR-5; works offline. |

## UX and accessibility

| # | Decision | Reason |
| --- | --- | --- |
| D31 | **Logging a set is one tap** on the large "done" checkbox because values are pre-filled; ± steppers (2.5 kg / 5 lb) and direct typing for changes. Touch targets ≥ 48 dp. | NFR-1, NFR-2. |
| D32 | **Own modal dialog component** for confirm/choose/prompt on all platforms. | React Native's `Alert` has no prompt on Android and limited buttons on web. |
| D33 | **Exercises are reordered with up/down buttons**, not drag-and-drop. | Accessible with screen readers and one-handed; works the same on web. |
| D34 | **Colours chosen for WCAG AA contrast in light and dark mode; meaning never by colour alone** (completed sets say "Done", series differ by line style and marker shape, charts have a text summary and table). | NFR-4, NFR-6. |
| D35 | **All UI strings in `app/src/i18n/en.ts`** behind a `t()` function. | NFR-7. |
| D36 | **Should/Could items implemented:** planned sets & targets (FR-5), save workout as template (FR-14), rest timer (FR-15), notes (FR-16), personal-best highlight (FR-20), single-exercise history (FR-22), CSV/JSON export (FR-34). | All Musts were working and tested first, as CLAUDE.md requires. |
| D37 | **Dev-only "Load demo data"** button in Settings. | Lets reviewers see statistics and the prediction immediately in the web version. Hidden in production builds. |

## Tooling

| # | Decision | Reason |
| --- | --- | --- |
| D38 | **Vitest** for app core logic and backend API tests (the API tests start the real Express app on an in-memory database). | Fast, TypeScript-native, no React Native test harness needed for pure logic. |
| D39 | **Browser end-to-end checks live in `e2e/` (Playwright) and are optional**, not part of `npm test`. | They need running servers and a ~130 MB browser download; the required automated suites (core logic + API) run anywhere with `npm test`. |
