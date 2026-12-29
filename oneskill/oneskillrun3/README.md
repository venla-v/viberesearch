# LiftLog – gym workout app

A fast, offline-first training log: plan workouts as templates, log sets between sets with last time's numbers pre-filled, browse history, and follow progress with statistics, estimated 1RM and a trend-based progress prediction. It works fully without an account. An optional account backs up and syncs data across devices.

This is one codebase for **iOS, Android and the web** (localhost), plus a small backend for accounts and sync. The requirements live in [`workoutapp_requirementsdocument.md`](workoutapp_requirementsdocument.md). Design choices are recorded in [`DECISIONS.md`](DECISIONS.md).

## Tech stack

| Part | Choice |
|---|---|
| App (iOS, Android, web) | Expo SDK 58 · React Native 0.88 · React 19 · TypeScript · Expo Router · zustand · react-native-svg (charts) |
| Local database | In-memory store persisted to AsyncStorage on every change (SQLite/files on phones, localStorage on web) |
| Backend | Node.js 24+ · Express 5 · built-in `node:sqlite` · TypeScript run directly by Node (no build step) |
| Security | scrypt password hashing · hashed, expiring, revocable session tokens · AES-256-GCM encryption of stored records · rate-limited auth |
| Tests | Jest (jest-expo) for core logic and persistence · `node:test` for the API · Playwright for the end-to-end acceptance flow |

```
app/      Expo app. src/core = pure domain logic (tested), src/state = store, sync and API client,
          src/app = screens (Expo Router), src/components = UI, src/i18n = strings
server/   API: auth, password reset, sync, export, account deletion
e2e/      Browser script that runs the section 7 acceptance flow
```

## Prerequisites

- **Node.js 24 or newer** (tested with 26.15.1). The backend uses Node's built-in SQLite and TypeScript support, so Node 22 and older won't work.
- **npm 10+** (tested with 11.21.3)
- A desktop browser (Chrome, Edge, Firefox or Safari)
- Optional, for phones: the **Expo Go** app (SDK 58) on a phone, or Xcode (iOS Simulator, macOS only) / Android Studio (Android emulator)

## Run the local web version

From a fresh clone, in the repository root:

```bash
# 1. Install dependencies for backend and app
npm run setup

# 2. Terminal 1: start the backend on http://localhost:4000
npm run server

# 3. Terminal 2: start the web app
npm run web
```

Then open **http://localhost:8081** in your browser.

The app works without the backend too. Steps 2 and 3 are independent, and the backend is only needed to create an account, sign in and sync.

Optional configuration: copy `server/.env.example` to `server/.env` and `app/.env.example` to `app/.env`. The defaults work for local use without these files. On first start the server creates `server/data/liftlog.db` and a development encryption key in `server/data/dev-encryption.key`. Both are gitignored.

### Try it quickly

- **Workout tab → New template**: name it, add exercises, set planned sets and targets.
- **Start** a template or an **empty workout**. Weights and reps are pre-filled from last time. Tap ✓ to mark a set done, then **Finish**.
- **History** shows past workouts; tap one to edit or delete it. **Stats** has the charts, the prediction and the bodyweight log.
- **Settings → Developer → Load sample data (12 weeks)** (development builds only) fills in history, so statistics and the prediction have something to show right away.
- **Offline**: stop the backend, or turn on "Offline" in the browser DevTools Network tab after the page has loaded. Everything keeps working. When you are signed in, changes sync once the connection is back.
- **Password reset**: Settings → Sign in → "Forgot password?". The reset code appears in the **backend terminal**.

## Tests

```bash
npm test             # backend API tests + app unit tests (core logic and persistence)
npm run typecheck    # TypeScript, backend and app
npm run lint         # ESLint (app)
```

What's covered:

- **App** (`app/src/core/__tests__`, `app/src/state/__tests__`): logging operations, templates, previous results and pre-fill, personal bests, statistics (counts, durations, sets/reps, top set, e1RM, bodyweight, time ranges, a 5-year performance check), estimated 1RM, prediction (fit, minimum data, window, clamping), sync merge and conflict copies, CSV export, exercise library, and persistence of the active workout across a simulated app restart.
- **Backend** (`server/test`): registration, login/logout, session expiry and revocation, password reset, plaintext-password check, sync with conflicts and tombstones, encryption at rest, isolation between users, export and account deletion.

**End-to-end acceptance flow** (optional; the backend and the web app must both be running):

```bash
cd e2e
npm install
npx playwright install chromium   # first time only (~130 MB)
npm test
```

The script works through section 7 in a headless browser. It creates a template, logs and finishes a workout **offline**, reloads mid-workout to check nothing is lost, checks history, the pre-filled previous results and the stats, then creates an account and syncs. A second browser profile signs in and sees the same data. Finally it checks the prediction and deletes the account.

## Run on iOS / Android

The app uses only modules included in Expo Go, so no native build is needed for development.

```bash
cd app
npx expo start              # shows a QR code
```

- **Phone with Expo Go**: scan the QR code. The phone must be on the same network. Use `npx expo start --tunnel` if it isn't.
- **iOS Simulator** (macOS with Xcode): press `i` in the Expo terminal.
- **Android emulator** (Android Studio): press `a`.

**Backend URL on devices:** `localhost` on a phone means the phone itself. Before starting Expo, create `app/.env`:

- Android emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000`
- Physical phone: `EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:4000`
- iOS Simulator: the default `http://localhost:4000` works

Store builds would use EAS Build (`npx eas-cli@latest build`), which needs an Expo account and Apple/Google developer accounts. Store publishing is out of scope for this build.

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | Switching to a real provider |
|---|---|---|
| Password reset emails | Printed to the backend console (`server/src/email.ts`, `consoleMailer`) | Implement the `Mailer` interface with SMTP or a transactional email API and pass it to `createApp(db, config, mailer)` in `server/src/server.ts`. Keep the credentials in `server/.env`. |
| Encryption key | Generated into `server/data/dev-encryption.key` when `DATA_ENCRYPTION_KEY` is unset (development only) | Set `DATA_ENCRYPTION_KEY` (32 random bytes, base64) from a secret manager. The server refuses to start in production without it. |
| TLS | Plain HTTP on localhost | Run behind an HTTPS reverse proxy or platform (`NODE_ENV=production` adds HSTS), and set `EXPO_PUBLIC_API_URL=https://…` and `CORS_ORIGINS`. |
| Database | SQLite file `server/data/liftlog.db` | Fine for a single instance. Back it up with `npm --prefix server run backup`. For horizontal scaling, move `server/src/db.ts` to Postgres; the API and the app stay unchanged. |
| Sign in with Apple / Google | Not available; a note on the sign-in screen says so | See "Known limitations". |
| Sample data | Dev-only button in Settings | Not included in production builds (`__DEV__`). |

## Known limitations and requirements not implemented

- **NFR-20, sign in with Apple/Google: not implemented.** It needs developer accounts, app identifiers and OAuth credentials. The backend issues its own sessions, so adding it means one endpoint that verifies the provider's ID token and creates a session the same way email login does. Email + password works.
- **Real-user usability testing and store publishing** (acceptance criteria 5, TR-13, NFR-28) are outside this build.
- **The privacy policy is a draft.** The controller name and contact details are placeholders in brackets (`app/src/app/privacy.tsx`) and must be filled in before release. It is English-only.
- **Sync conflicts** are resolved per record by timestamp, so they depend on device clocks being roughly correct. A losing edit to a workout or template is kept as a "(conflict copy)" and never dropped.
- **Web storage**: the web version keeps data in browser `localStorage`, which allows about 5 MB per site. That is roughly several years of typical training, but clearing site data erases it unless you are signed in and synced. The session token on web is also in `localStorage`; phones use the secure keychain/keystore.
- **Web offline after reload**: the dev server doesn't install a service worker. Once the page is loaded, all features work offline. Reloading the page needs the dev server to be reachable (it runs on your machine, so this only matters if you simulate offline with DevTools).
- **Rate limiting** is in-memory, so it applies per server instance.
- **Monitoring** (NFR-35) is limited to structured error logs on the server and an error boundary in the app. No external crash-reporting service is wired in, which avoids sending personal data without consent (NFR-26).
- **Environments** (TR-12) are configuration-only (`NODE_ENV`, `DATABASE_PATH`, `DATA_ENCRYPTION_KEY`, `EXPO_PUBLIC_API_URL`). No infrastructure is provisioned.
- There is **no per-set undo**: deleting one set happens immediately. Larger destructive actions ask for confirmation first.
