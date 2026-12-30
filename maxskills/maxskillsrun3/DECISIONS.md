# Decisions

Significant choices made while building the first release, and why. The requirements document is the source of truth. These are the calls it left open.

## Platform and stack

| Decision | Reason |
|---|---|
| **Expo (React Native) SDK 58 + Expo Router, TypeScript** for the app | One codebase for iOS, Android and the required local web version (react-native-web). Well supported, and no native toolchain needed for web or Expo Go (TR-2). |
| **JavaScript tabs + stack** (`expo-router` `Tabs`/`Stack`), not native tabs | They behave the same on web, iOS and Android, and need one layout file instead of per-platform variants. |
| **Custom Node.js API on Node's built-ins** (`node:http`, `node:sqlite`, `node:crypto`), zero npm dependencies | TR-4 allows a custom API. Nothing to install, a small attack surface, and every security property can be unit-tested. Node ≥ 24 runs the TypeScript sources directly. |
| **SQLite** server database | Simple and file-based for local development. The schema is plain SQL, so moving to Postgres for production scale (NFR-34) changes only `server/src/app.ts`. |
| **zustand + AsyncStorage** as the on-device database (TR-3) | AsyncStorage is localStorage on web and native storage on phones, so the same code works everywhere. Every change is written immediately, so an unfinished workout survives closing the app or a reload (FR-13, NFR-13). A full SQLite on-device DB was not needed at this data size (thousands of sessions fit comfortably). Revisit if history grows to tens of MB. |
| **Hand-written SVG charts** (`react-native-svg`) | One small component covers line and bar charts on every platform with the accessibility features we need (tap-to-read values, table view). That beats pulling in a large charting library. |
| **Vitest** for app logic, **`node --test`** for the server | Both run TypeScript directly with no extra config. |

## Data and logic

- **Weights are always stored in kg**. Units (kg/lb) are a display setting only (FR-33). Lb values are converted on input.
- **Finishing a workout keeps only sets marked completed** (FR-10). The user is told how many unticked sets will be dropped before confirming. This keeps history and statistics to what was actually lifted.
- **Sessions store their own copy of exercises and sets.** Templates are only a starting point, so deleting or editing a template never changes history (TR-10).
- **Previous results** (FR-18/19): when an exercise is added, the app finds the most recent finished workout that contains it and pre-fills the same reps/weights. With a template, the planned set count wins, and the values come from last time, falling back to the template's targets.
- **Estimated 1RM: Epley formula** `w × (1 + reps/30)`, with 1 rep = the weight itself. It is the most widely used formula and easy to explain.
- **Prediction (TR-6/7/8)**: a least-squares trend line, fitted separately to per-session best estimated 1RM and top-set weight, projected 8 weeks ahead. It is shown only with **at least 4 sessions spanning at least 21 days**. Otherwise the app says how much more data it needs. The screen depends only on a `Predictor` function type (`app/src/core/strength.ts`), so a better model can replace `linearTrend` without UI changes. The projection is clamped at 0 and always labelled "estimate" with a not-advice note (FR-29).
- **Workout counts** (FR-23) are per calendar week (Monday start), month or year, including empty periods.
- **Built-in exercise IDs are stable slugs** (`b-squat`), so the library can be updated (NFR-33) without breaking history. Built-ins are never synced. Only custom exercises are.
- **Bodyweight**: one entry per date. Logging again on the same date replaces it.

## Sync (TR-3, NFR-12, NFR-14)

- Each record (exercise, template, session, bodyweight entry, settings) has an `id` and an `updatedAt` timestamp. Deletions are tombstones (`deleted: true`), so they sync too.
- The client pushes everything changed since its last successful push and pulls everything the server has after its cursor (a server-side sequence number, so pulling doesn't depend on device clocks).
- **Conflict rule: last write wins per record**, by `updatedAt`. It is predictable and easy to explain. Known limit: if the same workout is edited on two devices while both are offline, the later edit replaces the earlier one. Separate records never conflict. A per-field merge or conflict copies would be the next step if real users hit this.
- Sync runs automatically: 3 s after any change, every 60 s, when the browser comes back online, and on sign-in (which uploads everything logged on the device before the account existed).
- The workout in progress stays on the device and only syncs once finished.

## Accounts and security

- **Accounts are optional** (FR-31). Everything works signed out.
- Passwords are hashed with **scrypt** (random salt, Node's crypto) and never stored in plain text (NFR-19).
- Sessions are **random bearer tokens**, stored server-side only as SHA-256 hashes. They **expire after 30 days of inactivity** (configurable), and **every session is revoked on password reset** (NFR-22).
- **Password reset** (FR-32) uses a 6-digit code valid for 30 minutes and usable once. Locally the "email" is printed to the server console (stand-in for an email provider). The forgot-password endpoint answers the same way for unknown emails so accounts can't be probed.
- Sign-in and reset are throttled to 10 failures per email per 15 minutes.
- **Training data is encrypted at rest** with AES-256-GCM using `DATA_KEY` (NFR-18). Without `DATA_KEY` a random development key is generated in `server/data/dev.key` (git-ignored). Production must supply the key from a secret store.
- **Sign in with Apple/Google** (NFR-20) is a **local mock**: the button signs in with the typed email, without any provider. It is enabled by default only when `NODE_ENV` is not `production`. Real provider tokens must be verified server-side before release.
- TLS (NFR-17) is a deployment concern: run the API behind an HTTPS reverse proxy or a platform that terminates TLS. Local development uses plain http on localhost.
- CORS allows `*` by default. That is safe because auth uses an `Authorization` header, not cookies. It can be restricted with `CORS_ORIGIN`.
- CSV export neutralises cells starting with `= + - @` to prevent spreadsheet formula injection.

## Privacy (GDPR)

- A draft privacy policy is in the app (Settings → Privacy policy). Creating an account requires explicit consent, because training and bodyweight data can be health data.
- Access/export: CSV export of workouts and bodyweight works offline. Signed-in users can also download everything the server holds as JSON.
- Deletion: "Delete account" removes the user and all their records from the server (database cascade) and clears the device. "Delete data on this device" is available without an account.
- No analytics or third-party SDKs are included (NFR-26).

## UX

- Platform-neutral design: system fonts, neutral surfaces, one strong action colour, automatic light/dark mode (NFR-4). The design skill suggested a web font. System fonts were chosen instead to follow platform conventions and stay offline-safe.
- Touch targets are at least 44–48 px. Completed sets show a ✓ mark plus a filled background, so colour is not the only signal (NFR-6). Controls carry screen-reader labels, and charts have a "Show table" view and tap-to-read values.
- Destructive actions (delete template/workout, discard workout, delete account/data) always ask for confirmation (NFR-5).
- Tab icons are text glyphs rather than an icon font, so they render offline on every platform without extra assets.
- Strings go through `t()` (gettext style: the English text is the key) in `app/src/i18n.ts`. Adding a language means adding a dictionary (NFR-7).
- Number fields accept a comma or a dot as the decimal separator.

## Web offline

- The dev server (`npm run web`) works offline once loaded: all data is local. Reloading while offline needs the production build, which registers a service worker (`app/public/sw.js`). That worker precaches every built file listed in `precache.json` (generated by `npm run build:web`).

## Scope

- Done beyond Must: FR-5 planned sets/targets, FR-14 save workout as template, FR-16 notes, FR-20 new-best highlight, FR-22 exercise history, FR-34 CSV export.
- Not done: FR-15 rest timer (Could).
