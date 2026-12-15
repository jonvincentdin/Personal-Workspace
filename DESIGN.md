# Personal Space — Design System & Interaction Contract (`DESIGN.md`)

> North Star: **macOS / Apple Craft Minimalist** — calm neutral surfaces, hairline `1px` borders, subtle frosted translucency, crisp system/Inter typography, and unified tactile spring physics where every click, input, drag, sheet, and transition feels like one native instrument.

## 1. Visual Grammar & Tokens (`src/styles/tokens.css`)

### Surfaces & Hairlines
| Token | Light | Dark | Usage |
| :--- | :--- | :--- | :--- |
| `--canvas` | `#F7F7F9` | `#111215` | App backdrop & scrolled page canvas |
| `--surface` | `#FFFFFF` | `#191B20` | Primary cards, paper sheets, popovers |
| `--surface-elevated` | `#FFFFFF` | `#21242B` | Modals, floating menus, command palette |
| `--subtle` | `#EFEFF3` | `#22252C` | Recessed inputs, hover fills, segmented track |
| `--rail` | `rgba(246, 246, 249, 0.78)` | `rgba(22, 24, 29, 0.78)` | Translucent macOS sidebar & toolbar (`backdrop-filter: blur(20px) saturate(180%)`) |
| `--border` | `rgba(17, 24, 39, 0.09)` | `rgba(255, 255, 255, 0.09)` | Standard `1px` hairline dividers |
| `--border-strong` | `rgba(17, 24, 39, 0.16)` | `rgba(255, 255, 255, 0.16)` | Interactive control borders & hover outlines |

### Ink & Semantic Accents
| Token | Light | Dark | Usage |
| :--- | :--- | :--- | :--- |
| `--ink` | `#15171C` | `#F4F5F7` | Primary text |
| `--muted` | `#636875` | `#949BA8` | Secondary labels, metadata, placeholders |
| `--brand` | `#007AFF` | `#0A84FF` | Single primary native accent |
| `--brand-soft` | `rgba(0, 122, 255, 0.11)` | `rgba(10, 132, 255, 0.18)` | Active pills, selection tint |
| `--teal` | `#108A6E` | `#34D399` | Positive / synced / completed states |
| `--peach` | `#C76B1E` | `#F59E0B` | Warnings / highlights |
| `--red` | `#D92D20` | `#FF5A5F` | Destructive actions & errors |

### Typography
- **UI Stack**: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif`
- **Display Stack**: `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif`
- **Monospace Stack**: `"SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- **Numbers**: Always apply `font-variant-numeric: tabular-nums` to counters, dates, clocks, KPIs, and spreadsheet cells.
- **Scale**: `h1` `24px / 700 / -0.025em`, `h2` `17px / 650 / -0.015em`, `h3` `14px / 600`, body `14px / 1.5`, caption `12px`.

### Radii & Elevation
- `--radius-xs: 6px` (pills, kbd, checkboxes), `--radius-sm: 8px` (buttons, inputs, sidebar items), `--radius-md: 12px` (cards, popovers), `--radius-lg: 16px` (modals, sheets).
- Restraint on shadows: rely on hairline borders first; reserve `--shadow-sm`, `--shadow-md`, `--shadow-lg` for floating overlays, sheets, dragged items, and physical document pages.

---

## 2. Interaction Contract (`src/lib/motion.js` & `src/lib/drag.js`)

Every interactive element across all 5 workspaces and editors MUST obey these rules:
1. **Tactile Press**: Buttons and icon buttons compress subtly (`transform: scale(0.97)`) on `:active:not(:disabled)` with `110ms` response.
2. **Focus Ring**: Keyboard `:focus-visible` uses a crisp `0 0 0 3px var(--focus-ring)` (`rgba(0,122,255,0.28)`) with zero jarring layout jump.
3. **Spring Physics (`motion/react`)**:
   - `SPRING_SNAPPY`: `{ type: "spring", stiffness: 520, damping: 36, mass: 0.7 }` — segmented control `layoutId` pills, toggles, popovers, micro-feedback.
   - `SPRING_SHEET`: `{ type: "spring", stiffness: 400, damping: 38, mass: 0.9 }` — modals, mobile bottom sheets, collapsible right-hand AI/Format Inspector.
   - Respect `prefers-reduced-motion` globally via `<MotionConfig reducedMotion="user">`.
4. **Unified Drag-and-Drop (`useUnifiedDrag`)**:
   - Dragging source gets `[data-dragging="true"]` (subtle opacity `0.55`, dashed hairline outline).
   - Valid drop target gets `[data-drop-over="true"]` (translucent `--brand-soft` tint + `1.5px solid var(--brand)` or `2px` blue insertion bar `[data-drop-edge="top|bottom"]`).
5. **Silent by Default**: `src/lib/soundEffects.js` is muted unless `data.settings.soundEffects === true`.

---

## 3. Brand, Mascot & AI Policy

- **Brand & Navigation**: App brand is **Folio**, unified text-only AI is **Folio AI**, and the documents/files section is labeled **Library** (preserving internal `/workspace/*` routes).
- **Zero Mascot Imagery**: Max & Badi illustrations and legacy names are retired across Startup, Shell, Folio AI Inspector, CompanionMoments, HelperCards, Empty states, Views, Editors, and server prompts.
- **Single Floating AI Conversation**: Page-aware **Folio AI** floats as a compact, non-blocking frosted-glass conversation card in the bottom-right corner (`⌘J` / top toolbar button; mobile bottom sheet) with zero floating corner launcher when closed.
- **Editors (`Format` Inspector + Floating `Folio AI`)**: Inside editors, the collapsible right-hand inspector stays dedicated to `Format` (Page Setup / Cell Format) while **Folio AI** floats cleanly in the bottom-right corner so formatting and AI chat never displace each other.

---

## 4. Shared Primitives (`src/components/ui.jsx`)

Compose views from these primitives instead of writing one-off CSS:
`Button`, `IconButton`, `Badge`, `Field`, `Select`, `Segments`, `Switch` / `Toggle`, `Modal`, `Confirm`, `PageTitle`, `SearchField`, `Empty`, `InlineBanner`, `Progress`, `Disclosure`, `InlineAdd`, `Toolbar`, `InspectorSection`, `ContextPill`.
