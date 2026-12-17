import { describe, expect, it } from "vitest";
import {
  buildRoadmapGroups,
  evaluateClientAchievements,
  getCategoryMeta,
  getGoalProgress,
  normalizeMilestones,
  reorderMilestones,
} from "../src/components/goals/goalsHelpers";

describe("Goals Redesign — Helpers & Achievements Engine", () => {
  it("normalizes legacy and rich milestones losslessly", () => {
    const out = normalizeMilestones([
      "Book flight",
      { title: "Reserve hotel", done: true },
      {
        id: "m-custom",
        title: "Pack gear",
        done: false,
        dueDate: "2026-12-28",
        linkedTaskId: "t-99",
      },
      { title: "   " },
    ]);

    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ title: "Book flight", done: false });
    expect(out[1]).toMatchObject({ title: "Reserve hotel", done: true });
    expect(out[2]).toEqual({
      id: "m-custom",
      title: "Pack gear",
      done: false,
      dueDate: "2026-12-28",
      linkedTaskId: "t-99",
    });
  });

  it("computes milestone progress and falls back to live linked project progress", () => {
    const project = {
      id: "proj-1",
      title: "Half Marathon Prep",
      columns: [
        { id: "todo", title: "To Do", done: false },
        { id: "done", title: "Done", done: true },
      ],
    };
    const tasks = [
      { id: "t1", projectId: "proj-1", status: "Completed" },
      { id: "t2", projectId: "proj-1", status: "To do" },
    ];

    const goalWithMilestones = {
      id: "g1",
      title: "Run 21K",
      status: "In progress",
      project: "proj-1",
      milestones: [
        { id: "m1", title: "Run 10K", done: true },
        { id: "m2", title: "Run 15K", done: true },
        { id: "m3", title: "Race day", done: false },
      ],
    };
    const p1 = getGoalProgress(goalWithMilestones, [project], tasks);
    expect(p1.pct).toBe(67);
    expect(p1.source).toBe("milestones");
    expect(p1.nextMilestone?.id).toBe("m3");
    expect(p1.projectProgress?.done).toBe(1);
    expect(p1.projectProgress?.total).toBe(2);

    const goalProjectOnly = {
      id: "g2",
      title: "Finish Marathon Board",
      status: "In progress",
      project: "proj-1",
      milestones: [],
    };
    const p2 = getGoalProgress(goalProjectOnly, [project], tasks);
    expect(p2.pct).toBe(50);
    expect(p2.source).toBe("project");
  });

  it("reorders milestones cleanly by drag edge", () => {
    const items = [
      { id: "a", title: "First", done: false },
      { id: "b", title: "Second", done: false },
      { id: "c", title: "Third", done: false },
    ];
    const movedDown = reorderMilestones(items, "a", "c", "bottom");
    expect(movedDown.map((m) => m.id)).toEqual(["b", "c", "a"]);

    const movedUp = reorderMilestones(movedDown, "a", "b", "top");
    expect(movedUp.map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("buckets open milestones and undated goals chronologically in buildRoadmapGroups", () => {
    const goals = [
      {
        id: "g-1",
        title: "Ship Portfolio",
        status: "In progress",
        date: "2026-12-20",
        milestones: [
          { id: "m1", title: "Past due draft", done: false, dueDate: "2026-12-10" },
          { id: "m2", title: "Deploy site", done: false, dueDate: "2026-12-22" },
          { id: "m3", title: "Done step", done: true, dueDate: "2026-12-01" },
        ],
      },
      {
        id: "g-2",
        title: "Visit Kyoto",
        status: "Planned",
        date: "2027-04-10",
        milestones: [],
      },
      {
        id: "g-3",
        title: "Learn Piano",
        status: "Planned",
        date: "",
        milestones: [],
      },
    ];

    const groups = buildRoadmapGroups(goals, "2026-12-16");
    expect(groups.map((g) => g.key)).toEqual([
      "overdue",
      "thisMonth",
      "upcoming",
      "someday",
    ]);
    expect(groups[0].items[0].title).toBe("Past due draft");
    expect(groups[1].items[0].title).toBe("Deploy site");
    expect(groups[2].items[0].title).toBe("Visit Kyoto");
    expect(groups[3].items[0].title).toBe("Learn Piano");
  });

  it("evaluates all 12 cross-app achievements using live project tasks", () => {
    const awards = evaluateClientAchievements({
      goals: [
        {
          id: "g1",
          title: "Goal 1",
          status: "Completed",
          memory: "Unforgettable day.",
          project: "p1",
          milestones: [
            { title: "s1", done: true },
            { title: "s2", done: true },
            { title: "s3", done: true },
            { title: "s4", done: true },
            { title: "s5", done: true },
          ],
        },
        { id: "g2", title: "Goal 2", status: "Completed", memory: "Great win." },
        { id: "g3", title: "Goal 3", status: "Completed", memory: "" },
      ],
      projects: [{ id: "p1", title: "Board 1", status: "active" }],
      tasks: Array.from({ length: 10 }, (_, idx) => ({
        id: `t-${idx}`,
        projectId: "p1",
        status: "Completed",
        major: idx === 0,
      })),
      sessions: [
        { id: "s1", date: "2026-12-01" },
        { id: "s2", date: "2026-12-02" },
        { id: "s3", date: "2026-12-03" },
        { id: "s4", date: "2026-12-04" },
        { id: "s5", date: "2026-12-05" },
        { id: "s6", date: "2026-12-06" },
        { id: "s7", date: "2026-12-07" },
      ],
      meals: [{ id: "m1" }, { id: "m2" }, { id: "m3" }, { id: "m4" }, { id: "m5" }],
      files: [{ id: "f1" }, { id: "f2" }, { id: "f3" }],
    });

    expect(awards).toHaveLength(12);
    expect(awards.every((a) => a.earned)).toBe(true);
    expect(awards.find((a) => a.id === "ach-project-finisher")?.earned).toBe(true);
    expect(awards.find((a) => a.id === "ach-board-builder")?.earned).toBe(true);
  });

  it("provides deterministic accent metadata for curated and custom categories", () => {
    expect(getCategoryMeta("Career").accent).toBe("#6366F1");
    expect(getCategoryMeta("Wellbeing").accent).toBe("#108A6E");
    const custom1 = getCategoryMeta("Photography");
    const custom2 = getCategoryMeta("Photography");
    expect(custom1.accent).toBe(custom2.accent);
    expect(custom1.name).toBe("Photography");
  });
});
