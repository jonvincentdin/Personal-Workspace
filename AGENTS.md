# AGENTS.md — Personal Space existing-code integration rules

This file is intended to be copied into the **real repository root** after checking whether an AGENTS.md already exists. If it exists, merge rather than overwrite.

## Current goal

**Active Phase — Native Minimalist Redesign (macOS / Apple Craft)** (superseding the earlier "do not start a new design" constraint from the Neon integration phase):
- Redesign **Folio** (formerly Personal Space) into a cohesive, native-feeling **macOS / Apple Craft** minimalist UI governed by `DESIGN.md`, modular stylesheets under `src/styles/`, shared primitives in `src/components/ui.jsx`, and unified motion/drag contracts in `src/lib/motion.js` and `src/lib/drag.js`.
- Use **Folio** as the app brand, **Folio AI** as the unified text-only AI assistant, and **Library** as the visible sidebar label for the `/workspace/*` documents/files section. Retire all Max & Badi imagery and copy across UI and server prompts.
- Preserve all working Neon-backed APIs, server-only auth/vault scoping, offline OPFS/local media storage, and free-only package requirements.

## Non-negotiable instructions

1. Read `DESIGN.md` before modifying UI components or styles.
2. Keep one cohesive visual & interaction language: compose shared primitives from `src/components/ui.jsx` and tokens from `src/styles/tokens.css` instead of adding ad-hoc styles.
3. Map **every existing route and feature** cleanly to the redesigned UI without breaking Neon persistence or user data.
4. Do not reintroduce mascot artwork (`Max` / `Badi`) into UI surfaces.
5. Maintain one source of truth for each record. Avoid parallel fake stores and backend stores that disagree.
6. Use safe Neon CLI auth and server-only credentials. Use proper migrations and a development branch. Never print secrets.
7. Do not implement secrets/auth/vault on the client only. Scope all owner data in the server.
8. User requires **free-only** services and packages (MIT/Apache-2.0); refuse anything needing billing/card/trial/paid credits.
9. Label mock/blocked functionality. A successful toast must correspond to a verified successful action.
10. Use clean, reversible changes, scoped commits if possible, tests and readable progress notes.
11. Never start, restart, or stop a server or background daemon (`npm run dev`, `node server/index.js`, `vite`, etc.) without telling the user first and getting their explicit confirmation.

## Verified Redesign Guardrails & Test Gotchas

- **Silent-by-default sound**: `src/lib/soundEffects.js` must remain silent unless `settings.soundEffects === true`. Never override `window.__pwSoundEnabled` with `!== false`.
- **Zero mascot assets in UI or bundle**: Never import `max-badi_splash_*` or Max/Badi artwork into components (keeps ~7 MB of unused assets out of `dist/assets/`).
- **SSR & minimal-mock test safety**: Components like `Settings` are tested via `renderToStaticMarkup` with partial mock stores (`tests/googleIntegration.test.jsx`). Always guard optional store properties (`profile`, `connections`, `tasks`, `goals`, `files`, `activity`) with optional chaining and preserve exact Google Drive disconnected copy (`"You are not connected to Google Drive."`).
- **React Hook lint discipline**: Derive view state cleanly instead of calling `setState` inside `useEffect` (avoids `react-hooks/set-state-in-effect` failures).
- **CSS migration scoping**: Until legacy `src/styles.css` is retired in Phase 5, scope new rules under `src/styles/` with `.pw-root` so they cleanly override legacy styles.
- **View styling, numbers & DnD conventions**: Keep view styles in `src/styles/views.css` (and editor styles in `src/styles/editors.css`), apply `.pw-tabular` to numeric stats/counts/dates, use `useUnifiedDrag` (`src/lib/drag.js`) for drag-and-drop, and never reintroduce `Mascot`, `HelperCard`, or legacy `dog` / `mascot` / `mascotAlt` props.
- **Visible rebrand vs. API compatibility**: Verify zero visible Max/Badi or `"App Drive"` UI strings (use **Folio**, **Folio AI**, and **Library**) while keeping internal `/workspace/*` routes and backend `companion: "max" | "badi"` payloads intact.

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
