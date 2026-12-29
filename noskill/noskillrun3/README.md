# LiftLog – gym workout app

A fast, offline-first training log: plan workouts as templates, log sets between sets with one tap, see last time's numbers, and follow progress with statistics and a trend-based prediction. Works fully **without an account and without a network**; an optional account backs up and syncs data across devices.

The same app runs on **iOS, Android and in a desktop browser** (local web version).

## Tech stack

| Part | Technology |
| --- | --- |
| App (iOS / Android / web) | [Expo](https://expo.dev) SDK 58, React Native 0.88, React 19, TypeScript, Expo Router, react-native-svg (charts) |
| Local storage | IndexedDB (web), JSON files in the app sandbox (iOS/Android) |
| Backend API | Node.js ≥ 24, Express 5, built-in `node:sqlite` (SQLite), TypeScript run directly by Node |
| Tests | Vitest (core logic + API), optional Playwright browser checks |

Project layout:

```
app/      Expo app (src/core = pure domain logic + tests, src/app = screens, src/store = state & sync)
server/   Backend API (auth, sessions, sync, export, account deletion)
e2e/      Optional browser end-to-end checks (Playwright)
scripts/  dev.mjs – starts API + web app together
```

See [DECISIONS.md](DECISIONS.md) for design decisions and [PRIVACY.md](PRIVACY.md) for the privacy policy.

## Prerequisites

- **Node.js 24 or newer** (developed and tested with Node 26.15.1) – needed for built-in TypeScript type stripping and `node:sqlite`
- **npm 10+** (tested with npm 11.21)
- A modern desktop browser (Chrome, Edge, Firefox or Safari)
- Optional, for phones: the **Expo Go** app (iOS/Android), or Xcode / Android Studio for simulators

No database server, Docker or cloud account is needed.

## Run the local web version

From a fresh clone:

```bash
# 1. Install dependencies for the backend and the app
npm run setup

# 2. Start the backend API (port 4000) and the web app (port 8081) together
npm run dev
```

Then open **http://localhost:8081** in your browser.

Or run the two parts in separate terminals:

```bash
# Terminal 1 – backend API on http://localhost:4000
cd server
npm install
npm start

# Terminal 2 – web app on http://localhost:8081
cd app
npm install
npm run web
```

The app works without the backend: you can skip the server entirely and use everything except account/sync features.

Optional configuration: copy `server/.env.example` to `server/.env` and `app/.env.example` to `app/.env`. The defaults work for local use, so you don't need either file.

### Try it quickly

- **Settings → Developer → Load demo data** (development builds only) adds 12 weeks of workouts, two templates and bodyweight entries, so statistics and the prediction graph show data straight away.
- **Offline workflow in the browser:** open the app, then turn the network off (DevTools → Network → *Offline*, or stop the backend) and keep using it: start a workout, log sets, finish it, check history and statistics. Turn the network back on: if you're signed in, changes sync automatically.

### Production web build (works offline after the first visit)

```bash
npm run web:prod        # builds app/dist and serves it on http://localhost:8082
```

This build registers a service worker, so after one online visit the app also **opens** with no network (the dev server on 8081 needs the network to load the page, but works offline once loaded).

## Run the tests

```bash
npm test                # backend API tests + app core-logic tests
```

Or each part on its own: `cd server && npm test`, `cd app && npm test`.

- `app/src/core/__tests__/` – 85 tests: workout logging, history and previous results, statistics, estimated 1RM, prediction, sync merge, export, units, exercise library.
- `server/test/` – 19 tests: registration, sign-in/out, password reset, session expiry and revocation, mock platform sign-in, sync and conflict handling, user isolation, encryption at rest, account deletion.

Type checks and lint: `npm run typecheck` (both parts) and `cd app && npm run lint`.

### Optional browser end-to-end checks

With the API and web app running (`npm run dev`):

```bash
cd e2e
npm install
npm run install-browser      # downloads Chromium for Playwright (first time only)
npm run core                 # template → offline workout → history → previous results → stats → account → sync
npm run multi-device         # second device sees synced data; account deletion end to end
npm run offline-prod         # needs `npm run web:prod` running: app reopens with no network
```

## Run on iOS / Android

```bash
cd app
npm start            # starts the Expo dev server and shows a QR code
```

- **Physical phone:** install **Expo Go**, scan the QR code (iOS: Camera app; Android: Expo Go). The project only uses modules included in Expo Go.
- **iOS Simulator (macOS with Xcode):** press `i` in the Expo terminal, or run `npm run ios`.
- **Android Emulator (Android Studio):** start an emulator, then press `a`, or run `npm run android`.

To use account/sync from a phone or emulator, the app has to reach the backend. Set `EXPO_PUBLIC_API_URL` in `app/.env`:

- Android emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000`
- Physical phone on the same Wi-Fi: `EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:4000`

Then restart `npm start`. Store builds use EAS Build (`npx eas-cli build`), which isn't configured in this repository.

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | Switching to a real provider |
| --- | --- | --- |
| **Password-reset email** | Printed to the **backend console** (`MAIL_TRANSPORT=console`). The email contains a link (`http://localhost:8081/reset-password?token=…`) and a code you can paste in *Sign in → Forgot password → I have a reset code*. | Implement the `Mailer` interface in `server/src/mailer.ts` (SMTP or an EU-hosted email API), select it in `createMailer()`, and set `APP_URL` to the public app URL. |
| **Sign in with Apple / Google** | **Mock**: the buttons ask for an email and the server accepts `mock:<email>` tokens (`MOCK_OAUTH=true`, default in development). | Implement `IdentityVerifier` in `server/src/oauth.ts` to verify the identity-token JWT (signature against the provider's JWKS, issuer, audience, expiry). In the app, get the token with `expo-apple-authentication` / Google Sign-In and send it to `POST /api/auth/oauth`. Set `MOCK_OAUTH=false`. The server refuses to start in production with the mock enabled. |
| **Encryption key** | Generated automatically into `server/data/dev-encryption.key` (gitignored). | Set `DATA_ENCRYPTION_KEY` (base64, 32 bytes) from a secrets manager. Required when `NODE_ENV=production`. |
| **TLS** | Plain `http://localhost`. | Run the API behind HTTPS (reverse proxy or hosting platform) and set `EXPO_PUBLIC_API_URL=https://…`. The server sends HSTS in production. |
| **Database & backups** | SQLite file `server/data/workout.db`; `npm run backup --prefix server` writes a consistent copy to `server/backups/`, `npm run restore --prefix server -- <file>` restores it. | Schedule the backup script (e.g. cron) to EU storage, or move `server/src/db.ts` to managed PostgreSQL with automated backups. |
| **Error monitoring** | Errors are logged to the console (server: request errors; app: error boundary + sync errors). | Send the logs to a monitoring service. Keep training data out of reports (NFR-26). |

## Feature overview (requirements coverage)

All **Must** requirements are implemented, plus these Should/Could items: planned sets and targets (FR-5), save workout as template (FR-14), rest timer (FR-15), notes (FR-16), personal-best highlight (FR-20), single-exercise history (FR-22), and CSV/JSON export (FR-34).

| Area | Where |
| --- | --- |
| Exercise library with search and muscle-group filter, custom exercises (FR-1, FR-2) | *Add exercise* screen |
| Templates: create, rename, add/remove/reorder, planned sets & targets, duplicate, delete (FR-3–6) | *Templates* tab |
| Workouts from template or empty, add/remove/reorder exercises, log/edit/delete/complete sets, automatic timing, finish/discard, resume after closing (FR-7–13) | *Workout* tab → workout screen |
| Previous results shown and used to pre-fill (FR-18, FR-19); new bests highlighted (FR-20) | Each exercise card in a workout |
| History: browse, view, edit, delete; exercise history (FR-17, FR-21, FR-22) | *History* tab; tap an exercise name |
| Statistics: workouts per period, durations, sets & reps overall and per exercise, bodyweight graph, top-set & e1RM progress, prediction with eligibility rules, time ranges (FR-23–30) | *Statistics* tab |
| Optional account, sign in/out, sync, forgot password, units, export, delete account (FR-31–35) | *Settings* tab |
| Privacy policy | *Settings → Privacy policy*, [PRIVACY.md](PRIVACY.md) |
| Light/dark mode, large touch targets, screen-reader labels, chart text summaries and tables | Throughout |

## Known limitations and requirements not implemented

- **Real Apple/Google sign-in and real email delivery** are stand-ins (see above), so NFR-20 and the email part of FR-32 work end to end only with the local mock/console.
- **Sync conflict resolution is last-writer-wins per record** (e.g. a whole workout). The overwritten version is kept in the server's `record_history` table, but there's no in-app screen to restore it; that needs an operator.
- **The in-progress workout isn't synced**; it syncs when finished. An unfinished workout stays on the device where it was started.
- After an account is deleted on one device, other signed-in devices show "session expired" and keep their local copy until the user deletes it (*Settings → Delete all data on this device*).
- On iOS/Android the session token is stored in the app's private files, not the Keychain/Keystore (`expo-secure-store` would be the next step).
- The rest timer runs while the app is open; there are no background notifications.
- Only English is included (structure ready for more languages, NFR-7).
- Operational and process requirements outside the code are not covered: separate hosted dev/test/prod environments and CI pipelines (TR-11, TR-12), store distribution and beta testing (TR-13, NFR-28), high-availability hosting and maintenance notices (NFR-16), EU hosting choice (NFR-27), vulnerability scanning before release (NFR-23), analytics consent (NFR-26; the app has no analytics), and usability testing with real users (acceptance criterion 5).
- The rate limiter is in memory (one server instance). Use a shared store when scaling out.
- Items in section 6 of the requirements (social features, health integrations, watch app, supersets, cardio, progression suggestions, body measurements) are out of scope.
