import { describe, expect, it, vi } from "vitest";

vi.mock("../db/pool.js", () => ({
  query: vi.fn(),
}));

import {
  findTargetProject,
  parseStructuredProjectBoardPrompt,
  reconcileProjectColumns,
  reconcileProjectTasks,
} from "../server/projectBoardSync.js";
import { buildDynamicSystemPrompt } from "../server/googleIntegration.js";

const SLOPMAXXX_PROJECT = {
  id: "proj-slopmaxxx",
  title: "Slopmaxxx",
  description: "Short-form game video studio",
  color: "#007AFF",
  columns: [
    { id: "todo", title: "To Do", done: false },
    { id: "find-the-coin", title: "Find The Coin", done: false },
    { id: "doing", title: "Doing", done: false },
    { id: "done", title: "Done", done: true },
  ],
};

const EXISTING_SLOPMAXXX_TASKS = [
  {
    id: "t-auto",
    project_id: "proj-slopmaxxx",
    project_name: "Slopmaxxx",
    column_id: "todo",
    sort_order: 0,
    title: "Automation",
    notes: "Old note",
    status: "To do",
    priority: "Medium",
    scheduled_date: "2026-12-20",
    scheduled_time: "19:00",
    checklist: [],
  },
  {
    id: "t-tourn",
    project_id: "proj-slopmaxxx",
    project_name: "Slopmaxxx",
    column_id: "todo",
    sort_order: 1,
    title: "Tournament Renewal",
    notes: "",
    status: "To do",
    priority: "Low",
    scheduled_date: "",
    scheduled_time: "",
    checklist: [],
  },
  {
    id: "t-untouched",
    project_id: "proj-slopmaxxx",
    project_name: "Slopmaxxx",
    column_id: "doing",
    sort_order: 0,
    title: "Keep Me Untouched",
    notes: "Active card in Doing",
    status: "To do",
    priority: "High",
    checklist: [],
  },
];

describe("Kanban Project Board Sync & AI Tools", () => {
  it("inserts new columns before Doing while preserving existing column IDs and order", () => {
    const res = reconcileProjectColumns(SLOPMAXXX_PROJECT.columns, [
      { title: "To Do" },
      { title: "Find The Coin" },
      { title: "Ball Territory", insertBefore: "Doing" },
      { title: "Floor Breaker", insertBefore: "Doing" },
      { title: "Doing" },
      { title: "Done", done: true },
    ]);

    expect(res.columns.map((c) => c.title)).toEqual([
      "To Do",
      "Find The Coin",
      "Ball Territory",
      "Floor Breaker",
      "Doing",
      "Done",
    ]);
    // Original IDs preserved
    expect(res.columns[0].id).toBe("todo");
    expect(res.columns[1].id).toBe("find-the-coin");
    expect(res.columns[4].id).toBe("doing");
    expect(res.columns[5].id).toBe("done");
    expect(res.addedColumns.map((c) => c.title)).toEqual([
      "Ball Territory",
      "Floor Breaker",
    ]);
  });

  it("updates existing Automation and Tournament Renewal in-place without duplicating and keeps blank meta unset", () => {
    const colRes = reconcileProjectColumns(SLOPMAXXX_PROJECT.columns, [
      { title: "Ball Territory", insertBefore: "Doing" },
      { title: "Floor Breaker", insertBefore: "Doing" },
    ]);

    const taskRes = reconcileProjectTasks(
      EXISTING_SLOPMAXXX_TASKS,
      [
        {
          column: "To Do",
          title: "Automation (update existing)",
          notes: "Connect Slopmaxxx to Make.com.",
          checklist: [
            { title: "Configure API/MCP auth token", done: false },
            { title: "Build Scenario A in Make.com", done: false },
          ],
          date: "",
          time: "",
          priority: "None",
          linkedNote: "",
        },
        {
          column: "To Do",
          title: "Tournament Renewal",
          notes: "Redesign tournament brackets.",
          checklist: [{ title: "Define bracket setup flow", done: false }],
          date: "",
          time: "",
          priority: "None",
          linkedNote: "",
        },
        {
          column: "Ball Territory",
          title: "Powerup Balancing & Tuning",
          notes: "Balance all 9 powerups.",
          checklist: [{ title: "Playtest gforce and speed", done: false }],
          date: "",
          time: "",
          priority: "None",
          linkedNote: "",
        },
      ],
      colRes.columns,
    );

    expect(taskRes.summary).toEqual({
      updatedTasksCount: 2,
      createdTasksCount: 1,
      deletedTasksCount: 0,
    });

    const auto = taskRes.tasks.find((t) => t.title === "Automation");
    expect(auto.mode).toBe("update");
    expect(auto.taskId).toBe("t-auto");
    expect(auto.date).toBe("");
    expect(auto.time).toBe("");
    expect(auto.priority).toBe("None");
    expect(auto.linkedNote).toBe("");
    expect(auto.checklist).toHaveLength(2);

    const bt = taskRes.tasks.find((t) => t.title === "Powerup Balancing & Tuning");
    expect(bt.mode).toBe("create");
    expect(bt.columnId).toBe("ball-territory");
    expect(bt.date).toBe("");
    expect(bt.time).toBe("");
    expect(bt.priority).toBe("None");
  });

  it("parses the full structured Slopmaxxx board prompt cleanly via deterministic fallback", () => {
    const slopmaxxxPrompt = `Update my existing "Slopmaxxx" Kanban project board with the columns, tasks, descriptions, and subtasks below.

Important rules:
- Do NOT create a new project; update the existing "Slopmaxxx" project.
- Leave Date, Time, Priority, and Linked Library Document blank/unset on all tasks.
- Keep existing columns ("To Do", "Find The Coin", "Doing", "Done") and create two new game columns ("Ball Territory" and "Floor Breaker") before "Doing".
- Update the existing "Automation" and "Tournament Renewal" tasks in "To Do" instead of duplicating them.

---

COLUMN: To Do

1. Task: Automation (update existing)
Description: Connect Slopmaxxx to Make.com.
Subtasks:
- Configure API/MCP auth token
- Build Scenario A in Make.com

2. Task: Tournament Renewal (update existing)
Description: Redesign how tournaments are configured.
Subtasks:
- Define bracket flow

3. Task: Google Drive & Output Storage Setup
Description: Connect Google Drive OAuth.
Subtasks:
- Set up free-tier credentials

---

COLUMN: Find The Coin (existing column)

1. Task: Refactor & Modularize Engine
Description: Split find-the-coin/index.ts into smaller modules.
Subtasks:
- Move Zod config schema into config.ts

---

COLUMN: Ball Territory (new column)

1. Task: Powerup Balancing & Tuning
Description: Balance all 9 powerups.
Subtasks:
- Playtest gforce and speed

---

COLUMN: Floor Breaker (new column)

1. Task: Refactor & Modularize Engine
Description: Break up floor-breaker/index.ts into clean modules.
Subtasks:
- Move the 8 character definitions into characters.ts`;

    const parsed = parseStructuredProjectBoardPrompt(
      slopmaxxxPrompt,
      [SLOPMAXXX_PROJECT],
      EXISTING_SLOPMAXXX_TASKS,
    );

    expect(parsed.type).toBe("project_update");
    expect(parsed.projectId).toBe("proj-slopmaxxx");
    expect(parsed.columns.map((c) => c.title)).toEqual([
      "To Do",
      "Find The Coin",
      "Ball Territory",
      "Floor Breaker",
      "Doing",
      "Done",
    ]);
    expect(parsed.summary).toEqual({
      addedColumnsCount: 2,
      updatedTasksCount: 2,
      createdTasksCount: 4,
      deletedTasksCount: 0,
    });
    expect(parsed.tasks.every((t) => t.date === "" && t.time === "" && t.priority === "None")).toBe(true);
  });

  it("sends targeted full columns & task IDs ONLY for the matched/active project in buildDynamicSystemPrompt", () => {
    const otherProject = {
      id: "proj-other",
      title: "Other Board",
      columns: [{ id: "todo", title: "To Do", done: false }],
    };

    const prompt = buildDynamicSystemPrompt({
      text: 'Update my existing "Slopmaxxx" Kanban project board with new columns.',
      today: "2026-12-16",
      projects: [SLOPMAXXX_PROJECT, otherProject],
      tasks: [
        ...EXISTING_SLOPMAXXX_TASKS,
        { id: "t-other", project_id: "proj-other", title: "Unrelated Other Task", status: "To do" },
      ],
      files: [{ id: "f1", name: "Tax File", content: "Private" }],
    });

    expect(prompt).toContain("TARGET PROJECT [id:proj-slopmaxxx]");
    expect(prompt).toContain('[id:find-the-coin] "Find The Coin"');
    expect(prompt).toContain('[id:t-auto] "Automation"');
    expect(prompt).toContain('[id:t-tourn] "Tournament Renewal"');
    expect(prompt).toContain("project_update");
    expect(prompt).not.toContain("Unrelated Other Task");
    expect(prompt).not.toContain("Tax File");

    // Active board awareness when user doesn't type project name
    const activeMatch = findTargetProject([SLOPMAXXX_PROJECT, otherProject], {
      text: "Add 2 columns to this board",
      activeProjectId: "proj-slopmaxxx",
    });
    expect(activeMatch?.id).toBe("proj-slopmaxxx");
  });
});
