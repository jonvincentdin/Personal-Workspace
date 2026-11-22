# 04 — Integrating current React components with real app behavior

## Architecture rule

Existing React JSX is **the UI layer**. Existing `<PersonalSpace />` (or equivalent) must remain mounted and its real child screens must become the components for each route. Keep CSS and visual identity unless there's a genuine bug. Create an adapter/controller layer between current presentational props and backend services. Do not create an entirely new UI tree while old components sit unused.

```
Browser (existing React UI + Router)
  -> screen controller hooks / query cache / form validators
  -> typed-ish fetch client (/api, auth session via secure cookie)
  -> server routes and auth/permissions
  -> domain services (tasks, goals, documents, etc.)
  -> Neon Postgres (application metadata + relational state)
  -> private object storage for actual file bytes (if enabled)
```

**Never** import `@neondatabase/serverless`, `pg`, database credentials, server services or privileged APIs into Vite's browser bundle. Neon serverless driver belongs in the *server runtime* unless a supported secure provider-managed API layer with proper per-user rules has been deliberately designed.

## Steps to attach existing components

1. Find exact `<PersonalSpace />` declaration (may be one generated `.jsx` file). Mount it inside the existing App/router, not a new placeholder screen. Identify every child component export and props.
2. Establish `SessionProvider`, `PreferencesProvider`, `AssistantProvider`, `Toast/ModalProvider` and a query library if already present. Avoid overloading a single global context with large datasets.
3. Preserve current navigation layout. Convert nav events into URLs while continuing to render original components. Build route adapters so old `activeTab` props still work during migration.
4. Create domain services, e.g. `taskService.list/get/create/update/delete`, not direct fetch calls scattered through buttons. Add `useTasks`, `useCalendar`, `useGoals`, etc., or adapt existing hooks.
5. Replace fixture arrays page-by-page after server endpoints and schema exist. Use fixture/seed data only in explicit demo/dev mode. On 401 redirect to auth; on 403 show permission issue; on 409 show conflict; on 5xx show retry.
6. Preserve local dirty form state across revalidation. Use optimistic updates only with rollback and idempotency where safe; otherwise await a real response. Real create operations produce IDs from server.
7. Standardize error/loading/empty/offline states and toasts. Do not claim `Synced` when offline/pending.
8. Preserve already implemented keyboard shortcuts, scrolling, focus management, mobile view and responsive behavior.
9. Validate user IDs in server session only, never trust request-body `userId`. Scope every query to session owner.
10. Connect tests to the actual rendered components and click controls end to end.

## Minimum technical choices (adapt after audit)

- React + Vite (JS/JSX), React Router unless existing router is viable.
- TanStack Query only if useful and compatible, or current cache strategy. Small state store for open docs, layout, assistant panel and transient UI; authenticated API owns persisted records.
- Backend fallback: Node.js + Express (JS) with a clear `server/` directory, `dotenv`-based local secrets, request validation (Zod or equivalent), Drizzle ORM + migrations to Neon. Use existing stack if already present.
- Authentication: retain functioning secure backend auth if present; otherwise verify Neon-managed Better Auth compatibility/features and free plan, or choose mature server auth library. All sessions must be validated server-side.
- Test tools: Vitest/React Testing Library and Playwright if compatible; lint with existing configured ESLint. Do not require a purchased service.

## Example adapter pattern (illustrative ONLY; adapt names to actual repository)

```jsx
// src/features/plan/TasksContainer.jsx — example, do not overwrite existing Tasks UI blindly
import { useTasks } from './useTasks';
import { ExistingTasksScreen } from '../../components/ExistingTasksScreen';

export function TasksContainer() {
  const { tasks, loading, error, createTask, completeTask } = useTasks();
  return <ExistingTasksScreen
    items={tasks}
    loading={loading}
    error={error}
    onCreate={createTask}
    onComplete={completeTask}
  />;
}
```

Don't use this example path/name if the real code uses a different component. **Adapters are preferable to replacing UI components**.

## Required build scripts

- `npm run dev`: start frontend and backend in a documented dev workflow (single command preferred).
- `npm run build`: frontend build plus server build if relevant.
- `npm run test`: unit/integration tests.
- `npm run test:e2e`: browser flows where supported.
- `npm run db:migrate`: apply tracked schema to selected **development branch** (actual command depends on ORM).
- `npm run db:seed`: repeat-safe sample records for a separate test/dev user only.

Use the project's lockfile/package manager (npm, pnpm, bun, yarn) rather than silently converting it. Update README and env examples with *nonsecret* placeholders.

## Code quality and parity gates

- Buttons must produce semantic state changes, with success tied to response.
- Editor screens don't gain unrelated UI, even if standard shell shares design components.
- Mobile is usable at 390px; desktop at 1440px; 360/768 accessible; keyboard operation.
- No breaking rewrite of the user's Max/Badi images, original CSS or feature structure.
- Tests cover actual source components; dummy replacement pages are insufficient.
