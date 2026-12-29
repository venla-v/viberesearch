# Decisions

Significant choices made while building LiftLog, and why. Requirement IDs refer to `workoutapp_requirementsdocument.md`.

## Platform and stack

| # | Decision | Reason |
| --- | --- | --- |
| D1 | **Expo (React Native) SDK 58 + TypeScript** for the app, with **Expo Router** | One codebase for iOS, Android and the required local web version (TR-2, hard requirement 1). Expo is the standard, well-supported way to run React Native, and it has a first-class web target. |
| D2 | **Node.js (≥ 24) + Express 5 + built-in `node:sqlite`** for the backend, written in TypeScript and run through Node's built-in type stripping | A custom API (TR-4) with no native modules and no build step: `npm install && npm start` works on any machine with Node. SQLite is enough for a first release and easy to back up. Moving to Postgres later only touches `server/src/db.ts` and the queries in `app.ts`. |
| D3 | **Pure core logic in `app/src/core/`** (no React or React Native imports) | Logging, history, statistics, 1RM, prediction, CSV and sync rules can be unit-tested in plain Jest (NFR-32) and reused anywhere. |
| D4 | **zustand store + AsyncStorage, one storage key per slice** | Simple and well supported. AsyncStorage maps to localStorage on web and to native storage on phones. A separate key for the active workout means logging a set rewrites a few hundred bytes, not the whole history (NFR-11), and it is written as soon as it changes (FR-13, NFR-13). I chose this over SQLite on the device because expo-sqlite on web needs WASM and special headers, which makes the localhost web version fragile. |
| D5 | **Custom SVG charts** (react-native-svg) instead of a charting library | Works the same on iOS, Android and web, keeps the bundle small, and gives full control over accessibility: series differ by marker shape and dash pattern as well as colour, and each chart has a screen-reader summary (NFR-6). |
| D6 | **Expo Router async routes turned off on web** (`asyncRoutes.web: false`) | The whole app loads in one bundle, so after the first load every screen works with the network off, including on the dev server. |
| D7 | **Service worker for the production web build only** (`app/public/sw.js`) | Lets the exported web app be reopened offline. It is off in development so it never serves stale dev bundles. |

## Data model and behaviour

| # | Decision | Reason |
| --- | --- | --- |
| D8 | All weights are **stored in kg**; conversion happens only on display and input | Switching units (FR-33) never changes stored data or history. Input accepts comma decimals ("62,5"). |
| D9 | **Built-in exercises live in code** with stable `bi-…` IDs; only custom exercises are stored and synced | The library can be updated by changing one file without migrating data (NFR-33). 35 exercises, 2–5 per muscle group across 10 groups (FR-1). |
| D10 | A set counts as "performed" if it is **completed**; if no set of an exercise is completed, sets that **have values** count | Users who forget to tick sets still get correct history, previous results and statistics. |
| D11 | **Previous results** (FR-18/19): the most recent finished workout before this one that contains the exercise; sets are pre-filled one-to-one, and the last set is repeated if more sets are planned. Template targets (FR-5) are used only when there is no history. | This matches "only adjust what changed". When an exercise appears twice in one workout, its sets are combined. |
| D12 | On finish, **empty sets** (no reps and no weight) are removed; unchecked sets with values are kept, and the finish dialog warns about them | Avoids clutter without losing anything the user typed. |
| D13 | **Estimated 1RM = Epley** (`w × (1 + reps/30)`); 1 rep = the weight; sets with more than 15 reps are ignored | Epley is the most common, explainable formula; the estimate is unreliable at high reps. |
| D14 | **Top-set weight** = heaviest weight lifted for at least 1 rep in a session | Simple and matches common usage. |
| D15 | **Prediction** (FR-28/29, TR-6–8): ordinary least-squares trend line over the last 180 days of sessions, projected 8 weeks ahead, with a band of ±residual standard deviation that widens with distance. Shown only with **≥ 4 sessions spanning ≥ 21 days**; otherwise the screen says how much data is still needed. Predictions are clamped at ≥ 0. | Simple and explainable. The UI depends only on the `PredictionModel` interface (`activePredictionModel`), so the method can be swapped later (TR-8). Each chart is labelled "Estimate" and carries a "not training or medical advice" notice. |
| D16 | **Time ranges** (FR-30): Week = last 7 days, Month / 6 months / Year = calendar offsets, All time. Bars group by Monday-based week, calendar month or year; empty periods are shown. | Predictable and matches user expectations. |
| D17 | **Destructive actions** (NFR-5): deleting a workout, template, set or bodyweight entry, or discarding a workout, shows an **Undo** toast. Deleting a workout or template and discarding a workout also ask for confirmation first. Deleting the account or local data asks for confirmation (no undo). | Confirmation plus undo where it is cheap. Deleting a set during a workout only has undo, to keep logging fast (NFR-1). |
| D18 | Deleting a template never touches workouts based on it (TR-10); workouts keep their own copy of name and exercises | Required by TR-10, and history stays stable. |

## Accounts, sync and security

| # | Decision | Reason |
| --- | --- | --- |
| D19 | **The account is optional** (FR-31). Signing in merges the data logged on the device into the account. **Signing out** makes a final sync, revokes the session and **removes account data from the device** (with a warning if unsynced changes would be lost). | A shared device should not keep one user's data after sign-out, and a second account signing in on the same device must not inherit the first user's data. |
| D20 | **Sync protocol**: each record carries `updatedAt` and `syncedAt` (base version). The client pushes dirty records with their base version; the server stores a per-user change sequence and returns everything after the client's cursor, plus the canonical copy of every pushed record. Deletions are tombstones. The unfinished workout stays on the device until it is finished. | Simple, incremental and offline-friendly (NFR-12, TR-3). Tombstones confirmed by the server are pruned on the device. |
| D21 | **Conflict rules** (NFR-14), in `server/src/merge.ts`: a version based on the current server version wins; otherwise the later `updatedAt` wins, with a deterministic tie-break. For **workouts**, the losing version is kept as a separate "(conflict copy)" workout, marked in the UI. For templates, exercises, bodyweight and settings, last write wins. Edits made while a sync is in flight are never overwritten. | Predictable, and logged training is never silently lost. Copies are created only for real content differences. |
| D22 | **Passwords**: scrypt (N=16384, r=8, p=1, 16-byte salt) from Node's OpenSSL-backed `crypto`, timing-safe compare, and a dummy hash for unknown emails | A proven, memory-hard KDF with no extra dependencies (NFR-19). |
| D23 | **Sessions**: random 256-bit bearer tokens, stored only as SHA-256 hashes; they expire after 30 days of inactivity or 180 days in total; logout revokes one session, a password reset revokes all of them, and a password change revokes every other session | NFR-21, NFR-22. Opaque tokens can be revoked, unlike stateless JWTs. |
| D24 | **Encryption at rest**: every record payload is encrypted with AES-256-GCM, using the user, kind and record ID as associated data, with a key from `DATA_ENCRYPTION_KEY`. In development a key is generated into the git-ignored `server/data/`. Production refuses to start without a key. | NFR-18 without committing secrets (hard requirement 4). The AAD stops ciphertexts being swapped between users. |
| D25 | **Password reset**: single-use token, valid 60 minutes, stored hashed; the same response whether or not the email exists. Emails go to the **server console** (stand-in). | FR-32 without account enumeration. A real mailer plugs in through the `Mailer` interface. |
| D26 | **Apple/Google sign-in** (NFR-20) is a **development stand-in**: `/auth/oauth/:provider` accepts an email and treats it as verified when `AUTH_MOCK_OAUTH=true` (the default outside production; production refuses to start with it on). | Real provider sign-in needs developer accounts, client IDs and native config that cannot exist in a local build. The endpoint, identity table and UI are in place, so only the token verification needs replacing. |
| D27 | **TLS** (NFR-17): the server serves HTTPS itself when `TLS_CERT_FILE` and `TLS_KEY_FILE` are set, and sends HSTS; otherwise it expects a TLS-terminating proxy. Local development uses plain HTTP on localhost. | Standard deployment options. |
| D28 | Simple in-memory **rate limiting** on auth endpoints, security headers, a 10 MB body limit, input validation, and request logs that never include bodies, query strings or tokens | Basic OWASP hygiene (NFR-23, NFR-26, NFR-35). |
| D29 | **Backups** (NFR-15): `npm run backup` writes an online `VACUUM INTO` snapshot; `npm run restore -- <file>` checks its integrity and restores it, keeping the old database file | Easy to run from cron. Backups stay encrypted, so the key must be kept with them. |

## Scope and priority

| # | Decision | Reason |
| --- | --- | --- |
| D30 | All **Must** items were implemented and tested first. Then these **Should** items were added: FR-5 (planned sets and targets), FR-14 (save a workout as a template, from the active workout or from history), FR-22 (exercise history), FR-34 (CSV export of workouts and bodyweight, plus a JSON export of everything). And these **Could** items: FR-15 (rest timer, configurable or off), FR-16 (notes on workouts and exercises), FR-20 (personal-best badge for heaviest weight, estimated 1RM or most reps at a weight). | CLAUDE.md working mode. |
| D31 | **Languages** (NFR-7): all UI text is in `app/src/i18n/en.ts`; the `Strings` type makes a new language fail to compile until it is complete | Lets more languages be added without hunting for hard-coded text. The privacy policy text is the one deliberate exception, because it is legal text maintained separately. |
| D32 | The **privacy policy** is an in-app draft with `[placeholders]` for the controller's details | It needs real company details and a legal review before publishing (acceptance criterion 6). |
| D33 | A **development-only "Add sample data"** button (Settings) creates 12 weeks of progressive workouts and bodyweight entries | Makes statistics and the prediction demonstrable without weeks of manual logging. It is hidden in production builds (`__DEV__`). |
| D34 | The desktop web layout uses a **left sidebar** at widths ≥ 900 px and content capped at 760 px; the app orientation is "default" | NFR-30: adapts to screen sizes and orientations, with portrait primary on phones. |
