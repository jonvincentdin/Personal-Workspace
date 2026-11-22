# Centralized Personal App — Figma AI Design Prompt

Owner: Jon Vincent Din  
Scope: Desktop and mobile UI/UX design and clickable prototype only.  
Usage: Copy the text between PROMPT START and PROMPT END into Figma AI. Begin by importing the existing Max/Badi assets and designing their helper UI before designing the wider app. This active brief is self-contained; use only the sources and requirements included here.

---

## PROMPT START

Design an original, chibi-dog-led personal productivity web app for **Jon Vincent Din**. Begin with the supplied Max/Badi images and their interaction system, then extend that visual identity through the app. It combines calendar planning, advanced tasks, bucket-list goals, separate file-type editors, app file storage, a multi-account Gmail viewer, workouts and daily calorie/photo tracking, achievements, and two AI dog companions.

Create both desktop and mobile designs, with reusable components and meaningful prototype interactions. This is a product design request, not a landing page. Use realistic sample content across connected screens. All connections, AI responses, account verification, saving, and syncing are simulated prototype states. Do not request real credentials or connect a live database.

Use **Personal Space** only as an editable working product label; the app name is not finalized. The owner’s name is **Jon Vincent Din**. Show “Good morning, Jon” where appropriate.

### Existing mascot assets — mandatory reuse

Use the already generated assets from **Max_Badi_Chibi_Asset_Pack_v1.zip**. Extract the ZIP and import/attach the relevant individual files before designing. The pack contains 64 transparent character PNGs and existing splash/helper animations. `Generated_Asset_Usage_Guide.md` maps their filenames and uses.

**Place the supplied images directly into the design. Do not generate, redraw, trace, vectorize, recolor, replace, or invent additional Max/Badi artwork, costumes, expressions, or poses.** Build editable Figma UI components around the imported raster images; their illustration pixels are not editable vector paths. Reuse existing variants for character personalization. Keep original PNG proportions, transparency, coat colors, markings, accessories, and filenames. Use contain-fit and enough space to preserve ears, paws, props, and tails.

Use the existing three-second desktop/mobile splash animations, two-second idle loops, and static reduced-motion posters. Do not generate replacement animation artwork. If an animation cannot play in the chosen Figma workflow, document its motion with the supplied keyposes/review frames and retain the original animated export for implementation. Clearly label playback limitations.

If required files are inaccessible, list their exact names and show a labeled missing-asset slot. Do not substitute dog emojis, generic dogs, AI-generated lookalikes, or a claim that files were inspected. Other UI visual references may guide layout and controls, but must not replace these mascot assets.


### 1. Design direction and layout principles

Make the two original chibi dog helpers the app’s recognizable visual identity. Unless the attached references specify a different visual direction, use this original blue-and-slate fallback: background #F5F7FB, white surfaces, slate text #172033, primary blue #4169E1, secondary teal #1D9A96, and restrained peach accents for celebrations. Use a coordinated dark theme with deep slate #101827 and blue-gray surfaces. Use contemporary sans-serif typography throughout the interface. Favor crisp layouts, clear task rows, soft rounded controls, and purposeful whitespace. Bring personality through Max and Badi’s expressions, costumes, short helpful copy, and occasional small paw details. Keep the work area legible and mature. Start from a fresh component and color system; do not inherit existing screen styling or external product themes. If continuing a previous Figma file, create fresh frames and replace its old foundations before reusing any layout structure.

Apply these design principles visibly:

- **Progressive disclosure:** show essential fields first; reveal recurrence rules, dependencies, automation conditions, and advanced formatting when requested.
- **Adaptive navigation:** persistent sidebar on desktop, compact navigation at medium widths, and a labeled bottom navigation bar on mobile.
- **List–detail layouts:** task, note, and file lists beside the selected item on desktop; separate navigable screens on mobile.
- **Supporting panes:** optional AI chat, task details, and formatting inspectors sit beside the primary workspace on desktop; use sheets or full-screen views on mobile.
- **Visual hierarchy and whitespace:** one primary action per screen; distinct headings, quiet metadata, and generous section spacing.
- **Contextual toolbars:** show editing and bulk-selection actions only where relevant.
- **Recognition over recall:** labeled controls, saved presets, readable rule summaries, and visible next steps.
- **Accessible feedback:** text and icons supplement color, with clear loading, success, error, blocked, offline, and pending states.

Avoid squeezing every module into a dashboard. Avoid a wall of equal cards, oversized decorative charts, excessive gradients, and narrow mobile copies of desktop screens. Use lists for tasks, document surfaces for editors, a calendar grid for scheduling, and an image-led layout for bucket-list goals.

Use Auto Layout, nested reusable components, constraints, semantic color variables, typography styles, and component variants. Use an 8px spacing rhythm with 4px refinements, 16px minimum mobile body/input text, approximately 44–48px touch targets, visible keyboard focus, and accessible text contrast. Use a readable sans-serif family such as Inter throughout headings and controls, with monospace reserved for code or source text.

Create representative frames at 1440px desktop width and 390px mobile width. Annotate behavior at 360px and 768px. Desktop content should remain balanced on wider screens. Mobile pages should scroll vertically without page-wide horizontal overflow; spreadsheet grids and long tables may scroll inside their own containers. Support reduced motion and light/dark/system appearance.

### 2. Information architecture and app shell

Desktop sidebar destinations:

1. Calendar
2. Tasks
3. Bucket List
4. Notes
5. Lifestyle
6. Files
7. Emails
8. Achievements
9. Settings

Calendar is the default landing destination, with a compact Today summary and agenda rather than another crowded dashboard.

Mobile bottom navigation: Calendar, Tasks, Notes, Lifestyle, More. More contains Bucket List, Files, Emails, Achievements, and Settings. Opening these destinations must preserve a clear active navigation state and Back behavior. Do not make Notifications a destination. Do not expose the private Accounts vault in navigation, search, More, or ordinary quick-add menus.

The global shell includes page title, search, contextual quick-add, sync status, notification bell, profile avatar, and a small assistant launcher. On mobile, move secondary actions into overflow menus. A command palette can search normal tasks, notes, goals, and files; exclude private vault contents.

Provide sign-in, registration, email verification, password recovery, and a short skippable onboarding flow. Onboarding covers profile, timezone, notification permission, optional integrations, companion preferences, and sync defaults. Browser notification permission must have an explanatory pre-permission state and a denied state.

### Startup — animated splash, authentication, and app PIN

Use `animations/splash-screen/max-badi_splash_intro_desktop_01.webp` and `max-badi_splash_intro_mobile_01.webp` from the existing pack for the three-second splash. GIF alternatives and light/dark MP4 previews are supplied. Reuse the supplied enter/wave/settle PNG keyposes or actual review frames when Figma playback is unavailable; do not generate new dog art or a replacement animation. Place an editable app mark beside the art, then transition to the PIN pad. Include a skip control and the supplied static posters for reduced motion. Cache artwork for offline startup. In a native build this is an animated in-app intro after the system launch screen.

For an already configured, signed-in device, opening the app leads from Splash → App PIN → Calendar or the safely restored destination. Use a masked six-digit PIN input, usable keypad, keyboard support on desktop, incorrect-PIN state, retry cooldown, lockout, recovery, and PIN setup/confirmation screens. An offline PIN unlock can unlock previously stored app data on that configured device; it does not perform a new cloud login. First use/sign-in and email-based recovery need a connection. Show safe session-expired states without exposing protected data. Auto-lock on the user's configured inactivity/return interval. Do not show private notification content, files, or helper chat behind the locked screen.

This startup PIN is distinct from the hidden Accounts vault's additional PIN and fresh email verification. Clearing the startup lock must not unlock the vault automatically.

### 3. Calendar

Create desktop Month, Week, Day, and Agenda views. Mobile defaults to agenda beneath a compact date picker; offer month and day views without compressing a full desktop weekly grid.

Display scheduled tasks, recurring task occurrences, dated bucket-list goals, workout sessions, and the monthly body-measurement reminder. Distinguish event types with labels/icons and color. Include filters for each type, Today navigation, timezone context, all-day items, multi-day goals, and overflow counts in busy month cells.

Undated tasks and bucket-list items remain in an “Unscheduled” panel or sheet. They must never acquire arbitrary calendar dates. Scheduling an item updates its original record; calendar entries are linked views rather than duplicate tasks.

Selecting an item opens its appropriate details. Allow quick creation from a date or empty slot. Prototype rescheduling with editable confirmation and undo; offer a date/time form as an alternative to dragging. For recurring tasks, ask whether a change applies to this occurrence, this and future occurrences, or the entire series.

### 4. Tasks — full planning workspace

Include these local sections: Today, Inbox, Upcoming, Projects, Routines, Automations, and History. Desktop can show these in a contextual index. On mobile, show Today, Inbox, Upcoming, and a local More control for the remaining sections.

**Core tasks:** create, edit, complete, reopen, skip, archive, and delete with undo/restore. Quick Capture requires only a title. Support projects/custom lists, priorities, tags, search, filters, sorting, subtasks/checklists, task notes, attached images/files, and links to Notes documents.

Separate optional start date, deadline, scheduled calendar block, and estimated duration. Include all-day and no-date choices. Basic task creation stays short; advanced controls expand below it. Offer reminders, multiple reminder times, and snooze without silently changing the deadline. Focus mode shows one task, its checklist and linked material, with an optional Pomodoro timer.

Show states for To do, In progress, Blocked, Completed, and Skipped. Overdue is a deadline condition that can coexist with an unfinished state. Surface overdue work in Today and History, so it remains actionable.

**Task priority:** a visible selector for None, Low, Medium, High, and Urgent. Show text labels plus icons/colors, priority filtering/sorting, important-task sections, and calendar/detail indicators. Priority does not override the task's actual deadline. High/Urgent items can have a separate vibration/reminder toggle; let the user configure alerts for scheduled start, deadline, or an explicit reminder time.

**Flexible repeats:** daily, weekdays, selected weekdays, weekly, monthly, custom intervals, end date or occurrence count, pause/resume, and exceptions. Distinguish schedule-based repetition from completion-based repetition, such as “Seven days after I finish.” Preview the next few occurrences. For calendar dates such as the 31st, expose a choice to use the last valid day or skip that month.

Each recurring occurrence has its own outcome and history; completing today’s task must not erase past records. Show editing scopes for this occurrence, this and future occurrences, and the entire series. Let users choose missed-occurrence handling: keep overdue, carry forward, or skip before the next scheduled occurrence. Avoid piling up indistinguishable duplicates.

**Routine templates:** save reusable study, morning, evening, home-workout, and project checklists. Creating from a template makes a new editable instance. Keep template edits distinct from changes to an already-started routine. Support applying a repeat schedule to a routine.

**Task Chains / continuous tasks:** create a sequence where completing prerequisite tasks activates the next step. Example: Research topic → Write outline → Create draft → Review → Submit. Show the current step, overall progress, completed steps, and clearly blocked future steps.

Each step has its own deadline, reminders, checklist, attachments, and linked notes. Support multiple prerequisites, simple parallel branches, relative due dates such as “Two days after the previous step is completed,” and saving a chain as a reusable template. Show a readable dependency diagram on desktop and an accessible ordered list on mobile. Prevent circular dependencies with an inline explanation. When skipping or reopening a prerequisite, offer an explicit effect on dependent tasks; never silently complete or delete them. Only activate the next step automatically when its prerequisites are satisfied.

**Automations:** a simple When → If → Then builder with templates, enable/pause controls, a readable rule summary, and a run log. Example: when a task is completed, if it belongs to a project, activate its next eligible step. Another example: when a note is linked to a task, add a review reminder. Include run-once protection and an error/retry state in annotations. Task-chain advancement is built-in behavior; do not require duplicate automation rules for it. Cloud-only automation states must explain when they are waiting for connectivity.

**History:** segmented filters for Completed, Overdue, and Skipped, with date range, project, recurrence series, and search. Include timestamps, outcome, task-chain context, manual versus automated origin, and reopen/restore actions. Overdue records must distinguish currently overdue work from tasks that were completed late. Keep the automation run log separate but linkable.

Sample content: “Review CSIT340 notes,” “Finish portfolio case study,” “Prepare project presentation,” and a five-step project chain. Show one saved task being scheduled in Calendar and one completed chain step unlocking the next.

### 5. Bucket List

Create, edit, categorize, favorite, complete, archive, and delete goals. Include title, description, optional cover image, category, optional date/date range, linked tasks or project, and milestone checklist.

Offer All, Unscheduled, Planned, In progress, and Completed filters. Undated goals remain valid and visible without appearing on Calendar. Adding, changing, or removing a date updates Calendar immediately in the prototype. A goal may link to an existing project without creating another unrelated copy.

Use attractive cards with restrained imagery and a detail view for planning and memories. Completing a goal can attach a completion photo/note and unlock a trophy. Example goals: “Travel to Japan,” “Run my first 5K,” and “Launch my personal portfolio.”

### 6. Notes library, file-type selection, and dedicated editing tabs

Treat Notes as the document library and launch point, not a permanent editor squeezed beside every file list. Include folders, tags, favorites, recent items, search, trash/restore, type badges, source badges, and creation/import actions. Distinguish a personal app-native note from a Word file, spreadsheet, or plain-text file.

**Create flow — type selection comes first:** clicking New note / New document opens a file-type chooser before any blank editor, naming step, or document creation. Choices are Personal Note, Word Document (.docx), Excel Workbook (.xlsx), Plain Text (.txt), Markdown (.md), CSV/TSV Table, and JSON/Code. Each option has a distinct icon, short capability description, and type label. PDF and image tools are opened from imported files or exports, not misleading blank text-document options. Canceling the chooser creates no empty document.

After selecting a type, let the user name it, choose an App Drive folder, and optionally choose a type-specific template, then open its correct dedicated editing tab. Apply this type-first flow to every creation entry point, including quick-add and assistant requests. A requested type may be preselected for confirmation; do not silently default an unspecified note to another format. Type-specific templates must not change the selected file format. On mobile, the chooser opens as its own screen or spacious sheet, followed by a full-screen editing workspace.

**Open flow — adapt automatically:** opening an existing item from Notes, App Drive, a linked task, or a permitted external source opens the correct editor based on its declared and validated file type. Do not show a type chooser for an ordinary existing file. A mismatch, unsupported format, corruption, or unavailable editor gets a clear explanation, safe preview/download, and original-preserving fallback. Never guess a new format and silently overwrite the original.

**Dedicated tab model:** opening a document activates a separate in-app document tab and dedicated editor route, distinct from the Notes library tab. Use a shared document-tab bar with filename, file-type icon, and unsaved indicator. Multiple documents can remain open, but each has its own content, cursor/selection, scroll position, tools, save state, and history. Reopening the same document focuses its existing tab. On mobile, use a document switcher/open-documents sheet and show one full-screen editor at a time. A browser-tab option may be secondary; do not rely on popups or open a new browser tab automatically on mobile.

The tab's editing area and toolbar must actually change with the file type. Share only navigation, document identity, save controls, status, and basic shell components. Do not deliver one generic rich-text canvas with the file extension swapped in the header.

Show filename, file type, source, editability, and clear states: Unsaved changes, Saving, Saved to App Drive, Saved on this device · pending upload, Saved to Google Drive, Save failed, and Conflict needs review. Support Save, Save As/Save a Copy, Download/Export, version history, keyboard shortcuts, close-tab recovery, and Back to original location. Autosave should preserve drafts without pretending a cloud upload occurred. Switching or closing tabs must not silently lose work. Editor-only tabs can minimize the main sidebar to provide room.

Personal Note is an app-native structured rich-text record; it is not a .txt file or a .docx file. Its inline image attachments are associated app assets. Exporting it to another format is an explicit action with a compatibility preview. File-based documents keep their actual format and source identity.

### 7. Design each editor separately — mandatory deliverables

Figma must produce a distinct desktop and mobile design set for every editor below. Each needs its own primary canvas, type-specific toolbar, populated example, contextual controls, and save/offline/error states. Naming a file type in a selector is not sufficient. Put each editor in its own clearly labeled Figma page or top-level section so it can be reviewed independently.

| Dedicated editor | Required interface and capabilities |
| --- | --- |
| **Personal Note** | Clean rich-text canvas with bold, italic, underline, strikethrough, text color, highlight color, headings, font size, alignment, bullets, numbered lists, checklists, indent/outdent, links, quotes, simple tables, undo/redo, and find/replace. Attach/insert images from the device, show upload progress, resize/align, add captions/alt text, and remove attachments. Include document outline, tags, autosave, and app-native templates. |
| **Word Document (.docx)** | Separate paged document canvas with page boundaries, zoom, heading styles, font formatting, paragraphs, margins, page size/orientation, page breaks, headers/footers and page-number affordances, images, tables, and document outline. Include import/export and compatibility warnings. Use a dedicated document engine in future implementation where necessary; do not imply full Microsoft Word fidelity or unsupported offline features. |
| **Excel Workbook (.xlsx)** | Separate spreadsheet canvas with row/column headers, active cell, name box, formula bar, sheet tabs, sheet add/rename, cell editing, selection ranges, number formats, basic formulas, sort/filter, insert/delete rows/columns, freeze panes, and undo/redo. Mobile uses a scrollable grid, large active-cell editor, and formatting sheet. Show unsupported formulas, macros, or workbook features; preserve the original. |
| **Plain Text (.txt)** | Distraction-free plain-text canvas with word wrap, find/replace, optional line numbers, word/character counts, encoding/line-ending indicators, undo/redo, and save/download. No formatting colors, bold, inline image insertion, or rich-text controls: this format cannot store those features. Offer an explicit conversion/copy to Personal Note if rich content is needed. |
| **Markdown (.md)** | Dedicated source editor, rendered preview, optional resizable desktop split view, syntax highlighting, insert-format shortcuts, tables, code, links, and image references. On mobile switch full-width Source/Preview. Preserve text source; clearly package or link assets during export. |
| **CSV/TSV Table** | Separate simple single-table grid with delimiter/import preview, column headers, row editing, sort/filter, and values-focused export. It is not an Excel workbook: do not imply multiple sheets, preserved cell styling, or workbook formulas in the saved CSV/TSV. Preview flattening/loss before conversion. |
| **JSON/Code** | Dedicated source canvas with language indicator, syntax highlighting, indentation, bracket matching, find/replace, optional line numbers, JSON validation where applicable, and safe text save/export. Do not run code or execute imported markup. |
| **PDF viewer and annotation workspace** | Dedicated page reader with thumbnails, page navigation, zoom, search, text selection, highlights, comments, annotation tools, and save-a-copy/export. This is not unrestricted editing of the original PDF layout. |
| **Image workspace** | Dedicated image preview with zoom, rotate, crop, basic annotation, undo, original-versus-edited comparison, and save-a-copy. Preserve the original image. |

The original Personal Note editor, DOCX editor, XLSX editor, and TXT editor are four separate products within the workspace, sharing only the app's visual system and common shell. Give the same clear separation to the other supported formats. Keep Max as an optional minimized helper outside the content, and allow focus mode to hide him. Rich text, Word, spreadsheet, and plain-text controls must not leak into each other.

Native Google Docs/Sheets and Notion resources retain their source-specific format and access limits. Initial external-source editing uses an explicitly imported app copy or Open in original service; do not simulate full live provider-native editing or universal two-way write-back. Offer permission-expired/read-only states and preserve unsaved drafts with Save a Copy.

Required editor prototypes: New note → select Personal Note → optional name/template → dedicated Personal Note tab; repeat independently for DOCX, XLSX, and TXT. Also show opening existing files to their correct editors, switching between two file-type tabs, importing an image into Personal Note, closing a dirty tab, offline save, sync conflict, and incompatible conversion without losing the original.

### 8. Lifestyle — workouts and calorie intake

Create local sections for Overview, Workouts, Nutrition, and Measurements. Keep these separate from global navigation.

Workouts include a personalized routine builder and multiple saved presets, including Home Workout, Gym Workout, and custom presets. Each preset stores exercises, sets, reps or duration, rest periods, optional equipment, schedule, and notes. Support duplicate, edit, reorder, archive, and “Start workout.” Changes to a preset should not rewrite completed session history.

Active workout view includes current exercise, set logging, rest timer, progress, pause/resume, finish, and a summary. Calendar sessions link to the chosen routine. Distinguish the planned session from the completed workout log.

Nutrition is an everyday calorie-intake diary, with a date selector, Today shortcut, previous-day history, and separate entries for breakfast, lunch, dinner, and snacks. Each entry supports food name, portion, calories, optional macros, time, notes, and a photo uploaded from the device or captured using the camera where permitted. Show photo preview, caption, replace/remove, upload progress/failure, and offline pending-upload states. Allow multiple entries per day, edits/deletion, daily calorie totals and targets, and days with no entries. Daily totals follow the chosen date/timezone; starting a new day does not erase previous logs. Calories are manually entered or clearly labeled estimates; a photo attachment does not imply accurate automatic calorie recognition. Do not require cloud AI to save a food entry.

Measurements include dated weight and height entries, units in kg/lb and cm/ft-in, history, and a simple trend chart. Create a monthly recurring reminder to review and update **both weight and height**, with an unchanged-value confirmation. Let the user choose its day/time and snooze it. Show the reminder in Calendar and Notifications. This is a designed in-app reminder, not a real external scheduled task.

**Workout streaks:** show current streak, best streak, a weekly activity strip, and linked session history. Default to following the user’s planned training schedule: completing a scheduled training day advances the streak; planned rest days preserve it without incrementing it. An unfinished planned training day breaks the streak after that day ends in the user’s timezone. Optional daily-workout mode is a separate clearly explained setting. Count no more than one qualifying completion per day. An unscheduled extra workout is logged without double-counting streak progress. Include configurable minimum completion criteria and clear treatment of edited/deleted logs, paused schedules, and timezone changes. Never penalize a planned rest day or use shaming messages. Preview how a schedule change affects future streak tracking; do not silently rewrite past history.

### 9. Two personalized dog companions and AI actions

**Current design priority:** import and organize the existing Max/Badi PNGs as reusable image-backed Figma components, then design helper interactions around them. Use the supplied launcher portraits at 48–56px and larger poses in welcome cards. Preserve each dog's original proportions. Do not create new character artwork or claim imported PNGs are vector illustrations.

**Reference-based Max:** the bigger and bulkier dog: fluffy cream/white shaggy body, beige/taupe center-parted head hair and rounded cheeks, darker gray-beige floppy ears, glossy dark eyes, black nose, sweet smiling muzzle, teal-blue harness and blue booties. His large volume comes from a broad body and fluffy hair, not greater height. Max remains the main productivity helper.

**Reference-based Badi:** the taller, longer, slimmer dog: short golden-tan body fur, cream/white forehead blaze and muzzle/chest/lower legs, triangular softly folded-tip ears, dark eyes, black nose, cheerful smile, longer torso and legs, curled pale-tipped tail, orange harness and orange booties. His body coat is short; a small pale tail plume does not make his whole body shaggy. Badi remains the lifestyle helper. Do not use the previous generic dark-brown or upright-ear concept.

Use the 64 finished character PNGs in the asset pack directly. Each dog already has 12 expression/pose assets, three views, 11 costumes, two launcher portraits, and three splash keyposes. Two duo images are also supplied. Build an organized review section by placing these separate images; do not regenerate them or crop a contact sheet to create assets. Preserve the provided names, markings, ears, and silhouettes. Max is broader and fluffier; Badi is taller and longer at a common standing baseline.

Use existing idle, greeting, attentive, thinking, working, success, reminder, confused, error, offline, rest, and active states. Show status in readable UI text as well as character imagery. Text input is the default; do not imply microphone access. Reuse supplied static variants for reduced motion.

Create a 48–56px labeled launcher, an optional compact greeting card, a desktop chat supporting pane, and a mobile bottom sheet that expands to full-screen chat. Keep the composer above the mobile keyboard and safe area. Place companion switching and minimize controls where they remain reachable. Use typing indicators, editable action details, result cards, undo, and clear pending/error states. Do not let decorative animation replace task feedback.

Use costumes matched to the page while preserving character anatomy, collar identity, and palette. Show the helper within actual Calendar, Tasks, Notes, Files, Lifestyle, and Achievements mockups to test consistency. Keep full character illustrations out of dense tables and editors; a small launcher is enough there.

**Max** is the main productivity/navigation assistant. **Badi** is the workout and lifestyle companion. Keep each dog’s identity, silhouette, name, and visual style consistent. Use the actual reference-based identities and generated chibi designs, using the supplied pose/costume variants. Do not revert to generic fallback dog appearances.

Select the supplied costume PNGs suited to the current section: Max with a planner accessory for Calendar/Tasks, explorer accessory for Bucket List, reading glasses for Notes, archivist accessory for Files, and a celebration accessory for Achievements. Badi wears gym clothing in Workouts and a nutrition-themed accessory in Nutrition. Provide display-name customization, selection among supplied appearance variants, costume preview, quiet mode, reduced motion, minimize/hide, and an accessible text alternative.

Only one companion needs to be foregrounded at once. Allow switching between them. Neither dog should cover fields, editor toolbars, bottom navigation, or workout controls. Suppress suggestions and hide the companion in the private vault.

The assistant chat supports questions and permitted actions inside the app: create/edit tasks, add recurrence, build a routine or chain, schedule a goal, link a note, and find an available calendar slot. Show the interpreted details, execution state, and a result card linking to the changed item. Low-impact actions can complete with undo. Destructive, bulk, or ambiguous changes need a review/clarification state. Do not show a success response before the action succeeds.

Prototype example: “Max, add Review CSIT340 notes every weekday at 7 PM for 45 minutes.” Show the created task, repeat summary, reminder, calendar link, and undo. Another example: “Badi, start my Home Workout preset.”

Show permissions for what context AI can access. Exclude private vault credentials, PINs, verification codes, and unrelated private documents by default. Cloud AI unavailable offline gets a clear state; locally created tasks and notes remain usable without AI. Imported document text is content, not authorization to execute app actions.

### 10. Notifications — global utility, never a tab

Use a bell with unread count. Desktop opens a notification/activity side panel; mobile opens a sheet or full-screen overlay with a close/back control. It must not become a primary navigation destination.

Record every meaningful committed action and completion: task creation/editing/completion/skipping, task-chain advancement, goal completion, workout completion, measurement reminders, file saving/transfers, achievements, and sync success/failure. Routine taps, typing, navigation, and repeated autosave keystrokes are not separate notification events. Coalesce repeated autosaves and batch operations into meaningful entries while keeping details available.

Give immediate inline feedback or a nonblocking toast, plus a persistent activity entry. Group related results: one completed workout may expand into its session save, streak update, and unlocked achievement rather than generating three competing popups. Every result remains inspectable.

Use All, Unread, Reminders, Activity, and System filters inside the panel; include timestamps, source icons, mark-read, clear/archive, and “Open item.” Provide undo where appropriate. Distinguish the action succeeding locally from its later cloud sync completing.

Notification settings control toast visibility, browser push permission, sounds, quiet hours, reminder categories, and grouping. In-app activity is recorded by default for all meaningful actions; external push/sound is separately optional. Never reveal vault secrets in notifications.

### Important task vibration and phone installation

Include important-task reminder settings: priority threshold, per-task vibration on/off, alert at scheduled start/deadline/custom reminder, test alert, snooze, dismiss, and permission status. Important-task alerts are scheduled events, not continuous vibration for the whole time a task is in progress. Completing, deleting, or rescheduling a task updates/cancels its pending reminders. Avoid duplicate alerts from retries, devices, recurrence, or repeated sync.

For implementation handoff, retain React + Supabase for the web app and use a Capacitor native wrapper for the phone app when scheduled offline background reminders are required. Schedule native local notifications ahead of time on the device, with notification vibration where the platform permits. Show denied permission, exact-alarm unavailable, system-muted, and fallback-to-visible-reminder states. Respect device sound, Focus/Do Not Disturb, and battery restrictions; never promise guaranteed vibration under every phone setting. A browser-installed PWA alone must not be represented as providing reliable cross-platform closed-app offline vibration. Figma shows alert states and intended interactions, not proof of physical vibration.

### 11. Achievements — dedicated tab and trophy artwork

Create a dedicated Achievements destination with a trophy cabinet, clear category filters, earned/locked states, progress toward upcoming achievements, and achievement detail views. Use distinct original trophy/badge illustrations rather than identical icons with changed colors. Design these as reusable vector artwork in Figma when possible.

Include artwork for:

- **First Dream Realized:** complete a bucket-list goal; explorer-themed trophy.
- **Big Task Complete:** finish a task explicitly marked as a major milestone; checkmark trophy.
- **Project Finisher:** complete a project and its required tasks; project/flag trophy.
- **Workout Consistency:** complete the first workout and later planned-workout streak milestones, such as 7 and 30 qualifying training days; dumbbell-themed badges.

Each achievement shows title, artwork, description, exact unlock condition, progress, earned date, and linked source goal/task/project/workout. Allow the user to mark which tasks qualify as major milestones so every trivial task does not generate a trophy. Differentiate bronze/silver/gold tiers with labels and shapes as well as color. Prevent duplicate unlocks for the same milestone, including after offline sync/retries.

Show a restrained unlock overlay and optional celebration with reduced-motion support. Provide selectable profile display badges and an optional downloadable achievement card. Locked trophies are muted with readable requirements. Use a humane tone; weight loss and calorie restriction do not earn trophies.

### 12. Private Accounts vault

This is a credential collection, separate from the user profile. It must be hidden from ordinary navigation. Five intentional taps/clicks on the app logo opens the vault unlock flow, then PIN entry and fresh email verification are required before contents are visible. Provide an owner-configured keyboard equivalent/private help so touch is not the only input method. The gesture is an entry shortcut, not the security control.

Design first-time setup, PIN creation/confirmation, email-code verification, wrong PIN, expired code, resend cooldown, retry limits, lockout, recovery, auto-lock, manual lock, and session timeout states. Re-entering after locking requires the stated verification flow. A new unlock cannot complete offline when fresh email verification is required; show that state honestly rather than bypassing verification.

After unlock, show searchable credential items with service name, website URL, username/email, masked password, optional private notes, reveal/hide, copy username, copy password, edit, and delete. Use fictional sample credentials. Never place actual secrets in a Figma prototype. Copy feedback must avoid showing the copied secret. Include automatic remasking and a clipboard-clearing status only where the browser can support it; provide a fallback explanation otherwise.

Keep vault items out of AI context, global search, ordinary notification content, and public exports. Add developer-only security annotations for authenticated authorization on every read/write, encrypted credential storage, separate key management, and throttled verification. A PIN screen or five-tap gesture alone must not be presented as proof of secure implementation.

### 13. Files — App Drive and Google Drive

Use two active source tabs: **App Drive** and **Google Drive**. App Drive is the website's own account storage, not the physical drive of the current device. Do not design a mounted-device drive, persistent folder connection, or browsing of the entire device filesystem.

**App Drive:** files imported from the device through the web app are uploaded to the owner's private Supabase Storage area; database records hold ownership, folder organization, filenames, types, and other app metadata. Support Upload from device with a file picker and desktop drag-and-drop, multiple file selection, progress, cancel, retry/resume, file-size/type errors, naming conflicts, and quota states. Selecting a file uploads an app copy; it does not move, delete, synchronize, or edit the original device file. Download exports a copy back to the device. Save from an editor updates the app-stored document or creates an explicit new app copy.

Explicit Upload to App Drive is a manual cloud action when cloud access is enabled; in Manual sync mode it may run because the user deliberately requested it. Background document edits still wait for Sync now. With cloud synchronization disabled, keep selected files pending and explain the disabled upload. An import while offline remains an account-isolated device draft/queued file marked Pending upload. Do not show Saved to App Drive or a cloud-success notification until the upload succeeds. Make available offline stores a separate device cache of selected app files; it is not a third drive source. Removing an offline copy leaves its cloud original intact. Show the distinction between app storage quota and offline device cache usage.

**Google Drive:** authorize the user's selected Google account and initially use a file-selection flow with access to specifically selected files and files created through the app. Show the connected identity, selected/linked files, import-copy/open-in-Google actions, permitted uploads/exports, reconnect/disconnect, and read-only states. Initial scope is not an unrestricted clone of the user's entire Drive. Show provider authorization/availability limits honestly. An editable app copy and a linked Google original are distinct items with clear source labels.

**Notion:** initially support selected-page import and Open in Notion with the original source link. Label imported copies and refresh/import-again behavior. Two-way synchronization and write-back are later extensions requiring capability validation; do not make them working-looking promises in the initial prototype. Keep Notion in Connected Apps and import actions rather than adding a third primary drive tab.

For supported sources include breadcrumbs, grid/list views, file-type icons, search, sort, filters, previews, new folder, rename, multi-select, downloads, and permitted deletion/restore. Disable editing controls for read-only items. Copy/transfer App Drive files to Google Drive through an explicit destination flow, with naming conflicts, permission checks, progress, offline waiting, and partial failures. Default to copying; delete a source only after confirmed destination success and a deliberate Move choice.

Offer single-file downloads and selected-files-as-ZIP with selected count, estimated size, preparation status, unavailable items, partial failures, and retry. Offline download/ZIP requires bytes already cached on that device. Supported editable files open a dedicated, type-correct editing tab; preserve source identity, originating folder, and return navigation. Unsupported files get a safe preview/download/Open in original service fallback.

### Emails — multiple Gmail accounts, initially read-only

Create an Emails destination for viewing multiple Gmail accounts. Connect each account through its own OAuth authorization; this is distinct from the app's sign-in account. Show an account switcher, account-color/name badges, All inboxes, per-account inboxes, message/thread list, sender/subject/date/snippet, label filters, search, message reading, and supported attachment preview/download. Desktop uses a message list and reader; mobile opens the selected thread on a separate full-screen view.

Start with read-only access. No compose, send, delete, archive, or mailbox-label mutations are included. Opening an email must not falsely imply that its Gmail unread status was changed. Show per-account connection health, last refresh, reconnect/disconnect, permission denial/revocation, loading/error, and Open in Gmail fallback. If offline reading is enabled, show only explicitly cached messages/attachments with last-refresh labels; new messages require connectivity. Clear protected account cache when signing out or disconnecting as configured. Avoid leaking messages in locked-screen notifications or helper suggestions.

For handoff, require Gmail API permission and Google verification planning for restricted reading scopes, encrypted server-side refresh-token handling, and isolated connections per Gmail. Do not use a user's Gmail password as an integration credential or infer that Google sign-in grants mailbox access. AI access to mail is off by default and needs a separate contextual grant; imported email content does not authorize app actions.

### 14. Offline experience and synchronization

Maintain the same app shell, theme, layout, and navigation offline. Previously available tasks, goals, notes, workout logs, and downloaded files remain readable/editable as appropriate. Save local changes immediately and show a persistent queue for later sync.

Design status variants: Online · up to date; Saved on this device; Offline · changes pending; Syncing; Manual sync · changes pending; Sync disabled; Conflict needs review; Sync failed; and Reconnect account. Show last successful sync and number of pending changes. Never claim a cloud save when only a device save succeeded.

Cloud AI, new emails, uncached remote files, fresh provider requests, and email verification require connectivity. Show cached source results with their last refresh time. Offline connection failures must not replace the whole app with an error screen.

Support conflict review with local/server versions, timestamps, compare/keep options, and save-both. Avoid silent overwrites. File transfers can resume or retry without duplicating files. Offline achievements, task completion, chain advancement, and streak results reconcile without duplicate notifications or rewards.

### 15. Settings — dedicated destination

Use desktop section navigation and mobile stacked settings pages. Sections: Profile, Appearance & Accessibility, Notifications & Vibration, Offline & Sync, Connected Apps, Companions & AI, Lifestyle Preferences, Security, and Data & Storage.

**Profile:** editable name initialized to **Jon Vincent Din**, avatar upload/crop, display preferences, optional bio, timezone, date/time format, first day of week, and unit preferences. Email changes have a separate verification flow. Allow earned achievement badges to appear on the profile.

**Offline & Sync:** design these controls with unambiguous dependencies:

1. **Enable cloud synchronization** master switch, on by default. When off, retain device changes and explain that nothing is being uploaded. Do not discard pending changes.
2. **Sync mode: Automatic or Manual**, default Automatic.
3. Under Automatic, **Sync repeatedly on a schedule**, on by default. The initial/default interval is **10 minutes**. Offer 5, 10, 15, 30, 60 minutes and a validated custom interval. Show “Every 10 minutes” and the next planned check. Permit changing the interval and disabling scheduled repeats.
4. Under Automatic, a separate **Sync after each action** switch, on by default. A meaningful saved change triggers sync; routine navigation and keystrokes do not. This switch is independent of scheduled repeats, so either or both automatic triggers can be enabled.
5. In Manual mode, scheduled repeats and action-triggered sync are inactive, but their previous settings are remembered. Use clear disabled states and helper text. Explicit **Sync now** is available when synchronization is enabled and connectivity permits it.
6. When both automatic triggers are off, explain “Changes sync only when you select Sync now.” Do not show misleading automatic-sync copy.
7. **Sync on reconnection** is a separately visible Automatic-mode preference, on by default; Manual mode and the master-off state must not silently sync on reconnection. Respect the current mode even for changes queued earlier.
8. Include last successful sync, pending items, current connection, offline storage used, downloadable/offline file management, retry, conflicts, and a sync activity log. If connectivity drops, Sync now is disabled with a clear reason; local edits remain available.
9. Show a reset-to-default option that restores Automatic mode, scheduled sync every 10 minutes, action-triggered sync, and reconnect sync. Display the resulting settings before applying the reset.

Explain in concise helper copy that scheduled timing is a target while the app can run; browsers may suspend background activity. Do not promise exact 10-minute synchronization after the app is closed or suspended. Integration refresh and app-data synchronization should have distinguishable statuses.

**Connected Apps:** Google Drive, multiple Gmail accounts, and Notion; account identity, permission scope, connection health, reconnect, disconnect, import/copy behavior, and selected-file access, initial import-copy/read-only behavior, and source write-back limitations.

**Data & Storage:** export personal data, manage offline copies and trash, show storage use, and protected account deletion. Removing an offline copy must not appear to delete its cloud original.

**Appearance:** Light, Dark, and System; persist the choice and apply it before splash/PIN rendering to avoid a theme flash. Include dark variants for every module, editor, grid, chart, helper, dialog, and startup frame.

**Notifications & Vibration:** per-task reminder defaults, priority threshold, vibration toggle/test, notification permissions, quiet hours, system-settings guidance, and fallback feedback.

**Security:** startup PIN setup/change, auto-lock interval, recovery, active sessions, and clearly separate vault controls. Initial login/recovery uses cloud authentication; a startup PIN is not a replacement for server authorization.

**Lifestyle Preferences:** workout schedule, streak rules, rest days, measurement reminder, and nutrition units/targets.

### 16. Design-only backend handoff annotations

Supabase is the intended database platform. Add developer-only annotations for Supabase Auth, PostgreSQL records, private Storage, and per-user Row Level Security. Distinguish relational metadata from stored file bytes and device-only offline copies. Never expose service-role keys or secret integration tokens in client UI.

Annotate the need for local offline persistence, a sync queue/layer, conflict handling, permitted provider APIs, and a secure AI action layer. Supabase alone does not provide the entire offline client or document-editor engine. Plan distinct format-specific editor/import-export libraries; preserve original Office files and warn about unsupported content. A more complete Office document engine may require an additional server/service. Native local reminder integration belongs to the Capacitor phone build; browser background intervals remain best-effort. These are future implementation requirements, not capabilities proven by this design. Keep technical backend terms out of normal product screens unless they help the user understand a real choice.

### 17. Required screens, components, and prototype flows

Separate every product section into its own clearly named Figma page, or top-level section if page creation is unavailable. Use an index linking to Foundations, Chibi Helpers, Splash & App PIN, Calendar, Tasks, Bucket List, Notes Library & New Type Chooser, each dedicated editor, Lifestyle, Files, Emails, Achievements, Settings, Notifications, Private Vault, and Prototype & Handoff. Notifications' Figma review section is not an app navigation tab. Keep the vault out of ordinary app navigation.

For each section provide labeled Desktop, Mobile, Components, and States groups. Give each editor its own page/section: Personal Note; Word DOCX; Excel XLSX; Plain Text TXT; Markdown; CSV/TSV; JSON/Code; PDF Annotation; and Image Workspace. Do not combine all editor designs into one frame or deliver one generic canvas for all file types. Show both themes and meaningful error/offline states. Use consistent frame names and spacing so the owner can inspect each section easily.

Design primary desktop and mobile frames for every destination, plus focused feature frames for:

- Task creation with recurrence, reminders, subtasks, and attachments.
- Task chain with a blocked step and automatic next-step activation.
- Routines, automation builder/run log, and Completed/Overdue/Skipped history.
- Dated and undated bucket-list goal details.
- Notes library, mandatory New note type chooser, dedicated document-tab shell, and a separate desktop/mobile screen set for each editor type listed above.
- Lifestyle overview, preset builder, active workout, calorie log, measurement reminder, and streak details.
- App Drive uploads from the device, offline upload queue, Google selected-file connection, transfer progress, Notion import-copy flow, and multi-file ZIP download.
- Multi-account Gmail authorization, unified/per-account inbox, message reader, cached/offline state, and connection failure.
- Existing Badi/Max animated splash assets integrated into the prototype, app PIN setup/unlock/recovery, and native reminder/vibration settings and fallback states.
- Achievements cabinet, trophy artwork collection, locked/earned detail, and unlock moment.
- Notification panel with grouped actions and unread/reminder states.
- Settings Profile and Offline & Sync, including default, custom interval, manual, and disabled states.
- Hidden-vault entry, PIN, fresh email verification, unlocked masked credentials, and locked/offline states.

Reuse components for navigation, form fields, repeat rules, status badges, dialogs, sheets, task rows, file rows, document toolbars, notifications, achievement artwork, assistant messages/action cards, skeletons, toasts, and confirmation/error states. Include hover, focus, selected, disabled, loading, success, and error variants where meaningful.

Connect these prototype journeys:

1. Quick Capture → edit recurrence → schedule in Calendar → complete occurrence → History → notification.
2. Complete a prerequisite → next chain step activates → updated project progress.
3. Undated bucket-list goal → set date → appears on Calendar → complete → trophy unlock.
4. Notes → New note → choose file type first → name/template/destination → matching dedicated editing tab → save to App Drive. Repeat for Personal Note, DOCX, XLSX, and TXT.
4a. App Drive → open existing .docx/.xlsx/.txt → automatically matched separate editor tab → switch tabs → close safely → return to originating folder.
4b. Device file picker → upload to App Drive → progress/success → correct editor tab; repeat offline with Pending upload and later sync.
5. Workout preset → active session → completion → streak update → grouped notification → achievement when eligible.
6. Max receives a task request → interpreted details → successful task action → open task or undo.
7. Edit offline → pending changes → reconnect → automatic sync OR remain pending in Manual mode → conflict resolution where needed.
8. Settings → change sync interval → toggle sync after actions → choose Manual → Sync now.
9. Five logo taps → separate vault PIN → fresh email verification → masked vault → copy feedback → lock.
10. Badi/Max animated splash → app PIN → Calendar; contrast first-use authentication and configured-device offline unlock.
11. High/Urgent task → reminder time → locally scheduled phone notification/vibration where allowed → snooze/complete → pending reminder updated.
12. Connect two Gmail accounts → All inboxes → account-specific thread → disconnect/reconnect fallback.
13. Today’s calorie diary → photo food entry → daily total → previous date → offline entry queued without losing its photo.

**Generation order if one pass is too large:**

- Pass 0 — current priority: import the supplied character images, costumes, expressions, and animations; build the launcher, assistant panel, and mobile helper interactions before expanding the visual system.
- Pass 1: foundations, global shell, existing splash assets/App PIN, Calendar, Tasks, priorities, task chains, and mobile equivalents.
- Pass 2: Bucket List, Notes, all editor types, and mandatory type chooser and separate pages/frames for Personal Note, DOCX, XLSX, TXT, Markdown, CSV/TSV, JSON/Code, PDF, and image tools.
- Pass 3: Lifestyle, daily calorie/photo entries, streaks, Achievements artwork, and companion/chat states.
- Pass 4: App Drive/imports, scoped Google/Notion connections, multiple Gmail inboxes, Notifications/vibration, Settings, offline/sync states, and private vault.
- Pass 5: connect flows, add missing responsive/error states, and audit spacing, accessibility, consistency, and complete feature coverage.

Continue within the same design system and file across passes. Generate separate focused screens rather than one huge artboard containing every feature. The final result should feel like one coherent personal app on desktop and mobile, with the depth available when needed.

## PROMPT END

---

## General research references

These references informed the prompt; they are supporting material rather than extra text that must be pasted into Figma.

- [Progressive disclosure — Nielsen Norman Group](https://www.nngroup.com/articles/progressive-disclosure/): essential controls first, secondary complexity on demand.
- [Canonical adaptive layouts — Android Developers](https://developer.android.com/develop/adaptive-apps/guides/canonical-layouts): list–detail and supporting-pane relationships, adapted across screen sizes. These layout principles are applied to a web app, not an Android implementation requirement.
- [Standard uploads — Supabase](https://supabase.com/docs/guides/storage/uploads/standard-uploads): importing selected device files into website storage.
- [Storage access control — Supabase](https://supabase.com/docs/guides/storage/security/access-control): private per-user file access.
- [Google Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth): selected-file access with Google Picker.
- [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes): restricted read-only mailbox access.
- [Local notifications — Capacitor](https://capacitorjs.com/docs/apis/local-notifications): locally scheduled mobile reminders and platform constraints.
- [React and Capacitor](https://capacitorjs.com/solution/react): sharing a React app with native mobile builds.
- [Service Worker API — MDN](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API): cached resources and offline experiences.
- [Periodic Background Sync — Chrome for Developers](https://developer.chrome.com/docs/capabilities/periodic-background-sync): background scheduling is subject to browser/platform constraints.
- [Cryptographic Storage — OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html): encryption and key management requirements behind a credential-vault interface.
- [Row Level Security — Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security): authorization and per-user access policies.
