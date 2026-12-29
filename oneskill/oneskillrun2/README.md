# GymLog – gym workout app

A fast, offline-first training log. You plan workouts as templates, log sets between exercises with last time's numbers already filled in, and follow your progress with statistics and a trend-based prediction. It works fully without an account. An optional account backs up and syncs your data across devices.

The specification is `workoutapp_requirementsdocument.md`. Design decisions are in `DECISIONS.md`.

## Tech stack

| Part | Technology |
|---|---|
| Mobile + web app (`app/`) | Expo SDK 58 (React Native 0.88, React 19), TypeScript, Expo Router, react-native-web, Zustand + AsyncStorage (on-device database), react-native-svg (charts), expo-secure-store |
| Backend (`server/`) | Node.js 24+ running TypeScript natively, Express 5, built-in `node:sqlite`, `jose` (Apple/Google ID-token verification) |
| Tests | Vitest (app core logic), `node:test` (API), Playwright (browser acceptance walkthrough in `e2e/`) |

```
app/      Expo app (iOS, Android, web)
  src/core/     pure domain logic: logging, history, stats, 1RM, prediction, sync merge, CSV (fully unit-tested)
  src/app/      screens (Expo Router file-based routes)
  src/components, src/state, src/sync, src/i18n, src/theme
server/   REST API: auth, sync, account export/deletion
e2e/      Playwright walkthrough of the acceptance criteria
```

## Prerequisites

- **Node.js 24 or newer** (developed and tested with Node 26.15.1) and **npm 11** (tested with 11.21). The server needs Node's built-in TypeScript support and `node:sqlite`.
- A modern desktop browser (Chrome, Edge, Firefox or Safari) for the web version.
- Optional, for native: the **Expo Go** app on a phone, or Xcode (iOS Simulator, macOS only) or Android Studio (Android Emulator).

## Run the local web version

Use two terminals, starting from the repository root.

**Terminal 1 – backend (needed only for accounts and sync; the app works without it):**

```bash
cd server
npm install
npm start
```

The API listens on http://localhost:4000 (check with `curl http://localhost:4000/health`). No configuration is needed. On first start it creates `server/data/gymlog.db` and a development encryption key in `server/data/.dev-encryption-key`. To change settings, copy `server/.env.example` to `server/.env`.

**Terminal 2 – app (web):**

```bash
cd app
npm install
npm run web
```

**Open http://localhost:8081** in your browser.

You can also run `npm run install:all`, then `npm run server` and `npm run web` from the repository root.

### Trying the core features in the browser

1. **Workout → New template.** Name it, then use *Add exercise* (search or filter by muscle group, or create a custom exercise) to add exercises. Set the planned sets, reps and weight.
2. **Start** the template, or *Start empty workout*. Adjust the weight and reps, then tap the big ✓ to mark each set done. Add, remove or reorder exercises and sets, and add notes. *Save as template* turns the workout into a template. Reload the page mid-workout and the workout is still there (*Resume workout*).
3. **Finish**: the workout is saved to **History**, where you can view, edit or delete it. Start the same exercise again and you see "Last time: …", with the sets filled in from last time.
4. **Statistics**: pick a time range and see workouts, durations, sets and reps (overall or per exercise), bodyweight (log entries here) and per-exercise progress as top set and estimated 1RM. A prediction, marked "Estimate only", appears once an exercise has at least 4 sessions over 14 or more days.
5. **Offline**: stop the backend, or use DevTools → Network → *Offline* after the page has loaded. Every workout feature keeps working. When the connection comes back, sync runs automatically.
6. **Settings**: kg/lb, rest timer, *Create account* / *Sign in* (data already on the device is uploaded and merged), *Forgot password?*, *Sync now*, CSV/JSON export, privacy policy, delete account or delete local data.

**Password reset code / emails:** emails are printed in the **server terminal** (look for `=== EMAIL (console stand-in) ===`).

## Running the tests

```bash
# from the repository root (after npm run install:all)
npm test              # app core-logic tests (Vitest) + API tests (node:test)
npm run typecheck     # TypeScript for app and server
```

Or separately: `cd app && npm test` (63 tests: logging, history and previous results, statistics, estimated 1RM, prediction, sync merge, CSV, i18n) and `cd server && npm test` (20 tests: auth, password reset, session expiry and revocation, rate limiting, sync and conflict resolution, user isolation, encryption at rest, export and deletion). Lint the app with `cd app && npx eslint src`.

**Browser acceptance walkthrough (optional).** It creates a template, logs a workout offline, checks history, previous results and statistics, signs up and syncs, signs in on a second "device", resets the password, exports, and deletes the account:

```bash
# server must write its output to server/server.log so the test can read the reset email:
cd server && npm start > server.log 2>&1 &
cd app && npm run web &            # wait until http://localhost:8081 responds
cd e2e && npm install && npx playwright install chromium && npm test
```

Screenshots are written to `e2e/screenshots/`.

## Running on iOS / Android

The app uses only modules that ship with **Expo Go**, so no native build is needed:

```bash
cd app
npm start            # then scan the QR code with Expo Go (Android) or the Camera app (iOS)
npm run ios          # iOS Simulator (macOS + Xcode)
npm run android      # Android Emulator (Android Studio)
```

For sync from a simulator or phone, point the app at your backend by creating `app/.env` (see `app/.env.example`):

- iOS Simulator: `EXPO_PUBLIC_API_URL=http://localhost:4000` (the default)
- Android Emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000`
- Physical phone: `EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:4000`

Restart `npm start` after changing `.env`. To build store binaries, use EAS Build (`npx eas-cli@latest build`). Bundle ids are placeholders (`com.example.gymlog`) in `app/app.json`.

Native builds were checked only for successful bundling (`npx expo export -p ios -p android`). This environment has no simulator, so they have not been run on a device.

## Local stand-ins and how to switch to real providers

| Feature | Local stand-in | Switching to real |
|---|---|---|
| Emails (password reset) | `ConsoleMailer` prints to the server log (`MAIL_MODE=console`) | Implement the `Mailer` interface in `server/src/mailer.ts` with your provider (SES, Postmark, SendGrid…) and select it in `server/src/index.ts` |
| Sign in with Apple / Google | `OAUTH_MODE=mock`: the app's "Continue with Google/Apple" asks for an email and sends a `mock:<email>` token | Set `OAUTH_MODE=real` and `GOOGLE_CLIENT_IDS` / `APPLE_CLIENT_IDS` on the server, which then verifies real ID tokens against Google's and Apple's keys. In the app, obtain the ID token with `expo-apple-authentication` / `expo-auth-session` and pass it to `signInWithProvider()` (`app/src/sync/account.ts`). Mock mode is refused when `NODE_ENV=production`. |
| Encryption key | Generated into `server/data/.dev-encryption-key` | Set `DATA_ENCRYPTION_KEY` (32 bytes, base64) from a secret manager. Required in production. |
| TLS | Plain HTTP on localhost | Run behind an HTTPS reverse proxy, or set `TLS_CERT_FILE` / `TLS_KEY_FILE`. Build the app with an `https://` `EXPO_PUBLIC_API_URL`. |
| Database / backups | SQLite file; `npm run backup` writes a snapshot to `server/backups/` | Schedule `npm run backup` (for example with cron) and store the snapshots and the key off-site. Restore by stopping the server and copying a snapshot over `DATABASE_PATH`. For scale, move the `records` and `users` tables to Postgres. |

No secrets are committed. Configuration templates are `server/.env.example` and `app/.env.example`.

## Known limitations and requirements not implemented

All **Must** requirements are implemented. Of the Should/Could items, FR-5, FR-14, FR-15, FR-16, FR-20, FR-22 and FR-34 are implemented. Limitations:

- **Social sign-in (NFR-20):** server-side verification is implemented, but the app has no native Apple/Google sign-in flow yet. Locally it uses the mock described above.
- **Emails** are only printed to the console.
- **The web version has no service worker.** It works offline once loaded, but reloading the page needs the dev server. (The native apps work fully offline.)
- **Sync on native** reconnects through a 60-second interval and app-foreground triggers rather than a network-status listener.
- **Conflicts:** concurrent edits of the same workout or template on two devices keep both copies ("… (conflict copy)"). Bodyweight, settings and custom exercises use last-write-wins.
- **Infrastructure items are documented, not provisioned:** TR-12 (separate dev/test/prod environments), TR-13 (store distribution and beta), NFR-15/16 (scheduled backups, high availability), NFR-27 (EU hosting), NFR-35 (external error monitoring; the server writes structured JSON error logs), NFR-23 (vulnerability scanning; `npm audit` reports moderate/high advisories in Expo's transitive dev tooling).
- **The privacy policy** is a template. The controller name and contact are placeholders for the product owner and legal counsel.
- **Only English** ships (NFR-7). Strings are centralised in `app/src/i18n/en.ts` for translation.
- **Store publishing (NFR-28) and usability testing** with real users (acceptance criterion 5) are out of scope for this build.
- **Destructive actions** use confirmation dialogs (no undo). On web, the finish dialog with incomplete sets uses consecutive browser `confirm` prompts.
