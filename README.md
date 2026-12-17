# Personal Workspace

A calm, minimalist personal planning, goals, multi-format document editing, lifestyle, and read-only inbox application backed by **Neon Postgres** and **Express**.

## Architecture Overview

```text
Browser (React 19 + Vite + HashRouter)
  ├── src/App.jsx                     # Primary workspace shell, navigation rail, context nav, global utilities
  ├── src/components/Store.jsx        # Workspace state store with Neon sync engine & local offline fallback
  ├── src/components/Startup.jsx      # Splash intro, authentication, 6-digit PIN setup/unlock/recovery
  ├── src/components/Plan.jsx         # Calendar (Month/Week/Day/Agenda), Tasks, Projects (DAG chains), Routines, Automations, History
  ├── src/components/Goals.jsx        # Bucket List, In Progress, Milestones, Completed memories, Achievements trophy cabinet
  ├── src/components/Workspace.jsx    # Notes Library, Recent Documents, Open Documents, App Drive, Google Drive boundary, Trash
  ├── src/components/Editors.jsx      # 9 dedicated ONLYOFFICE-inspired editors (Note, DOCX, XLSX, TXT, MD, CSV/TSV, JSON, PDF, Image)
  ├── src/components/Lifestyle.jsx    # Overview, Workouts, Workout Presets, Nutrition diary, Measurements, Planned-day Streaks
  ├── src/components/Inbox.jsx        # Read-only multi-account Gmail viewer boundary
  ├── src/components/Assistant.jsx    # Max & Badi companion panel with deterministic intent parser -> editable proposal -> confirm -> Undo
  ├── src/components/Utilities.jsx    # Command Search (Ctrl+K), Notifications drawer, 9-section Settings, AES-256-GCM Private Vault
  └── src/lib/apiClient.js            # Same-origin credentials fetch client (/api/v1)
        │
        ▼
Server (Node.js + Express + Neon Postgres)
  ├── server/app.js                   # REST API (/api/v1), session auth, rate limiting, DAG validation, vault encryption
  ├── server/workspaceRepository.js   # Owner-scoped relational queries, transactional sync, idempotent achievement engine
  ├── server/crypto.js                # scrypt password/PIN hashing, SHA-256 token hashing, AES-256-GCM vault encryption
  ├── db/migrations/001_initial_schema.sql
  ├── db/migrate.js                   # Tracked SQL migration runner
  └── db/seed.js                      # Clean database initializer (no sample records)
```

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and `server/.env` (never commit real connection strings or secrets):

```bash
cp .env.example .env
cp server/.env.example server/.env
```

### 3. Run database migrations and initialize accounts

```bash
npm run db:migrate
npm run db:seed
```

### 4. Start development servers (Frontend + Express API)

```bash
npm run dev
```

- Frontend (Vite): `http://localhost:5173` (proxies `/api` to `http://localhost:3001`)
- Backend API (Express): `http://localhost:3001/api/v1/health`

## Google sign-in on Vercel

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and
`FRONTEND_ORIGIN` in the Vercel project's Production environment for the API.
For `personal-workspace-din.vercel.app`, use
`https://personal-workspace-din.vercel.app` as the frontend origin and
`https://personal-workspace-din.vercel.app/api/v1/integrations/google/callback`
as the redirect URI. Use that same URI in the Google OAuth client's authorized
redirect URIs. Redeploy to apply the variables.
[Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)
[Google OAuth redirect configuration](https://developers.google.com/identity/protocols/oauth2/web-server)

Personal Workspace shows a disconnected message until you authorize Drive.
Open **Google Drive → Connect Drive** to authorize the first account. Use
**Add Google account** for additional accounts and the **Google account** menu
to switch between them. Reconnect and disconnect apply to the selected account.

In **Google Drive**, open a folder to browse its contents and use **Copy
folder** to add its directory tree to App Drive. The copy preserves empty
subfolders. Supported UTF-8 text files up to 512 KiB are copied into the
workspace, with a 5 MiB text budget per import. Videos and other files appear
as references to their Google Drive originals. The copy dialog stays in
Google Drive until you choose **View in App Drive**.

App Drive opens at its root and shows folders and files as a list by default.
Local multi-file imports are added to the folder you are viewing and leave
the explorer open.

Choose **Select** to pick files by their names or previews. **Select all**
picks the files in the current view. **Done selecting** clears the selection.

## Max and Badi AI

For Cloud AI, set a free-tier Gemini key in the server environment as
`AI_API_KEY`, with `AI_PROVIDER=gemini` and your chosen `AI_MODEL`.
For Kosmos, set `KOSMOS_BASE_URL` and `KOSMOS_MODEL` to point to your existing
local API. `AI_MODE` sets the default. When both engines are configured, use
the switch in the helper to select the engine for your messages.
[Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)

On Vercel, configure these variables in the project's Production environment
and redeploy. Keep the AI key in a server-only Secret variable. A Kosmos URL
on localhost works with a local backend. The hosted backend needs a Kosmos
endpoint that it can reach.
[Vercel environment variables](https://vercel.com/docs/environment-variables)

The video editor reads embedded text subtitles in MKV and WebM files and plays
DTS, AC-3, and E-AC-3 audio in the browser. The source must allow HTTP byte range
requests for streamed media. The **Subtitles** menu above the player lets you
change or turn off the track. Decoded audio has its own **Volume** slider and
mute control above the player. The player uses the browser language when the
video provides a matching track and has no default or forced track. The browser
still decodes the original picture.
Image-based subtitles such as PGS and VobSub are unsupported, and ASS/SSA
subtitles display as plain text.
[Mediabunny audio decoders](https://mediabunny.dev/guide/supported-formats-and-codecs)
[Matroska track reader](https://github.com/6lvkro/mkvpeek)

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts both the Express API server (`:3001`) and Vite dev server (`:5173`) |
| `npm run dev:client` | Starts only the Vite frontend server |
| `npm run dev:server` | Starts only the Express API server |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm run lint` | Runs ESLint across frontend, backend, database, and test files |
| `npm run test` | Runs the Vitest automated integration, security, isolation, and editor test suite |
| `npm run db:migrate` | Applies tracked SQL migrations in `db/migrations/` to the Neon development branch |
| `npm run db:seed` | Initializes default accounts and achievement definitions with zero sample data |
| `npm run mcp:stdio` | Runs the local Folio MCP `stdio` bridge (`mcp/folio-mcp.js`) for stdio-only desktop AI clients |

## Folio MCP Server (Connect External AI Clients)

Folio includes a zero-dependency, stateless **Model Context Protocol (MCP)** server at `POST /api/v1/mcp` (works on both `localhost` and Vercel Production) plus a local `stdio` bridge at `mcp/folio-mcp.js`.

1. Open **Settings → Connected Apps → Folio MCP Server → Manage MCP**.
2. Generate a Personal Access Token (`flio_mcp_...`) with **Read & Write** or **Read-Only** scope (stored SHA-256 hashed in Neon `mcp_tokens`).
3. Copy the ready-to-paste **Remote HTTP** or **Local stdio** JSON snippet directly into Antigravity, Claude Desktop, Cursor, or any MCP-compatible client.

External AI clients get 22 structured tools across Tasks, Kanban Project Boards (`update_project_board` with Safe Merge, Smart Dedup & `dryRun` previews), Goals, Library Documents (`.note`, `.docx`, `.xlsx`, `.md`, `.txt`, `.csv`, `.json`), and Lifestyle—while **Private Vault is permanently excluded** and every write is logged to `audit_events`.

## Security & Honest External Integration Boundaries

- **Server-only secrets:** `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `SESSION_SECRET`, and `VAULT_ENCRYPTION_KEY` live exclusively in ignored server `.env` files and are verified absent from `src/` and `dist/`.
- **Session & PIN separation:** Account login uses `scrypt` password verification and HTTP-only session cookies (`pw_session`). The 6-digit PIN is a server-verified secondary session lock with a 3-attempt, 15-second cooldown (`429 PIN_COOLDOWN`) and passphrase-verified recovery.
- **Private Vault:** Locked behind a separate two-step verification gate (6-digit session PIN + fresh account passphrase re-verification) with server-side **AES-256-GCM** encryption (`VAULT_ENCRYPTION_KEY`) and 10-minute session TTL.
- **External Providers (Gmail, Google Drive, Notion, SMTP):** When OAuth (`GOOGLE_CLIENT_ID`, `NOTION_CLIENT_ID`) or SMTP (`SMTP_HOST`) credentials are not configured on the server, the UI and API report an honest `Setup required / OAuth not configured` state and never fake provider connections or outbound emails.
