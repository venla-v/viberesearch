# CLAUDE.md

## Project
Gym workout app: a mobile app (iOS + Android) with a backend, as specified in the requirements document. That document is the source of truth for features, priorities and quality goals. Read it fully before starting.

## Working mode
- Work autonomously from start to finish. Do not ask the user questions or wait for input.
- When something is ambiguous, make a reasonable choice consistent with the requirements, then move on. Record each significant decision and its reason in `DECISIONS.md`.
- Implement all **Must** requirements. Add **Should** and **Could** items only after every Must works and is tested.
- Items in section 6 (Future considerations) are out of scope.

## Implementation freedom
You choose the framework, language, backend approach, database, libraries and project structure, within the constraints of the requirements document (sections 4 and 5). Favour simple, well-supported options.

## Skills
Some skills are installed in this environment. Before starting, list the available skills and read each one that could be relevant. Use them as much as possible: whenever a skill covers part of the task, use it rather than working without it, and follow each skill's instructions.

## Hard requirements for this build
1. **Local web version.** The mobile app must also build and run as a web app on `localhost` (for example through a cross-platform framework's web target). It must be possible to use every core feature in a desktop browser, including the offline workout flow.
2. **Offline-first.** The app works without an account and without a network, as FR-31 and NFR-12 require.
3. **Tests.** Write automated tests for core logic (logging, history and previous results, statistics, estimated 1RM, prediction), as NFR-32 requires. All tests must pass before you finish.
4. **No secrets in the repo.** Provide a `.env.example` if configuration is needed.

## README.md (required)
Include:
- A short project overview and the tech stack chosen
- Prerequisites with versions
- **Exact step-by-step commands to install dependencies and run the local web version**, including the backend if separate, and the URL to open
- How to run the tests
- How to run on iOS/Android simulators or devices, where possible
- Which features use local stand-ins (mock sign-in, console emails, etc.) and how to switch to real providers
- Known limitations and requirements that are not implemented

## Definition of done
- All Must requirements are implemented and the acceptance criteria in section 7 can be shown in the local web version (store publishing and real-user usability testing are excluded).
- Following the README commands from a fresh clone starts a working web app.
- Tests pass, and `DECISIONS.md` and `README.md` are up to date.
