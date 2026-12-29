# Decisions

Significant choices made while building the app, and why. The requirements document is the source of truth; these notes cover what it leaves open.

## Architecture and stack

| Decision | Reason |
| --- | --- |
| **Expo SDK 58 (React Native + TypeScript) with Expo Router** for the app | One codebase for iOS, Android and the required local **web** version (react-native-web). Well supported, no native setup needed for development (TR-2). |
| **Node.js 24+ + Express 5 + SQLite (`node:sqlite`)** for the backend | Simple custom API (TR-4) with no native build step and no external database to install. Node runs the TypeScript server directly (type stripping), so there is no build step either. SQLite can be swapped for PostgreSQL behind the same API if scale requires it (NFR-34). |
| Two independent packages (`app/`, `server/`) with a thin root `package.json` | Keeps the mobile toolchain and the server separate; root scripts (`npm run setup`, `npm run dev`, `npm test`) make the common tasks single commands. |
| Pure, framework-free **core logic** in `app/src/core/` (workout, history, stats, 1RM, prediction, sync merge, CSV) | Easy to unit-test (NFR-32) and to change without touching screens (NFR-33, TR-8). |
| **Vitest** for app core tests, **`node:test`** for server tests | Vitest runs the plain TypeScript core without a React Native test environment; the server uses Node's built-in runner and needs no extra dependencies. |
| Custom SVG charts (react-native-svg) instead of a chart library | Works the same on iOS, Android and web, is small, and lets us add accessibility summaries and non-colour cues (dashes, marker shapes) for NFR-6. |
| Zustand + AsyncStorage persistence for the local database | AsyncStorage maps to localStorage on the web, so the same code runs everywhere offline (TR-3). The data size involved (years of workouts ≈ 1–2 MB) is well within limits. |
| The **active workout is a separate store**, written on every change | Logging a set writes only a few KB, which keeps it fast (NFR-9). Data survives closing the app, reloads and crashes (FR-13, NFR-13). |
| A **service worker** (`app/public/sw.js`) for the web version, network first with a cache fallback | Without it the web app could not even load without a network. With it, the web version reloads and works fully offline after the first visit (NFR-12, CLAUDE.md hard requirement 1). |

## Data and sync

| Decision | Reason |
| --- | --- |
| Weights are always **stored in kg** and converted for display and input | One canonical unit avoids drift and mixed data when the unit setting changes (FR-33). |
| A workout session stores its own copy of the exercises and sets; templates are only a starting point | Deleting or editing a template never changes past workouts (TR-10). |
| Sync uses **whole records** (exercise, template, session, bodyweight entry, settings), with `updatedAt` timestamps, tombstones for deletions and a server sequence cursor for pulls | Simple, predictable and works offline. A device pushes dirty records and pulls everything since its cursor in one request. |
| Conflict rule: **newest `updatedAt` wins, ties keep the server copy**. If the server copy changed since the device last saw it, the losing version is **archived** in `record_conflicts` and included in the account export | Predictable result, and no data is ever silently thrown away (NFR-14). The device sends `baseUpdatedAt` so the server can tell real concurrent edits from normal updates. Timestamps more than 5 minutes in the future are clamped, so a wrong device clock cannot win forever. |
| Local timestamps are monotonic (`stamp()`) | Two quick edits always count as newer than each other. |
| Tombstones of deleted sessions, templates and bodyweight entries **keep no content**. Tombstones of custom exercises keep the name | Deleted personal data is really removed. Old workouts can still show the name of a deleted custom exercise. |
| **Signing in uploads the data already on the device** to the account | A user who started without an account keeps their history (FR-31). |
| **Signing out removes the account's data from the device** after a final sync, with a warning if changes are not yet synced | Prevents the next person who signs in on a shared device from inheriting, or merging, someone else's training data. The data stays in the account. |
| Only **completed sets** count in history, previous results, PRs and statistics. Finishing with incomplete sets asks whether to complete them all, finish anyway, or cancel | The completed flag (FR-10) needs a meaning. This keeps planned-but-skipped sets out of the statistics. Empty sets and exercises are dropped when finishing. |
| "Previous results" come from the **most recent finished workout that contains completed sets of that exercise**. New sets are pre-filled from those sets by position. A template's planned set count decides how many sets there are, and its target reps/weight are used only when there is no history | FR-18 and FR-19, and FR-5 when a template plans the sets. |
| Bodyweight: one entry per day. Logging the same date again replaces it | Avoids duplicate points on the graph. |

## Statistics and prediction

| Decision | Reason |
| --- | --- |
| Time ranges are rolling windows ending today (week = 7 days, month, 6 months, year, all time). Bar charts use days for a week, weeks for a month or 6 months, and months for a year (years when "all time" spans more than 3 years) | FR-23 and FR-30, with readable bar counts. |
| Estimated 1RM uses the **Epley formula** `w × (1 + reps/30)`. 1 rep = the weight itself. Sets above 15 reps are excluded | Widely used and explainable. Estimates from high-rep sets are unreliable. |
| Prediction: **ordinary least-squares trend line** over the last 120 days of per-session values (top-set weight and best e1RM), projected 8 weeks ahead and never below 0 | TR-6 asks for a simple, explainable method. The recent window stops old training phases from dominating. |
| The prediction is shown only with **≥ 4 sessions spanning ≥ 21 days** | TR-7 says "several sessions over a few weeks". Below that, the app explains how much more data is needed (FR-29). |
| The prediction is labelled **ESTIMATE**, drawn as dashed lines and shown with a disclaimer | FR-29 and assumption 2.4 (the prediction is not training or medical advice). |
| `Predictor` interface + `setPredictor()` | The model can be replaced without changing the UI (TR-8). |

## Accounts and security

| Decision | Reason |
| --- | --- |
| Own email/password auth using **scrypt** (Node's OpenSSL, memory-hard KDF), opaque random session tokens stored only as SHA-256 hashes | A proven password hashing method without third-party services (NFR-19). Opaque tokens can be revoked instantly. |
| Sessions expire after **30 days without use** (configurable) and after 180 days at most. Password reset revokes all sessions; password change revokes all other sessions; logout revokes the current one | NFR-22. |
| Password reset uses a single-use token with a 1-hour expiry, sent as a link to `/reset-password?token=…`. The answer is the same whether or not the email exists | FR-32, and it prevents account enumeration. |
| **Emails are printed to the server console** (`ConsoleMailer`) | Local stand-in. No SMTP credentials are needed to run the app. |
| **Apple/Google sign-in is a development stand-in** (`POST /auth/oauth/mock`, enabled by `AUTH_MOCK_PROVIDERS`, always off in production) | Real provider sign-in needs developer accounts, client IDs and native config that cannot be set up locally. The UI and account model (`provider` column) are ready for it (NFR-20). |
| User data is **encrypted at rest** with AES-256-GCM using `DATA_ENCRYPTION_KEY`. In development, a key is generated into the gitignored `server/data/` folder | NFR-18 without committing secrets. Production refuses to start without a key. |
| TLS is handled by a reverse proxy in production (`TRUST_PROXY=true`, HSTS header in production) | Standard deployment. Local development uses plain HTTP on localhost (NFR-17). |
| Every data endpoint goes through `requireAuth`, and every query is scoped by `user_id` | NFR-21. Covered by an isolation test. |
| Simple in-memory rate limiting on auth endpoints, JSON body size limits, input validation, security headers, CORS allow-list | Basic OWASP hygiene (NFR-23). |
| Structured JSON request logs with request IDs and no personal or training data. The app logs sync errors to the console | NFR-35 and NFR-26. No third-party analytics or crash reporting is included, so no consent banner is needed. |
| Backups use `VACUUM INTO` snapshots (`npm run backup`), restored with `npm run restore` | NFR-15, using SQLite's own consistent online backup. |

## UX

| Decision | Reason |
| --- | --- |
| Five tabs: Workout, Templates, History, Statistics, Settings. The active workout is a full screen with a Finish button in the header | Mirrors the core loop: plan → log → see last time → follow progress. |
| Logging a set: values are pre-filled, so it is **one tap** on the large ✓ (48 px targets). Weight/reps inputs use the decimal keypad and accept "82,5" | NFR-1, NFR-2. |
| A custom cross-platform dialog (`DialogHost`) instead of `Alert` | `Alert` has no buttons in the browser. Every destructive action (discard workout, delete workout/template/account/data, remove an exercise with logged sets) asks for confirmation (NFR-5). |
| Rest timer (FR-15), notes (FR-16), PR highlight (FR-20), save as template (FR-14), exercise history (FR-22) and CSV/JSON export (FR-34) were added after the Must requirements worked and were tested | CLAUDE.md priority order. |
| Strings live in `app/src/i18n/en.ts` behind `t()`. Built-in exercise names are English data | NFR-7: adding a language means adding one file. Translating exercise names would be a later step. |
| Light/dark/system theme. Colour pairs chosen for ≥ 4.5:1 contrast. Charts differ by line style and marker as well as colour, and have screen-reader summaries | NFR-4, NFR-6. |
| The privacy policy is an in-app draft with placeholder contact details | NFR-24. The legal text must be reviewed by the data controller before release. |
