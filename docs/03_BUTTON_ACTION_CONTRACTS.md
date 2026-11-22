# 03 — UI contract: PURPOSE OF EVERY BUTTON, tab, input and action

**Agent instruction:** The descriptions below are the canonical intended behaviors. Identify the *actual* corresponding React component and handler in the repository; connect it to domain state, API call and visible result. The final `IMPLEMENTATION_STATUS.md` must have one row for **every real control found in the code**, including controls not explicitly named here. No inert UI, console-only handlers, or pretend-success toasts.

## Universal action protocol

For every button or interaction, define: `trigger -> permission/precondition -> validation -> state mutation/query -> real persistence or explicitly local draft -> visible feedback -> failure/retry -> undo/restore when applicable -> keyboard/mobile behavior`. Disable only with an explanation/tooltip or adjacent text. Buttons that navigate must actually navigate. No double-submit, duplicate notifications or duplicate records from retries. Confirm destructive changes. Every form has cancel, loading, validation, success and error behavior.

### Global shell and cross-app controls

| Control | Required behavior |
|---|---|
| Primary workspace icons/labels | Change workspace; restore most recent subtab; update URL, focus and accessible active state. |
| Contextual subtab item | Navigate to unique screen, preserve filter/deep link state, back/forward. |
| Sidebar collapse/expand | Toggle width, persist preference, keyboard reachability; full content remains accessible. |
| Mobile hamburger/More/back | Open nav sheet, navigate, close safely; preserve active workspace and back route. |
| Global search icon/text | Open authorized cross-app search: tasks, notes, files and goals; debounced results, empty state, categories, open selected item; no vault search or unrelated private content. |
| `Ctrl+K` / `Cmd+K` | Open command palette; Enter selects; arrows navigate; Esc dismisses; show shortcuts. |
| `+ Quick Add` | Context-aware creation menu (task, goal, new note/file-type chooser, workout/meal); doesn't silently create incorrect type. |
| Sync indicator / `Sync now` | Show server-connected status, last sync and pending count; queue local edits if supported; refresh/push queued changes according to configured policy, no fake cloud success. |
| Notification bell | Open notification panel with unread count; filters, read/archive, Open item, permission settings; not a main navigation destination. |
| Notification item / Mark read / Clear | Open linked record; mark only selected item or selected set, persist; don't delete immutable audit history. |
| Profile avatar | Menu Profile, Settings, Lock, Sign out; enforce session end when sign out. |
| Settings cog | Open Settings with current section and save controls. |
| Theme Light/Dark/System | Apply immediately and persist per user/device as appropriate; respect system theme and prevent flash on splash. |
| `Ask Max` / `Ask Badi` launcher | Open relevant assistant panel; switch companion; minimize/close; input composer and actions; never cover editor controls. |
| `Undo` toast | Execute documented compensating action (subject to authorization and time rules), not merely hide toast. |
| Modal X / Cancel | Dismiss without saving unless explicitly autosaved, preserve dirty-draft warnings. |
| Filter/Sort/View controls | Actually transform current dataset with sensible counts and reversible selections. |
| Retry/Refresh | Reissue failed *safe* request, preserve user input; idempotent mutations to avoid duplicates. |
| Help/tooltip | Explain terms or show real help surface; no meaningless dead icon. |

### PLAN — Calendar

| Control | Behavior |
|---|---|
| Month / Week / Day / Agenda | Change date visualization, preserve selected date and filters, include responsive mobile agenda. |
| Previous/Next / Today / date picker | Correct timezone-aware date navigation; Today resets to user's current local date. |
| Filters Tasks/Goals/Workouts/Reminders | Hide/show event types without deleting their source records. |
| `+` on date/slot / Create event | Choose or infer source type, prefill date/time, create linked record, validate time; unscheduled may remain undated. |
| Event click | Open correct source detail (task, goal, workout or reminder); editing updates the source item. |
| Drag/drop event / Reschedule | Show confirmation, validate target, update source record, provide Undo; recurrence asks scope. |
| Recurring event edit scope | Choice `this occurrence`, `this and future`, `entire series`; affect only specified scope. |
| Unscheduled panel / Add to Calendar | List undated tasks/goals, let user explicitly assign dates, never invent defaults. |
| Overflow `+N more` | Open full list for busy day, keyboard accessible. |

### PLAN — Tasks and detail

| Control | Behavior |
|---|---|
| New Task / Quick Capture | Create title-only draft, optional details; validate title; save to DB when authenticated; otherwise mark local pending. |
| Edit/Save/Cancel | Modify existing task with validation; Cancel discards unapplied edits. |
| Checkbox Complete/Reopen | Record outcome per occurrence, update Today/Calendar/History, chain progress and notifications; Undo supported. |
| Start/Pause/Resume/Skip | Update explicit task state; Skip asks how to treat recurrence; don't silently delete. |
| Today / Task Inbox / Upcoming / Completed | Distinct filters, correct counts, no duplicate records. |
| Project/Tag/Priority/status filters | Apply AND/OR semantics consistently; chips clear individually or reset all. |
| Sort (deadline/priority/created/title) | Stable sort; priorities don't override actual deadlines unless user selects sort. |
| Priority None/Low/Medium/High/Urgent | Persist text priority; UI colors supplementary; high urgency can optionally vibrate at scheduled reminder. |
| Scheduled date/time / Start / Deadline | Store separate fields, support no date, all-day and timezone. |
| Estimated duration / Reminder / Snooze | Persist fields; snooze reschedules reminder without secretly changing deadline. |
| Repeat toggle/rule editor | Daily, weekdays, selected weekdays, weekly, monthly, every N units, completion-relative, end date/count, exceptions, next occurrences preview. |
| Reminder toggles / Add another reminder | Support multiple reminders, disabled state if permission denied, no duplicate alert. |
| Subtask Add/Reorder/Check/Delete | Write scoped checklist state, preserve ordering and history. |
| Attach File/Image / Link Note | Open picker, validate type/size, upload private file, link by ID; unlink doesn't delete source. |
| Focus / Pomodoro | Distraction-free mode with local timer, pause/reset, no forced task completion. |
| Archive/Delete/Restore | Confirm; soft delete/trash with restore; never silently purge attachments. |
| Bulk select/Complete/Move/Archive | Confirm scope, accurate partial success, Undo eligible actions. |

### PLAN — Projects, Task Chains, Routines, Automations, History

| Control | Behavior |
|---|---|
| New/Edit/Archive Project | Create/update metadata, ownership, status and tasks; archive retains history. |
| Add task to project / Move task | Reparent existing record rather than clone it; display current project. |
| Add/Remove/Connect chain steps | Build DAG with prerequisite edges, reject circular dependencies. |
| Complete prerequisite / Activate next | Reevaluate eligibility server-side once, unblock only when all prerequisites satisfied. |
| Skip/Reopen prerequisite | Ask what happens to affected dependent tasks; do not auto-complete/delete. |
| Chain template Save/Use | Copy template into distinct editable project instance. |
| New/Edit/Rename/Duplicate routine | Save reusable steps and schedule; completed logs remain immutable when template changes. |
| Start routine / Check step / Finish | Create run/occurrence, persist progress, daily history and completion. |
| Automations New rule | Build `When -> If -> Then` with trigger, conditions, action and human-readable preview. |
| Enable/Pause/Run test / Edit rule | Persist state; test mode uses safe sandbox/no destructive mutations; show rule validation. |
| Automation run log | Show when fired, outcome, errors, retries; avoid processing same event twice. |
| History tabs/filter/search | Completed/Overdue/Skipped timeline with timestamps and source; overdue open vs completed late distinct. |
| Reopen from History | Restore legitimate item/occurrence with dependency checks; record action in audit trail. |

### GOALS — Bucket List, progress, milestones and achievements

| Control | Behavior |
|---|---|
| New Goal / Edit / Save | Create title, description, category, optional date/range, cover, milestones, linked project; allow undated. |
| Favorite / Unfavorite | Persist for owner and update filter. |
| Filters All/Unscheduled/Planned/In progress/Completed | Correct goal subsets; status computed or saved consistently. |
| Upload/Change/Remove cover | Private upload/preview with alt text, size validation, replacement retention rules. |
| Set/Remove date | Update Calendar linked view; undated goal stops appearing on calendar and stays in goals. |
| Link task/project | Reference existing record IDs; unlink doesn't destroy task or project. |
| Add/Edit/Delete/Check milestone | Persist progress and order; update goal percent based on actual milestone logic. |
| Mark goal complete | Capture optional memory note/photo and completion date, trigger eligible achievement once; Undo/restore. |
| Archive/Delete/Restore | Soft delete where appropriate, confirm, preserve attachments for retention. |
| Achievement cabinet filters | Earned/Locked/By category; show exact unlock rule and actual progress. |
| Achievement detail/Share badge | Explain criteria, earned source/time; sharing/export only if implemented, never fake. |

### WORKSPACE — Notes, Open Documents, App Drive, Google Drive, Trash

| Control | Behavior |
|---|---|
| New note/document | **FIRST open type chooser** (Personal Note, DOCX, XLSX, TXT, MD, CSV/TSV, JSON/Code). Cancel creates nothing. |
| Select type / Name / Template / Folder | Explicit file type, filename and destination; open matching editor. |
| Notes list/open/search/tag/favorite | Filter and open correctly; maintain source and type badges; authorized scope. |
| Open existing document | Inspect validated file type, open correct dedicated editor in **in-app tab**, no type chooser. |
| Document tabs click/X/reorder/switcher | Preserve each document's scroll, cursor, history and dirty state; warn before losing unsaved changes. |
| Save / Save As / Download / Export | Save correct format to the intended destination; report local pending vs server saved; warn on loss of fidelity; export explicit. |
| Undo/Redo/Find/Replace | Work inside active editor's own history; not a global fake action. |
| Formatting buttons | Only where supported by document type; TXT must never have rich-text formatting. |
| Import / Upload from device / Drag-drop | Use file picker, validate, progress, cancel/retry, mark offline queued when relevant, never claim cloud save early. |
| Create folder / Rename / Move / Copy | Persist folder hierarchy, handle filename collision, don't create duplicate source on move. |
| Grid/List view / Breadcrumb / Sort | Navigate files reliably, maintain selection and location. |
| Download / ZIP selected | Stream/export real authorized file bytes; partial failure and offline-unavailable states; revoke object URLs. |
| Google Drive Connect / Reconnect / Disconnect | Real selected-file OAuth if implemented, otherwise clearly unavailable; no fake connected account. |
| Google Drive Import copy / Open original | Distinguish linked original from app-owned copy; don't silently overwrite provider file. |
| Trash Restore / Delete forever | Restore path/collision policy; destructive delete only with confirmation and clear scope. |

### LIFESTYLE — Workout, nutrition, measurements, streaks

| Control | Behavior |
|---|---|
| Choose Home/Gym/Custom preset | Show exact saved exercises/sets/reps/rest/notes; switching doesn't change historical sessions. |
| New/Edit/Duplicate/Reorder/Archive preset | Persist preset definition and schedule; archive not delete sessions. |
| Start Workout | Create active session from snapshot of preset; begin first exercise. |
| Complete set / Next exercise / Rest timer | Persist sets and session progress; rest timer pause/skip/resume; no double-count on retries. |
| Pause/Resume/Finish/Discard workout | Explicit state transitions and confirmation, summary, achievements/streak recalculation. |
| Add meal / Edit / Delete | Log date, meal category, food, portion, manual/estimated calories, optional macros and photo; update totals for selected day. |
| Take/Upload/Replace/Remove meal photo | Safe browser picker/camera permission; actual file association, pending upload status. |
| Previous/Next/Today nutrition date | Switch records by local timezone without erasing other days. |
| Update weight+height / History | Save dated measurements and units; allow unchanged confirmation; chart trend from actual values. |
| Monthly measurement reminder | Schedule future notification record, snooze/complete; app calendar link. |
| Streak details / Settings | Planned training days count; rest days preserve streak, extra workout not double-count, clear next goal and historical source. |

### INBOX — Gmail readonly

| Control | Behavior |
|---|---|
| Add/Connect Gmail | Start authorized OAuth with explicit readonly scope/consent; if not configured show setup-needed, never ask Gmail password. |
| All Inboxes / account switcher / Unread | Query selected authorized accounts or scoped cache; show provider vs local cache timestamps. |
| Email thread click/Back | Open real thread or labeled demo cache, show sender, subject, bodies and attachments safely. |
| Search/Labels/Date filter | Readonly querying, correct account scope and pagination. |
| Mark read | **Do not mutate Gmail** under read-only scope; can mark app-local UI viewed state separately with label. |
| Attachment preview/download | Permissions, safe filenames/size, cached-state check, no auto-execution. |
| Refresh/Reconnect/Disconnect | Refresh with provider if authorized, show failures, clear/revoke tokens appropriately. |
| Compose/Send/Delete/Archive | Out of phase by design: do not render working-looking affordances or mutate Gmail without updated scope. |

### AI assistants, splash, PIN, vault, preferences

| Control | Behavior |
|---|---|
| Chat Send / Suggestion chip | Parse only authorized action intents, show proposed change, ask for missing fields; don't mutate before confirmed unless action explicitly low-risk/undoable. |
| Proposal Edit/Confirm/Cancel | Edit parsed fields; validate + persist through the same API as manual action; Cancel is no-op. |
| AI Undo/Open created item | Compensate prior safe action and navigate to real record, show error if invalid. |
| Switch Max/Badi / Quiet/Hide / Motion | Change helper preference and asset, keep current form state; vault suppresses both. |
| Splash Skip/Next | Exit intro immediately, use existing animation asset, reduced-motion static fallback. |
| Sign in / Register / Logout / Password reset | Real auth integration and server authorization where supported; don't claim email sent without provider; validate and rate-limit. |
| PIN digit key/backspace/keyboard | Six masked digits, input, wrong/cooldown/recovery, secure verification, no data exposed behind lock. |
| `Forgot PIN` / Recovery | Verified recovery path; never bypass session or vault auth. |
| Hidden logo five-tap | Only opens vault *entry flow*, not data; extra credentials + verification required. Provide accessible keyboard equivalent. |
| Vault reveal/copy/edit/delete | Only after additional verification, server-side encryption and access checks; auto-remask; don't expose values to AI/search/logs. |
| Settings Save/Reset/Sync mode | Persist changes; automatic/manual/sync-off semantics; no silent upload in manual mode. |

## Additional unlisted controls

The agent MUST enumerate all existing `button`, `a`, `select`, `input`, textarea, keyboard binding, toolbar items, context menu choices and drag handles from actual repository. Add rows to the feature audit for anything missing here. If a new control exists in React but isn't in product spec, give it a coherent purpose consistent with its label or mark it intentionally unavailable with a reason; **do not delete it just because it wasn't mentioned**.

## Status categories for control audit

`WORKING_REAL` = tested persisted behavior; `WORKING_LOCAL` = useful offline/local (clearly labeled); `WORKING_SIMULATED` = disclosed demo; `PARTIAL` = only part implemented with honest status; `BLOCKED_EXTERNAL` = owner/provider auth/paid/integration blocker; `BROKEN` = does nothing or false success. **Final target:** zero `BROKEN`, zero false-positive `WORKING_REAL`.
