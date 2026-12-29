# Deployment – remaining manual steps

The code, configuration and integrations are in place. These are the steps that need a person: they involve accounts, credentials, legal text or store review.

## 1. Backend hosting (EU) – NFR-15, NFR-16, NFR-17, NFR-18, NFR-27, NFR-34

1. **Pick an EU region** at a provider that signs a GDPR Data Processing Agreement (DPA). Examples: AWS eu-north-1 / eu-central-1, Google Cloud europe-north1, Azure, Scaleway, UpCloud or Hetzner. Record the DPA and the processor list in the privacy policy.
2. **Create a managed PostgreSQL 16+ database** in that region with:
   - encryption at rest (disk/storage encryption) enabled;
   - automated daily backups and point-in-time recovery, with retention ≥ 7 days;
   - a high-availability / standby replica (NFR-16);
   - TLS required for connections (set `DATABASE_SSL=true`).
3. **Run the container** (`apps/backend/Dockerfile`) on a managed container service with at least 2 instances behind a load balancer. The backend is stateless and scales horizontally without app changes (NFR-34). Health check: `GET /health`.
4. **TLS (NFR-17):** get a certificate for the API domain (e.g. `api.example.com`) and terminate TLS at the load balancer. Set `TRUST_PROXY=true` and `REQUIRE_HTTPS=true`.
5. **Secrets:** store them in the provider's secret manager, never in the repo:
   - `JWT_SECRET`: 48+ random bytes;
   - `DATA_ENCRYPTION_KEY`: 32 random bytes, base64. Generation commands are in `apps/backend/.env.example`.
   - Back up `DATA_ENCRYPTION_KEY` separately and securely. **Without it the stored training data can't be decrypted.**
6. **Email:** create an SMTP account (an EU-based transactional email provider) and set `SMTP_URL` and `MAIL_FROM`. Set up SPF/DKIM/DMARC for the sending domain.
7. **Environments (TR-12):** create separate *test* and *production* deployments with their own databases and secrets. Use `APP_ENV=production` for both, and point the `preview` app builds at test.
8. **Backups (NFR-15):** besides the provider's PITR, schedule `scripts/backup-db.sh` daily into encrypted EU object storage. **Do a test restore** with `scripts/restore-db.sh` into a scratch database before launch, and then every quarter.
   - After restoring from backup, re-run the deletion of any accounts deleted after the backup was taken. Keep a log of deleted user IDs for this, which holds no other personal data.
9. **Monitoring (NFR-35):**
   - send container stdout (JSON logs, with secrets and bodies redacted) to the provider's log service;
   - add alerts on 5xx rate, `/health` failures and database CPU/storage;
   - optional: create a Sentry project in the EU region (`*.de.sentry.io`) and set `EXPO_PUBLIC_SENTRY_DSN`, `SENTRY_ORG` and `SENTRY_PROJECT` for app builds.
10. **Maintenance (NFR-16):** set up a status page (or an in-app notice through a remote config). Announce planned maintenance at least 48 hours ahead.

## 2. Sign in with Apple / Google – NFR-20

- **Apple:**
  1. Enable "Sign in with Apple" for the App ID of each bundle ID: `com.example.gymlog`, `.preview` and `.dev`. Replace `com.example` via `APP_BUNDLE_ID`.
  2. Set backend `APPLE_CLIENT_IDS` to those bundle IDs.
  3. Apple requires in-app account deletion, which exists. If you use Apple's token revocation API on deletion, add an Apple private key; this isn't implemented.
- **Google:**
  1. In Google Cloud Console, create an OAuth *Web* client, an *iOS* client and an *Android* client. The Android client needs the SHA-1 of the EAS/Play signing key.
  2. Set these in the EAS environment:
     - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`;
     - `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`;
     - `GOOGLE_IOS_URL_SCHEME`, the reversed iOS client ID. The Google config plugin is only enabled when this is set.
  3. Set backend `GOOGLE_CLIENT_IDS` to the web client ID (and the iOS client ID).
  4. Configure the OAuth consent screen and get it verified.

## 3. App store setup and release – TR-13, NFR-28

1. **Accounts:** create an Apple Developer Program account and a Google Play Console account (organisation accounts).
2. **EAS:**
   - create an Expo account and run `npx eas-cli@latest init` in `apps/mobile` (sets `EAS_PROJECT_ID`);
   - set the per-profile env vars in EAS. `EXPO_PUBLIC_API_URL` must be `https://…` for preview and production builds; the config refuses anything else.
3. **Signing:** let EAS manage the iOS certificates and provisioning profiles and the Android upload keystore. Enrol in Play App Signing.
4. **Icons and splash:** replace the placeholder assets in `apps/mobile/assets/` with the final branding.
5. **Builds:**
   - `npx eas-cli@latest build --profile preview --platform all` for internal testers;
   - `--profile production` for release builds;
   - submit with `npx eas-cli@latest submit`.
6. **Beta testing:** release through TestFlight (external testing needs Beta App Review) and a Google Play closed testing track before public release. Use these builds for the usability test with real gym-goers (acceptance criterion 5).
7. **Store listings:**
   - **Apple App Privacy questionnaire:** data linked to the user = Fitness (training/bodyweight) and Email; Crash data not linked, opt-in. No tracking. An iOS privacy manifest is already in `app.config.ts`.
   - **Google Play Data safety form:** the same categories; data encrypted in transit; users can request deletion in-app and via a web form (Play requires a web deletion URL, see below).
   - **Health-related apps:** Google Play's Health apps declaration. Apple guideline 5.1.3 forbids using health data for advertising; the app doesn't.
   - Age rating, screenshots, description, support URL.
8. **Release iOS and Android at the same time** (section 2.4): use phased release on iOS and a staged rollout on Play, and start both on the same day.

## 4. Legal and privacy – NFR-24, NFR-25, NFR-26, acceptance criterion 6

1. Have the privacy policy draft (`docs/privacy-policy.md`) reviewed by someone qualified in GDPR. Fill in the controller details, the hosting and email processors, and the DPO contact if one is needed.
2. Publish it at a stable URL and set `EXPO_PUBLIC_PRIVACY_POLICY_URL`. Link it in both store listings.
3. **Account deletion web page:** Google Play requires a web page where users can request deletion without the app. A simple form or email address handled through the same `DELETE /v1/me` process is enough.
4. Write a Record of Processing Activities (Art. 30) and a short DPIA, since training/bodyweight data may count as health data. Document the lawful basis: explicit consent (Art. 9(2)(a)), which the app records at account creation.
5. Decide a retention period for archived sync conflicts (currently kept until account deletion), and document it.

## 5. Security review before release – NFR-23

1. Do an OWASP MASVS / Mobile Top 10 review of a production build. Optionally include an external penetration test of the API.
2. Make sure CI passes, including `npm audit --audit-level=high`. Merge Dependabot PRs regularly, and upgrade the Expo SDK with `npx expo install --fix`.
3. Moderate `npm audit` findings remain in development/build tooling (Expo CLI internals, Jest), not in code shipped to the device or the server. Review them at each SDK upgrade.

## 6. Running the full end-to-end acceptance on devices

The scenario in acceptance criterion 2 is automated in `apps/backend/test/sync.test.ts`. It uses two simulated devices that run the real store and sync code. Repeat it by hand on real phones:

1. Build a development or preview build: `npx eas-cli@latest build --profile development`.
2. Install it on two phones.
3. Turn on airplane mode on phone A. Create a template, log a workout, and finish it.
4. Turn the network back on. Create an account on phone A. Then sign in on phone B and check History and Progress.
