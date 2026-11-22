# 02 — Application navigation, routing and page hierarchy

**Five primary workspaces.** A persistent compact rail switches workspace; the adjacent contextual subnav changes by workspace; the central area hosts the actual page; optional docked assistant appears on the right without covering controls. Settings/search/notifications/profile are utilities, *not* additional primary workspaces. Mobile: labeled bottom navigation for Plan, Goals, Workspace, Lifestyle, More (Inbox under More if width limited), with a clear return path; one content pane at a time.

## Core routes (recommended URLs; map to existing route conventions)

| Workspace | Subtab (must be distinct view) | Internal views/detail routes |
|---|---|---|
| Plan | Calendar | `/plan/calendar` → month/week/day/agenda, date selection, events, unscheduled |
| Plan | Tasks | `/plan/tasks` → Today/Inbox/Upcoming/Completed, task detail, new/edit, recurrence |
| Plan | Projects | `/plan/projects` → project detail, tasks, task chains, dependencies, timeline |
| Plan | Routines | `/plan/routines` → preset library, template editor, occurrences |
| Plan | Automations | `/plan/automations` → When/If/Then builder, enable/pause, run log |
| Plan | History | `/plan/history` → Completed/Overdue/Skipped, reopen/restore |
| Goals | Bucket List | `/goals/bucket-list` → goals gallery, undated/dated filters, detail |
| Goals | In Progress | `/goals/in-progress` → active goals, linked tasks, progress |
| Goals | Milestones | `/goals/milestones` → milestone steps and progress |
| Goals | Completed | `/goals/completed` → memory/photo/note, restore/archive |
| Goals | Achievements | `/goals/achievements` → trophy cabinet, locked/unlocked/detail |
| Workspace | Notes Library | `/workspace/notes` → folders/tags/search/new-type chooser |
| Workspace | Recent Documents | `/workspace/recent` → recent/editable files |
| Workspace | Open Documents | `/workspace/open` → in-app document tabs and editor routes |
| Workspace | App Drive | `/workspace/app-drive` → private files/folders, upload/move/ZIP |
| Workspace | Google Drive | `/workspace/google-drive` → selected linked files/provider state |
| Workspace | Trash | `/workspace/trash` → restore/permanent delete with confirmation |
| Lifestyle | Overview | `/lifestyle/overview` → summary, daily habits, shortcuts |
| Lifestyle | Workouts | `/lifestyle/workouts` → sessions, active workout, finish/summary |
| Lifestyle | Workout Presets | `/lifestyle/presets` → home/gym/custom builder |
| Lifestyle | Nutrition | `/lifestyle/nutrition` → food entries/photo, date switch, totals |
| Lifestyle | Measurements | `/lifestyle/measurements` → weight+height history/reminder |
| Lifestyle | Streaks | `/lifestyle/streaks` → planned-schedule streak, rest days |
| Inbox | All Inboxes | `/inbox/all` → unified readonly list, thread reader |
| Inbox | Gmail Account 1 | `/inbox/account/:accountId` → mailbox-specific messages |
| Inbox | Gmail Account 2 | Same account-switchable route, no hardcoded limit of two |
| Inbox | Unread | `/inbox/unread` → provider-read state and cached state |
| Inbox | Attachments | `/inbox/attachments` → safe preview/download/open thread |

## Global surfaces

- Search/command palette (`Ctrl+K`/`Cmd+K`), scoped search by authorized user, never query vault secrets.
- Notifications bell opens drawer/sheet: All, Unread, Reminders, Activity, System; not a main tab.
- Profile menu: profile/settings, appearance, account security, sign out.
- Settings: Profile; Appearance/Accessibility; Notifications/Vibration; Offline & Sync; Connected Apps; Companions & AI; Lifestyle Preferences; Security; Data & Storage.
- Splash, welcome, sign-in, register, email verification, password recovery, PIN setup/confirm/unlock/recovery, lock/session expiration.
- Hidden private vault entry (five deliberate logo taps + accessible alternative) goes to separate extra verification; never in ordinary sidebar/search/AI.
- Assistant launcher: Max default in Plan/Goals/Workspace/Inbox; Badi default in Lifestyle, switchable; docked panel desktop, bottom sheet/full-screen mobile.

## Navigation rules

- Preserve selected subtab when switching workspaces and returning, unless security context expires.
- URL identifies destination; modal can encode its context when deep link helpful; browser back restores correct tab, filter, selection and scroll where feasible.
- No new top-level tab for each editor, automation state, email, or project.
- Opening files creates **in-app document tabs** (`/workspace/document/:documentId`), separate from workspace nav. Maintain dirty indicators and per-tab selections/history, show unsaved warning on close.
- Plan Calendar displays linked scheduled tasks/goals/workouts/measurement reminders without cloning original records. Undated items remain unscheduled.
- Mobile doesn't squeeze 3 desktop panes into 390px; use drill-in detail pages, sheets, responsive local nav and file tab switcher.
