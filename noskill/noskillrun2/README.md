# Gym Workout

A fast, offline-first training log. You can plan workout templates, log sets between exercises, see last time's numbers pre-filled, and follow your progress with statistics and a trend-based estimate of future progress. An account is optional. It backs up your data and syncs it between devices.

- **`app/`**: the mobile app (iOS, Android) and the local **web** version, built with Expo SDK 58, React Native 0.88, TypeScript, Expo Router, Zustand and react-native-svg. Data is stored on the device (AsyncStorage / localStorage).
- **`server/`**: the backend API, built with Node.js (runs TypeScript directly), Express 5 and SQLite via the built-in `node:sqlite`. Data is encrypted at rest with AES-256-GCM.

Design choices and their reasons are in [DECISIONS.md](DECISIONS.md).

## Prerequisites

| Tool | Version |
| --- | --- |
| Node.js | **24 or newer** (developed and tested with 26.x). The server uses `node:sqlite` and runs `.ts` files directly. |
| npm | 10 or newer (comes with Node) |
| A modern desktop browser | Chrome, Edge, Firefox or Safari |
| Optional: Expo Go app, Xcode (iOS simulator, macOS only) or Android Studio (Android emulator) | latest |

## Run the local web version

From the repository root:

```bash
# 1. Install dependencies for the server and the app
npm run setup

# 2. Start the backend (http://localhost:4000) and the web app (http://localhost:8081) together
npm run dev
```

Then open **http://localhost:8081** in your browser.

Or run them in two terminals:

```bash
# Terminal 1 – backend API on port 4000
cd server
npm ci
npm start

# Terminal 2 – web app on port 8081
cd app
npm ci
npm run web
```

Notes:
- No configuration is needed for local use. The server generates a development encryption key in `server/data/` (gitignored) and stores its database there.
- To change settings, copy `server/.env.example` to `server/.env` and/or `app/.env.example` to `app/.env`. For example, set `EXPO_PUBLIC_API_URL` when the API runs on another host.
- The backend is **only needed for accounts and sync**. Without it the app works fully: everything is stored in the browser.
- **Offline in the browser:** after the first visit, a service worker caches the app. You can then go offline (for example, DevTools → Network → Offline), reload, and keep logging workouts. Changes sync automatically when the connection returns, if you are signed in.

### Quick tour (acceptance criteria)

1. **Templates** tab → *New template* → name it, *Add exercise* (search/filter the library) → *Save*.
2. *Start workout* on the template. Enter weight and reps, then tap ✓ to complete each set. The rest timer starts. Close or reload the tab: the workout is still there (*Resume workout*).
3. *Finish* → the workout appears in **History**, where you can view, edit or delete it.
4. Start the same template again: each exercise shows *Last time (…)*, and the sets are pre-filled with those values. Beat a weight to see the 🏆 *New best* note.
5. **Statistics**: workouts per period, durations, sets and reps (overall or per exercise), top-set weight and estimated 1RM, the progress prediction (after ≥ 4 sessions of an exercise over ≥ 21 days), bodyweight logging and a graph, and a time range selector.
6. **Settings** → *Create account or sign in* → sign up. Your existing local data is uploaded. Go offline, log a workout, go online: it syncs. Sign in from another browser profile to see the same data.
7. **Settings** → kg/lb, theme, rest timer, CSV/JSON export, change password, sign out, delete account. *Forgot password?* on the sign-in screen sends a reset link (see stand-ins below).

## Tests

```bash
npm test            # all tests: server (node:test) + app core (Vitest)
npm --prefix server test
npm --prefix app test
npm run typecheck   # TypeScript, both packages
npm run lint        # ESLint (Expo config) for the app
```

What is covered:
- **App core (Vitest):** workout logging, previous results and pre-filling, history, personal bests, statistics and time ranges, estimated 1RM, prediction and its minimum data, templates, units, exercise search, CSV export, client-side sync merging, and a performance check with several years of history.
- **Server (`node:test`):** sign-up, sign-in and sign-out, password hashing, password reset and change with session revocation, inactivity expiry, the mock provider sign-in, authorisation on every data endpoint, user isolation, encryption at rest, sync push/pull, pagination, tombstones, conflict resolution with archiving, and account deletion.

The browser flows (template → workout → reload → finish → history and statistics, offline logging and sync to a second browser, password reset, account deletion, offline reload, dark mode) were checked with a headless browser during development. That script is not part of the repository.

## Run on iOS / Android

The app uses only modules that are included in **Expo Go**, so no native build is needed:

```bash
cd app
npm run start        # shows a QR code
# scan it with Expo Go (Android) or the Camera app (iOS)
npm run ios          # iOS simulator (macOS + Xcode)
npm run android      # Android emulator (Android Studio)
```

On a phone, `localhost` is the phone itself. To use sync, set `EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:4000` in `app/.env`, and add your app's origin to `CORS_ORIGINS` in `server/.env` if needed. Native mobile clients do not need CORS. To build store binaries, use `npx eas-cli@latest build` (needs an Expo account; not set up in this repository).

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | Switching to a real provider |
| --- | --- | --- |
| Password reset emails | Printed to the **server console** (`ConsoleMailer`), including the reset link `http://localhost:8081/reset-password?token=…` and the code. | Implement the `Mailer` interface in `server/src/mailer.ts` with an SMTP or email API client, and pass it to `createApp` in `server/src/index.ts`. |
| Sign in with Google / Apple | "Continue with Google/Apple" asks for an email and calls `POST /auth/oauth/mock`. It is enabled when `AUTH_MOCK_PROVIDERS=true` and is **always disabled when `NODE_ENV=production`**. | Add endpoints that verify Google ID tokens (`aud` = your client ID) and Apple identity tokens (Apple JWKS), then create or find the user with `provider` set, the same way the mock does. In the app, use `expo-auth-session` / `expo-apple-authentication` to get the tokens. |
| TLS | Plain HTTP on localhost. | Run behind a TLS-terminating proxy (nginx, Caddy, a cloud load balancer), set `TRUST_PROXY=true` and `NODE_ENV=production`. HSTS is then sent. |
| Encryption key | Generated into `server/data/dev-encryption.key`. | Set `DATA_ENCRYPTION_KEY` (32 random bytes, base64) from a secret manager. It is required in production. |
| Database / backups | Local SQLite file `server/data/workout.db`. `npm --prefix server run backup` writes a snapshot to `server/backups/`, and `npm --prefix server run restore -- <file>` restores it (stop the server first). | Schedule `backup` (for example with cron), copy snapshots to EU storage, or move to managed PostgreSQL. |

Environments (TR-12): `NODE_ENV=development | test | production` selects behaviour (mock providers, key requirement, HSTS, logging). Use a separate `.env` and database per environment.

## Known limitations and requirements not implemented

- **Real Apple/Google sign-in** (NFR-20) is a development stand-in only (see above).
- **Real email delivery** for password reset is a console stand-in.
- **Store publishing, beta testing, and usability testing with real users** (TR-13, NFR-28, acceptance criterion 5) are out of scope for this build. No EAS project, app icons or store metadata are prepared beyond the Expo defaults.
- **Production hosting** is not provided: no deployment scripts, no monitoring/alerting service, no high-availability setup (NFR-16, NFR-35 beyond structured logs), and no EU data residency setup (NFR-27 is a hosting choice).
- **Sync granularity is whole records.** If the same workout is edited on two devices before they sync, the newer edit wins. The other version is kept on the server and appears in the account export, but it is not merged automatically or shown in the app.
- The web version stores data in **localStorage** (about 5 MB per site), which is enough for many years of normal training. Clearing the browser's site data deletes local data that has not been synced.
- The **active workout** is stored only on the device and does not sync until it is finished.
- The **privacy policy** is a draft with placeholder contact details and must be reviewed before release.
- English is the only language. Strings are in `app/src/i18n/en.ts`, ready for translation. Built-in exercise names are not translated yet.
- Account deletion needs a network connection. Without an account, *Delete all data on this device* removes everything locally.
- Rest timer alerts vibrate on phones only. There are no background notifications.
