# Workout Log: offline-first gym workout app

A fast, simple training log for iOS, Android and the web. You plan workouts as templates, log sets quickly between exercises, see last time's numbers pre-filled, and follow your progress with statistics and a trend-based prediction. It works fully **without an account and without a network**. An optional account backs up and syncs your data between devices.

Built from `workoutapp_requirementsdocument.md`. Every decision the document left open is recorded in [`DECISIONS.md`](DECISIONS.md).

## Tech stack

| Part | Choice |
|---|---|
| App (iOS, Android, **web**) | [Expo](https://expo.dev) SDK 58 · React Native 0.88 · react-native-web · Expo Router · TypeScript |
| Local storage | zustand store, persisted to AsyncStorage (localStorage on web) on every change |
| Charts | Own SVG charts (`react-native-svg`) |
| Backend | Node.js + Express 5 + built-in `node:sqlite` (TypeScript run directly by Node, no build step) |
| Security | scrypt password hashing, opaque revocable session tokens, AES-256-GCM encryption at rest |
| Tests | Vitest (core logic in `app/src/core`, API integration tests in `server/test`) |

```
app/            Expo app (all platforms)
  src/core/     pure domain logic + unit tests (logging, history, stats, e1RM, prediction, CSV, sync rules)
  src/state/    local persisted store, background sync
  src/app/      screens (Expo Router)
  src/components/ UI kit, charts, workout editor, exercise picker, dialogs
  public/sw.js  service worker (offline web)
server/         REST API: auth, sync, export, account deletion
docs/PRIVACY.md privacy policy draft
```

## Prerequisites

- **Node.js 22.18 or newer** (developed and tested with Node 26.15.1). Running TypeScript files directly without a flag needs ≥ 22.18; `node:sqlite` needs ≥ 22.13.
- **npm 10+** (tested with npm 11.21)
- A modern desktop browser (Chrome, Edge, Firefox or Safari)
- Optional, for mobile: the **Expo Go** app on a phone, or Xcode (iOS Simulator, macOS only) / Android Studio (Android Emulator)

## Run the local web version

From a fresh clone:

```bash
cd <repo-folder>
npm install        # installs the root tools, then server/ and app/ (postinstall)
npm run dev        # starts the API on :4000 and the web app on :8081
```

Then open **http://localhost:8081**.

The first web bundle takes ~20–40 s to compile. No configuration is needed for local use. To change settings, copy `server/.env.example` → `server/.env` and/or `app/.env.example` → `app/.env`.

To run the two halves separately (two terminals):

```bash
npm run server     # API  → http://localhost:4000  (health check: /health)
npm run web        # app  → http://localhost:8081
```

### Fully offline web (production build)

The dev server compiles on demand, so a browser reload with **no network at all** needs the production build. It ships a service worker that caches the whole app:

```bash
npm run web:prod   # builds app/dist, then serves it on :8081 together with the API on :4000
```

Open http://localhost:8081 once while online. After that you can turn the network off (DevTools → Network → Offline) and reload. The app loads, and the whole workout flow, history and statistics work. While the dev server (`npm run dev`) is used, the app also works offline as long as you don't reload the page.

## Try the acceptance flow (section 7)

1. **Workout** tab → **New template** → name it, **Add exercises** (search or filter by muscle group), set planned sets → **Save**.
2. DevTools → Network → **Offline** (or stop the API with Ctrl+C on the `api` process).
3. **Start** the template. Enter weight/reps and tap ✓ for each set. Use **Add set**, **Add exercise**, the up/down arrows and notes as needed. Tap **Finish**.
4. **History** shows the workout. **Statistics** shows workout count, duration, sets/reps, weight progress and bodyweight. The prediction appears after 5 sessions over 3 weeks of one exercise.
5. Start the template again: "Last time (date): …" is shown and the sets are pre-filled. Beating a best shows "New best".
6. Go online. **Settings → Sign in or create account → Create account.** Local data is pushed automatically ("Last synced …").
7. Open a private window (a second "device"), sign in with the same account: history and statistics appear.
8. **Settings → Export data (CSV)** / **Download account data (JSON)**, and **Delete account**.

Password reset: **Sign in → Forgot password?** The reset email (link and code) is printed in the **API server's terminal**.

## Tests

```bash
npm test             # all tests: app core logic + server API
npm test --prefix app      # core logic only (Vitest)
npm test --prefix server   # API integration tests (Vitest, in-memory SQLite)
npm run typecheck    # TypeScript, both packages
npm run lint         # Expo ESLint config, app
```

The app tests cover logging operations, pre-fill from previous results, history and personal bests, statistics and time ranges (checked under several time zones), estimated 1RM, the prediction and its thresholds, CSV export and sync merge rules. The server tests cover registration and login, password storage, session expiry and revocation, password reset, user isolation, sync (including conflicts and tombstones), encryption at rest, export and account deletion.

## Run on iOS / Android

All native modules used are included in **Expo Go**, so no native build is needed for development.

```bash
npm run server                 # keep the API running (terminal 1)
cd app
cp .env.example .env           # set EXPO_PUBLIC_API_URL (see below)
npx expo start                 # terminal 2
```

- **Phone:** scan the QR code with Expo Go (Android) or the Camera app (iOS). Set `EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:4000` so the phone can reach the API. Add `http://<LAN-IP>:8081` to `CORS_ORIGINS` only if you use the web app from another machine.
- **iOS Simulator** (macOS + Xcode): press `i`. `http://localhost:4000` works.
- **Android Emulator** (Android Studio): press `a`. Use `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000`.

Without the API the mobile app still works fully offline. Only account features need it.

Store builds use Expo's cloud build service (`npx eas-cli@latest build`). Store publishing is out of scope for this build.

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | Switching to the real thing |
|---|---|---|
| Emails (password reset) | **Console mailer**: the email is printed in the API log (`server/src/mailer.ts`) | Implement the `Mailer` interface with SMTP or an EU email API and return it from `server/src/server.ts`. Set `APP_URL` to the public app URL. |
| Sign in with Apple / Google (NFR-20) | **Mock**: the buttons sign in with the typed email, no provider contact. On when `MOCK_PLATFORM_SIGN_IN=true` (the default outside production). | Use `expo-apple-authentication` / Google Sign-In in the app to get an ID token, then verify it in `POST /auth/platform` (Apple/Google JWKS, audience = your client id) instead of trusting the email. Set `MOCK_PLATFORM_SIGN_IN=false`. The server refuses to start in production with the mock on. |
| TLS (NFR-17) | Plain `http://localhost` | Run behind an HTTPS proxy or platform. Set `NODE_ENV=production` (enables `REQUIRE_HTTPS` and `TRUST_PROXY`). Use an `https://` `EXPO_PUBLIC_API_URL`. |
| Encryption key (NFR-18) | Random dev key created in `server/.data/dev-encryption.key` (git-ignored) | Set `DATA_ENCRYPTION_KEY` (32 bytes, base64) from a secret manager. Required when `NODE_ENV=production`. |
| Database / hosting | SQLite file in `server/.data/` | Host in an EU region (NFR-27) on a persistent volume, and schedule `npm run backup --prefix server` (NFR-15). |

## Known limitations / not implemented

- **Apple/Google sign-in** is a mock (see above). Email and password accounts are real.
- **Emails** are printed to the console. No email provider is wired up.
- **Sync conflicts** are resolved per record (newest edit wins, the older version is archived in the account export). There is no field-level merge or in-app conflict viewer. Device clock skew can affect which edit counts as newest.
- The **in-progress workout is not synced** between devices, only finished workouts (by design, see D7).
- **Offline reload on web** needs the production build (`npm run web:prod`). Dev mode keeps working offline only until a reload.
- Local storage uses AsyncStorage (localStorage on web), one key per workout. Browsers limit localStorage to about 5 MB per site, which is several thousand workouts. A save failure is shown as a banner. Very large histories on web would need IndexedDB, or SQLite on the device.
- A record edited on this device while a sync is in flight can lose to a newer edit from another device without being archived (narrow case, see D9).
- Built-in **exercise names are English only**. UI text is fully translatable, but only English is included.
- The **rate limiter and session store are single-instance** (in memory / SQLite). Scaling to several API instances (NFR-34) needs a shared database (e.g. Postgres) and a shared rate-limit store.
- **Not implemented** (operational or out of scope for a local build): monitoring/alerting service integration (NFR-35: errors are logged to stdout only), separate dev/test/prod deployments and CI pipeline (TR-11/12: scripts exist, no CI config), app store release (TR-13), usability testing with real users, legal review of the privacy policy (company details are placeholders).
- Section 6 items (social, health integrations, watch app, advanced set types, cardio, progression suggestions, body measurements) are out of scope.
