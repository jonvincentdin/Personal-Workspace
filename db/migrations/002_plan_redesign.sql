-- Folio Plan Redesign Migration (002)
-- 1. Hard-delete Routines & Automations tables
DROP TABLE IF EXISTS automation_runs CASCADE;
DROP TABLE IF EXISTS automation_rules CASCADE;
DROP TABLE IF EXISTS routine_runs CASCADE;
DROP TABLE IF EXISTS routine_templates CASCADE;

-- 2. Add Kanban board columns & metadata to projects
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS columns JSONB NOT NULL DEFAULT '[{"id":"todo","title":"To Do","done":false},{"id":"doing","title":"Doing","done":false},{"id":"done","title":"Done","done":true}]'::jsonb;
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS target_date TEXT NOT NULL DEFAULT '';
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS linked_note_id TEXT NOT NULL DEFAULT '';

-- 3. Add Kanban column & ordering fields to tasks (unified single source of truth)
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS column_id TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_tasks_project_column
  ON tasks(user_id, project_id, column_id, sort_order);

-- 4. One-time idempotent backfill: migrate any legacy projects.steps JSONB into real linked tasks
INSERT INTO tasks (
  id,
  user_id,
  project_name,
  project_id,
  title,
  notes,
  status,
  priority,
  scheduled_date,
  column_id,
  sort_order,
  completed_at
)
SELECT
  COALESCE(NULLIF(elem->>'id', ''), p.id || '-step-' || ord::text) AS id,
  p.user_id,
  p.title AS project_name,
  p.id AS project_id,
  COALESCE(NULLIF(elem->>'title', ''), 'Project task') AS title,
  COALESCE(elem->>'notes', '') AS notes,
  CASE WHEN COALESCE((elem->>'done')::boolean, false) THEN 'Completed' ELSE 'To do' END AS status,
  COALESCE(NULLIF(elem->>'priority', ''), 'None') AS priority,
  COALESCE(elem->>'date', '') AS scheduled_date,
  CASE WHEN COALESCE((elem->>'done')::boolean, false) THEN 'done' ELSE 'todo' END AS column_id,
  (ord - 1)::integer AS sort_order,
  CASE WHEN COALESCE((elem->>'done')::boolean, false) THEN NOW() ELSE NULL END AS completed_at
FROM projects p,
     LATERAL jsonb_array_elements(COALESCE(p.steps, '[]'::jsonb)) WITH ORDINALITY AS s(elem, ord)
WHERE jsonb_typeof(COALESCE(p.steps, '[]'::jsonb)) = 'array'
  AND jsonb_array_length(COALESCE(p.steps, '[]'::jsonb)) > 0
ON CONFLICT (id) DO NOTHING;

-- Clear legacy steps once backfilled so tasks is the sole source of truth
UPDATE projects
SET steps = '[]'::jsonb
WHERE jsonb_typeof(COALESCE(steps, '[]'::jsonb)) = 'array'
  AND jsonb_array_length(COALESCE(steps, '[]'::jsonb)) > 0;
