# Lift Log: gym workout app

A fast, offline-first training log. You can plan workout templates, log sets between lifts with last time's numbers already filled in, browse your history, and follow your progress with statistics and a trend-based prediction. It works without an account. An optional account backs up your data and syncs it across devices.

## Tech stack

- **App** (`app/`): Expo SDK 58, React Native 0.88, react-native-web, TypeScript. Storage on the device uses AsyncStorage (localStorage on web), and charts use react-native-svg. One codebase builds for iOS, Android and the web.
- **Backend** (`server/`): Node.js, Express 5 and Node's built-in SQLite (`node:sqlite`). Passwords are hashed with scrypt, and record data is encrypted with AES-256-GCM.
- **Tests**: Jest (jest-expo) for the app's core logic, and `node --test` for the API.

See `DECISIONS.md` for the reasons behind these choices.

## Prerequisites

- **Node.js 22.13 or newer** (tested with Node 26.15) and npm 10+. `node:sqlite` needs Node ≥ 22.13.
- A modern desktop browser (Chrome, Edge, Firefox or Safari).
- Optional, for mobile: the Expo Go app on a phone, Xcode 26+ (iOS Simulator, macOS only) or Android Studio with an emulator.

## Run the local web version

Use two terminals, starting from the repository root.

**Terminal 1: backend (only needed for accounts and sync)**

```bash
cd server
npm install
cp .env.example .env        # optional: set DATA_KEY (see the comment in the file)
npm start                   # → Workout API listening on http://localhost:4000
```

**Terminal 2: app (web)**

```bash
cd app
npm install
npx expo start --web --port 8081
```

Then open **http://localhost:8081**. The first bundle can take a minute.

The app works fully without the backend. Templates, workouts, history, statistics, bodyweight, units and CSV export are all stored in the browser. You only need the backend to create an account and sync.

If the backend runs somewhere other than `http://localhost:4000`, copy `app/.env.example` to `app/.env`, set `EXPO_PUBLIC_API_URL`, and restart Expo.

### Try the acceptance flow

1. **Workout → + New template**: name it, add exercises and set the planned sets, then **Save**.
2. In browser DevTools, open **Network → Offline**, or stop the backend. Press **Start** on the template, log sets (enter weight/reps, tick ✓), then **Finish**.
3. **History** shows the workout and **Stats** shows the charts. Start the same template again: each exercise shows "Last time …" and its sets are pre-filled.
4. **Settings → Create account**, then go back online. The workout syncs automatically. Sign in from another browser profile to see the same data.
5. **Settings → Export data (CSV)** and **Delete account** work end to end.

The progress prediction appears once an exercise has been logged in at least 4 workouts spread over 2 weeks or more.

## Run the tests

```bash
cd app && npm test          # core logic: logging, history/previous results, stats, e1RM, prediction, units, sync merge, CSV
cd server && npm test       # API: auth, reset, session expiry, sync, user isolation, encryption at rest, account deletion
cd app && npm run typecheck # TypeScript
```

## Run on iOS / Android

From `app/`, with the backend running:

```bash
npx expo start             # scan the QR code with Expo Go (Android) or the Camera app (iOS)
npx expo start --ios       # iOS Simulator (macOS + Xcode)
npx expo start --android   # Android emulator (Android Studio)
```

On a phone or emulator, `localhost` is the device itself. Set `EXPO_PUBLIC_API_URL` in `app/.env` to your computer's LAN address (e.g. `http://192.168.1.20:4000`), or to `http://10.0.2.2:4000` for the Android emulator. Store builds would use EAS Build (`npx eas build`), which is not set up in this repo.

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | Production |
| --- | --- | --- |
| Password-reset email | The reset code is **printed in the backend console** (`[email to …] Your password reset code: …`) | Pass a `sendEmail` function that calls your email provider to `createApp()` in `server/src/index.js` |
| TLS | Plain HTTP on localhost | Put the API behind an HTTPS reverse proxy (e.g. Caddy or nginx) and set `EXPO_PUBLIC_API_URL=https://…` |
| Encryption key | An all-zero dev key if `DATA_KEY` is unset (the server prints a warning) | Set `DATA_KEY` (64 hex characters) from a secret store |
| Database | A SQLite file (`server/data.sqlite`) | The same, on an EU host with regular backups (copy the file or use `sqlite3 .backup`), or port the queries to Postgres |

## Known limitations / not implemented

- **Sign in with Apple / Google (NFR-20)** is not implemented. Only email and password are.
- Server-side operations: backups/restore (NFR-15), high availability (NFR-16), monitoring and error tracking (NFR-35), separate environments (TR-12), CI builds (TR-11) and store publishing (TR-13, NFR-28) are left to deployment and are not in this repo. Errors are logged to the server console.
- There is no rate limiting on login or reset endpoints yet. Add it (e.g. at the reverse proxy) before going public.
- Sync conflicts are resolved per record: a whole workout is the unit, and the later edit wins. The losing version is kept on the server in a `conflicts` table, but the app has no screen to review it.
- The unit setting is stored per device and not synced.
- Custom exercises can't be renamed or deleted.
- The web build has no deep links or browser back-button navigation.
- Could items not done: rest timer (FR-15) and personal-best highlight (FR-20).
- Real-user usability testing (acceptance criterion 5) has not been done.
