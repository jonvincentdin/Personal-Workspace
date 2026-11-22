# 17 — Official setup references and verification date

These references were checked for the handoff on **2026-11-22**. Agent should verify its installed version's `--help` before executing anything impactful.

- [Neon CLI quickstart](https://neon.com/docs/cli/quickstart) — `npm i -g neon`, `neon --version`, `neon login`, `neon link`, `neon projects list`, `neon branches create`, `neon checkout`, `neon connection-string`.
- [Neon CLI project commands](https://neon.com/docs/cli/projects) — project list/create, `--name`, `--no-secrets` support for CLI v4.9+, avoid exposing created password output.
- [Neon CLI branch commands](https://neon.com/docs/cli/branches) — development branches and branch safety.
- [Neon CLI connection string](https://neon.com/docs/cli/connection-string) — obtain branch/database connection URL.
- [Connect to Neon](https://neon.com/docs/get-started/connect-neon) — Postgres connection options and pooled/direct patterns.
- [Neon pricing](https://neon.com/pricing) — Free plan is advertised at $0 without credit card; optional services have their own allowances and some require billing. Verify before provisioning or enabling.
- [Neon Auth docs](https://neon.com/docs/auth) — managed auth availability (must verify implementation and free eligibility; no unsupported assumption).
- [Google Gmail OAuth scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) — permission requirements and restricted scope concerns.
- [Google Drive API specific auth](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) — scope management, selected file strategy.
- [Capacitor local notifications](https://capacitorjs.com/docs/apis/local-notifications) — future native reminder handling and device limitations.
- [OWASP Cheat Sheet series](https://cheatsheetseries.owasp.org/) — authentication, credential encryption, CSRF and secrets management.

Neon CLI's canonical executable is `neon` (alias `neonctl`) as of September 2026 docs. Do not use legacy snippets from older versions without checking commands.
