# 01 — Inspect and reuse the EXISTING frontend

**Critical fact:** the repository and component source were not attached to the handoff conversation; existing file paths must be discovered in the user's editor/repo. Don't report hypothetical paths as real.

## First commands or equivalent IDE inspection

```bash
pwd
find . -maxdepth 2 -type f \( -name 'package.json' -o -name 'vite.config.*' -o -name 'next.config.*' -o -name 'AGENTS.md' \)
rg -n 'PersonalSpace|function [A-Z]|const [A-Z].*=|export default|createBrowserRouter|<Routes|<Route' src . --glob '!node_modules/**' --glob '!dist/**'
rg -n 'onClick=|onSubmit=|href=|disabled=|TODO|mock|localStorage|fetch\(' src --glob '!dist/**'
find public src -type f \( -iname '*max*' -o -iname '*badi*' -o -iname '*splash*' \) 2>/dev/null
```

Use PowerShell/Windows equivalents if needed. Avoid the `.` ripgrep scan if project huge; target source directories. Inspect imported library components, `index.html`, `src/main.jsx`, `src/App.jsx`, route structure, `package.json`, CSS, env names (never contents), API helpers and test setup.

## Mandatory audit outputs

1. **Entry path:** where `<PersonalSpace />` is declared and mounted, including `src/main.jsx`/`App.jsx` if applicable. It may be default/named export or be in a generated single file.
2. **Component graph:** for every component, source path, parent, prop signature, route/screen, whether displayed, repeated implementations, behavior and its state owner.
3. **Navigation map:** all primary/secondary destinations, current route paths, dead navigation links and modal/dialog relationships.
4. **Control inventory:** every clickable `button`, menu item, link, checkbox, tab, file picker, toolbar action, keyboard shortcut, drag action and AI control. Note `onClick={() => {}}`, toast-only handlers, false disabled states and direct DOM manipulations.
5. **Data inventory:** all fixtures, hard-coded arrays, localStorage, mocked requests, API calls, auth state, file bytes and external integration stubs.
6. **Style/asset audit:** existing palette, fonts, icons, responsive breakpoints, dog original asset paths, splash animation and theme persistence. Compare to product spec and preserve originals.
7. **Baseline:** `npm install` (or existing lockfile equivalent), `npm run build`, `npm run lint`, current tests; capture failures *before* modifications.
8. **Gap matrix:** classify real / client-only / stub / missing / blocked. Use `templates/FEATURE_AUDIT_TEMPLATE.md`.

## How to integrate generated components

- Keep the existing component as the visible main UI: `App` should mount `<PersonalSpace />` or route to it. Don't create a new empty scaffold that bypasses it.
- If one file includes dozens of components, wrap/transform progressively: identify page components, give each route/state context, use shared providers, extract feature modules only as needed for quality/performance.
- Map existing navigation buttons to router, not just `setActiveTab` if deep links/back/forward required; preserve current screen visuals.
- Replace hardcoded fixture arrays with API-driven query state **without breaking the prop contract**. Create adapters that translate API data to existing component expectations.
- Every input must be controlled or safely integrated with form state; save/cancel and error states must not lose data.
- Keep keyboard shortcuts and focus; preserve mobile sidebar/drawer UX.
- Do not delete demo data until real migrations, seed, API and screens work.
- Use feature toggles / adapter mode to keep unrelated modules functioning while one is migrated. Status labels must disclose when records are local vs persisted.

## Definition of audit completion

Before substantial rewriting, agent can point to *actual* file paths for shell, tabs, 5 workspaces, Max/Badi launcher, each editor and splash/PIN; knows what currently functions; and has produced a prioritized mapping between old components and new services. Unknown assets must be explicitly reported.
