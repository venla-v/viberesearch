# LiftLog: gym workout app

LiftLog is a fast, simple training log. You can plan workouts as templates, log sets between exercises, see last time's numbers pre-filled, and follow your progress with statistics and a trend-based prediction. It works fully **offline and without an account**. An optional account backs up your data and syncs it between devices.

This is one codebase for **iOS, Android and the web**, plus a small backend API. The requirements are in [`workoutapp_requirementsdocument.md`](workoutapp_requirementsdocument.md), and the design decisions are in [`DECISIONS.md`](DECISIONS.md).

## Tech stack

| Part | Technology |
| --- | --- |
| App (`app/`) | Expo SDK 58 (React Native 0.88, React 19), TypeScript, Expo Router, zustand, AsyncStorage (localStorage on web), react-native-svg charts |
| Backend (`server/`) | Node.js ≥ 24 (built-in TypeScript type stripping), Express 5, built-in `node:sqlite`, scrypt password hashing, AES-256-GCM encryption at rest |
| Tests | Jest (jest-expo) for app logic and store, `node:test` for the API, optional Playwright end-to-end acceptance test (`e2e/`) |

```
app/      mobile + web app (src/core = pure, tested domain logic; src/app = screens; src/store = state, storage, sync)
server/   REST API: auth, sync, export, account deletion, backups
e2e/      optional browser test of the acceptance criteria
```

## Prerequisites

- **Node.js 24 or newer** (developed with Node 26.15) and **npm 10 or newer**
- A modern desktop browser (Chrome, Edge, Firefox or Safari)
- Optional, for phones: the Expo Go app, or Xcode 26+ (iOS simulator, macOS only) or Android Studio with an emulator

## Run the local web version

Use two terminals, starting from the repository root.

**Terminal 1: backend API** (only needed for accounts and sync; the app works without it)

```bash
cd server
npm install
npm start
```

The API listens on http://localhost:4000. Check it with `curl http://localhost:4000/health`. Configuration is optional: copy `server/.env.example` to `server/.env` to change anything. In development an encryption key is generated automatically into `server/data/`.

**Terminal 2: web app**

```bash
cd app
npm install
npm run web
```

Then open **http://localhost:8081** in your browser.

Notes:
- The first bundle takes about 20–60 seconds. Press `Ctrl+C` to stop.
- To try statistics and the prediction straight away, open **Settings → Add sample data (development)**. This adds 12 weeks of workouts and bodyweight entries.
- The app talks to `http://localhost:4000` by default. To change it, copy `app/.env.example` to `app/.env` and set `EXPO_PUBLIC_API_URL`.

### Offline use in the browser

- **Development server:** once the page has loaded, every screen works with the network switched off, including starting, logging and finishing a workout. Everything is stored in the browser's localStorage. Changes sync automatically when the connection returns, and you can also use Settings → Sync now.
- **Production build, which can also be reloaded while offline thanks to a service worker:**
  ```bash
  cd app
  npm run build:web      # writes app/dist
  npm run serve:web      # serves it on http://localhost:8081
  ```

## Run the tests

```bash
cd server && npm test          # API tests: auth, sessions, reset, sync and conflicts, encryption, export, deletion
cd app && npm test             # core logic: logging, history and previous results, statistics, 1RM, prediction, CSV, sync, store persistence
```

You can also run both from the repository root with `npm test`. Type checks: `npm run typecheck` in `server/` and `app/`.

**Optional end-to-end acceptance test.** With the backend and web app running as above:

```bash
cd e2e
npm install
npm run setup      # downloads Chromium for Playwright (on Linux, `sudo npx playwright install-deps chromium` may be needed)
npm test
```

It runs this flow in a real browser:

1. Sign up and create a template.
2. Go offline, complete a workout, and see it in history.
3. Come back online and check statistics.
4. Sync, then sign in on a "second device" and see the data.
5. Repeat the workout and check that previous results are pre-filled, with a PR badge for a new best.
6. Discard with undo, switch to lb, and check that the prediction is hidden until there is enough data.
7. Delete the account end to end.

## Run on iOS or Android

```bash
cd app
npx expo start          # then press i (iOS simulator), a (Android emulator), or scan the QR code with Expo Go
```

- On a **phone or Android emulator**, `localhost` does not point to your computer. In `app/.env`, set `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000` for the Android emulator, or `http://<your-computer-LAN-IP>:4000` for a physical device. Then restart Expo.
- For native builds: `npx expo run:ios` / `npx expo run:android` (needs Xcode or Android Studio), or cloud builds with `npx eas-cli@latest build`.
- The native targets use the same code, but they were **not run on a simulator in this build environment**. Only the web target and the automated tests were verified here.

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | Switching to a real provider |
| --- | --- | --- |
| Password reset emails (FR-32) | Printed to the **backend console** (`===== EMAIL (console mailer) =====`). Open the link it shows, or paste the code under Sign in → Forgot password → "I have a reset code". | Implement the `Mailer` interface in `server/src/mailer.ts` (for example with nodemailer/SMTP or an email API) and pass it to `createApp` in `server/src/index.ts`. |
| Apple / Google sign-in (NFR-20) | **Simulated**: on the sign-in screen, enter any email and press "Continue with Google/Apple". This is enabled while `AUTH_MOCK_OAUTH=true`, which is the default outside production. | In `/auth/oauth/:provider` (`server/src/app.ts`), verify the provider's ID token (Google's or Apple's JWKS, audience = your client ID) and use its `sub` as the identity subject. In the app, get the ID token with `expo-apple-authentication` or Google Sign-In. Set `AUTH_MOCK_OAUTH=false`. Production refuses to start with the mock on. |
| Encryption key (NFR-18) | Auto-generated `server/data/dev-encryption.key` | Set `DATA_ENCRYPTION_KEY` from a secret manager. Production refuses to start without it. |
| TLS (NFR-17) | Plain HTTP on localhost | Set `TLS_CERT_FILE` and `TLS_KEY_FILE`, or run behind a TLS-terminating proxy or load balancer. Point the app's `EXPO_PUBLIC_API_URL` at the `https://` URL. |
| Database and hosting (NFR-15/16/27, TR-12) | SQLite file in `server/data/` | Run in an EU region. Schedule `npm run backup` (and keep the encryption key with the backups). Use separate `.env` files or deployments for development, test and production. |
| Crash reporting (NFR-35) | Errors are logged to the console (the app's error boundary and the server's error handler) | Hook a reporter such as Sentry into `ErrorBoundary` in `app/src/app/_layout.tsx` and the server error handler, with consent where required (NFR-26). |

## Server operations

```bash
cd server
npm run backup                       # online snapshot to server/data/backups/
npm run restore -- <backup.sqlite>   # stop the server first; the old database is kept as *.before-restore-*
```

## Feature overview

- **Templates**: create, rename, add, reorder and remove exercises, planned sets and target reps/weight, duplicate, delete with undo. Workouts based on a template are kept when it is deleted.
- **Exercise library**: 35 built-in exercises across 10 muscle groups, searchable and filterable, plus custom exercises.
- **Workout**: start from a template or empty. Add, reorder and remove exercises. Log, edit and delete sets (with undo). Tick a set to complete it. Start, end and duration are recorded automatically. Finish or discard (with undo). The workout survives closing the app or a reload. Optional rest timer, notes, PR badges, and save as template.
- **History**: browse, view, edit (sets, exercises, times, notes) and delete past workouts. Each exercise has its full history.
- **Statistics**: workouts per week, month or year; durations; sets and reps overall and per exercise; bodyweight log and graph; top-set and estimated 1RM progress; a prediction for both metrics, marked as an estimate. Time ranges are week, month, 6 months, year and all time.
- **Account**: optional sign-up and sign-in, sign-out, forgot password and reset, change password, automatic background sync, kg/lb, export (CSV and JSON), and account deletion (server and device).
- **Accessibility and UX**: touch targets of at least 48 px, light and dark mode, WCAG AA colours, screen-reader labels and chart summaries, meaning never shown by colour alone, a desktop sidebar layout, and confirmations or undo for destructive actions.

## Known limitations and requirements not implemented

- **Real Apple/Google sign-in and email delivery** use local stand-ins (see above).
- **Native iOS and Android** were not run on simulators or devices here. Publishing (NFR-28, TR-13) and real-user usability testing (acceptance criterion 5) are out of scope for this build.
- **Sync conflicts** are resolved per record: a whole workout or template is the unit. Two devices editing different sets of the same workout produce a "conflict copy" workout rather than a field-level merge, so no data is lost but the user picks which copy to keep.
- **Web storage** uses localStorage (about 5 MB per site), which is enough for several years of typical logging. Clearing the browser's site data deletes local, unsynced data.
- **Rate limiting and sessions** are kept in one server process and its SQLite database. Scaling to many servers (NFR-34) would need a shared database such as Postgres and a shared rate-limit store.
- **The privacy policy** is a draft with `[placeholders]` for company details and needs legal review. Server-side backups are not expired automatically; the policy's "30 days" retention has to be set up in operations.
- **Text translation**: only English ships. The structure supports more languages (see `app/src/i18n/`).
- **Dependency checks** (NFR-23): run `npm audit` in `app/` and `server/` before releases. A CI workflow (`.github/workflows/ci.yml`) runs type checks, tests and the web build.
