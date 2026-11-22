# 15 — Recommended delivery sequence for an existing React project

**Goal:** make actual progress on working software in this repo, rather than generate a large pile of speculative replacement code. The agent should proceed through phases using tests after each milestone. If an external permission blocks one path, record it and work on independent areas.

## Phase 0 — Protect current work

- Inspect current branch, status, package scripts, source files, nested React components and all original images. Preserve changes and avoid overwriting the owner's work.
- Save baseline screenshots for desktop/mobile and run build/lint tests. Make `01_EXISTING_PROJECT_AUDIT.md` findings concrete in `IMPLEMENTATION_STATUS.md`.
- Reconfirm actual owner project path/repo, never assume a previous example repo is this app.

## Phase 1 — Wire app shell and component tree

- Mount existing `<PersonalSpace />` as visible shell. Inventory its children.
- Routes: Plan/Goals/Workspace/Lifestyle/Inbox and all contextual subtabs, settings/utilities, distinct editor tabs, splash/auth/PIN. Preserve CSS.
- Wire navigation, global search opening, profile/notifications/help/assistant, responsive states and local demo controls to real handler layers (even if backend pending). Remove no-op click handlers.

## Phase 2 — Neon + backend + authentication

- Run official Neon CLI per `05_NEON_CLI_DATABASE_SETUP.md`: owner browser auth, reuse/create Free project, link, dev branch, server-only secrets, migrations.
- Add/reuse a secure backend API and authentication. Verify two-user isolation and session sign-in/out. Don't expose database URL in browser.
- Save README and nonsecret env template, run DB smoke test.

## Phase 3 — First real vertical slice: Tasks + Calendar

- Real task CRUD, priority, due/scheduled separation, quick capture, project link, checklist, complete/history, basic recurrence. Verify Calendar projection, reload persistence, phone UI, errors and authorizations.
- Then expand to task chains/routines/automations without breaking previous features.

## Phase 4 — Goals and achievement engine

- Bucket List with optional dates, milestone CRUD, linked tasks/project, completion memories, earned/locked achievements, calendar linkage and once-only awards. Tests.

## Phase 5 — Workspace/editor storage

- Type chooser, separate document routes, real text-based saving/versioning, document tab state, App Drive folder/file metadata, safe private binary storage where free/configured, trash and downloads.
- Implement/edit each format's supported features; keep DOCX/XLSX fidelity warnings, preserve originals and mobile usability. Third-party Drive later after provider OAuth available.

## Phase 6 — Lifestyle

- Preset CRUD, active workout sessions, nutrition by date with real photos if object storage exists, measurements, planned-day streak and history, notifications. Tests.

## Phase 7 — Assistants, notifications, sync, integrations

- Max/Badi original assets, companion switching, deterministic command parsing, review/action cards, server mutation and real Undo.
- Notifications/activity; sync mode settings, conflict handling, queued local drafts. Gmail/Google Drive/Notion only after user-owned OAuth configuration and real tests; otherwise honest blocked states. No paid AI service.

## Phase 8 — Security hardening, startup PIN and vault

- Real session-gated splash/auth/PIN, cooldown, recovery and private screen protection.
- Vault locked and unreachable until separately audited encryption, fresh verification, server permissions and rate limits. **Do not leave an insecure vault usable.**

## Phase 9 — Audit and handoff

- Tests from `14_TESTS_ACCEPTANCE.md`; control matrix no dead buttons; check responsive and theme states; final status of working vs partial vs external blocked, Neon free resources and user actions.
- Clean README: install/run, login setup, Neon env, migrations, seed, test, deployments and known limitations. No assertion of full DOCX/XLSX/Gmail/AI/native capability without proof.

## Definition of Done (per feature)

A feature counts as completed only when it uses the original React component (or documented refactor), its visible actions are wired, persisted appropriately, server scoped by owner, loading/error/undo/empty states are real, reload works, and at least a smoke test passes. For provider-dependent features, `blocked with truthful UI` is the safe interim outcome, not pretend success.
