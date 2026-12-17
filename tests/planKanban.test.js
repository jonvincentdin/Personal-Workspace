import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROJECT_COLUMNS,
  addDaysIso,
  createTaskRecord,
  filterTasksBySmartView,
  formatHourLabel,
  formatTaskForClipboard,
  getMonthGrid,
  getProjectProgress,
  getWeekDates,
  groupUpcomingTasks,
  moveTaskToColumn,
  normalizeProjectColumns,
  parseTimeToMinutes,
  resolveTaskColumnId,
  toggleTaskCompletion,
} from "../src/components/plan/planHelpers.js";

describe("Plan Redesign — Unified Task & Kanban Helpers", () => {
  const project = {
    id: "proj-1",
    title: "Launch Folio",
    color: "#007AFF",
    columns: [
      { id: "todo", title: "To Do", done: false },
      { id: "doing", title: "Doing", done: false },
      { id: "review", title: "Review", done: false },
      { id: "done", title: "Done", done: true },
    ],
  };

  it("normalizes empty or invalid columns to default To Do / Doing / Done", () => {
    expect(normalizeProjectColumns([])).toEqual(DEFAULT_PROJECT_COLUMNS);
    expect(normalizeProjectColumns(null)).toEqual(DEFAULT_PROJECT_COLUMNS);
    const custom = normalizeProjectColumns([
      { id: "backlog", title: "Backlog", done: false },
      { id: "shipped", title: "Shipped", done: true },
    ]);
    expect(custom).toEqual([
      { id: "backlog", title: "Backlog", done: false },
      { id: "shipped", title: "Shipped", done: true },
    ]);
  });

  it("moves Kanban cards across columns and syncs Completed status automatically", () => {
    const t1 = createTaskRecord(
      { id: "t-1", title: "Design board", projectId: "proj-1", columnId: "todo", sortOrder: 0 },
      [project],
    );
    const t2 = createTaskRecord(
      { id: "t-2", title: "Ship API", projectId: "proj-1", columnId: "todo", sortOrder: 1 },
      [project],
    );

    // Move t1 into Done column -> status becomes Completed
    const afterDone = moveTaskToColumn([t1, t2], "t-1", project, "done");
    const movedDone = afterDone.find((t) => t.id === "t-1");
    expect(movedDone.columnId).toBe("done");
    expect(movedDone.status).toBe("Completed");
    expect(movedDone.completedAt).toBeTruthy();

    // Progress updates automatically from real tasks
    expect(getProjectProgress(project, afterDone)).toMatchObject({
      total: 2,
      done: 1,
      pct: 50,
    });

    // Move t1 back to Doing -> status reopens to To do
    const afterReopen = moveTaskToColumn(afterDone, "t-1", project, "doing");
    const reopened = afterReopen.find((t) => t.id === "t-1");
    expect(reopened.columnId).toBe("doing");
    expect(reopened.status).toBe("To do");
    expect(reopened.completedAt).toBeNull();
  });

  it("reorders cards cleanly within a column using insertBeforeTaskId", () => {
    const tasks = [
      createTaskRecord({ id: "a", title: "A", projectId: "proj-1", columnId: "todo", sortOrder: 0 }, [project]),
      createTaskRecord({ id: "b", title: "B", projectId: "proj-1", columnId: "todo", sortOrder: 1 }, [project]),
      createTaskRecord({ id: "c", title: "C", projectId: "proj-1", columnId: "todo", sortOrder: 2 }, [project]),
    ];
    const reordered = moveTaskToColumn(tasks, "c", project, "todo", "a");
    const order = reordered
      .sort((x, y) => x.sortOrder - y.sortOrder)
      .map((t) => t.id);
    expect(order).toEqual(["c", "a", "b"]);
  });

  it("syncs project Kanban column when toggling task completion from Tasks or Today", () => {
    const openTask = createTaskRecord(
      { id: "t-9", title: "Write tests", projectId: "proj-1", columnId: "doing" },
      [project],
    );
    const completed = toggleTaskCompletion(openTask, [project]);
    expect(completed.status).toBe("Completed");
    expect(completed.columnId).toBe("done");
    expect(resolveTaskColumnId(completed, project)).toBe("done");

    const reopened = toggleTaskCompletion(completed, [project]);
    expect(reopened.status).toBe("To do");
    expect(reopened.columnId).toBe("todo");
  });

  it("filters smart views (inbox, upcoming, overdue, all, completed) and groups upcoming", () => {
    const today = "2026-12-16";
    const sample = [
      { id: "1", title: "Undated inbox", status: "To do", date: "", archived: false },
      { id: "2", title: "Overdue item", status: "To do", date: "2026-12-14", archived: false },
      { id: "3", title: "Today item", status: "To do", date: today, archived: false },
      { id: "4", title: "Tomorrow item", status: "To do", date: addDaysIso(today, 1), archived: false },
      { id: "5", title: "Later item", status: "To do", date: addDaysIso(today, 14), archived: false },
      { id: "6", title: "Done item", status: "Completed", date: today, archived: false },
      { id: "7", title: "Archived item", status: "To do", date: "", archived: true },
    ];

    expect(filterTasksBySmartView(sample, "inbox", today).map((t) => t.id)).toEqual(["1"]);
    expect(filterTasksBySmartView(sample, "overdue", today).map((t) => t.id)).toEqual(["2"]);
    expect(filterTasksBySmartView(sample, "upcoming", today).map((t) => t.id)).toEqual(["3", "4", "5"]);
    expect(filterTasksBySmartView(sample, "all", today).map((t) => t.id)).toEqual(["1", "2", "3", "4", "5"]);
    expect(filterTasksBySmartView(sample, "completed", today).map((t) => t.id).sort()).toEqual(["6", "7"]);

    const grouped = groupUpcomingTasks(
      filterTasksBySmartView(sample, "upcoming", today),
      today,
    );
    expect(grouped.map((g) => g.key)).toEqual(["today", "tomorrow", "later"]);
  });

  it("computes timeline hours, week dates, and 42-cell month grids accurately", () => {
    expect(formatHourLabel(6)).toBe("6 AM");
    expect(formatHourLabel(12)).toBe("12 PM");
    expect(formatHourLabel(19)).toBe("7 PM");
    expect(parseTimeToMinutes("14:30")).toBe(870);
    expect(getWeekDates("2026-12-16")).toHaveLength(7);
    expect(getMonthGrid(2026, 11)).toHaveLength(42);
  });

  it("formats a task with description and checklist subtasks cleanly for clipboard copy", () => {
    const out = formatTaskForClipboard({
      title: "Automation",
      notes: "Connect Slopmaxxx to Make.com.",
      checklist: [
        { id: "1", text: "Configure API token", done: false },
        { id: "2", title: "Run dry run", done: true },
      ],
    });
    expect(out).toBe(
      "Automation\nConnect Slopmaxxx to Make.com.\n\nSubtasks:\n- [ ] Configure API token\n- [x] Run dry run",
    );

    const noSubs = formatTaskForClipboard({
      title: "Quick Note",
      notes: "Just a note.",
      checklist: [],
    });
    expect(noSubs).toBe("Quick Note\nJust a note.");
  });
});
