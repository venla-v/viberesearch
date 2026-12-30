# Decisions

Significant choices made while building, and why.

## Stack
- **Expo (React Native, TypeScript) for iOS, Android and web.** One codebase covers both phone platforms (TR-2) and the required localhost web build via `react-native-web`.
- **Backend: Node.js + Express + Node's built-in `node:sqlite`.** A small custom API (TR-4) with no native modules to compile, so a fresh clone runs with `npm install`. SQLite is enough for one server; the data layer is a handful of SQL statements and can move to PostgreSQL to scale out (NFR-34).
- **No navigation library.** A ~40-line tab + stack navigator (`app/src/nav.tsx`) replaced react-navigation. Screens in the stack stay mounted, so a detour into the exercise picker keeps unsaved template edits. Android hardware Back is handled. Trade-off: no native transitions or deep links.
- **Charts are hand-drawn SVG** (`react-native-svg`) rather than a chart library: a line/bar chart is ~80 lines and works the same on web and native.

## Data and offline
- **Local-first store.** All data lives on the device in AsyncStorage (localStorage on web) and is written on every change, including the in-progress workout, which is stored under its own key so a crash, refresh or restart resumes it (FR-13, NFR-13). The app never needs the network or an account (FR-31, NFR-12).
- **Weights are stored in kg**; the kg/lb setting only changes display and input (FR-33).
- **Built-in exercises ship in code** (`app/src/library.ts`, 3–5 per muscle group) and are not synced; only custom exercises are user data. Updating the library is a code change (NFR-33).
- **A finished workout keeps only completed sets** (marked ✓). Sets are pre-filled from last time (FR-19), so without this rule values that were never lifted would end up in history and become next time's "previous results". Finishing warns when some sets with reps are not marked done.
- **Previous results** = the sets from the most recent finished workout containing that exercise, used both to show "Last time" and to pre-fill new sets. When a workout starts from a template, previous results take priority over the template's targets; targets are used for exercises never done before.

## Sync
- **Per-record last-write-wins by `updatedAt`, with tombstones for deletions** (NFR-14). Each workout, template, exercise, bodyweight entry and the settings record is one record. The server keeps a monotonic sequence number so clients pull "everything since my cursor" without relying on clocks between devices; clocks only decide which edit of the same record wins. Trade-off: if the same workout is edited on two devices offline, the later edit wins as a whole. The in-progress workout is per-device and not synced until finished.
- **Signing in merges local data into the account** (pushes everything, then pulls), so a workout logged offline without an account appears in the account after signing up (acceptance criterion 2).
- **Signing out removes the account's data from the device** after a successful final sync, so the next person on a shared device does not see it or merge it into their own account. If the final sync fails, the user is warned before forcing sign-out.
- **Sync runs** 1.5 s after any change, every 60 s, and when the browser comes back online.

## Security and privacy
- **Passwords hashed with scrypt** (Node's crypto, a memory-hard KDF recommended by OWASP) with a random salt per user; compared in constant time (NFR-19).
- **Opaque session tokens**, stored server-side only as SHA-256 hashes. Sessions expire after 30 days without use and are revoked on sign-out and on password reset (NFR-22).
- **Record payloads encrypted at rest** with AES-256-GCM using `DATA_KEY` (NFR-18). In development a key is generated into `server/data/dev-data-key` so a fresh clone starts; production must set `DATA_KEY`.
- **Password reset** uses a single-use 8-character code valid for 1 hour. The "forgot" endpoint answers the same way whether or not the account exists, so emails can't be enumerated. Emails go to the server console as a local stand-in.
- **Login throttling**: 10 failed attempts per email lock that email for 15 minutes (in memory).
- **Every data route requires a session, and every query is scoped to the session's user** (NFR-21).
- **No analytics or crash reporting is included**, so no consent flow is needed (NFR-26).
- **Account deletion** removes the user row and cascades to sessions, reset codes and all records, then wipes the device (FR-35, TR-9). Users without an account get "Delete all data on this device".

## Statistics and prediction
- **Time buckets use the device's local time** (weeks start Monday), so a late-night workout counts on the user's own day.
- **Estimated 1RM uses the Epley formula** `w × (1 + reps/30)`, with 1 rep = the weight itself.
- **Only completed sets with reps count** toward statistics.
- **Prediction** (TR-6..8): a least-squares straight line fitted separately to top-set weight and best estimated 1RM per session, over the last 6 months, projected 8 weeks ahead and never below zero. It is shown only with **at least 4 sessions spanning at least 21 days** (FR-29, TR-7) and is labelled "estimate" in the heading, the legend (dashed lines) and the text, plus a "not training or medical advice" note. The model sits behind one function, `predict(series) → { points, perWeek } | null`, so it can be replaced without touching the UI.
- **Bodyweight**: one entry per day; logging the same date again replaces the earlier value.

## Scope
- **Should items built:** FR-5 (planned sets and target reps/weight), FR-14 (save an empty workout as a template), FR-22 (exercise history), FR-34 (CSV export, plus a full JSON export for GDPR access).
- **Could items:** FR-16 partly (a note per workout, but not per exercise). FR-15 (rest timer) and FR-20 (personal-best highlight) were not built.
- **Strings are written inline in English.** Dates and numbers use the device locale. Pulling strings into a translation catalogue (NFR-7) was left for later; see README "Known limitations".
