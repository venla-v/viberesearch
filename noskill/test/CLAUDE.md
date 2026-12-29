# CLAUDE.md

## Project
A gym workout app for iOS and Android with a backend. The app is offline-first and free. Users plan workout templates, log sets, see their previous results and follow their progress, including statistics and a progress prediction.

**The requirements document (`docs/requirements.md`) is the source of truth.** Read all of it before you start. Requirement IDs (FR-x, NFR-x, TR-x) are referenced throughout this file.

## Working autonomously
- Nobody will answer questions during this project. Don't stop to ask. When something is ambiguous, pick the simplest option that meets the requirements, record it in `docs/decisions.md` (the decision and one line on why), and keep going.
- You choose the tech stack, architecture, libraries and design (TR-2, TR-4). Choose based on reliability, maintainability and how well the option supports offline-first sync and the security/GDPR requirements. Record each choice in `docs/decisions.md`.
- Build in priority order: all **Must** requirements first, then **Should**, then **Could** if time allows. Don't build anything listed as out of scope (section 1.2 and section 6).

## External services and secrets
- You can't create accounts, sign up for cloud services or obtain real credentials. Write the backend so it runs locally (e.g. with Docker or a local emulator), and read all endpoints and keys from config or environment variables. Commit an `.env.example`; never commit real secrets.
- Wherever production setup needs a human (app store accounts, signing, hosting, Apple/Google sign-in keys, EU data region, privacy policy hosting), build the integration, then list the remaining manual steps in `docs/deployment.md`.

## Definition of done
The project is done when the acceptance criteria in section 7 of the requirements doc are met as far as they can be verified without humans. Leave usability testing with real users and store publishing to people. Finish by writing:
- `README.md`: what the app is, how to set it up, run it and test it locally.
- `docs/requirements-status.md`: every requirement ID with its status (done / partial / not done) and where it's implemented or tested.
- `docs/decisions.md` and `docs/deployment.md` as described above.
