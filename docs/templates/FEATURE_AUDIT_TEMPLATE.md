# Feature/control audit — copy and fill in the actual repo as IMPLEMENTATION_STATUS.md

**Do not pre-check anything. All component paths and statuses must come from the scanned repository and successful tests.**

| Workspace | Page | Existing React component/path | Visible UI control | Purpose | Handler implemented | Backend API/data source | Test case ID | Result/status | Blocker/next step |
|---|---|---|---|---|---|---|---|---|---|
| Plan | Tasks | `DISCOVER_FROM_REPO` | `New Task` | Persist task for signed-in user | TODO | `POST /api/v1/tasks` (or existing equivalent) | E2E-TASK-01 | UNCHECKED | — |
| Plan | Calendar | `DISCOVER_FROM_REPO` | `Today` | Navigate current local date | TODO | Calendar query | E2E-CAL-01 | UNCHECKED | — |
| Goals | Bucket List | `DISCOVER_FROM_REPO` | `New Goal` | Persist optional-dated goal | TODO | Goals create route | E2E-GOAL-01 | UNCHECKED | — |
| Workspace | Notes | `DISCOVER_FROM_REPO` | `New` | Type chooser first | TODO | Documents create | E2E-DOC-01 | UNCHECKED | — |
| Lifestyle | Workouts | `DISCOVER_FROM_REPO` | `Start Workout` | Create actual session | TODO | Workout session route | E2E-WO-01 | UNCHECKED | — |
| Inbox | Gmail | `DISCOVER_FROM_REPO` | `Connect account` | Scoped readonly OAuth | TODO | Provider adapter | E2E-INBOX-01 | UNCHECKED | Needs verified OAuth config |
| Global | Ask Max | `DISCOVER_FROM_REPO` | `Confirm action` | Validate+persist proposal | TODO | AI proposal confirm | E2E-AI-01 | UNCHECKED | — |
| Startup | PIN | `DISCOVER_FROM_REPO` | `Unlock` | Verify secondary session lock | TODO | Server auth/PIN endpoint | E2E-PIN-01 | UNCHECKED | — |

Allowed final statuses: `WORKING_REAL`, `WORKING_LOCAL`, `WORKING_SIMULATED`, `PARTIAL`, `BLOCKED_EXTERNAL`, `BROKEN`. `UNCHECKED` means no test has run. Every real button/form/link/keyboard action found in code must become a row, including controls not listed in brief. Include total per category and explicitly state any `BROKEN` count.

## Agent inventory to complete

- Actual `PersonalSpace` import/export path:
- Existing entry point:
- Existing component count and names:
- Existing scripts/package manager:
- Existing route and provider approach:
- Existing mascot asset paths and missing files:
- Neon project/branch **non-secret**:
- Auth framework chosen and owner isolation test:
- Exact migrations and run/test commands:
- Source/components changed vs reused:
- External service authorization blockers:
- Security risks remaining:
- Proof of working vertical slice:
