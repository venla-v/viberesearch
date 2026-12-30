# Decisions

Significant choices made while building the app, and why.

## Stack
- **Expo (SDK 58) + React Native + TypeScript + Expo Router.** One codebase for iOS, Android and the required local web version (`expo start --web`). Expo is the most widely used, well-supported cross-platform option (TR-2).
- **Backend: plain Node.js (`node:http`) + built-in `node:sqlite`, zero npm dependencies.** The API is small (auth, sync, account deletion). No dependencies means nothing to keep patched (NFR-23) and `npm start` works right after cloning. A BaaS was considered but would need real cloud accounts and secrets to run locally.
- **Tests:** Jest (`jest-expo` preset) for app core logic; `node:test` for the API.

## Data and offline
- **Local storage is one JSON document in AsyncStorage** (localStorage on web), plus a separate small key for the active workout. Every change is written immediately, so nothing is lost if the app is closed or crashes (FR-13, NFR-13). Years of history are around 1 MB, well inside limits. If data grows past that, move to SQLite (`expo-sqlite`); the store is the only file that would change. Marked with a `shortcut:` comment.
- **All weights are stored in kg.** The unit setting only changes display and input (FR-33). This avoids converting history twice.
- **Deletions keep a tombstone** (`deleted: true`) so they can sync to other devices.
- **Built-in exercises are code, not data.** They have stable ids (`b-squat`). Only custom exercises are stored and synced. This makes the library easy to update (NFR-33).
- **Workouts store `templateName` as a copy**, so deleting a template leaves past workouts unchanged (TR-10).
- **Web offline:** a small network-first service worker (`public/sw.js`) caches the app shell, so the web app also reloads offline after the first visit. API calls are never cached.

## Workout logging
- **Previous values beat template targets when pre-filling sets.** FR-19 (Must) says to pre-fill from last time. Template targets (FR-5) are used only for an exercise that has never been logged. The template's planned set count still decides how many sets appear.
- **Only sets marked done count.** History, previous results, statistics and prediction use completed sets only. When finishing, sets not marked done are dropped after a confirmation, so history contains only what was actually lifted.
- **Reordering uses up/down buttons**, not drag and drop. They are accessible with screen readers and one hand, and work the same on web.
- **"Previous" column in each set row appears only on wide screens.** On phones the same data is shown in a "Last time" line above the sets, to keep rows large enough to tap.
- **New sets copy the last set's values**, so repeating a set takes one tap (NFR-1).

## Statistics and prediction
- **Estimated 1RM uses the Epley formula** (`w × (1 + reps/30)`, and `w` when reps = 1). It is common and simple to explain.
- **Prediction = least-squares straight line** through the per-session top set and estimated 1RM shown in the selected range, projected 4 weeks ahead (TR-6). It is shown only with at least 4 sessions spanning at least 14 days (TR-7, FR-29). It is labelled as an estimate, drawn dashed and never below 0. `predict()` in `src/lib/predict.ts` is the only thing the UI depends on, so a better model can replace it later (TR-8).
- **Bucket sizes:** week → days, month and 6 months → weeks, year and all time → months. Ranges are rolling (last 7/30/182/365 days).
- **Charts are drawn with `react-native-svg`** instead of a chart library, to avoid a heavy dependency. They have tap/hover readouts, a "Show as table" view and screen-reader summaries. Estimate series are dashed so identity doesn't depend on colour alone. Series colours were checked with the dataviz palette validator in light and dark mode.

## Accounts and sync
- **Accounts are optional.** Without one, nothing leaves the device (FR-31).
- **Passwords:** scrypt with a random salt (Node's built-in implementation of a proven KDF), compared in constant time (NFR-19). Minimum 8 characters.
- **Sessions:** random 256-bit bearer tokens. Only their SHA-256 hash is stored. They expire after 30 days of inactivity and are all revoked on password reset (NFR-22). Auth endpoints are rate limited per IP.
- **Password reset:** a single-use code, valid for 30 minutes, sent by email. Locally, "email" means it is printed to the server console. The endpoint gives the same answer whether or not the email exists.
- **Sync protocol:** the client pushes changed records and pulls everything after its server cursor (a per-user sequence number, so client clocks don't matter for pulling). **Conflicts: last writer wins per record, based on the client edit time. A tie keeps the server copy.** A losing client gets the winning copy back in the same response, so devices always converge (NFR-14). This is predictable and tested. Trade-off: if the same workout is edited on two devices while both are offline, the older edit to that workout is replaced (other records are unaffected).
- **When you sign in, data already on the device is uploaded to the account.** Signing out keeps the data on the device.
- **Encryption at rest:** record payloads are encrypted with AES-256-GCM using `DATA_KEY` (NFR-18). In development, a random key is generated in `server/data/` if none is set.
- **Account deletion** deletes the user row, which cascades to sessions, reset codes and records, and also wipes the device (FR-35, TR-9).
- **TLS (NFR-17)** is expected from a reverse proxy or the hosting platform in production. Local development uses plain HTTP on localhost.

## Text and accessibility
- All UI strings are in `src/i18n.ts` behind `t(key)`, typed so a missing key fails typecheck (NFR-7). The privacy policy text is the one exception (marked with a `shortcut:` comment).
- Touch targets are at least 44–48 px. Colours meet WCAG AA contrast in light and dark mode. Every icon-only button has an accessibility label. Completed sets use a checkmark icon and a state change, not colour alone.

## Scope
- Built: all Must items, plus FR-5, FR-14, FR-16, FR-20, FR-22 and FR-34 (Should/Could). The rest are listed in README "Known limitations".
