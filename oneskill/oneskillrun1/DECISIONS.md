# Decisions

Significant choices made while building the app, and why. The requirements document left these open, or they needed interpretation.

## Architecture and stack

| # | Decision | Reason |
|---|---|---|
| D1 | **Expo SDK 58 (React Native + react-native-web) with Expo Router, TypeScript** for one codebase for iOS, Android and web. | TR-2 allows cross-platform. Expo's web target meets the "local web version" hard requirement with the same screens. It is widely supported and needs no native toolchain for development. |
| D2 | **Custom Node API (Express 5) with the built-in `node:sqlite`**, not a backend-as-a-service. | Runs locally with no cloud account or secrets, so it works from a fresh clone. `node:sqlite` avoids native module builds. Express is simple and well known. TR-4 allows a custom API. |
| D3 | The server runs TypeScript directly via **Node's type stripping** (Node ≥ 22.18): no build step. | Fewer moving parts. The code uses only erasable TS syntax (`erasableSyntaxOnly`). |
| D4 | **All domain logic is pure TypeScript in `app/src/core/`** (no React Native imports) and is unit-tested with Vitest. | NFR-32/NFR-33: modular and testable. UI and storage are thin layers over it. |
| D5 | **Two separate packages (`app/`, `server/`) plus a root `package.json`** whose `postinstall` installs both; `concurrently` runs them together. | Avoids monorepo/Metro hoisting problems. A single `npm install` and `npm run dev` from a fresh clone. |

## Offline-first data and sync

| # | Decision | Reason |
|---|---|---|
| D6 | **The device is the source of truth.** State is a zustand store saved to AsyncStorage (localStorage on web) **on every change**. Small slices (templates, custom exercises, active workout, bodyweight, settings, auth) are one value each. **Finished workouts are stored one per key plus an id index**, so each write is small and no stored value grows with history. A failed write shows a visible banner. A failed load shows an error with Retry, and an unreadable value is kept under a backup key instead of being overwritten. | FR-13/NFR-13: no lost sets if the app is closed or crashes, and no silent loss. Per-record keys avoid platform row-size limits (~2 MB per row on Android). Moving to SQLite would be a contained change in `store.ts`. |
| D7 | **The in-progress workout is not synced**, only finished workouts. | An active session belongs to one device. Syncing half-finished sessions would create confusing cross-device edits. It is still persisted locally on every change. |
| D8 | **Sync protocol: push records changed since the last push, pull everything after a per-user server sequence cursor.** Deletions are tombstones (`{id, updatedAt, deleted:true}`, with no personal data left). Pushes go in batches of 500 and pulls are paginated (1000). | Simple, resumable and idempotent. Batches keep a large first sync under the request limits. |
| D8b | **Local timestamps never go backwards.** Every local change gets `max(now, previous + 1, last pushed + 1, highest timestamp seen)`. The push mark is the highest pushed `updatedAt`, not wall-clock time. | If the device clock is corrected backwards, comparing against wall-clock time could skip new edits forever. With this rule every edit made after a push is newer than the push mark. |
| D8c | **A sync result is discarded** if the user signed out or wiped local data while the request was in flight (a data-generation counter). | Otherwise a late response could write account data back onto a device the user just cleared. |
| D9 | **Conflict resolution: per-record last-writer-wins on `updatedAt`, ties to the server copy.** If another device changed a record after this client's cursor and the data differs, the losing version goes into a server-side **conflict archive**. The archive is included in the account export, and the app shows how many conflicts were resolved. | NFR-14: predictable, and no edit is silently dropped. Merging individual sets would be fragile and is rarely needed, because workouts are almost always edited on one device. Clock skew between devices can affect which edit wins; this is documented. In a narrow case (editing a record on this device while a sync is in flight, and another device's newer edit arrives), plain LWW applies and the local edit is not archived. |
| D10 | On **sign-in, all local data is pushed and merged** into the account (cursor and push mark reset). On **sign-out** the user chooses to keep the data on the device or remove it. | Users who start without an account keep their history (FR-31). Removing data on shared devices is a privacy need. |
| D11 | **Built-in exercises have stable ids (`bi-…`) and are not synced**; custom exercises are. | Every device ships the same library. Stable ids keep history linked across app updates (NFR-33). |
| D12 | Auto-sync runs on start, 3 s after any data change, every 60 s, when the app returns to the foreground and when the browser comes back online. | NFR-12: "syncs automatically when a connection is available". Network failures show an "offline" state and are retried. |
| D13 | **The web build gets a service worker** (`app/public/sw.js`) that precaches the whole exported bundle (manifest generated at build time). It is only registered in production builds. | The web app must load with no network, not only keep running after loading. The Metro dev server cannot be cached reliably, so offline cold starts use `npm run web:prod`. |

## Logging, history and statistics

| # | Decision | Reason |
|---|---|---|
| D14 | Weights are **stored in kg** and converted only for display and input. | One canonical unit. Switching kg/lb (FR-33) never rewrites data. |
| D15 | **Only sets marked done count** in history, previous results, statistics and records. On finish, the app offers to "mark all done" if sets have values but aren't ticked. Blank sets and empty exercises are dropped. | FR-10 has a purpose. The prompt prevents a forgotten tick from silently skewing stats. |
| D16 | **Pre-fill (FR-19):** new sets copy the previous performance set by set. With a template, its planned set count wins (repeating the last previous set), then template targets, then an empty set. Adding a set copies the last set in the exercise. | Previous values are what the user actually lifted. "Only adjust what changed." Logging a repeated set is one tap (NFR-1). |
| D17 | "Previous" means the most recent **finished** workout that **started before** the workout being viewed. When editing an old workout, it shows the results from before that workout. | Correct when editing history. |
| D18 | **Estimated 1RM uses the Epley formula** (`w × (1 + reps/30)`, reps = 1 → w). Sets above 15 reps get no estimate. | A widely used, explainable formula that is unreliable at high reps. |
| D19 | **Top-set weight** = heaviest completed set in a session. Weight-0 sets (bodyweight exercises) are excluded from weight progress but count for sets/reps. | Matches what lifters mean by "top set". |
| D20 | **Time ranges are rolling** (last 7 days, last month, 6 months, year, all; month arithmetic clamps the day, e.g. 31 Mar − 1 month = 28 Feb). Bars are per day for the week view, per week for month and 6 months, and per month for year and all time. Weeks start on Monday. | Readable bar counts at every range. Monday weeks follow ISO 8601 and the EU team. |
| D21 | Bodyweight: one entry per date; logging the same date again updates it. | Avoids duplicate points on the graph. |

## Prediction

| # | Decision | Reason |
|---|---|---|
| D22 | **Ordinary least-squares trend line** fitted separately to per-session best e1RM and top-set weight, over the **last 180 days before today**. Stale data, e.g. after a long break, gives no prediction. Projected **8 weeks past today**, never below 0. The UI shows the trend per week and R² (fit quality). | TR-6: simple and explainable. The window keeps old plateaus from dominating. |
| D23 | Shown only with **≥ 5 sessions spanning ≥ 21 days** in the window. Otherwise the app says how many more sessions/days are needed. | TR-7 / FR-29 ("several sessions over a few weeks"). Telling the user what is missing is friendlier than hiding the chart. |
| D24 | Always marked with an **"ESTIMATE" badge, dashed lines labelled "Projected (estimate)"** and a disclaimer. | FR-29 and §2.4: clearly an estimate, not advice, and not conveyed by colour alone (NFR-6). |
| D25 | Prediction is behind a `Predictor` interface (`predict(points, now)`). The UI only uses that. | TR-8: swap in a better model without UI changes. |

## Accounts and security

| # | Decision | Reason |
|---|---|---|
| D26 | **scrypt** (Node crypto, N=2¹⁴, r=8, p=1, 16-byte salt) for password hashing; minimum 8 characters. | NFR-19: a proven memory-hard KDF with no native dependency. |
| D27 | **Opaque random bearer tokens**, stored only as SHA-256. They expire after **30 days of inactivity** and always after 180 days. They are revoked on logout, password change (other sessions) and password reset (all sessions). | NFR-22. Simple revocation compared with JWTs. |
| D28 | **Password reset:** single-use token valid for 30 minutes, emailed as a link (`/reset-password?token=`) and as a code to paste. The request endpoint answers the same, with the same timing (the email is sent in the background), whether or not the email exists. **The local build uses a console mailer** that prints the email in the server log. | FR-32 without an email provider. Avoids account enumeration. |
| D29 | **Apple/Google sign-in is a development stand-in** (`POST /auth/platform` with an email). It is enabled only when `MOCK_PLATFORM_SIGN_IN=true`, and the server refuses to start with it in production. It never signs into an existing account created another way (409). | NFR-20 needs Apple/Google developer accounts and client secrets, which a fresh clone cannot have. The UI and backend shape are in place; the real version must verify the provider's ID token. |
| D30 | **User data is encrypted at rest with AES-256-GCM.** The record id is used as associated data, so blobs can't be swapped between users or records. The key comes from `DATA_ENCRYPTION_KEY` (required in production). In development a random key is generated into the git-ignored `server/.data/`. | NFR-18 without secrets in the repo. Emails are stored in plain text because they are needed for login lookup. |
| D31 | **TLS** is expected to be terminated by a proxy or platform. With `REQUIRE_HTTPS=true` (the default in production) the server rejects plain HTTP and sends HSTS. Local development uses http://localhost. | NFR-17 for a local-first developer setup. |
| D32 | Request logs contain method, path, status and duration only: no bodies, emails or training data. Errors are logged with stack traces. Auth endpoints are rate-limited (20/min per IP and path, in memory). | NFR-26, NFR-35, brute-force protection. |
| D33 | **Account deletion** requires the password (for password accounts) and an explicit confirmation. It cascades all server data (sessions, records, conflict archive, reset tokens) and then clears the device. | FR-35, TR-9, NFR-24. |
| D34 | **Data export:** CSV (one row per set, plus bodyweight) from the device for everyone. A full JSON account export (including the conflict archive) for signed-in users. | FR-34 and GDPR access/portability (NFR-24). |
| D35 | Backups are done with `npm run backup` (SQLite online backup into `server/.data/backups/`). Restore by replacing the database file. | NFR-15. Scheduling is left to deployment (cron). |

## UX and accessibility

| # | Decision | Reason |
|---|---|---|
| D36 | **Own modal dialog for confirmations** instead of `Alert`. | `Alert` does nothing on react-native-web. NFR-5 confirmations must work in the browser. |
| D37 | Reordering uses **up/down buttons**, not drag and drop. | Works one-handed, with screen readers and on web (NFR-2, NFR-6). |
| D38 | Touch targets are ≥ 48 px. Colours meet WCAG AA contrast in both light and dark mode, and the app follows the system theme. Done sets show a check icon (not only green). Charts have a text summary, a data-table toggle, and legends that use line style and markers. | NFR-2, NFR-4, NFR-6. |
| D39 | **All UI text goes through `t()`** (`app/src/i18n/en.ts`), and the language comes from the device locale. The privacy policy has its own translatable file. | NFR-7. Exercise names in the built-in library are data and are currently English only. |
| D40 | Optional extras were implemented after the Musts: planned sets/targets (FR-5), save as template (FR-14), single-exercise history (FR-22), CSV export (FR-34), rest timer (FR-15, set in Settings), notes (FR-16), PR highlight (FR-20). | Each one is small on top of the core logic. |
| D41 | Template edits happen in a draft and are saved explicitly (with a discard prompt). **Workout and history edits save immediately.** | Templates are planned deliberately. Workouts must never lose a logged set. |
