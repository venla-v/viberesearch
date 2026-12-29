# Decisions

Significant choices made while building LiftLog, with the reason for each. The requirements document is the source of truth; where it left room, the choice below was made to stay consistent with it.

## Architecture and stack

| # | Decision | Reason |
|---|---|---|
| D1 | **Expo SDK 58 (React Native 0.88, TypeScript) with Expo Router** for iOS, Android and web. | One codebase for both phone platforms released together (§2.4, TR-2) plus the required localhost web build. Expo Router is what the SDK 58 template recommends and gives real URLs on web. |
| D2 | **Backend: Node.js 24+, Express 5, built-in `node:sqlite`**, TypeScript run directly by Node (type stripping, no build step). | Simple, well-supported, no native modules to compile, nothing to install besides npm packages. SQLite is plenty for a single-instance first release; the API is stateless apart from the DB, so it can move to Postgres for scale (NFR-34) without app changes. |
| D3 | **Local database = in-memory store (zustand) persisted to AsyncStorage on every change**, one storage key per collection plus one for the active workout. | Works identically on iOS, Android and web (localStorage). Writing on every change (no debounce) satisfies FR-13/NFR-13; splitting keys means logging a set only rewrites the small active-workout key (NFR-9, NFR-11). Alternative considered: expo-sqlite — its web support needs special headers and WASM, which adds risk to the required web target. |
| D4 | **All business logic lives in pure modules (`app/src/core`)** with no React or storage imports. | Testable without a device (NFR-32, TR-11) and replaceable (NFR-33, TR-8). |
| D5 | **Weights are stored in kilograms**; conversion happens only at the UI edge. | Switching units (FR-33) never rewrites data and stats stay consistent. |

## Workout logging

| # | Decision | Reason |
|---|---|---|
| D6 | **Finishing a workout keeps only sets marked done**; the finish dialog says how many will be dropped. Finishing with zero done sets is blocked with an explanation. | Pre-filled sets (FR-19) are not real until confirmed; this keeps history and statistics honest, matching how established gym logs behave. |
| D7 | **Pre-fill rule**: set count = template's planned sets, else last session's count, else 1; values copy last session's set at the same position (or its last set), then template targets, then empty. | FR-18/FR-19 with FR-5: the user only adjusts what changed. |
| D8 | **"Last time" = most recent finished workout containing the exercise**, completed sets only; an exercise appearing twice in one workout has its sets merged. | Predictable and matches "the last time the user did that exercise". |
| D9 | Editing a past workout (FR-21) saves each change immediately; sets added there are marked done. Date and duration are editable. | Consistent with the no-data-loss approach; history only contains done sets (D6). |
| D10 | **Destructive actions use a custom confirm dialog** (delete workout/template/exercise/bodyweight entry, discard workout, delete account, erase device). Deleting a single set or an exercise without done sets does not ask. | NFR-5. React Native's `Alert` has no buttons on web, so a cross-platform modal is used. Small, easily redone edits stay fast (NFR-1). |
| D11 | Deletions are **soft (tombstones with `deletedAt`)**. Deleting a template does not touch workouts (TR-10); deleting a custom exercise hides it from the library but keeps its history readable. | Deletions must sync; history must stay intact. |
| D12 | One bodyweight entry per date; logging again on the same date replaces the value. | Avoids duplicate points on the graph. |
| D13 | Rest timer (FR-15) is off by default, starts when a set is marked done, configurable 5–900 s. | "Optional" per FR-15. |

## Statistics and prediction

| # | Decision | Reason |
|---|---|---|
| D14 | **Estimated 1RM uses the Epley formula** `w × (1 + reps/30)`, 1 rep = weight, reps capped at 12. | Standard, explainable; the cap avoids inflated estimates from very high-rep sets. |
| D15 | **Top-set weight** = heaviest completed set in a session (ties: more reps). Sessions where all weights are 0 (bodyweight work) are left out of weight charts. | FR-27. |
| D16 | Time ranges: Week = last 7 days, Month = last 30 days, 6 months, Year, All time. Bars are per day (week), per week (month, 6 months), per month (year, all time). Weeks start on Monday. | FR-23, FR-30. Bucket granularity keeps charts readable. |
| D17 | **Prediction = least-squares trend line** over the last 120 days of sessions, for both e1RM and top-set weight, projected 4/8/12 weeks ahead (user choice). Shown only with **≥ 4 sessions spanning ≥ 14 days** in that window; otherwise the card explains how much more data is needed. Values are clamped at 0. | TR-6/TR-7/FR-29: simple, explainable, needs "several sessions over a few weeks". The 120-day window keeps the trend about current training. |
| D18 | The prediction is marked with an **ESTIMATE badge, a shaded "ESTIMATE" region, dashed projected lines, and a disclaimer**. | FR-29 and §2.4 (not training or medical advice). |
| D19 | The prediction sits behind a `Predictor` interface (`core/prediction.ts`), selected in one place (`defaultPredictor`). | TR-8, NFR-33. |
| D20 | **Charts are custom SVG components** (react-native-svg) rather than a chart library. Palette validated for colour-vision deficiency in light and dark mode; series also differ by marker shape and dash; each chart has a screen-reader summary and a "Show data as table" toggle; tap/drag (or hover on web) shows values. | One renderer for iOS, Android and web; NFR-6 ("no meaning by colour alone"). |

## Accounts, sync and security

| # | Decision | Reason |
|---|---|---|
| D21 | **Accounts are optional.** Without one, nothing leaves the device. Signing in or registering **merges** local data into the account (everything on the device is uploaded). Signing out keeps data on the device. | FR-31, NFR-12. Never wiping or silently dropping local data is the safe default. |
| D22 | **Sync protocol**: client pushes changed ("dirty") records; server stores each with a per-user sequence number and returns everything after the client's cursor. Sync runs on start, 3 s after a change, on reconnect and every 60 s. The active (unfinished) workout stays local until finished. | TR-3, NFR-12. Simple, resumable, and the app never waits on the network. |
| D23 | **Conflict rule**: per record, last writer (by `updatedAt`) wins; when the server refuses our edit to a **workout or template** because it has a newer one, our version is kept as a separate "(conflict copy)" record and the user is told. For settings, bodyweight and custom exercises the newer version wins. | NFR-14: predictable, and training data is never silently lost. Known limitation: relies on device clocks being roughly right. |
| D24 | **Passwords**: scrypt (N=2¹⁷, r=8, p=1, per-user salt) from Node's crypto. **Sessions**: random 256-bit bearer tokens, stored only as SHA-256 hashes, expire after 30 idle days / 180 days absolute, revoked on logout, password reset and password change. | NFR-19, NFR-22. scrypt is a proven, OWASP-recommended KDF available without native dependencies. |
| D25 | **Password reset** uses an 8-character one-time code emailed to the user (30-minute expiry, 5 attempts, single use). Responses never reveal whether an email has an account. Auth endpoints are rate-limited. | FR-32; codes are easier than links in a mobile app and avoid deep-link setup. |
| D26 | **Email is a console stand-in** (`server/src/email.ts`): messages are printed to the server log. | No secrets or external services in the repo. A real provider plugs in through the `Mailer` interface. |
| D27 | **Record payloads are encrypted at rest** with AES-256-GCM (key from `DATA_ENCRYPTION_KEY`, record identity bound as AAD). In development a key is generated into `server/data/` (gitignored); production refuses to start without one. | NFR-18, "no secrets in the repo". |
| D28 | Session token storage: **expo-secure-store** (Keychain/Keystore) on phones; `localStorage` on web. | OWASP Mobile best practice; browsers have no keychain. |
| D29 | **Sign in with Apple/Google (NFR-20) is not implemented.** | It needs developer accounts, app identifiers and OAuth secrets that cannot be created or committed here. The auth layer issues its own sessions, so adding these providers means one new endpoint that verifies the provider's ID token and calls the same `createSession`. Documented in README. |
| D30 | TLS (NFR-17) is handled by the deployment (reverse proxy / platform); the server sends HSTS when `NODE_ENV=production`. Local development uses plain HTTP on localhost. | Standard practice; certificates do not belong in the repo. |
| D31 | **GDPR**: in-app privacy policy (draft, controller details in brackets to fill in), consent text at registration, CSV export of workouts and bodyweight on the device, JSON export of all server data, account deletion that removes all server data (cascade) and erases the device, and "erase all data on this device" for users without an account. No analytics or crash-reporting SDKs are included. | NFR-24..27, FR-34, FR-35, acceptance criterion 6. The privacy policy text is English-only and not in the string table, as it is a legal document that would be translated as a whole. |
| D32 | Server backups: `npm run backup` takes a consistent SQLite snapshot (`VACUUM INTO`); restore = copy the file back. | NFR-15. Scheduling it (cron) is a deployment concern. |

## UX and accessibility

| # | Decision | Reason |
|---|---|---|
| D33 | Five tabs: Workout (start + templates), History, Stats, Exercises, Settings. The active workout is resumable from the Workout and History tabs. | NFR-3: a new user sees "Start empty workout" and "New template" on the first screen. |
| D34 | Touch targets ≥ 48 px, large "done" check buttons, AA-contrast colours, light/dark/system theme, screen-reader labels on every control, completed sets marked by ✓ and checkbox state as well as colour. Accessibility props use `aria-*` (supported on native and by react-native-web, which ignores `accessibilityState`). | NFR-2, NFR-4, NFR-6. |
| D35 | All UI strings live in `app/src/i18n/en.ts` with a `t()` helper. | NFR-7. |
| D36 | Stack screens opened directly (web reload or deep link) get a header back button to the tabs. | Found during end-to-end testing: otherwise the user could be stranded on a detail page. |
| D37 | A **"Load sample data"** button exists only in development builds (`__DEV__`). | Lets reviewers see statistics and predictions immediately; never shipped to users. |

## Process

| # | Decision | Reason |
|---|---|---|
| D38 | Tests: Jest (jest-expo) for core logic and store persistence; `node:test` for the API; a Playwright script (`e2e/`) for the section 7 acceptance flow in the browser. GitHub Actions workflow runs typecheck, lint, unit/API tests and a web export. | NFR-32, TR-11. |
| D39 | Environments (TR-12) are configuration only: `NODE_ENV`, `DATABASE_PATH`, `DATA_ENCRYPTION_KEY` and `EXPO_PUBLIC_API_URL` select dev/test/prod. | No infrastructure is provisioned in this build. |
