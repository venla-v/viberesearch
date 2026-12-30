# Gym Log

A fast, offline-first gym training log for iOS, Android and the web. You can plan workout templates, log sets between exercises, see last time's numbers, and follow your progress with statistics and a trend-based prediction. An account is optional. Without one, everything stays on the device. With one, your data is backed up and synced between devices.

## Tech stack

| Part | Choice |
| --- | --- |
| App (`mobile/`) | Expo SDK 58, React Native 0.88, TypeScript, Expo Router, AsyncStorage, react-native-svg |
| Web version | The same app through Expo's web target (react-native-web) with a service worker for offline use |
| Backend (`server/`) | Node.js `node:http` + built-in `node:sqlite`. No npm dependencies. |
| Tests | Jest (`jest-expo`) for app logic, `node:test` for the API |

Why these were chosen: see [DECISIONS.md](DECISIONS.md).

## Prerequisites

- **Node.js 22.13 or newer** (developed and tested on Node 26.15; `node:sqlite` is needed for the server). npm 10+ comes with it.
- A modern desktop browser (Chrome, Edge, Firefox or Safari).
- Optional, for phones: the **Expo Go** app, or Xcode (iOS Simulator, macOS only) or Android Studio (Android emulator).

## Run the local web version

Use two terminals, starting from the repository root.

**Terminal 1: backend** (needed only for accounts and sync; the app works fully without it)

```bash
cd server
cp .env.example .env    # optional: set DATA_KEY; a dev key is generated automatically if empty
npm start               # → Gym API listening on http://localhost:4000
```

**Terminal 2: app**

```bash
cd mobile
npm install
npm run web             # starts Metro, serves the web app on port 8081
```

Open **http://localhost:8081** in your browser. The first build takes a minute or two.

Optional: to point the app at a backend somewhere other than `http://localhost:4000`, copy `mobile/.env.example` to `mobile/.env` and set `EXPO_PUBLIC_API_URL`.

### Try the core flow

1. **Templates → New template**: give it a name, use **Add exercise** to pick exercises (search or filter by muscle group), and set the planned sets and targets.
2. **Start workout**. Sets are pre-filled. Tap ✓ to mark each set done, or edit weight and reps. Add, remove or reorder exercises at any time.
3. **Finish workout**. It appears under **History**. Start another workout with the same exercise to see "Last time…" and the pre-filled values.
4. **Statistics**: workouts per period, durations, sets and reps, top set and estimated 1RM, the prediction (after 4+ sessions over 2+ weeks) and bodyweight. Use the range buttons above the charts.
5. **Settings → Sign in or create account** (backend running) to sync. Sign in from a second browser profile to see the data there.

**Offline:** everything above works without a network. In the browser, after the first visit, you can also reload the page while offline (a service worker caches the app). Changes sync automatically when the connection returns: about 2 seconds after a change, every minute, and when the browser comes back online.

## Run the tests

```bash
cd mobile && npm test        # core logic: logging, history and previous results, statistics, 1RM, prediction, sync merge, CSV, units
cd server && npm test        # API: auth, sessions, password reset, sync and conflicts, data isolation, encryption at rest, account deletion
```

Also: `cd mobile && npx tsc --noEmit && npx expo lint`. CI runs all of these (`.github/workflows/ci.yml`).

## Run on iOS / Android

```bash
cd mobile
npx expo start           # scan the QR code with Expo Go (Android) or the Camera app (iOS)
npm run ios              # iOS Simulator (macOS with Xcode)
npm run android          # Android emulator (Android Studio)
```

All the libraries used are included in Expo Go, so no custom build is needed. A phone cannot reach `localhost` on your computer. To use sync from a phone, set `EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:4000` in `mobile/.env` and restart Expo. Store builds use EAS (`npx eas-cli@latest build`). Native runs were not tested in this environment; only the web version was.

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | For production |
| --- | --- | --- |
| Password reset email | Printed to the **server console** (`=== EMAIL to … ===`, with the code) | Replace `sendMail` in `server/src/index.js` with an SMTP or email API client |
| Encryption key | Auto-generated `server/data/dev-data.key` when `DATA_KEY` is empty | Set `DATA_KEY` (64 hex chars) from a secret manager |
| TLS | Plain HTTP on localhost | Run behind a TLS-terminating proxy or platform; set `CORS_ORIGIN` to the app's origin |
| Database | SQLite file in `server/data/` | Same, on an EU-hosted volume, or port `app.js` queries to Postgres |
| Backups | `npm run backup` (consistent `VACUUM INTO` copy in `server/data/backups/`) | Schedule it (cron) and copy off-host. To restore, stop the server and copy a backup over `data/gym.sqlite` |
| Privacy contact | `privacy@example.com` placeholder in the privacy policy screen | Real controller details |

## Known limitations and requirements not implemented

- **NFR-20 Sign in with Apple/Google: not implemented.** It needs real developer accounts and OAuth client secrets. Email and password are implemented.
- **FR-15 rest timer (Could): not implemented.**
- **NFR-35 crash monitoring:** server errors are logged to the console only. No crash reporting service is wired in. None is included, so no consent dialog is needed (NFR-26).
- **Sync conflicts** are resolved per record by last edit wins (see DECISIONS.md). If the same workout is edited on two offline devices, the older edit to that workout is replaced.
- **Session token** is stored in AsyncStorage/localStorage, not the iOS Keychain or Android Keystore (`expo-secure-store` would be the upgrade).
- **Local storage is one JSON document.** It is fine for years of normal use, but very large histories (more than about 5 MB on web) would need SQLite.
- **Deployment items** (TLS, EU hosting, scheduled backups, separate dev/test/prod environments, store publishing, beta testing, usability testing) are operational and were not done here. The code supports them through environment variables.
- **Native builds** were not run in this environment (no simulator available). Only the web target was tested end to end.
- **Dates for bodyweight** are typed as `YYYY-MM-DD` (no date picker).

## Project layout

```
mobile/src/lib/      pure core logic (tested): workout ops, history, stats, 1RM, prediction, sync merge, CSV, units, exercise library
mobile/src/store/    state + persistence, user actions, account and sync client
mobile/src/app/      screens (Expo Router): tabs Workout/Templates/History/Statistics/Settings, active workout, pickers, auth, privacy
mobile/src/ui/       shared components, charts, theme
mobile/__tests__/    Jest tests
server/src/          API (app.js), entry point (index.js), backup script
server/test/         API tests
```
