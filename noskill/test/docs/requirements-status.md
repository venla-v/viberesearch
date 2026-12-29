# Requirements status

**Status values:**
- **done**: implemented, and verified by automated tests where it can be.
- **partial**: implemented, but part of it needs people, accounts or devices; the reason is in the table.
- **not done**: not implemented.

**Paths:** `core` = `packages/core/src`, `backend` = `apps/backend/src`, `mobile` = `apps/mobile/src`.

**Tests:**
- `core/test/logic.test.ts` and `core/test/store.test.ts` = `packages/core/test/*`;
- `backend/test/auth.test.ts` and `backend/test/sync.test.ts` = `apps/backend/test/*`;
- `mobile/__tests__/*` = `apps/mobile/__tests__/*`.

**Automated test totals:** 27 core, 21 backend, 8 mobile. Run them all with `npm test`.

## Functional requirements

| ID | Pri | Status | Implementation | Verified by |
| --- | --- | --- | --- | --- |
| FR-1 | Must | done | `core/exercises.ts` (32 built-ins, 2–5 per muscle group, names only, search + filter); `mobile/app/exercise-picker.tsx` | logic.test "exercise library"; store.test "exercises" |
| FR-2 | Must | done | `LocalStore.createCustomExercise` / `deleteCustomExercise`; picker "Create custom exercise" | store.test "exercises" |
| FR-3 | Must | done | `LocalStore.createTemplate`, `addTemplateExercise`; `mobile/app/(tabs)/index.tsx`, `template/[id].tsx` | store.test "templates" |
| FR-4 | Must | done | `reorderTemplateExercises`, `removeTemplateExercise`, `addTemplateExercise`; up/down buttons in the template editor | store.test "templates" |
| FR-5 | Should | done | `plannedSets`, `targetReps`, `targetWeightKg` per template exercise; editable in the template editor; used to create sets | store.test "logs a workout from a template…" |
| FR-6 | Must | done | `renameTemplate`, `duplicateTemplate`, `deleteTemplate` | store.test "templates" |
| FR-7 | Must | done | `LocalStore.startWorkout({templateId?})`; "Start" / "Start empty workout" buttons | store.test "logs a workout…", "empty workout…" |
| FR-8 | Must | done | `addWorkoutExercise`, `removeWorkoutExercise`, `reorderWorkoutExercises`; exercise ⋯ menu in `workout/[id].tsx` | store.test "logs a workout…" (FR-8 section) |
| FR-9 | Must | done | `addSet`, `updateSet`, `deleteSet` (+ `restoreSet` undo); `components/SetRow.tsx` | store.test; mobile `SetRow.test.tsx` |
| FR-10 | Must | done | `completed` flag; large ✓ button | store.test; `SetRow.test.tsx` |
| FR-11 | Must | done | `startedAt` on start, `endedAt` on finish, duration derived (`stats.durationMinutes`); live timer in the workout screen | store.test (duration ≥ 1 h) |
| FR-12 | Must | done | `finishWorkout` (asks about unticked sets), `deleteWorkout` for discard, with confirmation | store.test |
| FR-13 | Must | done | Every edit is written to SQLite immediately (WAL); the active workout is found with `getActiveWorkout`; resume banner on the home tab | store.test "keeps an unfinished workout across app restarts" |
| FR-14 | Should | done | `saveWorkoutAsTemplate`; offered after finishing an empty workout, and available for any past workout | store.test "empty workout, discard, and save as template" |
| FR-15 | Could | done | In-app rest timer (toggle + duration in Settings; banner with +30 s / Skip, haptic at the end) | manual (UI only) |
| FR-16 | Could | done | Workout notes and per-exercise notes | store.test (workout notes); UI |
| FR-17 | Must | done | `workouts`, `workout_exercises` and `sets` tables; `loadFinishedWorkouts` | store.test |
| FR-18 | Must | done | `getPreviousPerformance`; shown as "Last time (date): …" plus a per-set "Last" column | store.test; backend sync.test (on a second device) |
| FR-19 | Must | done | New sets are pre-filled from the previous performance (then template targets) in `addWorkoutExerciseRaw` / `addSet` | store.test; sync.test |
| FR-20 | Could | done | `stats.beatsPersonalBest` + `getPersonalBests`; "🏆 New record: …" in text | logic.test "personal bests"; `SetRow.test.tsx` |
| FR-21 | Must | done | History tab (`listWorkouts`, paged); the workout screen edits past workouts (sets, exercises, name, notes) and can delete them. Start/end times aren't editable (see decisions). | store.test |
| FR-22 | Should | done | `getExerciseHistory`; `mobile/app/exercise/[id].tsx` | store.test |
| FR-23 | Must | done | `stats.workoutCounts` (total + buckets); Progress tab | logic.test "counts workouts" |
| FR-24 | Must | done | `stats.durationSeries`; Progress tab line chart | logic.test "durations over time" |
| FR-25 | Must | done | `stats.volumeSeries` (overall or per exercise); exercise filter chips; per-exercise card on the exercise screen | logic.test "total completed sets and reps" |
| FR-26 | Must | done | `logBodyweight` (one per date) + `bodyweightSeries`; `mobile/app/bodyweight.tsx` | logic.test; store.test "bodyweight and settings" |
| FR-27 | Must | done | `stats.exerciseSessions` / `exerciseProgress` (top set + Epley e1RM); exercise screen | logic.test "top-set weight and e1RM" |
| FR-28 | Must | done | `core/prediction.ts` (`predictExercise` for both e1RM and top set); dashed projection with an uncertainty band | logic.test "prediction"; sync.test (prediction after syncing) |
| FR-29 | Must | done | ≥ 4 sessions over ≥ 21 days (last 180 days) before it's shown; a "This is an estimate…" warning is always shown; a not-enough-data message says what's missing | logic.test "needs enough sessions…" |
| FR-30 | Must | done | `TimeRange` week / month / 6 months / year / all; `RangePicker` on every graph screen | logic.test "range start and buckets" |
| FR-31 | Must | done | Works with no account (local only); register / sign in / sign out; automatic sync | backend auth.test; sync.test acceptance scenario |
| FR-32 | Must | partial | Emailed 8-digit code flow (`/v1/auth/password/forgot`, `/reset`); app screens | auth.test "password reset". Needs a real SMTP account in production. |
| FR-33 | Must | done | `settings.units`; kg stored, lb converted (`core/units.ts`) | logic.test "units"; `SetRow.test.tsx` (lb input) |
| FR-34 | Should | done | `core/csv.ts` (sets CSV, bodyweight CSV, formula-injection safe); shared through the share sheet | logic.test "CSV export" |
| FR-35 | Must | done | `DELETE /v1/me` (asks for the password again, cascades to all tables) and local wipe | sync.test "GDPR export and account deletion" |

## Non-functional requirements

| ID | Status | Implementation / notes | Verified by |
| --- | --- | --- | --- |
| NFR-1 | done | Sets are pre-filled, so logging is usually one tap on ✓. Weight and reps fields are large; add-set copies the previous set. | `SetRow.test.tsx` |
| NFR-2 | partial | 48–56 pt targets, high-contrast palette, primary actions at the bottom | Needs a real-gym usability check |
| NFR-3 | partial | Empty states with hints, plain labels, "Start empty workout" shown first | Needs usability testing with users (acceptance criterion 5) |
| NFR-4 | done | Native stack/tabs (Expo Router), platform alerts and share sheet, light/dark themes (`userInterfaceStyle: automatic`) | Visual check on devices still recommended |
| NFR-5 | done | Confirmation for discard / delete workout, template, account, local data, bodyweight and custom exercise; Undo for deleted sets | UI |
| NFR-6 | partial | Accessibility labels, roles and states; actions for set delete; text summaries and value lists for charts; dashed predictions; records shown in text; font scaling allowed | `Charts.test.tsx`, `SetRow.test.tsx`. Needs a VoiceOver/TalkBack audit. |
| NFR-7 | done | All text in `mobile/i18n/en.ts` (i18next, plurals); locale-aware number and date formatting | `i18n.test.ts` checks every key exists |
| NFR-8 | partial | Local SQLite start, no network wait before the first screen | Needs a measurement on a mid-range device |
| NFR-9 | partial | Writes are local and serialised; screens reload from SQLite | Needs a device measurement |
| NFR-10 | partial | Indexed queries; statistics computed in one pass over loaded workouts | Not benchmarked with years of data on a device |
| NFR-11 | done | No background tasks; sync is debounced and only runs online and signed in; no GPS or wake locks | Design |
| NFR-12 | done | Offline-first store plus `SyncManager` (on start, reconnect, foreground, after edits, every 5 min) | sync.test acceptance scenario |
| NFR-13 | done | Immediate SQLite writes in transactions, WAL | store.test restart test |
| NFR-14 | done | Newest-write-wins per record, the loser is archived and exported; sets merge per record; edits made during a sync are kept | sync.test "conflicts" (3 tests) |
| NFR-15 | partial | `scripts/backup-db.sh` / `restore-db.sh`; resync after a restore | sync.test "re-push after the server is restored". Managed backups need hosting (deployment §1). |
| NFR-16 | partial | Stateless backend, health check, Docker image | Needs hosting with HA (deployment §1) |
| NFR-17 | partial | HSTS, `REQUIRE_HTTPS` enforcement, app config requires `https` outside development | auth.test "transport security". The certificate needs hosting. |
| NFR-18 | done | AES-256-GCM encryption of record data at the application level, on top of the provider's disk encryption | sync.test "encryption at rest" |
| NFR-19 | done | scrypt hashes, timing-safe comparison, no account enumeration | auth.test "registration and login" |
| NFR-20 | partial | Apple/Google ID-token verification (JWKS, issuer, audience, nonce); native buttons in the app | auth.test "Sign in with Apple / Google" (local keys). Needs Apple/Google credentials (deployment §2). |
| NFR-21 | done | Every route except auth and health requires a valid session; all queries are scoped by `user_id` | auth.test "authorisation"; sync.test "keeps users apart" |
| NFR-22 | done | Idle and absolute expiry, rotating refresh tokens, reuse detection, logout, revocation on password change or reset | auth.test "sessions" (4 tests) |
| NFR-23 | partial | CI `npm audit --audit-level=high` gate (passes); Dependabot; dependencies at current versions | Needs an OWASP Mobile Top 10 review before release (deployment §5) |
| NFR-24 | partial | Consent at sign-up, JSON export (access), deletion, privacy screen, draft policy | sync.test export/deletion. The policy must be legally reviewed and published (deployment §4). |
| NFR-25 | done | Only training data needed for the app is collected; explicit consent; no analytics; Android OS backup disabled | Design |
| NFR-26 | done | Crash reporting off by default and opt-in only; personal data stripped; logs redact bodies and tokens | Design / config |
| NFR-27 | partial | Configuration only; region chosen at deployment | deployment §1 |
| NFR-28 | partial | Privacy manifest, account deletion in the app, Sign in with Apple alongside Google | Store review needs a person (deployment §3) |
| NFR-29 | partial | Expo SDK 58 / RN 0.88 targets current iOS and Android; JS bundles build for both | Bundles verified with `expo export`. A native build needs EAS. |
| NFR-30 | done | Flex layouts, `orientation: default` (portrait primary), wrapping rows | Visual check recommended |
| NFR-31 | done | Account sync to any device | sync.test acceptance scenario (second device) |
| NFR-32 | done | Modular core, store, sync, API and UI; tests for logging, history, statistics, prediction, sync and auth | `npm test` (56 tests) |
| NFR-33 | done | Exercise library is a data table with stable IDs; prediction behind the `Predictor` interface | Design |
| NFR-34 | done | Stateless API, per-user locking only, pooled Postgres | Design |
| NFR-35 | partial | Structured JSON logs with error logging on the server; opt-in Sentry in the app | Alerting and dashboards need hosting (deployment §1.9) |

## Technical requirements

| ID | Status | Notes |
| --- | --- | --- |
| TR-1 | done | `apps/mobile` (Expo), `apps/backend` (Fastify + Postgres), REST API |
| TR-2 | done | Cross-platform Expo / React Native (see decisions) |
| TR-3 | done | SQLite on the device plus background sync (`core/db/store.ts`, `core/sync/client.ts`, `mobile/lib/syncManager.ts`) |
| TR-4 | done | Custom API that meets the section 4 requirements (see NFR rows) |
| TR-5 | done | Statistics computed on the device from stored workouts; prediction on the device |
| TR-6 | done | Least-squares trend on e1RM and top set |
| TR-7 | done | Minimum 4 sessions over 21 days |
| TR-8 | done | `Predictor` interface; the UI only uses `PredictionResult` |
| TR-9 | done | Data is kept while the account exists; cascade delete when the account is deleted (sync.test) |
| TR-10 | done | Deleting a template keeps its workouts (store.test) |
| TR-11 | done | `.github/workflows/ci.yml`: typecheck, lint, tests, backend build, iOS/Android bundles, audit, Docker build |
| TR-12 | partial | App variants plus backend `APP_ENV`; the separate hosted environments must be created (deployment §1.7) |
| TR-13 | partial | `eas.json` build/submit profiles; store accounts and beta tracks need a person (deployment §3) |

## Acceptance criteria (section 7)

| # | Status | Notes |
| --- | --- | --- |
| 1 | partial | All Must requirements are implemented and the testable ones pass automated tests. FR-32's production email delivery and the hosting-dependent NFRs need deployment. |
| 2 | done (automated) | `backend/test/sync.test.ts`, "acceptance: offline workout, then sync to another device". Repeat on real phones before release (deployment §6). |
| 3 | done | store.test and sync.test check previous results and pre-fill when repeating an exercise, on the same and on another device |
| 4 | partial | No known open bugs. Audit gate clean for high/critical. A formal security review is still needed (deployment §5). |
| 5 | not done | Usability testing with real gym-goers is left to people |
| 6 | partial | Export and deletion work end to end (sync.test). The privacy policy must be reviewed and published (deployment §4). |
