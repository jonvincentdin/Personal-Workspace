import {
  BookOpen,
  CheckCircle2,
  Crown,
  Dumbbell,
  FileText,
  Flag,
  Flame,
  FolderKanban,
  ListChecks,
  MapPin,
  Trophy,
  Utensils,
} from "lucide-react";
import { TODAY } from "../../data/fixtures";
import { getProjectProgress } from "../plan/planHelpers";

export const GOAL_CATEGORIES = [
  { name: "Personal", accent: "#007AFF", soft: "rgba(0, 122, 255, 0.10)" },
  { name: "Career", accent: "#6366F1", soft: "rgba(99, 102, 241, 0.11)" },
  { name: "Health", accent: "#108A6E", soft: "rgba(16, 138, 110, 0.11)" },
  { name: "Travel", accent: "#0EA5E9", soft: "rgba(14, 165, 233, 0.11)" },
  { name: "Creative", accent: "#8B5CF6", soft: "rgba(139, 92, 246, 0.11)" },
  { name: "Finance", accent: "#C76B1E", soft: "rgba(199, 107, 30, 0.11)" },
  { name: "Learning", accent: "#E11D48", soft: "rgba(225, 29, 72, 0.10)" },
];

export const STAGE_OPTIONS = [
  { value: "Planned", label: "Someday", slug: "someday" },
  { value: "In progress", label: "In Progress", slug: "in-progress" },
  { value: "Completed", label: "Achieved", slug: "achieved" },
];

export function getStageLabel(status) {
  const match = STAGE_OPTIONS.find(
    (s) => s.value.toLowerCase() === String(status || "").toLowerCase(),
  );
  return match ? match.label : "Someday";
}

export function getCategoryMeta(category = "Personal") {
  const clean = String(category || "Personal").trim() || "Personal";
  const lower = clean.toLowerCase();
  if (lower === "wellbeing") {
    return { name: clean, accent: "#108A6E", soft: "rgba(16, 138, 110, 0.11)" };
  }
  const found = GOAL_CATEGORIES.find((c) => c.name.toLowerCase() === lower);
  if (found) return found;
  // Deterministic calm accent for custom categories
  const palette = [
    { accent: "#007AFF", soft: "rgba(0, 122, 255, 0.10)" },
    { accent: "#108A6E", soft: "rgba(16, 138, 110, 0.11)" },
    { accent: "#7C3AED", soft: "rgba(124, 58, 237, 0.10)" },
    { accent: "#C76B1E", soft: "rgba(199, 107, 30, 0.11)" },
    { accent: "#0EA5E9", soft: "rgba(14, 165, 233, 0.11)" },
  ];
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) % palette.length;
  }
  return { name: clean, ...palette[Math.abs(hash) % palette.length] };
}

export function normalizeMilestones(milestones) {
  if (!Array.isArray(milestones)) return [];
  return milestones
    .filter((m) => m && (typeof m === "string" || typeof m === "object"))
    .map((m, idx) => {
      if (typeof m === "string") {
        return {
          id: `ms-${idx + 1}`,
          title: m.trim(),
          done: false,
          dueDate: "",
          linkedTaskId: "",
        };
      }
      return {
        id: String(m.id || `ms-${idx + 1}`),
        title: String(m.title || "").trim(),
        done: Boolean(m.done),
        dueDate: String(m.dueDate || ""),
        linkedTaskId: String(m.linkedTaskId || ""),
      };
    })
    .filter((m) => m.title.length > 0);
}

export function getLinkedProject(goal, projects = []) {
  if (!goal?.project) return null;
  return (
    (projects || []).find(
      (p) =>
        !p.archived &&
        (p.id === goal.project ||
          String(p.title || "").toLowerCase() ===
            String(goal.project || "").toLowerCase()),
    ) || null
  );
}

export function getGoalProgress(goal, projects = [], tasks = []) {
  const milestones = normalizeMilestones(goal?.milestones);
  const milestoneTotal = milestones.length;
  const milestoneDone = milestones.filter((m) => m.done).length;
  const nextMilestone = milestones.find((m) => !m.done) || null;

  const linkedProject = getLinkedProject(goal, projects);
  const projectProgress = linkedProject
    ? getProjectProgress(linkedProject, tasks)
    : null;

  let pct = 0;
  let source = "milestones";

  if (goal?.status === "Completed") {
    pct = 100;
  } else if (milestoneTotal > 0) {
    pct = Math.round((milestoneDone / milestoneTotal) * 100);
  } else if (projectProgress && projectProgress.total > 0) {
    pct = projectProgress.pct;
    source = "project";
  }

  const allMilestonesComplete =
    milestoneTotal > 0 && milestoneDone === milestoneTotal;

  return {
    milestones,
    milestoneTotal,
    milestoneDone,
    nextMilestone,
    linkedProject,
    projectProgress,
    pct,
    source,
    allMilestonesComplete,
  };
}

export function formatGoalDate(dateStr) {
  if (!dateStr) return "";
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function reorderMilestones(milestones = [], sourceId, targetId, edge = "top") {
  const list = normalizeMilestones(milestones);
  const fromIdx = list.findIndex((m) => m.id === sourceId);
  const toIdx = list.findIndex((m) => m.id === targetId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return list;

  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  const adjustedTarget = next.findIndex((m) => m.id === targetId);
  const insertAt = edge === "bottom" ? adjustedTarget + 1 : adjustedTarget;
  next.splice(insertAt, 0, moved);
  return next;
}

export function buildRoadmapGroups(goals = [], today = TODAY) {
  const todayMonth = String(today || TODAY).slice(0, 7);
  const buckets = {
    overdue: { key: "overdue", label: "Needs attention", items: [] },
    thisMonth: { key: "thisMonth", label: "This month", items: [] },
    upcoming: { key: "upcoming", label: "Upcoming", items: [] },
    someday: { key: "someday", label: "Someday & undated", items: [] },
  };

  for (const goal of goals || []) {
    if (goal.archived || goal.status === "Completed") continue;
    const milestones = normalizeMilestones(goal.milestones);
    const openMilestones = milestones.filter((m) => !m.done);

    if (openMilestones.length > 0) {
      for (const m of openMilestones) {
        const effectiveDate = m.dueDate || goal.date || "";
        const item = {
          kind: "milestone",
          id: `${goal.id}:${m.id}`,
          goal,
          milestone: m,
          title: m.title,
          date: effectiveDate,
          inheritedDate: !m.dueDate && Boolean(goal.date),
        };
        if (!effectiveDate) {
          buckets.someday.items.push(item);
        } else if (effectiveDate < today) {
          buckets.overdue.items.push(item);
        } else if (effectiveDate.slice(0, 7) === todayMonth) {
          buckets.thisMonth.items.push(item);
        } else {
          buckets.upcoming.items.push(item);
        }
      }
    } else {
      const effectiveDate = goal.date || "";
      const item = {
        kind: "goal",
        id: `goal:${goal.id}`,
        goal,
        milestone: null,
        title: goal.title,
        date: effectiveDate,
        inheritedDate: false,
      };
      if (!effectiveDate) {
        buckets.someday.items.push(item);
      } else if (effectiveDate < today) {
        buckets.overdue.items.push(item);
      } else if (effectiveDate.slice(0, 7) === todayMonth) {
        buckets.thisMonth.items.push(item);
      } else {
        buckets.upcoming.items.push(item);
      }
    }
  }

  for (const bucket of Object.values(buckets)) {
    bucket.items.sort((a, b) => {
      if (a.date && b.date) return a.date.localeCompare(b.date);
      if (a.date) return -1;
      if (b.date) return 1;
      return String(a.goal.title || "").localeCompare(String(b.goal.title || ""));
    });
  }

  return [
    buckets.overdue,
    buckets.thisMonth,
    buckets.upcoming,
    buckets.someday,
  ].filter((b) => b.items.length > 0);
}

export function evaluateClientAchievements(data = {}) {
  const goals = (data?.goals || []).filter((g) => !g.archived);
  const tasks = (data?.tasks || []).filter((t) => !t.archived);
  const projects = (data?.projects || []).filter((p) => !p.archived);
  const sessions = data?.sessions || [];
  const meals = data?.meals || [];
  const files = (data?.files || []).filter((f) => !f.deleted);

  const completedGoals = goals.filter((g) => g.status === "Completed");
  const doneMilestonesCount = goals.reduce(
    (sum, g) => sum + normalizeMilestones(g.milestones).filter((m) => m.done).length,
    0,
  );
  const memoryCount = completedGoals.filter(
    (g) => String(g.memory || "").trim().length > 0,
  ).length;
  const linkedGoalProjects = goals.filter((g) => Boolean(getLinkedProject(g, projects))).length;

  const completedTasks = tasks.filter((t) => t.status === "Completed");
  const majorDoneTasks = completedTasks.filter((t) => Boolean(t.major));
  const finishedProjects = projects.filter((p) => {
    if (p.status === "completed") return true;
    const prog = getProjectProgress(p, tasks);
    return prog.total > 0 && prog.done === prog.total;
  });

  const distinctWorkoutDates = new Set(
    sessions.map((s) => s.date).filter(Boolean),
  ).size;

  const catalog = [
    {
      id: "ach-first-dream",
      title: "First Dream Realized",
      domain: "Goals",
      icon: MapPin,
      condition: "Complete your first goal.",
      value: completedGoals.length,
      target: 1,
      tier: "Bronze",
      source: "/goals/all-goals?stage=achieved",
    },
    {
      id: "ach-milestone-maker",
      title: "Milestone Maker",
      domain: "Goals",
      icon: CheckCircle2,
      condition: "Check off five goal milestones.",
      value: doneMilestonesCount,
      target: 5,
      tier: "Bronze",
      source: "/goals/all-goals?view=roadmap",
    },
    {
      id: "ach-memory-keeper",
      title: "Memory Keeper",
      domain: "Goals",
      icon: BookOpen,
      condition: "Write reflection memories on two completed goals.",
      value: memoryCount,
      target: 2,
      tier: "Silver",
      source: "/goals/achievements",
    },
    {
      id: "ach-dream-architect",
      title: "Dream Architect",
      domain: "Goals",
      icon: Crown,
      condition: "Achieve three goals.",
      value: completedGoals.length,
      target: 3,
      tier: "Gold",
      source: "/goals/all-goals?stage=achieved",
    },
    {
      id: "ach-big-task",
      title: "Big Task Complete",
      domain: "Plan",
      icon: Flag,
      condition: "Complete a task marked as a major milestone.",
      value: majorDoneTasks.length,
      target: 1,
      tier: "Bronze",
      source: "/plan/tasks?view=completed",
    },
    {
      id: "ach-task-momentum",
      title: "Task Momentum",
      domain: "Plan",
      icon: ListChecks,
      condition: "Complete ten tasks across your workspace.",
      value: completedTasks.length,
      target: 10,
      tier: "Silver",
      source: "/plan/tasks?view=completed",
    },
    {
      id: "ach-project-finisher",
      title: "Project Finisher",
      domain: "Plan",
      icon: Trophy,
      condition: "Complete every task in a project board.",
      value: finishedProjects.length,
      target: 1,
      tier: "Silver",
      source: "/plan/projects",
    },
    {
      id: "ach-board-builder",
      title: "Board Builder",
      domain: "Plan",
      icon: FolderKanban,
      condition: "Connect a goal to a live Plan project.",
      value: linkedGoalProjects,
      target: 1,
      tier: "Bronze",
      source: "/plan/projects",
    },
    {
      id: "ach-strong-start",
      title: "A Strong Start",
      domain: "Lifestyle",
      icon: Dumbbell,
      condition: "Finish your first workout.",
      value: sessions.length,
      target: 1,
      tier: "Bronze",
      source: "/lifestyle/streaks",
    },
    {
      id: "ach-workout-consistency",
      title: "Workout Consistency",
      domain: "Lifestyle",
      icon: Flame,
      condition: "Log workouts on seven distinct training dates.",
      value: distinctWorkoutDates,
      target: 7,
      tier: "Silver",
      source: "/lifestyle/streaks",
    },
    {
      id: "ach-mindful-fuel",
      title: "Mindful Fuel",
      domain: "Lifestyle",
      icon: Utensils,
      condition: "Log five meals in Nutrition.",
      value: meals.length,
      target: 5,
      tier: "Bronze",
      source: "/lifestyle/nutrition",
    },
    {
      id: "ach-library-author",
      title: "Library Author",
      domain: "Library",
      icon: FileText,
      condition: "Create or save three files in Library.",
      value: files.length,
      target: 3,
      tier: "Bronze",
      source: "/workspace/app-drive",
    },
  ];

  return catalog.map((item) => ({
    ...item,
    earned: item.value >= item.target,
    pct: Math.min(100, Math.round((item.value / Math.max(1, item.target)) * 100)),
  }));
}
