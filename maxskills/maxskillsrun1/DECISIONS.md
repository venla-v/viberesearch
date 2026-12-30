# Decisions

Significant choices made while building, and why. Requirements IDs refer to `workoutapp_requirementsdocument.md`.

## Process
- **No design-approval round.** CLAUDE.md says to work autonomously without asking questions, which overrides the brainstorming skill's "get approval first" gate. Ambiguities were resolved here instead.
- **Test-first for core logic.** Logic tests (`app/src/logic/__tests__`) and API tests (`server/test`) were written and seen failing before the implementation. UI was verified by driving the web build with playwright-cli rather than with component tests.

## Stack
- **Expo (React Native, SDK 58) + TypeScript** for iOS, Android and web from one codebase (TR-2, hard requirement 1). The web target uses react-native-web.
- **React Navigation** (native stack + bottom tabs) instead of Expo Router: fewer moving parts for a small set of screens.
- **No state library.** A ~70-line store (`app/src/store.ts`) on `useSyncExternalStore`.
- **Charts are a small custom SVG component** (`app/src/Chart.tsx`, react-native-svg) rather than a chart library, to keep bundle size down and work the same on web and native. Colours come from the validated default palette of the dataviz skill (slots 1–2). Every chart has a screen-reader summary and a "Show as table" view (NFR-6).
- **Backend: Node + Express 5 + built-in `node:sqlite`.** There's no native build step and no external database to install, so it runs from a fresh clone with `npm install && npm start`. Node 22.13+ is required for `node:sqlite`.

## Data and offline
- **Local-first.** All data lives on the device in AsyncStorage (localStorage on web) and is written on every change, including each keystroke in the active workout (FR-13, NFR-13). The app never needs the network; the account is optional (FR-31, NFR-12).
- **One JSON document** holds all local data. It's simple and fast enough for years of logs (≈1 MB for 500 workouts). If it ever grows past a few MB, move to SQLite (marked `shortcut:` in `store.ts`).
- **Weights are stored in kg** and converted only for display and input, so switching units never changes data (FR-33).
- **Sets live inside their session record**, so a workout syncs as a single unit.
- **Built-in exercises live in code** (`app/src/exercises.ts`) with stable ids (`builtin:squat`) and aren't synced. Custom exercises are synced records.
- **Deletes are tombstones** (`deleted: true`) so deletions reach other devices.
- **"Previous results" (FR-18/19)** come from the most recent workout *started before* the one being logged or edited, preferring completed sets. A new workout from a template uses last time's numbers first, then the template's targets, padded to the planned set count (FR-5).
- **A personal best (FR-20)** is a completed set where no earlier completed set had both at least the same weight and at least the same reps. The first time an exercise is done doesn't count.

## Sync (NFR-12, NFR-14, NFR-31)
- **Per-record last-write-wins on `updatedAt`**, applied the same way on the server and the client, so devices converge predictably. The server keeps its copy on ties, so re-sending is idempotent.
- The client pushes records changed since its last push and pulls everything newer than its server cursor (a server sequence number).
- Sync runs on start, 3 s after a local change, every 60 s, when the browser comes back online, and on "Sync now".
- **Known trade-off:** if one workout is edited on two devices while both are offline, the later edit replaces the whole workout. It's predictable, but not a field-level merge. Device clocks are trusted.
- **On first sign-in, local data is uploaded** into the account, so a user who started without an account keeps their history.
- **Sign-out syncs first, then removes the data from the device.** If the sync fails (offline), sign-out is refused, so unsynced data is never wiped. This protects shared devices.

## Auth and security
- **Email + password, hashed with scrypt** (Node's built-in implementation of a proven KDF: per-user salt, 64-byte key, timing-safe compare) (NFR-19).
- **Opaque random session tokens**, stored hashed on the server. They expire after 30 days without use and are all revoked on password reset (NFR-22). A 401 signs the app out locally.
- **Password reset** sends a 6-digit, single-use code valid for 30 minutes (FR-32). The response is identical for unknown emails, to prevent account enumeration.
- **Login throttling:** 10 failures lock that email for 15 minutes. It's in memory per process (marked `shortcut:`).
- **Every `/sync` and `/account` request is authorised** and scoped to the token's user (NFR-21). Input is validated: record kinds are whitelisted, and ids and types are checked.
- **Account deletion** removes the user, sessions and all records via cascading foreign keys, then wipes the device (FR-35, TR-9).

## Product calls
- **Exercise library:** 2–5 common exercises for each of 8 muscle groups, names only (FR-1).
- **1RM formula:** Epley (`w × (1 + reps/30)`; 1 rep = the weight). It's isolated in `oneRm.ts` (NFR-33).
- **Prediction (TR-6/7/8):** a least-squares line through per-session top-set weight and best e1RM, fitted on the last 120 days and projected 4 weeks ahead. It's shown only with at least 4 sessions spanning at least 14 days, and always labelled as an estimate with a "not training or medical advice" note. The function returns `{perWeek, projected}`, so the model can be swapped without UI changes.
- **Stats buckets:** day bars for the week range, week bars for month and 6 months, month bars for year and all time.
- **Volume counts only completed sets** (FR-25). Duration comes from start/end timestamps (FR-11).
- **The rest timer (FR-15, Could) is in memory only.** It isn't workout data.
- **Workout and exercise notes (FR-16, Could)** were cheap, so they're included.
- **Confirmation dialogs** for destructive actions use `window.confirm` on web, because React Native's `Alert` has no buttons there (NFR-5).
- **i18n:** every UI string is in `app/src/i18n.ts`. Adding a language means adding an object with the same shape (NFR-7).

## Not done / stand-ins
- **Apple/Google sign-in (NFR-20)** isn't implemented: it needs developer accounts, bundle ids and OAuth credentials that can't be created locally. Email/password covers FR-31/32.
- **Emails** are printed to the server console instead of being sent.
- **TLS, encryption at rest, backups, monitoring and EU hosting** (NFR-15–18, 27, 35) are deployment concerns: run the API behind an HTTPS proxy on an encrypted volume in an EU region, with scheduled SQLite backups. They're not simulated locally.
