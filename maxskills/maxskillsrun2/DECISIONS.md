# Decisions

Significant choices made while building, and why. Requirement IDs refer to `workoutapp_requirementsdocument.md`.

## Stack

| Decision | Reason |
| --- | --- |
| **Expo (React Native + react-native-web), TypeScript** for the app | One codebase for iOS, Android and the required localhost web build (TR-2). Expo is the most widely supported way to do that. |
| **Node + Express 5 + built-in `node:sqlite`** for the backend | A small custom API is simpler to run locally than a hosted backend service (TR-4), and Node's built-in SQLite needs no native build step. Express is the only server dependency. |
| **AsyncStorage holding one JSON document** as the on-device database (TR-3) | It works the same on iOS, Android and web (localStorage) and needs no native modules. Several years of training is a few MB of JSON. *Upgrade path:* move to expo-sqlite if data grows much larger. |
| **A small state-based navigator** instead of expo-router or React Navigation | Five tabs plus a few pushed screens don't need a routing library. Trade-off: no deep links or browser back button on web. The Android hardware back button is handled. |
| **Hand-made SVG charts** (react-native-svg) | Two chart types (line and bar) take about 150 lines and work on all three platforms. Chart libraries for RN + web add weight and often break on one of the platforms. |
| **Jest (jest-expo)** for app logic, **`node --test`** for the API | Standard for each side; the server tests need no extra dependency. |

## Data and sync

- **All weights are stored in kg.** Conversion to lb happens only when showing or reading a value (FR-33). Switching units never changes stored data.
- **Only completed sets count** for previous results, pre-fill, statistics and progress. Sets that were planned but not ticked stay in the workout record and show as "not done".
- **The active workout is saved after every change** (FR-13, NFR-13) under `active`. It is never synced, because it is on one device until finished.
- **Sync is last-write-wins per record**, using the client's `updatedAt` (NFR-14). Records are a template, a finished workout (with its sets), a bodyweight entry or a custom exercise. When the server gets an older version of a record, it keeps that version in a `conflicts` table instead of dropping it, so nothing is lost without a trace. Deletes are tombstones that keep only `id`/`updatedAt`/`deleted`, so a delete syncs and the personal data is gone.
- The server gives each change a **sequence number**. The client pulls with a cursor, so clock differences between devices can't make it miss records.
- **Sync triggers:** 1.5 s after any edit, every 60 s, when the app comes back to the foreground, and on the browser `online` event (NFR-12).
- **Signing in with data already on the device uploads that data** to the account, so a user who starts offline doesn't lose anything. Signing out keeps the data on the device. Settings (unit) are kept on the device and not synced.
- **Built-in exercises come from code** and are never stored or synced. Their ids are stable (`builtin-squat`), so library updates reach existing users (NFR-33). Custom exercises can't be deleted, because past workouts refer to them.
- Deleting a template keeps past workouts (TR-10). A workout stores the template id, and its history label falls back to "Workout".

## Logic

- **Estimated 1RM: Epley**, `w × (1 + reps/30)`, with 1 rep = the weight itself. It is simple, common and explainable.
- **Prediction (TR-6–8):** a least-squares straight line over the last 120 days of per-workout values (best e1RM and top set), projected 8 weeks ahead and never below 0. It is shown only with **≥ 4 workouts spread over ≥ 14 days** (TR-7, FR-29), and it always carries an "ESTIMATE" badge and a note. It sits behind a `Predictor` type, so another model can replace it without UI changes.
- **Graph time buckets:** Week range → per day; Month and 6 months → per week (weeks start on Monday); Year and All time → per month. The time range selector applies to every chart on the Stats screen (FR-23, FR-30).
- **Bodyweight:** one entry per day. Logging again the same day corrects that day's entry.
- **Pre-fill (FR-19):** new sets copy last time's sets one-to-one. If the template plans more sets than last time, the extra sets repeat the last one. With no history, the template's target reps/weight are used, otherwise 8 reps × 0.

## Security and privacy

- Passwords are hashed with **scrypt** (Node crypto) and compared in constant time (NFR-19).
- **Session tokens** are 256-bit random values. The server stores only their SHA-256. A token expires after **30 days without use** and is revoked on logout. A password reset revokes all of the user's tokens (NFR-22).
- **Record payloads are encrypted at rest with AES-256-GCM** using `DATA_KEY` (NFR-18). Without a key the server uses an all-zero development key and prints a warning.
- Every data endpoint goes through the auth middleware, and every query is scoped to the user id (NFR-21).
- `/auth/forgot` always answers OK, so it doesn't reveal which emails have accounts.
- Deleting the account removes the user and, by cascade, all records, sessions, reset codes and conflict copies (FR-35, TR-9). It also erases the data on the device.
- The privacy policy text is shown in Settings (NFR-24). No analytics or crash reporting is included, so no consent flow is needed yet (NFR-26).

## Local stand-ins

- **Email:** password reset codes are printed to the server console instead of being emailed. Pass a different `sendEmail` to `createApp()` to use a real provider.
- **TLS:** the dev server is plain HTTP on localhost. In production, run it behind an HTTPS reverse proxy and set `EXPO_PUBLIC_API_URL` to an `https://` URL (NFR-17).

## Web offline

- The web build registers a small **network-first service worker** (`app/public/sw.js`), so a page already visited reopens without a network. API calls are never cached.

## Priorities

- All **Must** items are implemented.
- **Should** items done: FR-5 (planned sets), FR-14 (save as template), FR-22 (exercise history), FR-34 (CSV export).
- **Could** item done: FR-16 (notes). FR-15 (rest timer) and FR-20 (personal-best highlight) were skipped.
