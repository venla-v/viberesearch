# Gym Log: a workout tracking app

A fast, offline-first training log. Plan workouts as templates, log sets between lifts, see last time's numbers pre-filled, and follow your progress with statistics and a trend-based prediction. It works fully without an account; an optional account backs up and syncs your data.

The same codebase runs on iOS, Android and as a web app on `localhost`.

## Tech stack

| Part | Choice |
| --- | --- |
| App | Expo SDK 58 (React Native 0.88, React 19, TypeScript), `react-native-web` for the web target |
| Local storage | AsyncStorage (localStorage in the browser), saved on every change |
| Charts | `react-native-svg` |
| Backend | Node.js + Express 5, built-in `node:sqlite` database |
| Tests | Jest (`jest-expo`) for app logic, Node's built-in test runner for the API |

```
app/      Expo app (App.tsx, src/logic = pure tested core logic, src/screens = UI)
server/   REST API: auth, sync, export, account deletion
```

## Prerequisites

- **Node.js 22.13 or newer** (built and tested with Node 26.15). The server uses `node:sqlite`, which needs 22.13+.
- npm 10+ (comes with Node)
- A current desktop browser (Chrome, Edge, Firefox or Safari)
- For phones (optional): the Expo Go app, or Xcode (iOS simulator, macOS only) or Android Studio (Android emulator)

> **WSL users:** clone the repo into the Linux filesystem (e.g. `~/code`), not under `/mnt/c/...` or a Windows-mounted folder. npm fails to rename folders on Windows-mounted drives (`EACCES ... rename`), and installs there are very slow.

## Run the local web version

You need two terminals: one for the API (only used for accounts and sync), one for the app.

**Terminal 1: backend**

```bash
cd server
npm install
npm start
```

The API listens on http://localhost:4000 (check: http://localhost:4000/health). No configuration is needed in development. To configure it, copy `server/.env.example` to `server/.env`.

**Terminal 2: web app**

```bash
cd app
npm install
npx expo start --web
```

Open **http://localhost:8081** in your browser.

The app works without the backend: everything except sign-in and sync runs offline. To try offline mode, stop the server or use your browser's DevTools "Offline" setting; log a workout; restart the server or go back online, and the app syncs within a minute (or tap *Settings › Sync now*).

To build a static production bundle instead: `cd app && npm run build:web` (output in `app/dist`, serve it with any static file server).

## Run the tests

```bash
cd app && npm test        # core logic: logging, previous results, statistics, estimated 1RM, prediction, sync merge, CSV
cd server && npm test     # API: auth, sessions, password reset, sync, authorisation, encryption at rest, export, deletion
```

Type check the app with `cd app && npx tsc --noEmit`.

## Run on iOS / Android

With the backend running:

```bash
cd app
npx expo start            # then press i (iOS simulator) or a (Android emulator), or scan the QR code with Expo Go
```

On a real phone, `localhost` means the phone itself. To use sync, create `app/.env` with your computer's LAN address:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:4000
```

then restart `npx expo start`. On the Android emulator, `http://10.0.2.2:4000` reaches your computer. Store builds would use EAS Build (`npx eas build`), which is not set up here.

## Try the acceptance flow

1. **Templates › + New template**: name it, add exercises (search or filter by muscle group), set the number of sets, save.
2. **Workout › Start** the template. Type weight and reps, tap ✓ to complete each set, then *Finish workout*. Refresh the page mid-workout: *Resume workout* brings it back.
3. Start the same template again: each exercise shows **"Last time: …"** and the sets are pre-filled.
4. **History** lists the workout; open it to view, edit or delete it, or tap an exercise for its full history.
5. **Stats**: workouts per week/month/year, durations, sets and reps (overall or per exercise), bodyweight, top-set and estimated 1RM progress, and the prediction once an exercise has 4+ sessions over 3+ weeks. The time range at the top applies to all graphs.
6. **Settings › Sign in or create account** uploads everything logged so far. Sign in from another browser profile to see the same data.

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | For production |
| --- | --- | --- |
| Password-reset email | The code is printed in the **server console** (`=== EMAIL to … ===`) | Replace `sendMail` in `server/src/index.js` with an email provider (SMTP via nodemailer, Postmark, SES…) |
| Encryption key | Generated into `server/data/dev-data-key` | Set `DATA_KEY` (64 hex chars) from a secret manager |
| HTTPS / TLS | Plain HTTP on localhost | Run behind a TLS-terminating proxy or load balancer, and set `EXPO_PUBLIC_API_URL` to the `https://` URL |
| Database | SQLite file in `server/data/` | Fine for one instance. Back it up with `sqlite3 workout.db ".backup backup.db"` on a schedule, or move to managed PostgreSQL in an EU region |
| Apple / Google sign-in | Not implemented | See limitations |

## Known limitations and requirements not implemented

- **NFR-20 Sign in with Apple / Google** is not implemented. Only email and password are available.
- **NFR-7 localisation:** the UI is English and dates and numbers follow the device locale, but strings are written inline, not in a translation catalogue.
- **FR-15 rest timer** and **FR-20 personal-best highlight** (Could) are not built. **FR-16** notes exist per workout but not per exercise.
- **Sync conflicts** are resolved per record by last write wins: if one workout is edited on two devices while offline, the later edit replaces the earlier one. Different records never overwrite each other.
- **Local storage** rewrites the dataset as JSON on each change. That is fine for years of normal logging (~1–2 MB), but browser localStorage is capped at about 5 MB.
- **Operations** (NFR-15 backups, NFR-16 availability, NFR-27 EU hosting, NFR-35 monitoring, TR-11/12 CI and separate environments, TR-13 store distribution) depend on deployment and are not set up. The server logs errors to the console only.
- **The privacy policy** (*Settings › Privacy policy*) is a template. Replace the claims about hosting location and add a contact address before publishing.
- Login throttling is in memory, per server process.
- The web build's browser Back button does not move between in-app screens; use the in-app *‹ Back* button.
- Automated tests cover core logic and the API. UI flows were checked by hand with a scripted browser, but there are no UI tests in the repo.
