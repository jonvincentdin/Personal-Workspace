# 09 — Feature-by-feature intention of all five workspaces

This is **product behavior** beyond the raw button list. Use the user's existing components and designs, not a redesign. These are distinct pages, not one crowded dashboard.

## PLAN — coordinate time, tasks and projects

### Calendar
- Primary landing surface after successful auth/PIN: Month, Week, Day, Agenda; mobile defaults agenda with compact date picker.
- Events from tasks/recurrence occurrences, scheduled goals, planned workouts, weight+height monthly reminders. Color/label by type, not color alone.
- Selecting event opens owning record detail; creating from slot pre-fills date, leaves duration editable; unscheduled panel includes undated goals/tasks.
- Tests: editing task time updates calendar without creating another record; drag operation confirms and supports Undo; recurrence scope correct.

### Tasks
- Today, Inbox, Upcoming, Completed local views; create title-only task in one step, then optional advanced fields.
- Detail: priority, start/due/scheduled block, estimated duration, repeat rule, reminders/snooze, project, tags, subtasks, notes, attachment, linked document, status, activity/history.
- Focus mode/Pomodoro optional; filter and bulk actions; History records real outcomes.
- Tests: form creates persisted task, prioritization and filters change list, completion updates history, recurring entry creates only desired occurrence.

### Projects
- Project list, status/progress, detail with task list and task chains (DAG). Ability to add/edit/reorder steps and dependencies, see blocked next step and current active step.
- Relative due dates, parallel prerequisites, reusable template, dependency graph desktop + accessible ordered mobile view.
- Tests: completing predecessor unblocks next step once, circular edges rejected, reopening handles downstream explicitly.

### Routines
- Reusable templates (morning, evening, study, home/gym workout integration as appropriate), saved schedules, one-off run history, ordered checklist instances and clear difference between template vs run.
- Tests: editing template doesn't alter completed run, run steps persist after reload.

### Automations
- Readable `When / If / Then` wizard, templates, enable/pause, last run, test preview, run log, failure/retry; automations are not AI chat.
- Tests: event fires action once, disabled rule does nothing, errors appear in run history.

### History
- Completed/Overdue/Skipped with search/date/project/recurrence filter and manual/automation action origin, reopen/restore appropriately.
- Tests: overdue never conflated with completed late, undo creates correct reversal.

## GOALS — purposeful bucket-list planning

### Bucket List
- Image-led cards with categories, favorites, dates optional, description, milestones, linked project/tasks, goal detail. Undated goals are normal.
- Tests: undated goal never appears on calendar, explicit date adds one calendar projection.

### In Progress
- Active goals and milestone progress, links to relevant task/project and next action. No duplicate goal record.

### Milestones
- Milestone completion and ordering, progress summaries, completion notes or photos. Update goal status consistently.

### Completed
- Accomplished goals, completion photo/story/memory, date, reopen/archive.

### Achievements
- Trophy cabinet showing locked/earned; illustrated distinct criteria: First Dream Realized, Big Task Complete, Project Finisher, Workout Consistency. Unlock event links to real source and only once.

## WORKSPACE — files and editors

### Notes Library
- Searchable folders/tags/favorites/recent/trash and **New -> format chooser first**. Supported new types: Personal Note, Word DOCX, Excel XLSX, Plain Text TXT, Markdown MD, CSV/TSV, JSON/Code.
- Existing file opens matching editor directly based on validated type, never creates a bogus new file.

### Recent Documents
- Recent content with accurate filename/source/type/modified date/open state; source can be App Drive or explicitly imported provider copy.

### Open Documents
- Dedicated **in-app** file tabs with per-document state, dirty/saved/pending/conflict badges and type-specific editor UI. No single generic rich-text canvas.
- Separate Personal Note, DOCX, XLSX, TXT, MD, CSV/TSV, JSON, PDF Annotation, Image tool views. More in `10_EDITORS_FILES.md`.

### App Drive
- Private app-owned storage with folders, upload from user-selected device files, copy/move, search/filters, delete/trash/restore, ZIP download, progress/cancel/retry, offline queue when applicable.
- A selected device file makes a new app copy; it is **not** arbitrary read/write access to the device filesystem.

### Google Drive
- Link selected files through OAuth/Picker if configured. Show account, authorized file list, permission status, Import Copy, Open in Google, reconnect/disconnect. Do not pretend to mirror whole Google Drive.

### Trash
- Restore/delete forever with confirmation, source-aware policy and retention. No arbitrary deletion of provider originals.

## LIFESTYLE — workouts, nutrition and measurements

### Overview
- Useful daily wellness summary and shortcuts, not a duplicate crowded dashboard: planned workout, calories entered for selected day, water/habits if supported, streak, next measurement reminder.

### Workouts
- Browse sessions, start saved workout, active screen with exercise/sets/reps/rest timer, pause/resume/finish summary; group streak and achievement notifications.

### Workout Presets
- Home Workout/Gym Workout/custom creation; edit/duplicate/reorder/archive, schedule and template. Editing doesn't rewrite history.

### Nutrition
- Day switcher, breakfast/lunch/dinner/snacks, food name/portion/manual calorie/macros, real photo uploads where private storage exists, history and totals; no model-inferred accurate calories from photo by default.

### Measurements
- Weight & height together or separately dated; unit conversion, history trend and monthly update reminder; unchanged-value confirmation.

### Streaks
- Current/best streak by planned training days; rest days preserve, don't increment; detailed historical breakdown and editable rules with future-only effects.

## INBOX — **read-only** Gmail viewer

### All Inboxes
- Unified account-thread list, sender/subject/date/snippet, account color/badge, thread reader, filter/search.

### Account-specific inbox
- Two sample accounts in designs, but architecture supports N connected accounts with OAuth per account, each isolated; no hardcoded two-account database limit.

### Unread
- Filter by remote unread status; opening app thread does not silently mark Gmail read when readonly scope. Distinguish `Viewed in Personal Space` from Gmail read state.

### Attachments
- Files in permitted messages, safe metadata/preview/download, opens original thread; provider scope required.

**Important:** Gmail integration requires real Google OAuth consent and possible restricted-scope verification. Without provider approval, replace old hardcoded connected-success UI with clearly labeled sample/demo or provider-not-configured state. Never send/compose/archive/delete Gmail messages in initial readonly feature.

## Global services and settings

- Notifications/activity drawer (All, Unread, Reminders, Activity, System) with grouping and marks read.
- Companion preferences and quiet/reduced motion.
- Appearance Light/Dark/System, timezone, date format, profile, active sessions, sync preferences.
- Security and hidden private vault (extra auth): never mixed into ordinary tabs.
- Startup splash -> sign-in/register/verify when needed -> six-digit startup PIN -> Plan/Calendar. Offline unlock is local-cached only, not a cloud auth substitute.
