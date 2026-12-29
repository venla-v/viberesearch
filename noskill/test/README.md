# Gym Log

A fast, simple, free workout log for iOS and Android. It works offline first.

- Plan workout templates from a built-in exercise library, or add custom exercises.
- Log sets quickly at the gym. Each new set is pre-filled with last time's numbers.
- Browse your history and follow your progress: workouts per period, durations, sets and reps, bodyweight, top-set weight and estimated 1RM.
- See a clearly labelled progress prediction.
- An account is optional. It backs up your data and syncs it between devices.

The requirements are in [`docs/requirements.md`](docs/requirements.md). These docs cover the rest:
- [`docs/requirements-status.md`](docs/requirements-status.md): what's implemented and where.
- [`docs/decisions.md`](docs/decisions.md): why things are built the way they are.
- [`docs/deployment.md`](docs/deployment.md): what's left to do by hand for production.

## Repository layout

```
packages/core     Shared TypeScript: domain types, exercise library, units, statistics, 1RM and
                  prediction, CSV export, the offline-first SQLite store, and the sync protocol + client.
apps/backend      Node.js API (Fastify + PostgreSQL): accounts, sessions, Apple/Google sign-in,
                  password reset, encrypted sync storage, GDPR export and deletion.
apps/mobile       Expo (React Native) app with Expo Router.
scripts/          Database backup and restore.
docs/             Requirements, status, decisions, deployment, privacy policy draft.
```

## Requirements

- Node.js **22.5 or newer** (developed on Node 26). Tests use the built-in `node:sqlite`.
- For running the app:
  - an iOS simulator (macOS with Xcode) or an Android emulator/device; or
  - an EAS account for cloud builds.
- The app needs a **development build**, not Expo Go, because it includes native modules (Google sign-in, Sentry).
- Docker is optional.

## Setup

```bash
npm install
```

## Run the backend locally

No database installation is needed. Without `DATABASE_URL`, the backend uses an embedded Postgres (PGlite) stored in `apps/backend/data/`.

```bash
cp apps/backend/.env.example apps/backend/.env   # optional; defaults work for development
npm run backend:dev                               # http://localhost:3000, health check at /health
```

In development, password-reset emails are printed to the server log instead of being sent.

To run against a real Postgres with Docker:

```bash
docker compose up --build
```

This runs Postgres 17 and the backend on port 3000.

## Run the mobile app

```bash
cp apps/mobile/.env.example apps/mobile/.env
```

Set `EXPO_PUBLIC_API_URL` in that file:
- Android emulator: `http://10.0.2.2:3000`
- iOS simulator: `http://localhost:3000`
- a physical phone: `http://<your-computer's-LAN-IP>:3000`

Then build and start the app on a simulator or emulator. The first run makes a development build:

```bash
cd apps/mobile
npx expo run:ios        # or: npx expo run:android
```

Or build in the cloud:

```bash
npx eas-cli@latest build --profile development --platform android
npm run mobile:start      # start Metro afterwards
```

### Quick preview in a browser (no simulator needed)

```bash
npm run web -w @gym/mobile   # http://localhost:8081
```

This is for local development only. The real targets are iOS and Android. In the browser, login tokens are kept in `localStorage` rather than secure storage.

The app is fully usable without the backend and without an account. Everything is stored on the device. To try sync, go to **Settings → Create account**.

## Test

```bash
npm test          # all suites: core (Vitest), backend (Vitest + embedded Postgres), mobile (Jest)
npm run typecheck # TypeScript in every package
npm run lint      # ESLint (mobile)
```

The test suites cover:
- **Core:** the exercise library, units, 1RM, every statistic, the prediction rules, CSV, and the real SQLite store (templates, workouts, pre-filling from previous results, resuming after a restart).
- **Backend:**
  - registration, login, sessions (rotation, reuse detection, expiry, revocation), password reset, Apple/Google token verification and HTTPS enforcement;
  - sync conflicts, user isolation, encryption at rest, restore and resync, and GDPR export and deletion;
  - the end-to-end acceptance scenario: a template and an offline workout synced to a second device, with history, statistics, previous results and prediction checked there.
- **Mobile:** set logging (one-tap completion, lb input), accessibility of the charts, and the completeness of the translation file.

To check that the app's JavaScript bundles build for both platforms without a device:

```bash
cd apps/mobile && npx expo export --platform android && npx expo export --platform ios
```

## Configuration

All endpoints and keys come from environment variables. See:
- `apps/backend/.env.example` for the server (database, secrets, SMTP, Apple/Google client IDs, HTTPS);
- `apps/mobile/.env.example` for the app (API URL, privacy policy URL, Google client IDs, Sentry DSN).

Real secrets are never committed. Production setup is described in [`docs/deployment.md`](docs/deployment.md).
