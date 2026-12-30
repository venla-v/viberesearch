# Lift Log: gym workout app

A fast, offline-first training log. You can plan workout templates, log sets between sets (last time's numbers are already filled in), browse history, and follow progress with statistics, estimated 1RM and a trend-line prediction. An account is optional: it only adds backup and sync across devices.

The source of truth for scope is `workoutapp_requirementsdocument.md`. Design choices are in `DECISIONS.md`.

## Tech stack

| Part | Choice |
| --- | --- |
| App (iOS, Android, web) | Expo SDK 58, React Native 0.88, TypeScript, React Navigation, react-native-svg, react-native-web |
| Local storage | AsyncStorage (localStorage on web), written on every change |
| Backend (accounts and sync) | Node.js, Express 5, built-in `node:sqlite`, scrypt password hashing |
| Tests | Jest (jest-expo) for app logic, `node:test` for the API |

```
app/      Expo app (App.tsx, src/screens, src/logic = pure tested logic)
server/   API: auth, password reset, sync, account deletion
```

## Prerequisites

- **Node.js 22.13 or newer** (tested with 26.15) and npm 10+ (tested with 11.21). `node:sqlite` needs Node 22.13+.
- A modern desktop browser (Chrome, Edge, Firefox or Safari).
- Optional, for phones: the Expo Go app, or Xcode (iOS simulator, macOS only) / Android Studio (Android emulator).

## Run the local web version

Use two terminals.

**Terminal 1: API (only needed for accounts and sync)**

```bash
cd server
npm install
npm start
# → Workout API listening on http://localhost:4000
```

**Terminal 2: app**

```bash
cd app
npm install
npm run web
# → Metro starts; the first web bundle takes a minute or two
```

Open **http://localhost:8081** in a desktop browser.

Without the API the app still works fully offline: everything except sign-in and sync. Optional configuration: copy `app/.env.example` to `app/.env` and `server/.env.example` to `server/.env`. The defaults already work locally.

> If edits to the code don't appear after a reload (file watching can be unreliable on some mounted or WSL folders), restart with `npx expo start --web --clear`.

### Try the acceptance flow

1. **Workout → + New template**: name it, add exercises (search or filter by muscle group, or create a custom one), set planned sets, then **Save**.
2. **Start** the template. Type weight and reps, and tap ✓ to complete each set. Reload the page mid-workout: the workout is still there (**Resume workout**).
3. **Finish workout**. It appears in **History**, where you can open it to edit or delete it.
4. Start another workout with the same exercise: **Last time** is shown and the sets are pre-filled.
5. **Statistics**: workout counts, durations, sets and reps, top-set and e1RM progress, the prediction (after 4+ sessions over 14+ days) and bodyweight. Pick the time range at the top.
6. **Settings → Create account** to upload your local data. Log a workout with the API stopped (or the browser offline), then restart it and press **Sync now** (or wait up to a minute). Sign in from another browser profile to see the same data.
7. **Settings → Export data (CSV)** and **Delete account and all data**.

## Tests

```bash
cd app && npm test          # core logic: logging, history/previous results, stats, 1RM, prediction, sync merge, CSV
cd app && npm run typecheck # TypeScript
cd server && npm test       # API: auth, reset, throttling, sync isolation/LWW, account deletion
```

## Run on iOS / Android

```bash
cd app
npm run ios       # iOS simulator (macOS with Xcode)
npm run android   # Android emulator or a USB device
npm start         # then scan the QR code with Expo Go on a phone
```

On a phone or emulator, `localhost` is the device itself. Set `EXPO_PUBLIC_API_URL` in `app/.env` to your computer's address, for example `http://192.168.1.20:4000`, or `http://10.0.2.2:4000` on the Android emulator. Then restart Metro. Only the web build was run during development; the native targets use the same code but haven't been run on a device.

## Local stand-ins, and switching to real providers

| Feature | Local stand-in | For production |
| --- | --- | --- |
| Password-reset email | Printed to the API console (`--- EMAIL to … ---`) | Replace `sendEmail` in `server/src/index.js` with your email provider's API (SES, Postmark, …) |
| Database | SQLite file `server/data/workout.db` | Keep SQLite on an encrypted, backed-up EU volume, or port `server/src/app.js` to Postgres |
| HTTPS | Plain HTTP on localhost | Put the API behind a TLS-terminating proxy and set `EXPO_PUBLIC_API_URL=https://…` and `CORS_ORIGIN` |
| Privacy policy | In-app text (Settings → Privacy policy) | Have it reviewed and fill in the data controller details before publishing |

## Known limitations / not implemented

- **Sign in with Apple / Google (NFR-20)** isn't implemented: it needs real developer credentials. Email and password work.
- **Sync conflicts** use per-record last-write-wins: two offline edits to the *same* workout on two devices keep the later one. Device clocks are trusted.
- **Server-side operations** aren't set up locally: encryption at rest, backups, monitoring and crash reporting, and separate dev/test/prod environments (NFR-15–18, 35, TR-12). Login throttling is in memory, per process.
- **Store publishing, beta testing and user testing** (TR-13, acceptance criterion 5) are out of scope for this build.
- **Local data is one JSON document.** It's fine for years of training, but very large histories may hit the ~5 MB localStorage limit in browsers.
- **No automated UI tests.** The UI was verified manually in the web build.
