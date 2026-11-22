# 07 — Server API contract to connect existing React components

**Not a demand to rewrite a working existing API.** Implement equivalent endpoints/adapters under existing stack, with stable semantics. Recommended prefix `/api/v1`. Standard success: `{data, meta?}`; standard failure: `{error:{code,message,details?}}`. Use HTTP statuses 400 validation, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict, 429 throttled, 500 unexpected. All identity derived from authenticated session; never trust client-submitted `user_id`. Use pagination/cursors on lists. Files via streaming/signed authorized URLs. Secure anti-CSRF/session policy appropriate to frontend/backend origins.

## Auth and profiles

| Method/route | Purpose |
|---|---|
| `POST /auth/register`, `/auth/login`, `/auth/logout` | Register, sign in, revoke session via chosen maintained auth library. |
| `GET /auth/session` | Return minimal safe user/session and auth status. |
| `POST /auth/verify-email`, `/auth/request-reset`, `/auth/reset-password` | Real verified email flows only if email provider configured; otherwise honest unavailable state. |
| `POST /auth/pin/setup`, `/auth/pin/verify`, `/auth/pin/recover` | Authenticated protected PIN lifecycle, server rate-limits. |
| `GET/PATCH /me`, `GET/PATCH /me/settings` | Profile and preferences, validation and optimistic conflict semantics. |
| `GET/POST /me/sessions`, `DELETE /me/sessions/:id` | Inspect/revoke current devices if library supports it. |

## Plan

| Method/route | Purpose |
|---|---|
| `GET/POST /tasks` | List/filter/create. Example query: `?status=open&from=...&to=...&projectId=...&cursor=...`. |
| `GET/PATCH/DELETE /tasks/:id` | Detail/update/soft-delete with permission checks. |
| `POST /tasks/:id/complete`, `/reopen`, `/skip`, `/archive`, `/restore` | Task transitions, recurrence scope and transactionally computed follow-on events. |
| `GET/POST/PATCH/DELETE /tasks/:id/checklist...` | Checklist lifecycle; bulk reorder with stable positions. |
| `GET/PUT /tasks/:id/recurrence` | Validate rule, preview occurrences, edit scope; exceptions as needed. |
| `GET/POST /projects`, `GET/PATCH/DELETE /projects/:id` | Project CRUD and archive. |
| `GET/POST/DELETE /projects/:id/dependencies` | Build DAG edges; reject cycles and cross-project/cross-user references. |
| `GET/POST /routines`, `GET/PATCH /routines/:id`, `POST /routines/:id/start` | Template CRUD and create session snapshot. |
| `PATCH /routine-runs/:id`, `POST /routine-runs/:id/finish` | Save progress and finish run. |
| `GET/POST/PATCH/DELETE /automations...` | Rules and config; run logs `GET /automations/:id/runs`. |
| `GET /calendar?start=...&end=...&types=...` | Aggregate linked task occurrences, goal dates, scheduled workouts, reminders; never duplicate ownership. |
| `PATCH /calendar/items/:type/:id/reschedule` | Update the source item with recurrence edit scope. |
| `GET /history?kind=...` | Unified completed/overdue/skipped with audit metadata. |

## Goals

| Method/route | Purpose |
|---|---|
| `GET/POST /goals`, `GET/PATCH/DELETE /goals/:id` | List, create, detail, update, soft-delete. |
| `POST /goals/:id/complete`, `/reopen`, `/archive` | Transitions; achievement eval once, optional memory note/photo. |
| `GET/POST/PATCH/DELETE /goals/:id/milestones...` | Milestone CRUD/complete/order. |
| `POST/DELETE /goals/:id/links` | Link or unlink related tasks/projects. |
| `GET /achievements`, `GET /achievements/:id` | Real definitions and owner's earned progress. |

## Workspace

| Method/route | Purpose |
|---|---|
| `GET/POST /folders`, `PATCH/DELETE /folders/:id` | Create/navigate/rename/move/trash. |
| `GET/POST /files`, `GET/PATCH/DELETE /files/:id` | List/upload metadata, detail/move/rename/delete. |
| `POST /files/upload-init`, `/upload-finish`, `/upload-cancel` | Only if private object storage supports secure upload. Server controls owner/path/type/size. |
| `GET /files/:id/download`, `POST /files/download-zip` | Authorized streaming/signed access and ZIP job with partial failure. |
| `POST /files/:id/copy`, `/move`, `/restore` | Source/destination semantics, collisions, trash. |
| `GET/POST /documents`, `GET /documents/:id` | Library and typed doc metadata. |
| `POST /documents/:id/versions`, `GET /documents/:id/versions` | Save/version history, optimistic concurrency, conflict state. |
| `GET /documents/:id/content` | Authorized content or private signed file bytes; correct format. |
| `POST /documents/:id/export` | Format-specific export or documented compatibility fallback. |
| `GET /recent-documents`, `GET /trash`, `POST /trash/:id/restore` | Recent/trash with owner-scoped results. |

## Lifestyle

| Method/route | Purpose |
|---|---|
| `GET/POST/PATCH/DELETE /workout-presets...` | Preset and exercise CRUD, reorder, schedule. |
| `POST /workout-sessions` | Start preset snapshot; returns active session ID. |
| `GET/PATCH /workout-sessions/:id`, `POST .../:id/finish` | Log sets, pause/finish, compute streaks. |
| `GET/POST/PATCH/DELETE /nutrition-entries...` | Date-filtered food entries with optional photo file ID. |
| `GET/POST/PATCH/DELETE /measurements...` | Weight and height history. |
| `GET /streaks`, `GET/PATCH /workout-schedule` | Derived streak and planned training days. |

## Assistants, notifications, sync, integrations

| Method/route | Purpose |
|---|---|
| `GET/POST /assistant/conversations`, `POST /assistant/proposals` | User-scoped chats + **parsed proposal**, not unreviewed DB modification. |
| `PATCH /assistant/proposals/:id`, `POST .../:id/confirm`, `/cancel`, `/undo` | Edit, validate, user-confirm and execute through ordinary domain service, idempotently. |
| `GET/PATCH /notifications`, `POST /notifications/:id/read`, `/archive` | Activity and reminders. |
| `POST /sync`, `GET /sync/status`, `GET/PATCH /sync/conflicts` | Respect user manual/automatic/disabled sync settings and conflict resolution. |
| `GET/POST/DELETE /integrations/:provider...` | Server-side OAuth initiation/callback/state/revoke, only if genuinely configured and permitted. |
| `GET /mail/accounts`, `/mail/threads`, `/mail/threads/:id` | Gmail readonly provider adapter; account-scoped, paginated. |
| `GET /drive/linked-files`, `POST /drive/import-copy` | Google Drive selected file adapter; not entire filesystem scan. |

## Example payloads (illustrative only)

```json
{"title":"Review CSIT340 notes","priority":"high","scheduledStartAt":"2026-11-23T19:00:00+08:00","estimatedMinutes":45,"recurrence":{"frequency":"weekly","weekdays":[1,2,3,4,5],"timezone":"Asia/Manila"}}
```

```json
{"intent":"task.create","companion":"max","payload":{"title":"Review CSIT340 notes","scheduledLocalTime":"19:00","timezone":"Asia/Manila","weekdays":[1,2,3,4,5],"durationMinutes":45},"status":"proposed"}
```

Server must normalize/validate fields and return canonical IDs; React refetches/reconciles. Never accept arbitrary table names, SQL snippets or unauthorized entity IDs from assistant proposals. Use idempotency headers/keys for create/confirm/automation actions. Bulk operations report success/failure per item.

## API security acceptance

- All routes except public auth have authenticated user context.
- Cross-user ID and nested ID enumeration return not found/forbidden without disclosing sensitive records.
- File download and doc content checks are as strict as metadata reads.
- Provider tokens/DB URLs are only server-side; CSRF/CORS protections don't use wildcard origins with credential cookies.
- Rate limit auth, PIN, vault, provider callbacks, AI actions and bulk writes.
- Audit logs never store passwords, PINs, OAuth codes, raw file contents, or email tokens.
