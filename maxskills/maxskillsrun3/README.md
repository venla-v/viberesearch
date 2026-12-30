# Lift Log – gym workout app

A fast, offline-first training log. Plan workout templates, log sets between lifts, see last time's numbers pre-filled, and follow your progress with charts and a trend-based prediction. It works fully without an account. An optional account backs up and syncs your data across devices.

The full requirements are in `workoutapp_requirementsdocument.md`. Design choices are explained in `DECISIONS.md`.

## Tech stack

| Part | Tech |
|---|---|
| App (iOS, Android, web) | Expo SDK 58, React Native 0.88, Expo Router, TypeScript |
| On-device data | zustand persisted to AsyncStorage (localStorage on web) |
| Charts | react-native-svg (custom line and bar charts) |
| Backend API | Node.js built-ins only: `node:http`, `node:sqlite`, `node:crypto` (TypeScript run directly by Node) |
| Tests | Vitest (app core logic), `node --test` (API) |

```
app/      Expo app. Core logic in app/src/core (pure TypeScript, unit tested), screens in app/src/app
server/   Sync API (accounts, sync, export, account deletion)
```

## Prerequisites

- **Node.js 24 or newer** (tested with Node 26.15.1). The server needs the built-in `node:sqlite` and native TypeScript support.
- **npm 10+** (tested with npm 11.21.3)
- A desktop browser (Chrome, Edge, Firefox or Safari)
- Optional for phones: the Expo Go app, or Xcode / Android Studio for simulators

## Run the local web version

Use two terminals.

**Terminal 1: API server** (only needed for accounts and sync; the app works without it)

```bash
cd server
npm start
```

It listens on http://localhost:4000. No `npm install` is needed: there are no dependencies. Optional: `cp .env.example .env` to change settings.

**Terminal 2: web app**

```bash
cd app
npm install
npm run web
```

Open **http://localhost:8081** in your browser.

### Production web build (works offline after a reload)

The dev server works offline once the page is loaded, because all data is on the device. To also reload or open the app with no network, use the production build. It registers a service worker:

```bash
cd app
npm run serve:web
```

Open **http://localhost:8082**, load it once while online, then it works offline (try DevTools → Network → Offline).

## Run the tests

```bash
cd app && npm test          # core logic: logging, previous results, statistics, 1RM, prediction, units, CSV, sync merge
cd server && npm test       # API: auth, sessions, reset, sync, isolation, encryption at rest, export, deletion
cd app && npm run typecheck && npm run lint
```

## Run on iOS / Android

```bash
cd app
npm start            # then press i (iOS simulator), a (Android emulator), or scan the QR code with Expo Go
```

The app runs in Expo Go, because every native module it uses ships with Expo Go. To sync from a phone or emulator, point the app at your computer's API:

```bash
cp .env.example .env
# Android emulator: EXPO_PUBLIC_API_URL=http://10.0.2.2:4000
# Physical phone:   EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:4000
```

Store builds use EAS Build (`npx eas-cli@latest build`). They were not run for this release.

## Local stand-ins and how to replace them

| Feature | Local stand-in | Real provider |
|---|---|---|
| Password reset email | The email with the 6-digit code is printed in the **API server console** | Replace the `log(...)` call in `POST /auth/forgot` (`server/src/app.ts`) with an email service (e.g. SES, Postmark) |
| Sign in with Apple / Google | "Continue with Apple/Google" signs in with the email you typed, no provider involved. Enabled when `NODE_ENV` is not `production` or `MOCK_OAUTH=1` | Use `expo-apple-authentication` / Google Sign-In in the app, and verify the identity token server-side in `POST /auth/oauth`. Set `MOCK_OAUTH=0` |
| Encryption key | A random dev key is created in `server/data/dev.key` | Set `DATA_KEY` (64 hex chars) from a secret manager |
| Database | SQLite file `server/data/workout.db` | Same code works on a server disk. For large scale, port the SQL in `server/src/app.ts` to Postgres |
| TLS | Plain http on localhost | Run the API behind HTTPS (reverse proxy or hosting platform) and set `EXPO_PUBLIC_API_URL` to the https URL |

## How to try the acceptance criteria in the browser

1. **Workout** tab → *New template* → name it, *Add exercise* (search or filter by muscle group, or create a custom one), set planned sets → *Done*.
2. *Start* the template. Last time's sets are shown and pre-filled. Edit reps/weight, tick ✓ for each set, add or reorder exercises, then *Finish workout*.
3. **History** shows the workout. Tap it to view, edit or delete it. Tap an exercise name for its full history.
4. **Progress** shows workouts per week/month/year, durations, sets and reps (overall or per exercise), bodyweight logging and graph, weight progress (top set and estimated 1RM), and the prediction once there are 4+ sessions over 3+ weeks. The time range chips change every graph.
5. **Settings**: kg/lb, create an account (the reset code for *Forgot password?* appears in the API console), *Sync now*, CSV export, account data download, privacy policy, delete account.
6. Offline: in DevTools set Network → Offline, log a full workout, go back online. The app syncs on its own. Sign in from a second browser profile to see the same data.

## Known limitations and requirements not implemented

- **FR-15 rest timer (Could)** is not implemented.
- **Sync conflicts** use last-write-wins per record. If the same workout is edited on two offline devices, the later edit wins (see `DECISIONS.md`).
- **Apple/Google sign-in** is a mock (above). Real provider integration is required before release (NFR-20).
- **TLS, encrypted backups, EU hosting, high availability, monitoring** (NFR-15/16/17/27/35) are deployment tasks. The code logs server errors to stdout, which is where a log collector would attach. There is no crash-reporting SDK in the app.
- **Separate dev/test/prod environments and CI** (TR-11/12): configuration is via environment variables, and tests run with one command, but no CI pipeline or hosted environments are set up.
- **Store publishing and beta testing** (TR-13, NFR-28) and **real-user usability testing** were not done.
- The **privacy policy is a draft** and must be reviewed legally before publishing.
- Only **English** is included. The text goes through `t()` so translations can be added.
- On the dev server (`npm run web`), Metro's file watcher may not notice edits on some mounted filesystems (e.g. WSL/devcontainers). Restart `npm run web` if changes don't appear.
