# 14 — Test plan and end-to-end acceptance criteria

**Principle:** A button is complete only when a test or a reproducible manual flow proves its real intended effect. All checks use **the original React components**. A new, unused test scaffold does not count.

## Baseline and infrastructure

- Existing `npm run dev` actually renders current `<PersonalSpace />` and its child components.
- Production `npm run build`, existing lint, unit tests and E2E tests pass.
- Database credentials absent from Vite bundled output and repository history; test `rg 'postgresql://|NEON_API_KEY|DATABASE_URL' dist src` and review results without exposing secrets.
- Neon dev branch reachable server-side; tracked migration applied; create/read/update/delete-restore roundtrip works.
- Two test accounts have isolated records. Forged other-user IDs cannot read/update/download owner data.
- All screens have deep-link navigation, refresh, browser back/forward, mobile access, loading/empty/error/offline behavior.

## Smoke flows by workspace

| Flow | Expected verified result |
|---|---|
| Plan: create task | Clicking New Task, save and refresh returns same task from Neon with ID and owner. |
| Plan: complete task | Checkbox persists, list/history updates, undo/reopen works. |
| Plan: recurring task | Add weekday 7 PM 45-minute task, calendar preview correct in timezone; completing one occurrence does not erase series. |
| Plan: change recurrence | Edit scope only affects chosen occurrence/future/all, no duplicate notifications. |
| Plan: chain dependencies | Research -> Outline; finishing first activates second once; cycle rejected. |
| Plan: automation | Enable When/If/Then, matching event triggers once and appears in log; paused doesn't trigger. |
| Goals: undated goal | Create no-date goal, visible in Bucket List not Calendar. Assign date -> linked Calendar event appears. |
| Goals: milestone | Check milestone -> progress updates; complete eligible goal -> one trophy, no repeated awards on retry. |
| Workspace: type chooser | New document opens chooser BEFORE blank editor; cancel creates no record. |
| Workspace: four primary formats | Personal Note/DOCX/XLSX/TXT launch distinct editors/toolbars and persist correct file identity. |
| Workspace: other formats | MD source+preview, CSV grid, JSON source/validation, PDF annotation safe copy, image edit save copy. |
| Workspace: tab switching | Multiple open docs maintain independent dirty/scroll/undo; closing dirty triggers prompt. |
| Workspace: upload/trash | User-selected file copies privately, correct status, delete to trash and restore, authorized download. |
| Lifestyle: workout | Start preset -> log sets -> finish -> session saved and streak rules/notifications updated correctly. |
| Lifestyle: rest day | Planned rest day preserves streak; extra workout doesn't double-count. |
| Lifestyle: nutrition | Date-specific food + photo record persists; previous day remains unchanged. |
| Lifestyle: measurement | Weight & height persisted with units; monthly reminder linked Calendar + notifications. |
| Inbox: account switching | Authorized account scoped view; no cross-account leak; readonly Gmail opens do not mutate remote read state. |
| AI Max: create task | Proposed task -> Edit -> Confirm -> Neon mutation -> task and Calendar visible; Cancel no change; Undo valid. |
| AI Badi: workout | Saved workout proposal -> Confirm -> actual active workout session. |
| Splash & PIN | Existing duo art/animation displayed if present, skip/reduced-motion working, PIN masked and rate-limited, no sensitive screen visible behind lock. |
| Private vault | No vault items before separate verified unlock; no PIN/token/secret in logs/search/AI. Block real storage if verification/encryption missing. |
| Sync and offline | Local draft vs server persisted clearly distinguished; manual mode doesn't background sync; conflict not overwritten. |
| Settings | Theme, timezone, companion choice and relevant sync policies persist across reload. |

## Control coverage audit: ZERO dead buttons

1. Traverse rendered pages at 1440×900 and 390×844. Enumerate every visible button, toolbar item, context menu, dialog action, form submit and keyboard shortcut.
2. For each, record actual component path, event handler, intended action, server/API/ local effect, test ID and state (`WORKING_REAL`, `WORKING_LOCAL`, `WORKING_SIMULATED`, `PARTIAL`, `BLOCKED_EXTERNAL`, `BROKEN`).
3. `BROKEN` must be zero. For `BLOCKED_EXTERNAL`, show explanatory disabled/reconnect state; no fake success. Record missing provider configuration precisely.
4. Test focus order, contrast, 44–48px touch targets, error announcements, keyboard and reduced motion.
5. Screenshots and generated preview boards are insufficient evidence; assert changed data and persisted reload.

## Security and resilience tests

- Unauthenticated API returns 401, other-owner IDs 403/404, invalid forms 400, stale editor saves 409, throttled login/PIN 429.
- Concurrent creates with duplicate idempotency key cause one record, one notification and one achievement.
- Input sanitization: titles, rich text, JSON/code preview, provider email bodies; no script execution on paste/import, no SQL injection.
- Upload path traversal blocked, wrong owner cannot download attachment even with guessed file ID.
- Connection loss shows local queue without claiming cloud success; retry does not duplicate task/goal/workout/file.
- Private vault only enabled when encryption/key management + fresh verification tested; no disclosure through client bundle.

## Final report format

Report actual outcomes with command names and exit codes (no passwords):

```text
Component integration:  [x] Existing PersonalSpace mounted [x] N child routes reused
Neon:                   [x] CLI version ... [x] Free project ... [x] dev branch ...
Schema/migrations:      [x] ... versions applied on development branch
Unit tests:             [x] ... passed; [ ] ... failing (reason)
E2E smoke tests:        [x] ... passed; [ ] ... blocked (reason)
Controls:               N WORKING_REAL / N WORKING_LOCAL / N PARTIAL / N BLOCKED_EXTERNAL / 0 BROKEN
External blockers:      exact missing owner action, no secrets
Regression:             original styles/mascots/mobile navigation retained
```
