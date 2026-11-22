# 06 — Neon Postgres domain model (proposal; adapt to existing persisted schema)

Use migrations + constraints and a clear ownership model. **Do not blindly create duplicate tables if the repo already has a database schema.** Every user-owned record has `user_id`, stable UUID/ID, timestamps, and where suitable `deleted_at` / `version` for optimistic conflict checks. Auth provider tables may be managed by a verified auth library and should not be hand-created against its conventions. Use `timestamptz` for instants, explicit `timezone` for local schedules, unique constraints, foreign keys, partial indexes and idempotency keys for operations that can be retried.

## A. Identity, preferences, security

| Entity / table | Essential fields / relations |
|---|---|
| `users` (or auth-owned equivalent) | id, display_name, verified email, timezone, locale, status, created_at; auth password/session handled by chosen auth library. |
| `user_settings` | user_id unique; theme/system, notifications, timezone/date formats, quiet hours, companion selection, sync mode, interval, sync_after_action, sync_on_reconnect, changed_at. |
| `sessions` / auth provider tables | Secure sessions, expiry, revocation, device, last_activity; library-managed preferred. |
| `app_locks` | user_id, server-verified PIN verifier (strong server-side scheme and rate limits), recovery metadata, auto-lock rules; no plaintext PIN. |
| `vault_items` | owner, label, service_url, username **encrypted as needed**, password_encrypted, notes_encrypted, key_version, created/updated. Must not populate without audited encryption/key management. |
| `vault_unlock_audit` | user, device/session, status, method, timestamp, rate-limit counters. Never record PIN/password. |
| `connected_accounts` | user, provider Gmail/Google/Notion, account identity, scopes, status, **encrypted** refresh-token reference, last refresh, expiry; not in React/localStorage. |

## B. Plan (tasks, calendar, projects, routines, automation)

| Entity | Essential fields / relations |
|---|---|
| `projects` | owner, title, description, color, status, archived_at, timestamps. |
| `tasks` | owner, project_id nullable, title, description, status, priority, start_at, due_at, scheduled_start_at, scheduled_end_at, estimated_minutes, timezone, parent_task_id nullable, archived_at, timestamps/version. |
| `task_tags`, `task_tag_links` | owner-scoped tags and many-to-many links. |
| `task_checklist_items` | task_id, label, checked_at, position, timestamps. |
| `task_attachments` | task_id, stored_file_id, metadata, relation; never duplicate binary. |
| `task_note_links` | task_id/document_id scoped relation. |
| `recurrence_rules` | owner, task_id or routine_id, frequency, interval, by_weekday/monthday, completion_relative, effective start/end, count, timezone, missing-day strategy, missed-policy; JSON only for variable portions, validate schema. |
| `recurrence_exceptions` | rule_id, original local date/time, changed time, cancellation/skip, edit scope and version. |
| `task_occurrences` | task_id, recurrence_rule_id nullable, scheduled_for, actual outcome/status, completed_at, skipped_at, immutable occurrence key; unique(rule_id, occurrence key). |
| `task_dependencies` | project_id, predecessor_task_id, successor_task_id, relative_due rule, unique edge; DAG validation server-side. |
| `routine_templates`, `routine_template_steps` | owner/title/schedule; ordered reusable steps. |
| `routine_runs`, `routine_run_steps` | source template snapshot, date, outcome, completion and logs; historical runs unaffected by template edits. |
| `automation_rules` | owner, enabled, trigger_type, condition_config, action_config, version, timestamps. |
| `automation_runs` | rule_id, source_event_id, status, attempt, error summary, started/finished, unique idempotent key. |
| `reminders` | owner, source_type/id, trigger_at, timezone, channels, state, snoozed_until, dedupe key. |
| `calendar_views` (optional, not copied events) | user saved filters/default view; calendar events are **derived from task/goal/workout/reminder records**. |
| `audit_events` | owner, entity, action, source AI/manual/automation, timestamp, metadata sans secrets; used for history/notifications. |

## C. Goals and achievements

| Entity | Essential fields / relations |
|---|---|
| `goals` | owner, title, description, category, cover_file_id, planned_start/end nullable, status, favorite, linked_project_id, completed_at, memory_note, archived_at. |
| `goal_milestones` | goal_id, title, due_at nullable, position, completed_at, optional linked_task_id. |
| `goal_memories` | goal_id, file_id/note/document_id, completion context. |
| `achievement_definitions` | stable rule id, name, trophy asset id, description, criteria, tier, active. |
| `user_achievements` | owner, achievement_id, source_type/id, earned_at; unique user+achievement+source or appropriate threshold id, no duplicate awards. |

## D. Workspace and file-specific edit data

| Entity | Essential fields / relations |
|---|---|
| `folders` | owner, parent_folder_id, name, source (app), deleted_at, unique sibling names when appropriate. |
| `files` | owner, parent_folder_id, logical_name, mime/format, source, storage_key/size/checksum, modified_at, offline flag metadata, deleted_at. Actual binary is private object storage. |
| `documents` | owner, file_id nullable, kind `personal_note/docx/xlsx/txt/md/csv/json/...`, editable/source info, current_version_id, timestamps. |
| `document_versions` | document_id, version, content pointer or compact native text, save_source, checksum, created_at, conflict parent. Large bytes stored outside Postgres. |
| `document_tags` / links | Tagging/favorites / recent-open metadata. |
| `file_transfers` | owner, source/destination, type upload/download/copy/move/ZIP, status, error, retry/idempotency, timestamps. |
| `provider_file_links` | owner/provider/connected_account, remote_file_id, local_file_id nullable, permissions, last_sync; explicitly distinguish a linked original from imported app copy. |

## E. Lifestyle

| Entity | Essential fields / relations |
|---|---|
| `workout_presets`, `workout_preset_exercises` | owner, title, exercise sequence, sets/reps/duration/rest/equipment, schedule, archive. |
| `workout_sessions`, `workout_session_sets` | owner, preset_id nullable, scheduled date, start/end, status, snapshot of planned exercises, actual sets/durations, notes. |
| `nutrition_entries` | owner, local_date/timezone, meal_type, food, portion, manual calories, macros optional, photo_file_id, notes, timestamp. |
| `measurements` | owner, measured_on, weight, height, units/normalized metric values, notes. |
| `workout_schedule_rules` | owner, planned training weekdays / rest days, effective_from, mode and completion threshold. |
| `streak_snapshots` (optional derived) | owner, as_of, current/best, source session IDs; cannot override canonical session history. |

## F. Inbox, assistant, sync

| Entity | Essential fields / relations |
|---|---|
| `mail_account_links` | connected_account_id, owner, provider mailbox metadata, last sync. Gmail credentials only in secure server token store. |
| `mail_cache` (optional, opt-in) | owner/account, remote_message_id/thread_id, encrypted/secured metadata/text/snippet, cached_at; no unsanctioned permanent mailbox copy. |
| `assistant_conversations`, `assistant_messages` | owner, companion max/badi, role, sanitized text, timestamps; never include secrets or unrelated full documents by default. |
| `assistant_action_proposals` | owner, conversation_id, intent, parsed validated payload, status proposed/confirmed/executed/failed/undone, source mutation id, idempotency. |
| `notifications` | owner, category, title, linked source, read_at, archived_at, group key, created_at. |
| `sync_jobs` / `sync_conflicts` | owner, client mutation id, entity type, local/server versions, status, retry count, no secret payloads. |

## Integrity rules

- Every foreign key must preserve ownership consistently; cross-user link IDs rejected server-side even when a guessed ID exists.
- Hard deletion only after explicit user action and retention policies; trash/restore preferred for files, notes, tasks and goals.
- Transactional completion: task outcome -> eligible task-chain progression -> activity/notification -> achievement evaluation. Retries must not duplicate side effects.
- Date-only fields remain date-only and timezone-qualified. Do not turn undated goals/tasks into 1970/now.
- Numeric nutrition/measurement data cannot be NaN/negative where nonsensical; respect user units.
- Index task owner/status/due date, calendar local date/event keys, documents owner/folder/updated date, notifications owner/unread, account links owner/provider.
- Seed data only in dev and intentionally labeled sample content. Never persist sample vault passwords, live Gmail tokens or database credentials in migrations.
