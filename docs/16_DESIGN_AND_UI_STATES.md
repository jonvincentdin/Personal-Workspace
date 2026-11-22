# 16 — Preserve the approved minimalist design system

The user already finished the frontend. **Do not redesign it from scratch.** Reuse current CSS, typography and icons, fixed spacing, original mascot images, responsive layout and existing component conventions. The generated screenshots inside `references/screen-previews` are illustrative inspiration, **not** flattened assets or exact source code.

## Approved hierarchy

- Clean, modern, mature productivity UI: pale background `#F7F9FC`, white surfaces, text `#172033`, primary action `#4169E1`, secondary teal `#1D9A96`, restrained warm accents.
- Five-item primary rail, contextual second sidebar, central functional view, optional docked assistant. Search, notification, settings, profile remain global.
- Lists for tasks, calendar grids/agenda for scheduling, image-led cards for bucket goals, actual dedicated document surfaces for editors, compact activity for history, accessible inbox reader.
- Avoid heavy claymorphism, frosted full-screen blur, giant mascot overlays, repetitive equal-size dashboard cards, decorative charts without meaning, excessive gradients.
- Desktop around 1440px, mobile around 390px, adaptable at 360px and 768px. Prefer adaptive navigation rather than shrinking desktop to mobile.
- 8px spacing rhythm / 4px refinements, type scale and contrast, labels for icons, visible focus, touch targets >=44px, minimum mobile body 16px where possible.

## Control state pattern

Each relevant input/button/row/overlay should support a subset of: `idle`, `hover`, `focus`, `selected`, `loading`, `disabled(reason)`, `success`, `error`, `empty`, `offline`, `pending`, `conflict`. Use readable text+icon in addition to color. Every feature must explain what is unavailable and preserve user input on failure.

## Settings

Appearance Light, Dark and System. Dark theme with deep slate `#101827` and coordinated blue-gray surfaces; no flash of light theme on splash/PIN. Quiet companion mode and reduced-motion preference. Editor focus mode suppresses large mascots; small original portrait remains optional.

## Splash/PIN polish

Splash is a focused welcome composition with supplied original Max/Badi duo/animation, a concise tagline and skip/progress. PIN is a clean accessible six-cell masked keypad with wrong/cooldown/recovery states. Do not show real private content behind translucent lock. Use actual auth lifecycle rather than a fake PIN route.

## User feedback

- Inline form errors for invalid data, nonblocking success toast **after** real server success.
- Empty states with single relevant action, not a fake placeholder list.
- Async feedback with cancel/retry where safe; preserve text drafts.
- Distinguish `Saved on device`, `Saving`, `Saved to app`, `Sync pending`, `Conflict needs review`, and `Provider not connected` accurately.
- Group related notifications rather than flood the screen.
- Destructive changes require confirm and restore/undo when practical.
