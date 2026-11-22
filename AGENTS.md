# AGENTS.md — Personal Space existing-code integration rules

This file is intended to be copied into the **real repository root** after checking whether an AGENTS.md already exists. If it exists, merge rather than overwrite.

## Current goal

Extend the user's existing React frontend (possibly root component `<PersonalSpace />`) into a working, Neon-backed application. Do **not** start a new design or replace the UI without specific documented reason. The current task supersedes the older frontend-only prototype phase.

## Non-negotiable instructions

1. Read `README_FIRST.md`, `MASTER_IMPLEMENTATION_PROMPT.md`, and numbered handoff specs before coding.
2. Inspect actual files (`package.json`, `src/`, routing, components, hooks, assets, tests, env). Write repo inventory and control inventory.
3. Map **every existing component** to a real route and/or purposeful shared UI. Preserve exact component names unless local refactoring is necessary.
4. Reuse styles, UX, responsive layouts and mascot artwork already present. Screenshots in `references/screen-previews/` are references, not UI images to paste into the app.
5. Maintain one source of truth for each record. Avoid parallel fake stores and backend stores that disagree.
6. Use safe Neon CLI auth and server-only credentials. Use proper migrations and a development branch. Never print secrets.
7. Do not implement secrets/auth/vault on the client only. Scope all owner data in the server.
8. User requires **free-only** services and packages; refuse anything needing billing/card/trial/paid credits.
9. Label mock/blocked functionality. A successful toast must correspond to a verified successful action.
10. Use clean, reversible changes, scoped commits if possible, tests and readable progress notes.
11. Never start, restart, or stop a server or background daemon (`npm run dev`, `node server/index.js`, `vite`, etc.) without telling the user first and getting their explicit confirmation.

## Suggested code layers — adapt to existing architecture

- `src/app/`: router, providers, layout, startup flow
- `src/components/`: existing reusable components unchanged where possible
- `src/features/<domain>/`: state/hooks/controllers wrapping existing components
- `src/lib/apiClient.js`: typed-ish validation, fetch wrapper, authenticated requests
- `src/lib/formatters.js`: shared dates, timezone, labels
- `server/`: HTTP API, auth, validation, database connection, route handlers
- `db/`: tracked ORM schema, migrations, seed (if no existing migration framework)
- `tests/`: feature and end-to-end behavior

Do not force this structure if repo already has an equivalent clean pattern. Preserve existing JS/JSX; do not migrate whole app to TypeScript simply to use a library.

## Required deliverables

`IMPLEMENTATION_STATUS.md` with a table of every page/action: component path, route, data source, API, status, tested result, blocker. `.env.example`, migrations, README run steps, and working scripts such as `npm run dev`, `npm run build`, and tests aligned with existing package manager. No unchecked claims.
