> **Implementation constraint:** React.js frontend only. Visual controls can update local demo state; no real service calls.

# Personal Space — Minimalist Design System and UI Patterns

**Goal:** The interface should feel like a usable personal productivity program, not a startup landing page, a collection of bubble cards, or a product comparison poster. Build original reusable React components with accessible states; Figma components may mirror them when needed.

## 1. Tokens

| Token | Light value | Purpose |
| --- | --- | --- |
| Canvas | `#F7F9FC` | App background |
| Content surface | `#FFFFFF` | Main editor/list area |
| Subtle surface | `#F1F5F9` | Selected rows, non-interactive surfaces |
| Primary text | `#172033` | Headings/body |
| Secondary text | `#64748B` | Metadata/labels |
| Border | `#E5EAF1` | Dividers, inputs |
| Brand | `#4169E1` | Primary actions, selected navigation |
| Secondary | `#1D9A96` | Confirmed progress and companion accents |
| Cheer accent | `#F4B183` | Small badge/celebration detail |
| Error | `#C43D46` | Negative action and error states |
| Success | `#14805E` | Confirmation labels and progress |

Dark foundation: canvas `#101827`; surfaces roughly `#182335` and `#1E2B3E`; text roughly `#F3F6FC` and `#A9B5C8`; use lightened borders and appropriately adjusted semantic accents. Contrast should remain readable. These are design starting values, not a demand to hardcode them.

## 2. Typography and density

- Use Inter or similar. Titles 24–28px desktop, section headings 18–20px, regular text 14–16px desktop and **at least 16px for mobile primary body/input**. Keep helper labels and metadata legible.
- Use an 8px layout rhythm with 4px refinements. Rows around 44–52px high, touch controls 44–48px minimum. Sparse purposeful shadows; borders and spacing establish grouping.
- Primary buttons 8–10px corner radius; panels 12–16px. No soft 3D bevels, blurry full-page backgrounds, endless gradients, glowing text, or repetitive card grids.
- Use familiar icons with text labels for important actions; color never carries state alone. Do not turn every secondary label into a pill.

## 3. Four persistent layout zones

**A. App-wide header:** product mark, global search (Ctrl/Cmd+K), contextual Add, sync status, bell, profile. Avoid displaying every utility constantly on narrow screens.

**B. Primary workspace rail:** Plan, Goals, Workspace, Lifestyle, Inbox only. Use a small selected indicator and understated icons; expanded/collapsed modes.

**C. Contextual navigation:** the six or five items relevant to the selected workspace. The secondary menu can collapse for editor, calendar, workout, or AI focus.

**D. Content workspace:** distinct per feature. Lists for tasks/email; timeline and grids for scheduling; goal cards for bucket list; page/worksheet/code canvas for files; photo log for nutrition; assistant panel only on demand.

`Max/Badi` is **not** a permanent fifth content column. A compact launcher opens a supporting pane (~360–400px desktop), bottom sheet or full screen on mobile. It must not overlap active editor controls or the keyboard.

## 4. Pattern catalog

- **Task lists:** horizontally aligned checkbox, task name, linked project, due time, priority, status. One subtle hover row and side details; Today/Upcoming/Completed are local filters.
- **Calendar:** actual month/week/day grid or agenda, event types color+text/icon, one source record behind each linked view, unscheduled drawer.
- **Goal cards:** restrained cover imagery for optional user photos, progress and milestones; undated valid.
- **Document lists:** filename, exact type, source, save status, modified date. Different type badges avoid treating all as rich text.
- **Document tabs:** close icon, type icon, filename, dirty marker, active state. Current document has a dedicated canvas and toolbar.
- **Inbox:** email thread list + reader detail, account source and timestamp, read-only controls.
- **Lifestyle:** workouts in structured lists, nutrition diary with photos, measurement charts and streak strips. Avoid medical-looking dashboards or unreliable estimates from photos.
- **Dialogs/sheets:** single task, predictable keyboard focus, clearly cancelable, destructive confirmation explicit.
- **Toasts and notifications:** success/error status inline + grouped history, not a modal for every small change.
- **Empty states:** meaningful copy + one obvious next action. Optional small original Max/Badi portrait; no large mascot in document editor.

## 5. Multi-device responsive rules

At 1440px show primary+secondary rail and flexible primary content; at 768px compress secondary navigation; at 390px keep bottom workspaces with More. Do not shrink a 1440px dashboard to mobile width. Use stacked readable details, full-screen document/reader routes, a horizontal-scrolling spreadsheet **inside** its viewport, and an assistant sheet with composer above the keyboard. Honor safe areas.

## 6. Color and companion balance

- Max default for Plan, Goals, Workspace, and Inbox. Badi default for Lifestyle. Allow switch and hide.
- **Splash/welcome and helper open:** bigger **original supplied** art is welcome.
- **Dense tables/editors/credential security:** only a tiny optional launcher or no mascot.
- Mascots do not alter established UI colors, create huge blank header space, or block action buttons.
- Use existing costumes/poses. Do not infer visual details from generated screen mockups; the original Max/Badi assets are authoritative.

## 7. Components to author in React (and optionally mirror in Figma)

`GlobalHeader`, `PrimaryRail`, `ContextualNav`, `Breadcrumbs`, `SearchCommand`, `QuickAdd`, `TabSegment`, `FilterChip`, `TaskRow`, `PriorityPill`, `GoalCard`, `ProjectChainStep`, `AutomationRule`, `FileRow`, `DocumentTab`, `EditorStatus`, `EmailRow`, `WorkoutSet`, `MealEntry`, `StreakIndicator`, `NotificationItem`, `CompanionLauncher`, `AssistantPane`, `AssistantMessage`, `ActionProposalCard`, `PINCell`, `PINKey`, `PINError`, `Button`, `Dialog`, `Toast`, `SyncBadge`, `EmptyState`.

For reusable components, show hover/focus/pressed/selected/disabled/loading/error where relevant. Use component props and theme tokens in React; use Figma Auto Layout/variants only for optional design documentation. Screenshot references must not be pasted as actual screen backgrounds.
