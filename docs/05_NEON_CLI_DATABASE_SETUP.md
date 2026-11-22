# 05 — Neon CLI: agent must configure Neon Free on the owner's behalf

**Verified documentation (November 22, 2026):** https://neon.com/docs/cli/quickstart , https://neon.com/docs/cli/projects , https://neon.com/docs/cli/branches , https://neon.com/docs/cli/connection-string , https://neon.com/pricing . The official CLI command is `neon`; `neonctl` is an alias. **Do not use an obsolete generic `neon init` scaffold or overwrite an existing React project.**

## Mandatory agent behavior

- Work inside the owner's actual source repository, not an unrelated temporary project.
- First inspect `package.json`, existing database clients, existing Neon `.neon` context, env files by **name only**, and existing auth setup. Never re-create a project if an appropriate one is already linked.
- Verify free plan; use **Free** only. No credit card, payment, automatic billing/trial, paid credits, or upgrade. If a feature needs billing, mark it blocked and implement a free secure alternative or stop that one feature.
- **Perform** CLI setup yourself using terminal/IDE capability. Owner may need to complete browser authentication `neon login` or authorize account access. Ask for that safe action only when needed; never ask them to paste a secret in chat or source code.
- Create development/test branch; avoid making experimental schema changes to production/main. If new project creation in the owner's account is necessary, use explicit allowed Free choice and check existing resources first. Before destructive deletes/resets or production migration, require specific scope/approval.
- Never print, commit, screenshot, forward or expose generated connection strings, passwords, auth tokens, or API keys. `neon projects create` might display secrets by default; on supported CLI versions use `--no-secrets` and verify actual version first.

## CLI runbook

In the real project directory with appropriate terminal permissions:

```bash
# Install latest official command (agent can use npx as appropriate)
npm i -g neon
neon --version

# Interactive browser authorization (owner may approve in their own browser)
neon login

# Check what already exists first
neon projects list

# If and ONLY if there is no suitable Neon project, create a FREE project.
# Confirm latest command flags via neon projects create --help.
# CLI >= 4.9.0 supports --no-secrets; verify version before use.
neon projects create --name personal-space --no-secrets

# Link selected existing/new project within repo; choose org/project/branch interactively
neon link

# Create a dedicated dev branch if needed (choose a non-colliding name)
neon branches create --name development

# Pin dev branch as CLI context, if command supported by installed version
neon checkout development

# Inspect available commands without leaking secret values
neon --help
```

Neon may create a default branch as part of project creation. Use `neon projects list`/`neon branches list` to avoid duplicate resources. `neon link` creates `.neon` context locally; keep `.neon` ignored unless repo's policy explicitly allows safe context metadata. If the CLI auth is blocked in agent's environment, document the exact minimal user authorization step; do not pretend setup succeeded.

## Connection strings: retrieve securely, write SERVER-ONLY env

Official command: `neon connection-string` for currently linked/default branch, or `neon connection-string <branch-name>` for another. Check `neon connection-string --help` for pooled/direct option flags in installed version. Do **not** run connection-string commands in a shared/recorded console where secrets are displayed. Use secret-aware environment capture or private output redirection with appropriate permissions. Redact any accidental output.

Create ignored `server/.env` (or framework-equivalent secure environment):

```dotenv
# server/.env.example — placeholders ONLY, no actual credentials
DATABASE_URL="<NEON_POOLED_POSTGRES_URL>"
DATABASE_URL_UNPOOLED="<NEON_DIRECT_POSTGRES_URL>"
SESSION_SECRET="<STRONG_RANDOM_SECRET_SERVER_ONLY>"
PORT=3001
FRONTEND_ORIGIN="http://localhost:5173"
NODE_ENV="development"
```

Use a pooled URL for routine application queries, direct/unpooled for schema migrations and tasks requiring a session-level connection. Configure `sslmode=require` as dictated by Neon. Do **not** put `DATABASE_URL`, session keys, Neon API keys or passwords into `VITE_*`/React source. Provide `.env.example` with placeholders only and configure `.gitignore` for `.env*`, `.neon`, `.DS_Store`, secret files, uploaded data, etc., while preserving tracked `.env.example`.

## Secure architecture and migrations

Browser React -> authenticated API/server or properly secured provider-managed function -> Neon Postgres. The Neon CLI only sets up the database project; it does not make client-side SQL safe.

1. Inspect whether existing backend/ORM exists. Keep it when possible. Otherwise use Node Express JS + Drizzle ORM (or equivalent verified free stack).
2. Write schema based on `06_DATABASE_MODEL.md` in versioned migration files; migrations must be repeatable and auditable, not a once-off manual SQL paste.
3. Use server-side validation and authorization in every route. Create separate least-privilege runtime and migration credentials if practical.
4. Apply migrations to **development branch** first. Seed a separate test/demo user; never import real passwords/vault secrets as fixtures.
5. Run a roundtrip test: server creates a task, query returns it with correct owner; update completes it; another owner cannot read/write it; delete/restore follows soft-delete contract. Verify connection after idle/wake.
6. Generate actual scripts and local run guide; record only nonsecret Neon project ID/name and branch in status.

## Limits, availability and paid-feature handling

At time of writing Neon advertises a $0 Free plan without credit card, including Postgres and specified free allocations; quotas may change, so confirm before provisioning. Other Neon optional services (Auth, Object Storage, Functions, Data API) may have separate limitations or configuration. Use only truly free, no-billing setup and confirm service behavior. For file uploads, investigate Neon Object Storage Free **with private signed access**; if that cannot be used without billing or suitable auth, implement development-local private storage or leave cloud bytes blocked, while storing file metadata in Neon. Do not put large DOCX/XLSX/PDF/image bytes into ordinary metadata tables merely to avoid storage setup.

## Required evidence in implementation status

- CLI version, account authorized **yes/no**, project reused/created, safe dev branch name.
- `.env.example` created; secrets excluded from repository and frontend build.
- Schema migration versions applied, dev seed status, endpoint read/write + owner isolation test results.
- Exact blocker if Neon auth/provider/free-tier access couldn't be completed.
