# Folio (Personal Workspace) — Implementation Status & Control Audit

**Edition:** 2026-12-16 · **Brand:** Folio (unified AI: **Folio AI**, files section: **Library** on `/workspace/*`) · **Repository:** `https://github.com/jonvincentdin/Personal-Workspace.git`

## Final Verification Summary (Phases 1–5 Native Minimalist Redesign Complete)

```text
Design system (Phase 1):[x] DESIGN.md, modular src/styles/{tokens,reset,primitives,shell,assistant,views,editors,index}.css, src/lib/{motion,drag,soundEffects}.js (silent by default), shared primitives in src/components/ui.jsx
Shell & Startup (Ph 2): [x] Single translucent macOS sidebar, top window toolbar (⌘K, +, Bell, ⌘J Folio AI), instant PIN unlock, native CompanionMoments glass toasts, macOS System Settings
Folio AI & Rebrand (3): [x] Modular src/components/assistant/* collapsible right-hand Inspector (⌘J / mobile sheet), zero mascot imagery/copy across UI & server prompts (96 legacy mascot files removed), internal companion API payloads preserved
Core Views (Phase 4):   [x] Plan, Goals, Library (Workspace), Lifestyle, and Inbox redesigned onto shared primitives, .pw-tabular numbers, motion.js springs, and useUnifiedDrag
Deep Editors (Phase 5): [x] 100% free MIT stack (@tiptap/* v3 + @codemirror/* v6 + fflate) + pure engines under src/lib/editors/{pageMetrics,formulaEngine,docxCodec,xlsxCodec,markdownCodec}.js; paged/pageless Docs with auto-pagination & Print/PDF/.docx export; native Sheets grid with formulas, multi-cell selection & drag-to-fill; Notes/MD/Code/Media studio with Format | Folio AI Inspector; legacy src/styles.css retired (0 missing .pw-* classes)
Neon & Auth:            [x] Free Neon project personal-space (lively-flower-02951060), dev branch development (br-gentle-recipe-a1og832f), 001_initial_schema.sql (25 tables), scrypt auth + HTTP-only cookies + PIN + AES-256-GCM Private Vault
Automated Tests:        [x] npm run test — 5 / 5 test files, 59 / 59 tests passed (api_and_editors: 16, editorsEngine: 16, googleIntegration: 16, videoEmbeddedTracks: 8, assistantProvider: 3)
Lint & Production Build:[x] npm run lint — 0 errors, 0 warnings [x] npm run build — 2,793 modules built cleanly (CSS 200.24 kB / 29.44 kB gzip, 0 mascot assets in dist/)
External blockers:      Google Drive API remains disabled in the configured Google Cloud project; Notion OAuth (NOTION_CLIENT_ID) and outbound SMTP (SMTP_HOST) require owner setup
```

---

## Architecture & Module Inventory

- **Entry point:** [index.html](file:///e:/Github/Personal-Space/index.html) → [src/main.jsx](file:///e:/Github/Personal-Space/src/main.jsx) → [src/App.jsx](file:///e:/Github/Personal-Space/src/App.jsx) (`PersonalWorkspace`).
- **Design System & Styles (`src/styles/`):** [tokens.css](file:///e:/Github/Personal-Space/src/styles/tokens.css), [reset.css](file:///e:/Github/Personal-Space/src/styles/reset.css), [primitives.css](file:///e:/Github/Personal-Space/src/styles/primitives.css), [shell.css](file:///e:/Github/Personal-Space/src/styles/shell.css), [assistant.css](file:///e:/Github/Personal-Space/src/styles/assistant.css), [views.css](file:///e:/Github/Personal-Space/src/styles/views.css), [editors.css](file:///e:/Github/Personal-Space/src/styles/editors.css), [index.css](file:///e:/Github/Personal-Space/src/styles/index.css) (legacy `src/styles.css` retired & deleted).
- **Shared Core Libraries (`src/lib/`):**
  - Interaction & UI: [motion.js](file:///e:/Github/Personal-Space/src/lib/motion.js), [drag.js](file:///e:/Github/Personal-Space/src/lib/drag.js), [soundEffects.js](file:///e:/Github/Personal-Space/src/lib/soundEffects.js) (opt-in only), [apiClient.js](file:///e:/Github/Personal-Space/src/lib/apiClient.js), [localMediaStore.js](file:///e:/Github/Personal-Space/src/lib/localMediaStore.js).
  - Phase 5 Pure Editor Engines (`src/lib/editors/`):
    - [pageMetrics.js](file:///e:/Github/Personal-Space/src/lib/editors/pageMetrics.js) — Physical paper sizes (`A4`, `Letter`, `Legal`, `A5`), `Portrait` / `Landscape`, margin presets (`Normal`, `Narrow`, `Wide`, `Custom`), and deterministic block auto-pagination (`paginateBlocks`) shared with `@media print`.
    - [formulaEngine.js](file:///e:/Github/Personal-Space/src/lib/editors/formulaEngine.js) — Spreadsheet formula parser & evaluator (`SUM`, `AVERAGE`, `IF`, `COUNT`, `MIN`, `MAX`, `SUMIF`, `COUNTIF`, `VLOOKUP`, `CONCAT`, range references `A1:C10`, relative reference shifting & series fill for drag-to-fill, cycle/error guards).
    - [docxCodec.js](file:///e:/Github/Personal-Space/src/lib/editors/docxCodec.js) — Pure `fflate` DOCX XML import/export preserving page setup (size, orientation, margins, headers/footers) and rich formatting.
    - [xlsxCodec.js](file:///e:/Github/Personal-Space/src/lib/editors/xlsxCodec.js) — Pure `fflate` XLSX/CSV import/export with multi-sheet workbooks and formula serialization.
    - [markdownCodec.js](file:///e:/Github/Personal-Space/src/lib/editors/markdownCodec.js) — Bidirectional Markdown ↔ HTML conversion with unsafe URL neutralization.
- **UI Components (`src/components/`):**
  - Shell & Utilities: [App.jsx](file:///e:/Github/Personal-Space/src/App.jsx), [Store.jsx](file:///e:/Github/Personal-Space/src/components/Store.jsx), [ui.jsx](file:///e:/Github/Personal-Space/src/components/ui.jsx), [Startup.jsx](file:///e:/Github/Personal-Space/src/components/Startup.jsx), [CompanionMoments.jsx](file:///e:/Github/Personal-Space/src/components/CompanionMoments.jsx), [Utilities.jsx](file:///e:/Github/Personal-Space/src/components/Utilities.jsx).
  - Folio AI Inspector: [Assistant.jsx](file:///e:/Github/Personal-Space/src/components/Assistant.jsx) + modular `src/components/assistant/` (`AssistantInspector`, `AssistantContextBar`, `AssistantMessages`, `AssistantProposalCard`, `AssistantComposer`, `assistantContext.js`).
  - Core Views: [Plan.jsx](file:///e:/Github/Personal-Space/src/components/Plan.jsx), [Goals.jsx](file:///e:/Github/Personal-Space/src/components/Goals.jsx), [Workspace.jsx](file:///e:/Github/Personal-Space/src/components/Workspace.jsx), [Lifestyle.jsx](file:///e:/Github/Personal-Space/src/components/Lifestyle.jsx), [Inbox.jsx](file:///e:/Github/Personal-Space/src/components/Inbox.jsx).
  - Phase 5 Studio Editors: [Editors.jsx](file:///e:/Github/Personal-Space/src/components/Editors.jsx), [DocxDocsEditor.jsx](file:///e:/Github/Personal-Space/src/components/DocxDocsEditor.jsx), [XlsxSheetsEditor.jsx](file:///e:/Github/Personal-Space/src/components/XlsxSheetsEditor.jsx).
- **Verified MIT Open-Source Editor Dependencies:** `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/pm`, `@tiptap/extensions`, `@tiptap/extension-{highlight,image,list,table,text-align,text-style,typography}` (all `MIT`); `@codemirror/{commands,lang-json,lang-markdown,language,search,state,view}` (all `MIT`); `fflate` (`MIT`). Zero paid/Pro/trial libraries.
- **Scripts (`npm`):** `npm run dev`, `npm run dev:client`, `npm run dev:server`, `npm run build`, `npm run lint`, `npm run test`, `npm run db:migrate`, `npm run db:seed`.
- **Neon Postgres & Auth:** Project `personal-space` (`lively-flower-02951060`, Free plan, Postgres 18, `aws-ap-southeast-1`), branch `development` (`br-gentle-recipe-a1og832f`). Server-side `scrypt` password/PIN hashing ([server/crypto.js](file:///e:/Github/Personal-Space/server/crypto.js)) + HTTP-only `pw_session` cookies + AES-256-GCM Private Vault; two-user owner isolation verified in [tests/api_and_editors.test.js](file:///e:/Github/Personal-Space/tests/api_and_editors.test.js).

---

## Complete Feature & Control Coverage Matrix

| Workspace | Page / Route | Component Path | Visible UI Control / Capability | Data Source / API | Verification / Status | Blocker / Notes |
|---|---|---|---|---|---|---|
| Startup | Launch & Auth (`/`) | `src/components/Startup.jsx` | Instant Folio monogram, Sign in / Register, Light/Dark toggle | `POST /api/v1/auth/login`, `/register`, `PATCH /api/v1/me` | `WORKING_REAL` (API tests pass) | — |
| Startup | Verify / Reset | `src/components/Startup.jsx` | Resend verification email / Request password reset | `POST /api/v1/auth/verify-email`, `/request-reset` | `BLOCKED_EXTERNAL` | Requires `SMTP_HOST` / `SMTP_USER` in `server/.env` |
| Startup | PIN Lock & Recovery | `src/components/Startup.jsx` | 6-digit PIN setup/verify (3-try cooldown), passphrase recovery | `POST /api/v1/auth/pin/{setup,verify,recover}` | `WORKING_REAL` (API tests pass) | — |
| Global | Unified macOS Shell | `src/App.jsx` | Single translucent sidebar (`Plan`, `Goals`, `Library`, `Lifestyle`, `Inbox`, `Settings`), top toolbar (`⌘K`, `+`, Bell, `⌘J`), mobile nav & sheet | `HashRouter` + `Store` + `/api/v1/sync` | `WORKING_REAL` (lint/build/tests pass) | — |
| Global | CompanionMoments | `src/components/CompanionMoments.jsx` | Native glass notification banners (zero mascot art) | `Store` derived snapshots & reminders | `WORKING_LOCAL` | — |
| Global | Command Search (`⌘K`) | `src/components/Utilities.jsx` | Spotlight-style cross-app keyboard search (`↑/↓/↵/Esc`) | `Store` tasks, goals, files, views | `WORKING_REAL` | — |
| Global | Private Vault | `src/components/Utilities.jsx` | Five-tap logo / `Ctrl+Shift+.`, PIN + passphrase unlock, AES-256-GCM CRUD | `/api/v1/vault/{status,unlock,items,lock}` | `WORKING_REAL` (API tests pass) | — |
| Global | Folio AI Inspector (`⌘J`) | `src/components/Assistant.jsx`, `src/components/assistant/*` | Unified text-only right-hand inspector, live page context chip, inline editable proposal cards (`Confirm`/`Cancel`/`Undo`), image attachments | `POST /api/v1/assistant/{proposals,confirm,undo}` | `WORKING_REAL` (API + provider tests pass) | Live cloud LLM requires provider key in server env; local parser works offline |
| Plan | Calendar (`/plan/calendar`) | `src/components/Plan.jsx` | Month/Week/Day/Agenda, type filters, `useUnifiedDrag` rescheduling, Unscheduled drawer | `GET /api/v1/calendar`, `/api/v1/tasks`, `/api/v1/sync` | `WORKING_REAL` (API + SSR verified) | — |
| Plan | Tasks, Projects, Routines, Automations, History | `src/components/Plan.jsx` | Tasks CRUD, recurrence, Pomodoro focus, DAG project chains with `useUnifiedDrag` reorder, routine templates/runs, When/If/Then automations, history reopen | `/api/v1/tasks`, `/api/v1/projects`, `/api/v1/sync` | `WORKING_REAL` (API + SSR verified) | — |
| Goals | Bucket List, In Progress, Milestones, Completed, Achievements (`/goals/*`) | `src/components/Goals.jsx` | Optional-dated goals, milestone progress, favorites/archive, achievement badges & profile display | `GET/POST/PATCH /api/v1/goals`, `/api/v1/achievements` | `WORKING_REAL` (API + SSR verified) | — |
| Library | Files, Folders, Trash (`/workspace/app-drive`, `/workspace/files`, `/workspace/trash`) | `src/components/Workspace.jsx` | Finder-style Grid/List switcher, breadcrumbs, `useUnifiedDrag` folder drops, typed doc creation, multi-file upload, ZIP download, Trash | `/api/v1/files`, `/api/v1/files/upload-stream`, `/api/v1/sync` | `WORKING_REAL` (API + SSR verified) | — |
| Library | Google Drive (`/workspace/google-drive`) | `src/components/Workspace.jsx`, `server/driveImport.js` | Multi-account switcher, folder browse, copy folder/file into Library | `GET /api/v1/drive/files`, `POST /api/v1/drive/import` | `BLOCKED_EXTERNAL` (mocked tests pass) | Enable Google Drive API in the OAuth client's Google Cloud project |
| Library | Docs Studio (`.docx`) (`/workspace/editor/:id`) | `src/components/DocxDocsEditor.jsx`, `src/lib/editors/{pageMetrics,docxCodec}.js` | Tiptap v3 rich writer, Paged (default) & Pageless toggle, `A4`/`Letter`/`Legal`/`A5`, `Portrait`/`Landscape`, `Normal`/`Narrow`/`Wide`/`Custom` margins, automatic new-page overflow, manual Page Break (`⌘↵`), editable headers/footers with `Page X of Y`, Print/PDF & `.docx` export, floating selection bubble, `Format \| Folio AI` Inspector | `PATCH /api/v1/files/:id` (with `409` conflict check) + `fflate` | `WORKING_REAL` (unit + API + build pass) | Browser visual check on user's dev server recommended |
| Library | Sheets Studio (`.xlsx`, `.csv`) (`/workspace/editor/:id`) | `src/components/XlsxSheetsEditor.jsx`, `src/lib/editors/{formulaEngine,xlsxCodec}.js` | Native Numbers-style `.pw-tabular` grid, formula bar & autocomplete, real formula engine (`SUM`, `AVERAGE`, `IF`, `COUNT`, `MIN`, `MAX`, `SUMIF`, `COUNTIF`, `VLOOKUP`, `CONCAT`, ranges), multi-cell range selection, drag-to-fill with smart reference shifting, undo/redo, sheet tabs, `.xlsx`/`.csv` import/export, `Format \| Folio AI` Inspector | `PATCH /api/v1/files/:id` + `fflate` | `WORKING_REAL` (unit + API + build pass) | Browser visual check on user's dev server recommended |
| Library | Notes, Markdown, Code, PDF, Image & Media Studio (`/workspace/editor/:id`) | `src/components/Editors.jsx`, `src/lib/editors/markdownCodec.js` | Apple Pages/Numbers slim top bar + `Format \| Folio AI` Inspector; Tiptap `.note`/`.md` with floating bubble & `/` slash menu; Rich ↔ CodeMirror 6 Source toggle for `.md`; CodeMirror 6 for `.json`/`.txt` with live JSON validation; PDF annotations/stamps/signatures; Image filters & compare; native Video/Media player preserving OPFS offline storage & MKV/WebM embedded subtitles + AC-3/DTS audio decoding | `PATCH /api/v1/files/:id`, OPFS `localMediaStore.js`, `/api/v1/drive/files/:id/stream` | `WORKING_REAL` (unit + API + video track tests pass) | Drive-hosted media playback awaits Cloud Drive API enablement |
| Lifestyle | Overview, Workouts, Presets, Nutrition, Measurements, Streaks (`/lifestyle/*`) | `src/components/Lifestyle.jsx` | Timed workout runner, macro/meal diary with photos, BMI/measurements check-ins, training-day streak schedule (all `.pw-tabular`) | `/api/v1/workout-sessions`, `/api/v1/nutrition-entries`, `/api/v1/measurements`, `/api/v1/sync` | `WORKING_REAL` (API + SSR verified) | — |
| Inbox | All Inboxes, Accounts, Unread, Attachments (`/inbox/*`) | `src/components/Inbox.jsx` | Apple Mail-style two-pane thread reader, search, attachment modal/download | `POST /api/v1/integrations/gmail*/connect` | `BLOCKED_EXTERNAL` | Requires `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` + Gmail OAuth |
| Settings | System Settings (`/settings`) | `src/components/Utilities.jsx` | Grouped macOS settings cards: Profile, Appearance, Interaction Sounds (opt-in), Sync, Connected Apps, AI Config, Security/PIN, Data Export/Reset | `/api/v1/me`, `/me/settings`, `/integrations/ai/config`, `/sync`, `/workspace/reset` | `WORKING_REAL` (SSR + API tests pass) | — |

---

## Vercel & Deployment Notes (Verified 2026-11-24, Preserved Through Phase 5)

| Check | Result | Evidence / Remaining Action |
|---|---|---|
| Production environment | Google OAuth, Neon database, session, and vault secrets configured for Vercel Production. | Vercel CLI confirmed values are marked Sensitive. |
| Vercel API routing | Rewrite routes `/api/v1/*` to Express handler. | Production health returns `200`; unauthenticated workspace returns `401`; unverified PIN session returns `423`. |
| Google Drive API | Disabled in the OAuth client's Google Cloud project. | Enable Google Drive API in that Cloud project to unlock live Drive browsing/streaming. |
