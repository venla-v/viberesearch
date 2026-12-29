# Decisions

Significant choices made while building GymLog, and why. The requirements document is the source of truth; these fill gaps it leaves open.

## Architecture and stack

| # | Decision | Reason |
|---|---|---|
| D1 | **Expo SDK 58 (React Native 0.88, TypeScript) with Expo Router** for the app | One codebase for iOS, Android and the required web target (`react-native-web`). Expo Router is what the SDK recommends and works on all three platforms. |
| D2 | **Web uses SPA output, with async (lazy) routes turned off** (`web.output: "single"`, `asyncRoutes.web: false`) | Once the page is loaded, every screen is in the bundle, so navigation keeps working with no network (the offline workout flow in the browser). No server rendering is needed. |
| D3 | **Local database = Zustand stores persisted to AsyncStorage** (SQLite/files on native, `localStorage` on web) | Simple, works the same on all three platforms, and every change is written at once (NFR-13). A typical set log is about 1.5 KB per workout, so several years fit well inside browser storage limits. `expo-sqlite` on web needs WASM and special headers, which is too heavy for this scope. |
| D4 | **The workout in progress is stored under its own small key** (`gymlog-active-workout-v1`) | Logging a set rewrites only a few KB, not the whole history. This keeps logging instant (NFR-9) and the workout survives a crash or restart (FR-13). |
| D5 | **Backend: Node 24+ with native TypeScript type stripping, Express 5, the built-in `node:sqlite`** | No build step, no native modules to compile, and few dependencies. SQLite keeps local setup to "npm install && npm start". The data layer is small (one `records` table) and can move to Postgres for scale (NFR-34) without changing the API. |
| D6 | **Generic synced-record store on the server** (`records(user_id, collection, id, rev, updated_at, deleted, data_enc)`) | One sync protocol covers every entity. New fields need no server migration (NFR-33). |
| D7 | **All core logic is pure TypeScript in `app/src/core`, with no React Native imports** | Easy to unit test with Vitest (NFR-32). Screens stay thin. |
| D8 | **Charts are drawn with plain `react-native-svg`**, not a chart library | Works on native and web with no extra dependencies. Gives full control of accessibility: text summary, tap/hover readout, legend and table view. |

## Domain choices

| # | Decision | Reason |
|---|---|---|
| D9 | **Weights are stored in kg.** Values are converted only for display and input, rounded to 0.1. Steppers move in 2.5 kg or 5 lb steps. | Switching units never changes stored data (FR-33). |
| D10 | **Built-in exercise ids are fixed** (`builtin-bench-press` and so on) and never synced. The library has 33 exercises: 2–5 for each of 10 muscle groups. | Ids are the same on every device. Updating the library means editing one list (NFR-33). |
| D11 | **Only sets marked done count** for history, previous results, statistics and records. When finishing, sets not marked done are dropped. The user is offered "Mark all done and finish". | FR-10 makes "completed" meaningful: prefilled suggestions the user never did must not pollute history. |
| D12 | **Prefill order (FR-19):** last time's completed sets, trimmed or extended to the template's planned set count. Otherwise the template's target reps and weight. Otherwise one empty set. | "Only adjust what changed" (FR-19), while respecting the template plan (FR-5). |
| D13 | **Estimated 1RM uses the Epley formula, with reps capped at 12** for the estimate | A common, explainable formula. Estimates from high-rep sets are unreliable. |
| D14 | **Prediction is ordinary least squares on per-session values**, fitted to the last 120 days (or all data if the window lacks enough points). It projects 8 weeks ahead, with a band of ±1 residual standard deviation that widens with distance, and never goes below zero. | Meets TR-6 (simple, explainable). It sits behind a `PredictionModel` interface, so a better model can be swapped in without UI changes (TR-8). |
| D15 | **A prediction needs at least 4 sessions spread over at least 14 days** (TR-7). When there is less data, the app explains what is missing. | Matches "several sessions over a few weeks". |
| D16 | **Statistics time ranges:** week (daily buckets), month and 6 months (weekly buckets, weeks start on Monday), year and all time (monthly buckets). Empty buckets show as zero. | Keeps each chart readable at every range (FR-30). |
| D17 | **Bodyweight:** one value per date. If a date has several entries, the most recently edited one is plotted. | A predictable graph (FR-26). |
| D18 | **Rest timer (FR-15) is off by default.** When enabled in Settings, it starts when a set is marked done. Its end time is saved with the workout. | Optional, as specified. It survives a reload. |

## Sync and conflicts (TR-3, NFR-12, NFR-14)

| # | Decision | Reason |
|---|---|---|
| D19 | **Every local change marks the record "dirty".** Sync sends dirty records with the server revision they were based on (`baseRev`), and pulls everything changed since the client's cursor. Deletions are kept as tombstones so they also sync. | A simple, offline-first protocol that works incrementally. |
| D20 | **Conflict rules, applied on the server:** (1) an edit always beats a concurrent delete; (2) a workout or template edited on two devices keeps **both**, and the second becomes "… (conflict copy)"; (3) bodyweight entries, settings and custom exercises use last-write-wins by `updatedAt`. | Predictable, and no training data is silently lost. Last-write-wins is fine for small single-value records. |
| D21 | **Records edited while a sync request is in flight are kept and stay dirty** | A set logged during a sync is never overwritten by the server's reply. |
| D22 | **Sync triggers:** app start, 3 s after a change, every 60 s, when the app returns to the foreground, and the browser's `online` event | Automatic sync without a NetInfo dependency. |
| D23 | **Signing in uploads the guest data already on the device** (it is merged into the account). **Signing out syncs, then clears the device**, warning first if unsynced changes would be lost. | Users keep what they logged before creating an account. Clearing on sign-out protects personal data on shared devices. |
| D24 | **The workout in progress is not synced** until it is finished | It is tied to one device. Syncing half-finished sessions would cause needless conflicts. |

## Security and privacy

| # | Decision | Reason |
|---|---|---|
| D25 | **Passwords are hashed with scrypt** (Node's OpenSSL; N=16384, r=8, p=1, 16-byte salt), compared in constant time, and logins use a dummy hash for unknown emails | A proven memory-hard KDF with no native dependency (NFR-19). Login timing does not reveal which emails exist. |
| D26 | **Sessions are opaque random tokens stored as SHA-256 hashes.** They expire after 30 days idle and 180 days absolute. All are revoked on password reset, and all others on password change. | NFR-22. A revocable session store is simpler and safer than JWTs here. |
| D27 | **Password reset uses an 8-character code sent by email**, valid 30 minutes, 5 attempts, single use. The forgot endpoint gives the same response whether or not the account exists. | Easy to type on a phone with no deep-link setup. Resistant to account enumeration (FR-32). |
| D28 | **User data is encrypted at rest with AES-256-GCM** using `DATA_ENCRYPTION_KEY`. In development a key is generated into `server/data/.dev-encryption-key` (gitignored). In production the key is required. | NFR-18, with no secrets in the repo. |
| D29 | **Every data route is authorised by the bearer token, and every query is scoped by `user_id`** | NFR-21. A test checks that a user cannot read or overwrite another user's record ids. |
| D30 | **Rate limiting on auth routes** (in memory, 50 per 15 min per IP by default) | Basic brute-force protection. |
| D31 | **TLS:** in development the app talks to `http://localhost`. In production, terminate TLS at a proxy or set `TLS_CERT_FILE`/`TLS_KEY_FILE`. HSTS is sent in production. | NFR-17 without making local setup harder. |
| D32 | **The session token is kept in `expo-secure-store` (Keychain/Keystore) on native and in `localStorage` on web** | Best storage available on each platform. |
| D33 | **No analytics or third-party crash reporting.** Server logs carry no request bodies and no personal data. | NFR-26: the safest default. |
| D34 | **The privacy policy is an in-app screen**, and account creation asks for explicit consent for health-related data (GDPR Art. 9) | Acceptance criterion 6 and NFR-24/25. The controller details are placeholders for the product owner and legal counsel. |
| D35 | **Deleting an account needs the password** (unless the account only uses social sign-in). It deletes the user, which cascades to records and sessions, then clears the device. | FR-35 and TR-9, with protection against accidental or hijacked deletion. |

## Local stand-ins

| # | Decision | Reason |
|---|---|---|
| D36 | **Email:** `ConsoleMailer` prints emails to the server log | No email provider is needed locally. The `Mailer` interface is the place to plug in SES, Postmark or similar. |
| D37 | **Apple/Google sign-in:** the server verifies real ID tokens (JWKS, issuer, audience) when `OAUTH_MODE=real`. Locally, `OAUTH_MODE=mock` accepts `mock:<email>` tokens from the app's dev buttons. Mock mode is refused in production. | NFR-20 needs platform accounts, which can't be tested locally without developer accounts. The client-side native flow (expo-apple-authentication / expo-auth-session) is the remaining work. |

## UX

| # | Decision | Reason |
|---|---|---|
| D38 | **Destructive actions ask for confirmation** (browser `confirm` on web, native `Alert` elsewhere) rather than offering undo | NFR-5 allows either. Confirmation is consistent across platforms. |
| D39 | **Logging a set:** values are prefilled, so logging is usually **one tap** on the 56 px check button. Otherwise use the −/+ steppers or type a value. All targets are at least 48 px. | NFR-1 and NFR-2. |
| D40 | **Done sets are marked by a checkmark and a green background together.** Records show a trophy icon plus text, and predictions are dashed lines with an "Estimate only" label. | NFR-6: meaning is never carried by colour alone. |
| D41 | **Strings live in `src/i18n/en.ts`** as a typed object with simple `one|other` plural forms | NFR-7: a new language is a new file with the same type. |
| D42 | **Chart colours come from a validated categorical palette** (slot 1 blue, slot 2 orange; separate light and dark steps), and charts have at most two series | Colour-blind safe and readable in both themes. |
