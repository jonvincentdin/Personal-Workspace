-- 001_initial_schema.sql
-- Personal Workspace — Tracked Neon Postgres Schema (Phase 2)

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A. Identity, Preferences, Security
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT 'Making room for what matters.',
  password_hash TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Manila',
  date_format TEXT NOT NULL DEFAULT 'Month day, year',
  first_day TEXT NOT NULL DEFAULT 'Monday',
  theme TEXT NOT NULL DEFAULT 'light',
  quiet_mode BOOLEAN NOT NULL DEFAULT FALSE,
  companion_name TEXT NOT NULL DEFAULT 'Max & Badi',
  badge TEXT,
  email_verified_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sync_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sync_mode TEXT NOT NULL DEFAULT 'Automatic',
  scheduled_sync BOOLEAN NOT NULL DEFAULT TRUE,
  sync_interval_minutes INTEGER NOT NULL DEFAULT 10,
  sync_after_action BOOLEAN NOT NULL DEFAULT TRUE,
  sync_on_reconnect BOOLEAN NOT NULL DEFAULT TRUE,
  offline_mode BOOLEAN NOT NULL DEFAULT FALSE,
  notification_permission TEXT NOT NULL DEFAULT 'Not requested',
  important_threshold TEXT NOT NULL DEFAULT 'High and Urgent',
  quiet_hours TEXT NOT NULL DEFAULT '22:00–07:00',
  vibration BOOLEAN NOT NULL DEFAULT FALSE,
  training_days JSONB NOT NULL DEFAULT '["Mon","Wed","Fri"]'::jsonb,
  measurement_day INTEGER NOT NULL DEFAULT 19,
  auto_lock TEXT NOT NULL DEFAULT 'Off',
  nutrition_unit TEXT NOT NULL DEFAULT 'kcal',
  measurement_units TEXT NOT NULL DEFAULT 'Metric',
  extra_gmail JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  pin_verified BOOLEAN NOT NULL DEFAULT FALSE,
  vault_verified_until TIMESTAMPTZ,
  vault_otp_hash TEXT,
  vault_otp_expires_at TIMESTAMPTZ,
  user_agent TEXT,
  ip_address TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);

CREATE TABLE IF NOT EXISTS app_locks (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pin_hash TEXT,
  vault_pin_hash TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  vault_failed_attempts INTEGER NOT NULL DEFAULT 0,
  vault_locked_until TIMESTAMPTZ,
  auto_lock_rule TEXT NOT NULL DEFAULT 'Off',
  reset_token_hash TEXT,
  reset_token_expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vault_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  service_url TEXT NOT NULL DEFAULT '',
  username_encrypted TEXT NOT NULL,
  password_encrypted TEXT NOT NULL,
  notes_encrypted TEXT NOT NULL DEFAULT '',
  key_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vault_items_user_id ON vault_items(user_id);

CREATE TABLE IF NOT EXISTS vault_unlock_audit (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT,
  status TEXT NOT NULL,
  method TEXT NOT NULL,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vault_audit_user_id ON vault_unlock_audit(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS connected_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  account_key TEXT NOT NULL,
  account_label TEXT NOT NULL,
  account_email TEXT,
  scopes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'disconnected',
  token_encrypted TEXT,
  last_refresh_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, account_key)
);

-- B. Plan (Projects, Tasks, Dependencies, Routines, Automations, Audit/History)
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#4169E1',
  status TEXT NOT NULL DEFAULT 'active',
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  archived_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_name TEXT NOT NULL DEFAULT 'Personal',
  project_id TEXT,
  goal_id TEXT,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'To do',
  priority TEXT NOT NULL DEFAULT 'None',
  scheduled_date TEXT NOT NULL DEFAULT '',
  scheduled_time TEXT NOT NULL DEFAULT '',
  deadline TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  repeat_rule TEXT NOT NULL DEFAULT 'Never',
  repeat_days JSONB NOT NULL DEFAULT '["Mon","Tue","Wed","Thu","Fri"]'::jsonb,
  repeat_interval INTEGER NOT NULL DEFAULT 2,
  month_rule TEXT NOT NULL DEFAULT 'Last valid day',
  repeat_end TEXT NOT NULL DEFAULT '',
  missed_policy TEXT NOT NULL DEFAULT 'Keep overdue',
  reminder TEXT NOT NULL DEFAULT 'None',
  tags TEXT NOT NULL DEFAULT '',
  major BOOLEAN NOT NULL DEFAULT FALSE,
  vibration BOOLEAN NOT NULL DEFAULT FALSE,
  linked_note_id TEXT NOT NULL DEFAULT '',
  checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  occurrences JSONB NOT NULL DEFAULT '{}'::jsonb,
  completed_at TIMESTAMPTZ,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tasks_user_status_date ON tasks(user_id, status, scheduled_date);

CREATE TABLE IF NOT EXISTS task_dependencies (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  predecessor_task_id TEXT NOT NULL,
  successor_task_id TEXT NOT NULL,
  relative_due_days INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, predecessor_task_id, successor_task_id)
);

CREATE TABLE IF NOT EXISTS routine_templates (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  repeat_rule TEXT NOT NULL DEFAULT 'Daily',
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_routines_user_id ON routine_templates(user_id);

CREATE TABLE IF NOT EXISTS routine_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template_id TEXT,
  title TEXT NOT NULL,
  run_date TEXT NOT NULL,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_routine_runs_user_id ON routine_runs(user_id, run_date DESC);

CREATE TABLE IF NOT EXISTS automation_rules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  when_trigger TEXT NOT NULL,
  if_condition TEXT NOT NULL,
  then_action TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_automations_user_id ON automation_rules(user_id);

CREATE TABLE IF NOT EXISTS automation_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE,
  source_event_key TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Passed',
  summary TEXT NOT NULL DEFAULT '',
  run_time TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, rule_id, source_event_key)
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  action TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  path TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_events_user_id ON audit_events(user_id, created_at DESC);

-- C. Goals and Achievements
CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Personal',
  description TEXT NOT NULL DEFAULT '',
  target_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Planned',
  favorite BOOLEAN NOT NULL DEFAULT FALSE,
  linked_project_id TEXT NOT NULL DEFAULT '',
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  memory_note TEXT NOT NULL DEFAULT '',
  cover_data TEXT,
  completed_at TIMESTAMPTZ,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_goals_user_id ON goals(user_id);

CREATE TABLE IF NOT EXISTS achievement_definitions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  condition_text TEXT NOT NULL,
  tier TEXT NOT NULL,
  target_value INTEGER NOT NULL DEFAULT 1,
  source_path TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS user_achievements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES achievement_definitions(id) ON DELETE CASCADE,
  source_type TEXT,
  source_id TEXT,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, achievement_id)
);

-- D. Workspace, Folders, Files, Document Versions
CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_folder_id TEXT,
  name TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'app',
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, name)
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_name TEXT NOT NULL DEFAULT 'Personal',
  name TEXT NOT NULL,
  original_name TEXT,
  type TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'text/plain',
  source TEXT NOT NULL DEFAULT 'App copy',
  content TEXT NOT NULL DEFAULT '',
  storage_key TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  checksum TEXT,
  favorite BOOLEAN NOT NULL DEFAULT FALSE,
  versions JSONB NOT NULL DEFAULT '[]'::jsonb,
  annotations JSONB NOT NULL DEFAULT '{}'::jsonb,
  modified_date TEXT NOT NULL DEFAULT '2026-11-19',
  last_opened_at TIMESTAMPTZ,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_files_user_folder ON files(user_id, deleted, folder_name);

CREATE TABLE IF NOT EXISTS document_versions (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  content TEXT NOT NULL,
  save_source TEXT NOT NULL DEFAULT 'manual',
  checksum TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_doc_versions_file_id ON document_versions(file_id, version_number DESC);

-- E. Lifestyle (Workouts, Sessions, Nutrition, Measurements)
CREATE TABLE IF NOT EXISTS workout_presets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  equipment TEXT NOT NULL DEFAULT 'No equipment',
  duration_minutes INTEGER NOT NULL DEFAULT 20,
  exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_workout_presets_user_id ON workout_presets(user_id);

CREATE TABLE IF NOT EXISTS workout_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preset_id TEXT,
  title TEXT NOT NULL,
  session_date TEXT NOT NULL,
  minutes NUMERIC(6,1) NOT NULL DEFAULT 20,
  sets_logged INTEGER,
  preset_snapshot JSONB,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_workout_sessions_user_date ON workout_sessions(user_id, session_date DESC);

CREATE TABLE IF NOT EXISTS nutrition_entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  food_name TEXT NOT NULL,
  portion TEXT NOT NULL DEFAULT '1 serving',
  calories INTEGER NOT NULL DEFAULT 0,
  protein_g INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  photo_data TEXT,
  storage_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_nutrition_user_date ON nutrition_entries(user_id, entry_date);

CREATE TABLE IF NOT EXISTS measurements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  measured_on TEXT NOT NULL,
  weight_kg NUMERIC(6,2) NOT NULL,
  height_cm NUMERIC(6,2) NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_measurements_user_date ON measurements(user_id, measured_on DESC);

-- F. Assistant, Notifications, Sync
CREATE TABLE IF NOT EXISTS assistant_action_proposals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  companion TEXT NOT NULL,
  intent TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed',
  result_entity_type TEXT,
  result_entity_id TEXT,
  previous_state JSONB,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_assistant_proposals_user ON assistant_action_proposals(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'Activity',
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  time_label TEXT NOT NULL DEFAULT '',
  path TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  group_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read, created_at DESC);

CREATE TABLE IF NOT EXISTS sync_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_mutation_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, client_mutation_id)
);
