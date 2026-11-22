> **React.js frontend-only scope:** All pages below are client-rendered mock interfaces and simulated actions. No live APIs, backend, cloud, Gmail, OAuth, or AI connections.

# Personal Space — Approved Information Architecture & Individual Screen Map

Revision: 2026-11-19 | Owner: Jon Vincent Din | Status: **Five workspaces, minimalist UI**

## Mandatory navigation model

```
Personal Space (global app shell)
├─ PLAN (primary rail)
│  ├─ Calendar             -> Month | Week | Day | Agenda
│  ├─ Tasks                -> Today | Task Inbox | Upcoming | Completed
│  ├─ Projects             -> Project list | Project detail | Task Chains
│  ├─ Routines             -> Templates | Schedule | Instances
│  ├─ Automations          -> When/If/Then builder | Runs
│  └─ History              -> Completed | Overdue | Skipped
├─ GOALS
│  ├─ Bucket List
│  ├─ In Progress
│  ├─ Milestones
│  ├─ Completed
│  └─ Achievements
├─ WORKSPACE
│  ├─ Notes Library
│  ├─ Recent Documents
│  ├─ Open Documents       -> in-app document tabs
│  ├─ App Drive
│  ├─ Google Drive
│  └─ Trash
├─ LIFESTYLE
│  ├─ Overview
│  ├─ Workouts
│  ├─ Workout Presets
│  ├─ Nutrition
│  ├─ Measurements
│  └─ Streaks
└─ INBOX (EMAIL)
   ├─ All Inboxes
   ├─ Gmail Account 1 (dynamic)
   ├─ Gmail Account 2 (dynamic)
   ├─ Unread
   └─ Attachments

Global only (not sixth primary workspace): Search / Ctrl+K, Quick Add,
Notifications, Profile, Settings, Sync status, Max/Badi assistant launcher.
Hidden security route: private vault via intentional logo gesture + auth.
```

**28 contextual primary subpages:** Plan 6 + Goals 5 + Workspace 6 + Lifestyle 6 + Inbox 5. **9 distinct format-specific editor interfaces** and **3 AI demonstrations** bring the previous reference set to **40 individual images**. Startup/PIN, detail states, mobile variants, and errors are **additional required Figma frames**, not squeezed into those 41.

## Rules

- Global primary navigation has exactly **Plan | Goals | Workspace | Lifestyle | Inbox**. Desktop primary rail remains visible/collapsible. Current workspace controls the secondary navigation, whose items never leak to other workspaces.
- Don't confuse **Plan > Tasks > Inbox** (uncategorized task capture) with **Inbox** (Gmail workspace).
- Desktop: 1440px reference, initial primary navigation 180–200px / collapsed 68–80px; optional contextual subnav 200–230px; responsive content; optional docked AI pane 360–400px.
- Mobile: 390px reference, `Plan`, `Goals`, `Workspace`, `Lifestyle`, `More` bottom bar; More provides email Inbox and global utilities. Secondary items use an accessible view picker, sheet or top tabs, never a permanent second sidebar. Show nested back navigation. Artboard annotations for 360px/768px.
- All screens are **editable** Figma frames. The 1600x1000 PNGs are visual layout references, never flattened backgrounds used as the final UI. New designs should not reproduce mistaken spelling/measurements from generated reference images.
- On desktop, support a fixed header, breadcrumb/context title, one primary New action, filters and list/detail where useful. On mobile, avoid dense three-column screenshots.
- Opening an existing supported document creates/focuses a **document tab inside Workspace**, not another workspace rail item. The currently active editor replaces the normal content area and can collapse the secondary navigation.
- The default successfully unlocked destination is **Plan → Calendar** or a safely restored view.
- Notifications/settings are global overlays/routes. No private vault entries in search/assistant/notifications.

## Plan — six individually designed desktop + mobile views

| File reference (from previous screen pack) | Screen design | Interaction requirements |
| --- | --- | --- |
| `Plan/plan_01_calendar.png` | Calendar with Month/Week/Day/Agenda, events and linked task/goal/workout items | Event detail, time slot creation, unscheduled drawer, dragging/confirming a reschedule, recurrence scope |
| `Plan/plan_02_tasks.png` | Task list with Today/Upcoming/Completed local filters and priority badges | Quick Capture, edit details, recurring schedule preview, complete/skip, overdue status, open Max |
| `Plan/plan_03_projects.png` | Project list and selected project, completion indicator | Drill into Task Chains, dependencies, blocked step, next-step activation, linked note |
| `Plan/plan_04_routines.png` | Saved templates, upcoming routine sessions, habit/checklist structure | Template create/duplicate, start/edit one instance, repeat scheduling |
| `Plan/plan_05_automations.png` | When → If → Then rules, rule status and run log | Create/edit automation, dry-run/review, pause/enable, error/retry, prevent duplicate actions |
| `Plan/plan_06_history.png` | Completed, Overdue, Skipped segments, events with timestamps | Sort/filter, audit source, reopen, access original task |

Nested, not more global tabs: Tasks > Inbox/Today/Upcoming/Completed; Projects > Task Chains; Automations > Run Log. Important work such as recurring tasks, dependencies, reminders and urgent vibration settings must have real prototype steps.

## Goals — five individually designed desktop + mobile views

| Reference | Screen design | Key journey |
| --- | --- | --- |
| `Goals/goals_01_bucket_list.png` | Rich but restrained goal cards; All/Unscheduled/Planned states | New goal, optional images, optional date, linked tasks |
| `Goals/goals_02_in_progress.png` | Active goals with realistic progress and details | Update step, link project/task, choose date |
| `Goals/goals_03_milestones.png` | Milestones within goal, clear checklist/phase status | Finish milestone, inspect progress |
| `Goals/goals_04_completed.png` | Completed goals with dates, memories, photos | View completion record, archive/restore |
| `Goals/goals_05_achievements.png` | Trophy cabinet, earned/locked tiers and conditions | Drill into badge, show unlock moment, prevent duplicate rewards |

## Workspace — six library/navigation screens + nine editor screens

| Reference | Surface | Essential content |
| --- | --- | --- |
| `Workspace/workspace_01_notes_library.png` | Notes library | Search, folders, tags, favorites, `+ New` opens **file-type chooser before creation** |
| `Workspace/workspace_02_recent_documents.png` | Recent documents | Last opened, type/source badge, quick reopen in same existing editor tab |
| `Workspace/workspace_03_open_documents.png` | Open documents | Open tab strip, unsaved indicators, switch and dirty-close recovery |
| `Workspace/workspace_04_app_drive.png` | App Drive | Account-owned app storage, upload progress, pending offline queue, grid/list, move/copy/download |
| `Workspace/workspace_05_google_drive.png` | Google Drive | Scoped selected-file access, connect/reconnect, link/import-copy, source/copy distinction |
| `Workspace/workspace_06_trash.png` | Trash | Deleted app items, restore or confirm permanent removal |

Dedicated independent editor screens (each desktop **and** mobile, with type-specific toolbar and canvas):

1. `Workspace/workspace_07_editor_note.png` — Personal Note rich-text record with image attachments and outline.
2. `Workspace/workspace_08_editor_docx.png` — Word DOCX paged editing canvas with page/layout options.
3. `Workspace/workspace_09_editor_xlsx.png` — Excel XLSX spreadsheet grid, active cell, formula bar and sheet tabs.
4. `Workspace/workspace_10_editor_txt.png` — plain TXT monospace editing, word-wrap and encoding, **no rich formatting**.
5. `Workspace/workspace_11_editor_md.png` — Markdown source and preview, split view on desktop.
6. `Workspace/workspace_12_editor_csv.png` — CSV/TSV single-table editor, delimiter preview, no workbook sheets.
7. `Workspace/workspace_13_editor_json.png` — JSON/code source, syntax and validation, no code execution.
8. `Workspace/workspace_14_editor_pdf.png` — PDF page viewer/annotations, not arbitrary source-layout editing.
9. `Workspace/workspace_15_editor_png.png` — image preview/crop/annotation with save-a-copy preserving original.

Additional mandatory frames: creation type chooser, choose name/template/folder, import progress, offline/pending upload, close unsaved, save conflict, compatibility warning, mobile open-document switcher.

## Lifestyle — six individually designed desktop + mobile views

| Reference | Screen design | Interaction requirements |
| --- | --- | --- |
| `Lifestyle/lifestyle_01_overview.png` | Calm everyday health/fitness summary | Upcoming workout, meal diary shortcut, measurement reminder, Badi launcher |
| `Lifestyle/lifestyle_02_workouts.png` | Planned and completed sessions | Start/resume/pause/finish session, log sets/rest timer |
| `Lifestyle/lifestyle_03_presets.png` | Home/Gym/custom workout templates | Builder, duplicate/edit/reorder, preset history preserved |
| `Lifestyle/lifestyle_04_nutrition.png` | Date-based food/photo diary, daily totals | Breakfast/lunch/dinner/snack, add photo/portion/calories, change date, offline queue |
| `Lifestyle/lifestyle_05_measurements.png` | Height/weight date series and trends | Monthly reminder for both, unchanged-value confirmation, units |
| `Lifestyle/lifestyle_06_streaks.png` | Training streak and schedule visibility | Preserve streak on planned rest days, history, best streak |

## Inbox — five individually designed desktop + mobile views

| Reference | Screen design | Interaction requirements |
| --- | --- | --- |
| `Inbox/inbox_01_all_inboxes.png` | Combined read-only Gmail thread list | Account badges, select message, reader detail |
| `Inbox/inbox_02_gmail_1.png` | Gmail account 1 scoped view | Connect/reconnect, account-specific threading |
| `Inbox/inbox_03_gmail_2.png` | Gmail account 2 scoped view | Distinguish messages/accounts, permission expiry |
| `Inbox/inbox_04_unread.png` | Unread filter across connected accounts | Filter/search, read without falsely changing Gmail unread state |
| `Inbox/inbox_05_attachments.png` | Attachment collection | Preview/download when permitted and cached-state guidance |

Do not visually imply the app can send or delete mail in the initial release. Gmail integrations are mock states in Figma.

## AI demonstrations — individual editable frames

| Reference | Context | Simulated action steps |
| --- | --- | --- |
| `AI/ai_01_max_create_recurring_task.png` | Max opened alongside Plan/Tasks | Request → parsed editable task → Review → Saving → Created → undo/open |
| `AI/ai_02_max_plan_bucket_goal.png` | Max opened alongside Goals/Bucket List | Goal plan proposal → review suggested milestones → create linked goal/task → undo |
| `AI/ai_03_badi_start_workout.png` | Badi opened alongside Lifestyle/Workouts | Ask start saved Home Workout → select preset → start → active session → finish/log |
| `AI/ai_04_generated_action_proposal.png (optional additional state, NOT in 40-image reference pack)` | Generic AI permission/review state | Show action scope, editable parameters, confirm/cancel, pending/error/success |

For editable designs, use the reference images as inspiration only, not as a flattened mockup. All chat bubbles, action proposals and buttons are native Figma components.

## Additional non-negotiable screens beyond the original 41

- Splash intro desktop + mobile, with real **existing** duo artwork/animation and reduced-motion version.
- First run Welcome, Sign in, Register, Verify Email, Forgot Password, onboarding.
- App PIN first-time setup, confirmation, unlock, wrong attempt, timed cooldown/lockout, recovery, offline configured-device unlock, session expired; desktop + mobile representative states.
- Notifications panel and grouped activity, Settings (profile, theme, sync, connected apps, AI, security), hidden vault authenticated flow.
- Desktop light/dark, mobile light/dark; synchronization and connection failures; keyboard navigation and reduced motion.

## What must not happen

- No single 41-up image board, collage, or three-column visual-style comparison.
- No old nine-destination global sidebar.
- No copy/pasting the exported screenshots as final artboards.
- No invented chibi mascots in place of the prior PNG pack.
- No task duplication when shown in Calendar; no unexpected goal dates.
- No generic editor pretending to be DOCX, XLSX and TXT simultaneously.
- No cloud success if work is saved only on-device; no claiming integrations actually run in a prototype.
