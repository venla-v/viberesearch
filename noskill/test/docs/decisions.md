# Decisions

Each entry: the decision, then why. Requirement IDs refer to `docs/requirements.md`.

## Process

- **`docs/requirements.md` is a copy of the provided `workoutapp_requirementsdocument.md`.** CLAUDE.md names `docs/requirements.md` as the source of truth; the original file is kept unchanged at the repo root.
- **No git commits were made.** The workspace wasn't a git repository and nobody asked for commits; CI config is ready for when the code is pushed.

## Architecture and stack (TR-1, TR-2, TR-4)

- **Monorepo with npm workspaces: `packages/core`, `apps/backend`, `apps/mobile`.** Domain logic, sync protocol and validation are written once and shared by the app and the server.
- **Mobile: Expo SDK 58 (React Native 0.88, TypeScript) with Expo Router.** One codebase ships iOS and Android at the same time (section 2.4). It also has mature modules for SQLite, secure storage, Apple sign-in and store builds (EAS).
- **Local database: SQLite via `expo-sqlite`, WAL mode (TR-3, NFR-13).** It's a reliable embedded database. Every edit is written immediately, so nothing is lost if the app is killed.
- **Data access goes through a small `SqlDb` interface.** It's implemented by expo-sqlite in the app and by `node:sqlite` in tests, so the real store and sync code are tested in Node without a phone.
- **Backend: a custom Node.js API (Fastify 5, TypeScript) on PostgreSQL, not a BaaS.** It runs fully locally and needs no accounts. It also gives direct control over encryption at rest, conflict handling and GDPR deletion. Postgres is available as a managed service in EU regions from every major provider.
- **Local development database: embedded PGlite when `DATABASE_URL` is empty.** Docker wasn't available, and PGlite is real Postgres compiled to WASM, so the same SQL and migrations run in tests and dev. `docker-compose.yml` is provided for a real Postgres.
- **The backend is bundled with esbuild into one file.** It runs the shared TypeScript core without a separate compile step for the package.
- **React is pinned with npm `overrides` (19.3.0).** Without the pin, peer dependencies installed a second copy of React, and two Reacts break hooks at runtime.
- **`css-select` is overridden to 7.x.** The version pulled in by `react-native-svg` has high-severity DoS advisories. The app never parses SVG/CSS strings, but this keeps the `npm audit --audit-level=high` CI gate clean.

## Sync (NFR-12, NFR-14, NFR-31)

- **Record-level sync with client-generated UUIDs, soft-delete tombstones, and per-user server versions.** It's simple, explainable and works offline indefinitely. One generic `records` table serves every entity type.
- **Clients push dirty rows first, then pull everything after their cursor.** It's one round-trip per page, and each user's syncs are serialised by locking the user row, so versions are strictly ordered.
- **Conflicts: the newest `updatedAt` wins (ties go to the higher device ID). The losing version is archived in `sync_conflicts` and included in the data export.** That's predictable and deterministic on both sides, and nothing is silently lost (NFR-14). Sets are separate records, so edits to different sets on two devices merge without conflict.
- **If a client's cursor is ahead of the server (restore from backup), the server returns `resync` and the client re-uploads all local data.** This makes restores (NFR-15) safe.
- **Sync runs after local edits (4 s debounce), at start, when the device comes online, on foreground, and every 5 minutes while open.** There is no OS background task. That meets "automatically when a connection is available" with minimal battery and data use (NFR-11).
- **Using the app without an account just leaves rows marked dirty; signing in pushes them.** Local data is attached to a new account automatically, with no migration step.
- **Sign-out syncs, warns if there are unsynced changes, then deletes local data.** Data on a shared phone stays private, and it's still in the account.
- **Built-in exercises aren't synced (fixed IDs in code); custom exercises are.** The library can be updated in an app release without data migration (NFR-33).

## Security (NFR-17..NFR-22)

- **Passwords: scrypt (N=2¹⁵, r=8) from Node's OpenSSL, parameters stored per hash.** It's memory-hard, a standard algorithm, and has no native add-on to maintain. Login timing doesn't reveal whether an account exists.
- **Sessions: 15-minute HS256 access JWTs and opaque refresh tokens (hashed in the DB) that rotate on every use.** Reusing an old refresh token revokes the session. Every request checks the session row, so revocation is immediate. Idle expiry is 30 days and the absolute limit 180 days. Password change or reset revokes other sessions (NFR-22).
- **Refresh tokens are kept in the OS keychain/keystore (`expo-secure-store`); access tokens only in memory.**
- **Synced data is encrypted at the application level with AES-256-GCM (record identity as AAD) using `DATA_ENCRYPTION_KEY`.** That gives encryption at rest (NFR-18) whatever the hosting, and backups stay encrypted. Disk encryption on the managed database is still recommended on top.
- **Apple/Google sign-in: the server verifies the provider's ID token against the provider's JWKS, issuer and configured audiences.** The app uses `expo-apple-authentication` and `@react-native-google-signin/google-signin`. A Google identity is linked to an existing account only if the email is verified.
- **Password reset uses an 8-digit emailed code (30 min, single use, 5 attempts), not a link.** It needs no deep-link or universal-link setup, and it's easy to type on a phone.
- **TLS is terminated at the hosting load balancer.** The backend sends HSTS and can refuse non-HTTPS requests (`REQUIRE_HTTPS`). The app refuses non-`https` API URLs in preview and production builds (NFR-17).
- **Rate limiting on all routes, stricter on auth routes; helmet security headers; zod validation of every request body.**
- **Account deletion asks for the password again (email accounts) and cascades to every table.**

## Privacy (NFR-24..NFR-27)

- **New accounts need explicit consent to store training data on the server.** The consent time is stored. Training and bodyweight data may count as health data (GDPR Art. 9).
- **Crash reporting (Sentry) is off unless a DSN is configured and the user opts in.** It sends no user, request, screenshot or breadcrumb payloads. There is no analytics at all (NFR-26).
- **Logs redact the Authorization header and request bodies.**
- **Android OS cloud backup is disabled (`allowBackup: false`).** Backup goes through the user's account, so health data isn't copied to an OS backup outside the user's control.
- **Data export: CSV from the device (FR-34) and full JSON from the server (GDPR access).**

## Product and UX

- **Weights are stored in kilograms; lb is a display/input conversion.** One canonical unit keeps statistics correct when the unit setting changes.
- **Prefill priority: last time's sets, then template targets, then 0 (FR-19 over FR-5).** Previous results are a Must, targets a Should. Set count is the planned sets, else last time's count, else 1.
- **Finishing with unticked sets asks whether to mark them all done or remove them.** Statistics count only completed sets, so finished workouts shouldn't keep ambiguous sets.
- **Estimated 1RM uses the Epley formula, only for 1–12 reps.** Higher-rep estimates are unreliable and would distort progress lines.
- **Prediction: least-squares line over the last 180 days, projected 8 weeks, with a ±1 standard-error band.** It's shown only with at least 4 sessions spanning at least 21 days (TR-6, TR-7). It sits behind a `Predictor` interface (TR-8).
- **Personal records (FR-20) compare a completed set with previous finished workouts (heaviest weight, most reps, best e1RM).** A first-ever set isn't called a record.
- **One bodyweight entry per date; logging again replaces it.** Duplicate same-day entries would make the graph noisy.
- **Reordering uses up/down buttons rather than drag-and-drop.** It's accessible with screen readers and one hand (NFR-2, NFR-6).
- **Deleting a set is a long press (or the accessibility action) with an Undo bar. Other destructive actions use a confirmation dialog (NFR-5).**
- **The rest timer is in-app only, with no push notifications.** It's a Could requirement, and in-app avoids the notification permission prompt.
- **Editing a past workout covers exercises, sets, name and notes, but not start/end times.** Duration is recorded automatically (FR-11). Time editing can be added with a date-time picker.
- **Statistics are computed on the device from local SQLite (TR-5).** That works offline and is fast enough for years of data. Aggregates load in a few queries.
- **i18n: i18next with one English resource file.** A test checks that every key used in the code exists (NFR-7). Numbers and dates follow the device region.
- **Charts are custom SVG (`react-native-svg`), with a text summary for screen readers and a "show values as a list" toggle.** Predictions are dashed, so meaning isn't carried by colour alone (NFR-6). This avoids a heavy chart library.
- **Tab icons are emoji glyphs.** There are no icon font or asset dependencies. They can be replaced with SF Symbols / Material icons during visual design.

## Environments (TR-12)

- **App variants `development` / `preview` / `production` via `APP_VARIANT` (EAS build profiles).** Each variant has its own bundle ID, so all can be installed side by side.
- **Backend `APP_ENV` = development / test / production.** Production refuses to start without a database URL, strong secrets and SMTP.
- **Web target is a local preview only, not a product (web is out of scope).** It lets the app be tried in a browser without a simulator. `metro.config.js` serves expo-sqlite's `.wasm` file. `src/lib/secureStore.web.ts` falls back to `localStorage` because expo-secure-store has no web version, so it is not secure. Native builds don't use either.
