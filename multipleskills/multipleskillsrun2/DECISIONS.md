# Decisions

Significant choices made while building GymLog, and why. The requirements document is the source of truth; these fill its gaps.

## Stack

| Decision | Reason |
| --- | --- |
| **Expo (React Native, SDK 58) + TypeScript + Expo Router** for the app | One codebase for iOS, Android and the required local web version (react-native-web). Well supported, and file-based routes also give real URLs on web. |
| **Custom Node.js API (no framework) + built-in `node:sqlite`** for the backend | Small surface and zero runtime dependencies (NFR-23). `node:sqlite` needs no native build step, so a fresh clone runs with `npm install && npm start`. TR-4 allows a custom API. |
| **Zustand** for app state | Tiny, simple, works the same on web and native. |
| **AsyncStorage as the on-device database**, one key per collection and workouts split by year | Works identically on web (localStorage), iOS and Android, which matters because offline use must work in the browser too. `expo-sqlite` on web needs WASM plus cross-origin isolation headers, which would complicate the "run on localhost" requirement. Splitting by key keeps single writes small (Android caps one entry at about 2 MB) and keeps the active workout's frequent writes cheap. A typical year of training is well under 1 MB. |
| **Vitest** for app core logic, **`node:test`** for the server | Fast and need no React Native mocking: all core logic lives in pure TypeScript modules (`mobile/src/core`). |
| **Custom SVG charts** (react-native-svg) instead of a chart library | Runs on web and native without Skia or extra native modules, and keeps full control over accessibility (a table view for every chart) and over how estimates look. |
| **expo-symbols** for icons | Bundled Material Symbols font on Android and web (works offline), SF Symbols on iOS. |

## Data and logic

- **Weights are stored in kilograms**, converted only for display and input (FR-33). Switching units never changes stored data.
- **Estimated 1RM uses the Epley formula**, `weight × (1 + reps / 30)`, with 1 rep returning the weight itself. It is simple, widely used and explainable.
- **Only completed sets count** for history, previous results, statistics and records. When finishing a workout, sets not marked done are dropped, after a confirmation that says how many. This keeps the "completed flag" (FR-10) meaningful and stops placeholder pre-filled sets from polluting statistics.
- **"Previous results" come from the most recent finished workout that contains the exercise** (FR-18). New sets are pre-filled from the matching previous set (FR-19). A template's planned set count wins over the previous count; template target reps and weight are used only when there is no history.
- **Completing a set copies its values into the next set if that set is still empty.** With no history, a template with 3 planned sets would otherwise make the user type the same numbers three times (NFR-1).
- **Records (FR-20)** are flagged when a completed set beats the previous heaviest weight or best estimated 1RM, or beats the most reps at the same or higher weight. Nothing counts as a record the first time an exercise is done.
- **One bodyweight entry per date**: logging again on the same day replaces the value.
- **Weeks start on Monday** (ISO 8601, EU team). Bucket sizes: daily for a week, weekly for a month or 6 months, monthly for a year or all time.
- **Prediction (TR-6–TR-8)**: least-squares linear trend through per-session best estimated 1RM and top-set weight from the **last 180 days**, projected 8 weeks ahead in weekly steps and never below zero. It is shown only with **at least 4 sessions spanning at least 21 days** (FR-29, TR-7). Older history is ignored so years-old data does not flatten the current trend. The method sits behind a `Predictor` interface (`core/prediction.ts`), so it can be replaced without UI changes. On screen it is labelled "Estimate", drawn dashed inside a shaded area, and accompanied by a "not training or medical advice" note.
- **Built-in exercise library**: 31 exercises over 10 muscle groups (2–5 each), with stable `builtin:` ids so they never need syncing. Equipment is stored, as in the data table in section 5.3.
- **Templates are snapshots**: deleting a template leaves workouts started from it untouched (TR-10).

## Sync and accounts

- **Offline-first**: the app needs no account or network. All reads and writes go to the local store. A signed-in device syncs in the background every 60 s, 2 s after a local change, when the app returns to the foreground, and when the browser comes back online (NFR-12).
- **Sync protocol**: every record carries the server revision this device last saw. The client pushes changed records and pulls everything newer than its last revision in one request.
- **Conflict rules (NFR-14)**, in `server/src/merge.ts`:
  - no concurrent change: the incoming version wins;
  - edit vs. delete: the edit wins, so no edit is lost;
  - two edits of a **workout or template**: both are kept, and the incoming one is saved as a separate record named "… (conflict copy)";
  - two edits of a small record (custom exercise, bodyweight entry, settings): the newer edit wins (last writer wins).

  This is predictable and never silently drops a logged workout.
- **The active (unfinished) workout is not synced**: it is device-local until finished, then synced like any workout. It is written to storage on every change (FR-13, NFR-13).
- **Signing in links the device's data to the account**: local records are uploaded as new. Signing in again to the same account (for example after the session expired) does not re-upload.
- **Signing out removes the account's data from the device** after a final sync. The data is backed up on the server, and this protects shared devices. If changes could not be synced, the user is warned before anything is removed. Signing out is blocked while a workout is in progress.
- **Expired or revoked sessions keep local data**: the app shows "sign in again", and nothing is lost.

## Security and privacy

- **Passwords**: scrypt (Node's built-in implementation, N=16384, r=8, p=1) with a per-user salt, compared in constant time. scrypt is a proven, memory-hard KDF that needs no third-party dependency (NFR-19).
- **Sessions**: random 256-bit bearer tokens, stored on the server only as SHA-256 hashes. They expire after 30 days without use (configurable) and after 180 days in any case. They are revoked on sign-out, on password reset, on password change (other devices) and on account deletion (NFR-22).
- **Token storage on the device**: Keychain / Keystore through `expo-secure-store` on native; localStorage on web, where no safer place is available to a single-page app.
- **Encryption at rest (NFR-18)**: every synced record is encrypted with AES-256-GCM using a server key from `DATA_ENCRYPTION_KEY`. In development a key is generated into `server/data/` (git-ignored). Email addresses stay in plain text because they are needed for sign-in lookups; production should also use disk-level encryption.
- **Password reset** uses single-use codes valid for 1 hour, stored hashed. The "forgot password" endpoint always answers the same way, so it cannot be used to find out which emails have accounts.
- **Rate limiting** on auth endpoints: 20 requests per IP per minute, in memory.
- **Account deletion** cascades in the database to sessions, reset tokens and all records, and also wipes the device (FR-35, TR-9).
- **GDPR**: an in-app privacy policy (a draft; the controller details must be filled in), explicit consent for health-related data when an account is created, CSV export on the device (FR-34), JSON export of everything on the server (access request), and deletion. The app has no analytics. Server error logs contain an error id and the route, never training data (NFR-26, NFR-35).
- **CSV export** escapes cells that start with `=`, `+`, `-` or `@`, to prevent formula injection in spreadsheets.

## Local stand-ins

- **Email** (password reset) is printed to the server console. The `Mailer` interface in `server/src/app.ts` is the place to plug in a real provider.
- **Apple / Google sign-in** (NFR-20) uses a mock in development: the server accepts the identity token `mock:<email>`, and the app shows the buttons only when the server reports mock mode. It is on by default when `NODE_ENV` is not `production` and is refused in production. Real sign-in needs `expo-auth-session` / `expo-apple-authentication` in the app and ID-token verification against Apple's and Google's JWKS on the server. That is not implemented.

## UI

- **Five tabs**: Train (start a workout, templates), History, Progress, Exercises, Settings.
- **Reordering uses up/down buttons** instead of drag and drop. They work with one hand, with screen readers and with a mouse on web.
- **Confirmations for destructive actions (NFR-5)** use the native Alert on phones and `window.confirm` on web (React Native's `Alert` has no buttons on web).
- **Light and dark palettes are chosen separately**, with WCAG AA text contrast. The chart series colours come from a validated colour-blind-safe palette (blue for estimated 1RM, orange for top set). Every chart has a legend or label and a "Show as table" alternative, so no meaning depends on colour alone (NFR-6).
- **Touch targets are at least 48 px for primary controls** and at least 40 px for secondary icon buttons in dense rows (NFR-2).
- **All UI strings are in `mobile/src/i18n/en.ts`**, accessed through `t()` (NFR-7). The privacy policy is the one exception, because it is a legal text in English only for now.
- **The web build gets a service worker** (`mobile/public/sw.js`) that precaches the whole build, so the exported web app also opens and reloads with no network. The development server (`npm run web`) does not use it.
- **Sample history** (a "Load sample history" button in Settings) is available in development builds, or with `EXPO_PUBLIC_ENABLE_SAMPLE_DATA=true`, so the prediction can be shown without weeks of logging.

## Scope notes

- Should and Could items implemented: FR-5, FR-14, FR-15, FR-16, FR-20, FR-22, FR-34.
- Not built here (infrastructure or process, not code): TLS termination (use a reverse proxy; NFR-17), EU hosting (NFR-27), monitoring and alerting beyond logs (NFR-35), separate deployed environments (TR-12) and store distribution (TR-13). A backup script exists (`npm run backup`, NFR-15).
