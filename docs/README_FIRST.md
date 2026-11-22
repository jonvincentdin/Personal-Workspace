# Personal Space — Existing React Frontend → Connected Application

**Edition:** 2026-11-22 · **Owner:** Jon Vincent Din · **Status:** coding-agent handoff, not a claim of implementation.

## What this pack is

A detailed, repository-agnostic implementation brief for an AI coding agent that has access to the user's **existing React.js project**. The project already has many components, possibly headed by `<PersonalSpace />`, but its source/repository was **not supplied with this request**. Therefore names/paths inside the existing app must be **discovered**, never invented and reported as fact.

The agent must *integrate the existing UI*, not rebuild it. Connect real data to **Neon Postgres** through a secure backend boundary, make visible controls perform their documented actions, and add tests and a clear completion audit. User approval is needed for sign-in to Neon and for any external-provider permissions. Neon database and CLI instructions are in `05_NEON_CLI_DATABASE_SETUP.md`.

## Read in this order

1. `MASTER_IMPLEMENTATION_PROMPT.md` — paste the text into Cursor, Claude Code, Codex, or another coding agent running **inside the actual project**.
2. `AGENTS.md` — repository-scoped persistent agent rules; copy to repo root if compatible with existing instructions.
3. `01_EXISTING_PROJECT_AUDIT.md` — **mandatory first operation**.
4. `02_INFORMATION_ARCHITECTURE.md` — five workspaces and complete route hierarchy.
5. `03_BUTTON_ACTION_CONTRACTS.md` — what buttons, inputs, tabs, dialogs, menus, and statuses must do.
6. `04_FRONTEND_INTEGRATION.md` — wiring component tree, hooks, services and API.
7. `05_NEON_CLI_DATABASE_SETUP.md` — verified Neon CLI setup, migrations, secrets, free-only policy.
8. `06_DATABASE_MODEL.md` and `07_API_CONTRACTS.md` — domain and backend design.
9. `08_BUSINESS_RULES.md` — recurrence, task chains, routines, goals, sync, notifications, achievements.
10. `09_WORKSPACE_FEATURES.md` — module-by-module product behavior and acceptance.
11. `10_EDITORS_FILES.md` — type-specific editors, App Drive, imports, Google Drive.
12. `11_MAX_BADI_AI.md` — original assets, assistant intent, safe AI action proposals.
13. `12_SPLASH_AUTH_PIN_SECURITY.md` — startup, actual auth, PIN, private vault.
14. `13_EXTERNAL_SERVICES.md` — Gmail, Google Drive, Notion, reminders and integration boundaries.
15. `14_TESTS_ACCEPTANCE.md` — automated and manual quality gates.
16. `15_IMPLEMENTATION_PHASES.md` — sequencing and definition of done.
17. `16_DESIGN_AND_UI_STATES.md` — retain existing visual system, responsiveness and feedback.
18. `templates/FEATURE_AUDIT_TEMPLATE.md` — agent fills out status for each existing UI control.
19. `references/` — earlier product specification and layout reference screenshots **only**, subordinate to current implementation contract.

## Order of authority

1. Explicit user request, and requirements of safe secret-handling/authentication.
2. Current implementation contract (this folder: MASTER, AGENTS, 01–16, templates).
3. **Actual existing repository** and its installed library/version constraints (must not casually replace architecture or visual UI).
4. Original full app feature brief in `references/ORIGINAL_PRODUCT_SPEC.md` and mascot requirements in `references/ORIGINAL_MAX_BADI_SPEC.md`.
5. Generated screen PNGs (layout inspiration only, not React source).

The older `FRONTEND_ONLY_REACT_JS_RULES.md` described a **previous phase** and is intentionally **superseded**. Do not let its “no backend” clause override this new Neon-connected phase.

## Assets not actually available in this handoff

`Max_Badi_Chibi_Asset_Pack_v1.zip` and `Generated_Asset_Usage_Guide.md` were referenced in earlier specs but were not included as actual source artwork in this chat. **First search the user's existing repository for the authentic PNG/WebP/GIF assets.** If absent, report missing filenames and preserve placeholder slots. Never use dog lookalikes, stock photos, or flatten the generated screenshots to fake assets.

## Constraints

- Keep existing React JSX/JS if that is the repo's language; do not rewrite the app in Next.js without explicit approval.
- Neon holds application data. Browser React code must never contain Postgres connection strings, Neon API keys, or server secrets.
- All external resources must stay **free-only**: no card, paid API, trial, paid credits or silent upgrade. If something cannot be done free/securely, deliver an honest disabled state and record the blocker.
- Project must stay buildable at each integration milestone.
- Do not convert a demo into something claiming security until backend checks, encryption and tests exist.

## End-state handoff

Agent must provide repo audit, a list of reused components, Neon project/branch identifiers (non-secret), migrations applied, endpoints wired, feature/control audit with `working / partial / blocked`, demo steps, test results, security notes, and a short list of tasks requiring owner participation.
