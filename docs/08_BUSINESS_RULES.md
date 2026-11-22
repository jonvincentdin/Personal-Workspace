# 08 — Functional business rules: link the features, don't just save isolated rows

## Common lifecycle

All user-owned data must be isolated by session identity. Save creates real durable server record or explicitly queued local draft. Changes are observable across related screens and history, with one canonical entity. Soft delete/restore for user content; archive distinct from delete; show explicit result with timestamp when useful. Optional Undo performs a true inverse transaction and respects dependency constraints. Normalize dates by user timezone; store instants as UTC + time zone rules for recurring local events.

## Tasks, deadlines and recurrence

1. Task has separate optional start date, deadline, scheduled calendar block, estimated duration, reminders and priority. They are not interchangeable; editing reminder never silently changes deadline.
2. Task states: To do, In progress, Blocked, Completed, Skipped. Overdue is calculated from due date and unfinished state, not a mutually exclusive status. Allow reopen.
3. Recurrence types: daily, weekdays, selected weekdays, weekly, monthly, custom interval, completion-relative (N days after last completion), repeat until date/count, pause, exceptions. Show future preview. A 31st-day rule must either skip invalid month or use last valid day, by explicit choice.
4. Each recurrence occurrence has a unique stable key and outcome; completing today doesn't rewrite earlier dates. Missed occurrence policy is configurable: leave overdue, carry forward, or skip. Do not duplicate infinite future rows or piles of indistinguishable overdue tasks.
5. Edit scope for recurring item must be `this occurrence`, `this + future`, `entire series`, with appropriate split/version logic and notification rescheduling.
6. High/Urgent reminder intensity can be configured by user but actual vibration/closed-app delivery requires platform support; no promises beyond app/browser capacity.
7. Today contains scheduled tasks plus eligible due/overdue tasks as specified by filters, no duplicate rows if multiple conditions apply.

## Projects and task chains

1. Chain is a directed acyclic graph (DAG): `Research -> Outline -> Draft -> Review -> Submit`, with optional parallel edges and multiple prerequisites. Reject cycles, self-edges and foreign-owner links.
2. Only when all eligible prerequisites are completed does a successor become unblocked. Completion of a predecessor records one transition even if request is retried.
3. Step deadlines can be absolute or relative (e.g. two days after prerequisite completes). Relative deadlines materialize when dependency is satisfied using user timezone.
4. Skip/reopen predecessor prompts impact options on downstream tasks; never auto-complete or erase children.
5. Progress derived from required steps. Chain templates are reusable blueprints; instantiation creates new task IDs.

## Routines and automation

1. Routine template saves ordered checklist/scheduled repeat settings; each run snapshots template so later edits don't corrupt history.
2. Automations are explicit `When -> If -> Then` rules with enabled/paused state, human-readable summary, validation, preview, run log, retry, idempotency and permission constraints.
3. Built-in task-chain advancement should not require an extra automation rule; avoid double-running.
4. No unreviewed automation can expose vault contents, delete whole files, or send emails. Rule actions run under authenticated user scope.

## Calendar

Calendar is a **projection**, not a second store. It aggregates dated task occurrences, dated goals, workouts and measurement reminders with distinct labels/icons. Undated tasks/goals live in Unscheduled. Rescheduling a calendar event modifies the original. Prevent event drag causing duplicate creations. Store user timezone and support week/day/month/agenda.

## Goals and achievements

1. Goal may be undated indefinitely, and setting/removing date changes Calendar projection; linked project/task stays the same record.
2. Milestones store completion independently; progress is derived from required milestones or explicitly documented completion mode. Completed goal can attach memory text/photo.
3. Achievement unlocking is idempotent. `First Dream Realized`: completed eligible bucket-list goal; `Big Task Complete`: designated milestone task; `Project Finisher`: required project tasks done; `Workout Consistency`: first workout and planned streak thresholds. Never reward dangerous calorie restriction or body-weight change.
4. Archive vs complete vs delete remain distinct. When goal is restored, recompute eligibility without duplicate trophies.

## Lifestyle and streaks

1. Workout preset defines planned exercises/sets/rest; active session holds snapshot. Multiple sessions do not double-count the same scheduled qualifying day.
2. Planned training day completed -> increments streak. Planned rest day -> preserves but does not increment. An unfinished planned day past local day boundary -> break streak per configured threshold. Extra unscheduled sessions log without double-counting. Schedule changes don't rewrite historic sessions.
3. Nutrition diary scoped by selected local date, meal type (breakfast/lunch/dinner/snack), manual calories/portion/macros/photo. Food image **is not automatic calorie estimation** without explicit enabled model and a confidence label. New day never erases previous day.
4. Measurements track both weight and height, dated and unit-normalized. Monthly reminder offers snooze/unchanged confirmation; notifications and Calendar link to the same reminder.

## Settings / sync / notifications

1. Cloud sync enabled on by default when configured; Automatic vs Manual. Automatic can sync on meaningful action and/or a scheduled target (default 10 minutes), plus optional reconnection. Manual permits explicit `Sync now` but **no silent background upload**. Master disabled: retain device drafts and do not upload.
2. Saved locally != saved to Neon != synced to provider. Show queued count, last successful sync, conflicts and failures. Browser background intervals are best-effort, not guaranteed when closed/suspended.
3. Conflict resolution compares versions and offers keep local, keep server, save both where data type permits. Never auto-overwrite protected remote original.
4. Meaningful committed actions create grouped activity entries: task mutation, goal completion, chain advancement, workout completion, file save/transfer, sync outcome. Keystrokes and duplicate autosave ticks do not flood notifications.
5. Reminder alerts require permission and can be snoozed/dismissed/completed; native closed-app vibration only with supported native wrapper and OS permissions.

## Assistant action rules

AI proposal is not an authorized mutation. Parsed text -> validate -> editable proposal -> user confirmation (especially bulk/destructive) -> same server service as manual action -> result/Undo. No direct SQL, credential reading or unsanitized provider actions. Offline cloud AI explicitly unavailable; local deterministic commands can still be useful and clearly identified.

## Auth and security-dependent business logic

Startup device PIN is distinct from account login and distinct from hidden-vault verification. A signed-in device PIN never bypasses API authorization. Offline device unlock cannot revalidate cloud session or fetch uncached data. Five taps on logo reveals only vault entry flow, never vault secrets; fresh verification, encryption, owner checks and rate limits guard actual data. If secure prerequisites missing, refuse vault storage and keep safe locked placeholder.
