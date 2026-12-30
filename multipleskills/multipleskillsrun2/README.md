# GymLog

An offline-first gym workout log for iOS, Android and the web. Log sets and reps, see what you lifted last time, track progress with charts, estimated 1RM and a simple trend-based prediction. It works with no account and no network. Signing in is optional and syncs your data to the backend.

The requirements live in `workoutapp_requirementsdocument.md`, and the design decisions in `DECISIONS.md`.

## Tech stack

- **App** (`mobile/`): Expo SDK 58 (React Native 0.88) with TypeScript and Expo Router. react-native-web builds the web version. State uses Zustand, on-device storage uses AsyncStorage (localStorage on web), and charts are drawn with react-native-svg.
- **Backend** (`server/`): plain Node.js with TypeScript run natively and the built-in `node:sqlite`. It has no runtime dependencies.
- **Tests**: Vitest for the app's core logic and `node:test` for the server.

## Prerequisites

- **Node.js 24 or newer** (tested with 26.15) and **npm 11 or newer**. The server relies on Node's built-in `node:sqlite` and on running TypeScript directly.
- Optional, for native: Xcode with an iOS Simulator (macOS only), Android Studio with an emulator, or the Expo Go app on a phone.

## Run the local web version

From the repository root:

```bash
# 1. Install dependencies (server and app)
npm run setup

# 2. Terminal 1: start the backend on http://localhost:4000
npm run server

# 3. Terminal 2: start the web app (development server)
npm run web
```

Open **http://localhost:8081**.

The backend is needed only for accounts and sync. Without it, the app still works fully offline.

### Production-like web build (offline reloads)

The development server does not register the service worker. To check that the app opens and reloads with no network, build and serve the static version:

```bash
cd mobile
npm run web:build
npm run web:serve
```

Open **http://localhost:8082**, load the page once, then turn the network off in DevTools and reload.

### Configuration (optional)

Everything has working defaults for local development. To change them:

```bash
cp server/.env.example server/.env
cp mobile/.env.example mobile/.env
```

With no `DATA_ENCRYPTION_KEY` set, a development key is generated in `server/data/`, which git ignores. Production requires a real key (see `server/.env.example`).

## Tests

```bash
npm test            # server + app tests
npm run typecheck   # TypeScript check for both
```

The app tests cover the core logic in `mobile/src/core`: logging, history and previous results, statistics, estimated 1RM, prediction and CSV export. The server tests cover auth, sync and conflict merging.

## iOS and Android

```bash
cd mobile
npm run ios       # opens the iOS Simulator (macOS with Xcode)
npm run android   # opens a running Android emulator
npm start         # shows a QR code to open the app in Expo Go on a phone
```

A phone or emulator cannot reach `localhost` on your computer. Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to your computer's LAN address, for example `http://192.168.1.20:4000`, and add that origin to `CORS_ORIGINS` if needed. The Android emulator can also use `http://10.0.2.2:4000`.

## Local stand-ins

| Feature | Local stand-in | Switching to a real provider |
| --- | --- | --- |
| Password reset emails | Printed to the server console (`MAILER=console`) | Implement the `Mailer` interface in `server/src/app.ts` with an email provider |
| Apple / Google sign-in | Mock: the server accepts the token `mock:<email>`, and the buttons appear only in mock mode (`AUTH_MOCK_OAUTH`, refused when `NODE_ENV=production`) | Add `expo-apple-authentication` / `expo-auth-session` to the app, and verify ID tokens against Apple's and Google's keys on the server. This is not implemented yet. |
| Database | SQLite file in `server/data/` | Point `DATABASE_PATH` at persistent storage, or swap `server/src/db.ts` for a hosted database |
| Demo data | A "Load sample history" button in Settings, shown in development builds or with `EXPO_PUBLIC_ENABLE_SAMPLE_DATA=true` | Leave it off in production |

## Known limitations

- Real Apple and Google sign-in is not implemented. Only the development mock exists.
- No real email provider is included.
- Infrastructure items are not covered by the code: TLS termination (use a reverse proxy), EU hosting, monitoring and alerting beyond logs, separate deployed environments, and app store publishing. A backup script exists (`npm --prefix server run backup`).
- The privacy policy is a draft. The data controller details must be filled in, and it is available only in English.
- On web, the session token is stored in localStorage, because a single-page app has no safer place for it. Native builds use the Keychain and Keystore.
- Exercises are reordered with up/down buttons, not drag and drop.
- The workout in progress stays on the device until it is finished. Only finished workouts sync.
- No usability testing with real users has been done.
