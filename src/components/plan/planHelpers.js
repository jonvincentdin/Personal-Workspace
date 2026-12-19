import { TODAY, uid } from "../../data/fixtures";

export const DEFAULT_PROJECT_COLUMNS = [
  { id: "todo", title: "To Do", done: false },
  { id: "doing", title: "Doing", done: false },
  { id: "done", title: "Done", done: true },
];

export const PROJECT_COLORS = [
  "#007AFF",
  "#108A6E",
  "#C76B1E",
  "#7C3AED",
  "#E11D48",
  "#0EA5E9",
  "#636875",
];

export const PRIORITY_ORDER = {
  Urgent: 0,
  High: 1,
  Medium: 2,
  Low: 3,
  None: 4,
};

export const TIMELINE_HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6 AM -> 11 PM

export function normalizeProjectColumns(columns) {
  if (!Array.isArray(columns) || columns.length === 0) {
    return DEFAULT_PROJECT_COLUMNS.map((c) => ({ ...c }));
  }
  const cleaned = columns
    .filter((c) => c && typeof c === "object" && String(c.title || "").trim())
    .map((c, idx) => ({
      id: String(c.id || `col-${idx + 1}`),
      title: String(c.title).trim(),
      done: Boolean(c.done),
    }));
  return cleaned.length > 0
    ? cleaned
    : DEFAULT_PROJECT_COLUMNS.map((c) => ({ ...c }));
}

export function getDoneColumnId(project) {
  const cols = normalizeProjectColumns(project?.columns);
  const doneCol = cols.find((c) => c.done);
  return doneCol ? doneCol.id : cols[cols.length - 1].id;
}

export function getFirstOpenColumnId(project) {
  const cols = normalizeProjectColumns(project?.columns);
  const openCol = cols.find((c) => !c.done);
  return openCol ? openCol.id : cols[0].id;
}

export function resolveTaskColumnId(task, project) {
  const cols = normalizeProjectColumns(project?.columns);
  const colIds = new Set(cols.map((c) => c.id));
  const isDone = task?.status === "Completed";
  if (isDone) {
    if (task?.columnId && colIds.has(task.columnId)) {
      const current = cols.find((c) => c.id === task.columnId);
      if (current?.done) return current.id;
    }
    return getDoneColumnId(project);
  }
  if (task?.columnId && colIds.has(task.columnId)) {
    const current = cols.find((c) => c.id === task.columnId);
    if (!current?.done) return current.id;
  }
  return getFirstOpenColumnId(project);
}

export function isPersonalTask(task, projects = []) {
  if (!task) return false;
  if (task.projectId) return false;
  const projName = String(task.project || "").trim();
  if (!projName || projName.toLowerCase() === "personal") return true;
  if (Array.isArray(projects) && projects.length > 0) {
    const lower = projName.toLowerCase();
    if (projects.some((p) => String(p?.title || "").trim().toLowerCase() === lower)) {
      return false;
    }
  }
  return true;
}

export function getProjectTasks(tasks = [], project) {
  if (!project) return [];
  return tasks
    .filter(
      (t) =>
        !t.archived &&
        (t.projectId === project.id ||
          (!t.projectId &&
            project.title &&
            String(t.project || "").toLowerCase() ===
              project.title.toLowerCase())),
    )
    .sort(
      (a, b) =>
        Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0) ||
        String(a.id || "").localeCompare(String(b.id || "")),
    );
}

export function getProjectProgress(project, tasks = []) {
  const linked = getProjectTasks(tasks, project);
  const total = linked.length;
  const done = linked.filter((t) => t.status === "Completed").length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const nextTask = linked.find((t) => t.status !== "Completed") || null;
  return { total, done, pct, nextTask, linked };
}

export function moveTaskToColumn(
  tasks = [],
  taskId,
  project,
  targetColumnId,
  insertBeforeTaskId = null,
) {
  if (!project) return tasks;
  const cols = normalizeProjectColumns(project.columns);
  const targetCol =
    cols.find((c) => c.id === targetColumnId) || cols[0];
  const isDoneCol = Boolean(targetCol.done);

  const moving = tasks.find((t) => t.id === taskId);
  if (!moving) return tasks;

  const updatedMoving = {
    ...moving,
    projectId: project.id,
    project: project.title,
    columnId: targetCol.id,
    status: isDoneCol ? "Completed" : "To do",
    completedAt: isDoneCol ? moving.completedAt || new Date().toISOString() : null,
  };

  // Recompute sortOrder cleanly for cards inside target column
  const siblings = getProjectTasks(tasks, project).filter(
    (t) =>
      t.id !== taskId &&
      resolveTaskColumnId(t, project) === targetCol.id,
  );
  let insertIdx = siblings.length;
  if (insertBeforeTaskId) {
    const found = siblings.findIndex((t) => t.id === insertBeforeTaskId);
    if (found >= 0) insertIdx = found;
  }
  const orderedIds = [
    ...siblings.slice(0, insertIdx).map((t) => t.id),
    taskId,
    ...siblings.slice(insertIdx).map((t) => t.id),
  ];
  const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));

  return tasks.map((t) => {
    if (t.id === taskId) {
      return { ...updatedMoving, sortOrder: orderMap.get(taskId) ?? 0 };
    }
    if (orderMap.has(t.id)) {
      return { ...t, sortOrder: orderMap.get(t.id) };
    }
    return t;
  });
}

export function toggleTaskCompletion(task, projects = []) {
  const nextDone = task.status !== "Completed";
  const proj = projects.find(
    (p) =>
      p.id === task.projectId ||
      (!task.projectId &&
        p.title &&
        String(task.project || "").toLowerCase() === p.title.toLowerCase()),
  );
  let nextColumnId = task.columnId || "";
  if (proj) {
    nextColumnId = nextDone
      ? getDoneColumnId(proj)
      : getFirstOpenColumnId(proj);
  }
  return {
    ...task,
    status: nextDone ? "Completed" : "To do",
    completedAt: nextDone ? new Date().toISOString() : null,
    columnId: nextColumnId,
  };
}

export function createTaskRecord(partial = {}, projects = []) {
  const proj = partial.projectId
    ? projects.find((p) => p.id === partial.projectId)
    : partial.project && partial.project !== "Personal"
      ? projects.find(
          (p) =>
            p.title.toLowerCase() === String(partial.project).toLowerCase(),
        )
      : null;

  const colId = proj
    ? partial.columnId || getFirstOpenColumnId(proj)
    : partial.columnId || "";
  const isDoneCol = proj
    ? Boolean(
        normalizeProjectColumns(proj.columns).find((c) => c.id === colId)
          ?.done,
      )
    : partial.status === "Completed";

  return {
    id: partial.id || uid(),
    title: String(partial.title || "").trim(),
    notes: partial.notes || "",
    date: partial.date || "",
    time: partial.time || "",
    deadline: partial.deadline || "",
    duration: Number(partial.duration || 30),
    priority: partial.priority || "None",
    project: proj ? proj.title : partial.project || "Personal",
    projectId: proj ? proj.id : partial.projectId || null,
    columnId: colId,
    sortOrder: Number(partial.sortOrder ?? 0),
    goalId: partial.goalId || null,
    status: isDoneCol ? "Completed" : partial.status || "To do",
    repeat: partial.repeat || "Never",
    days: Array.isArray(partial.days)
      ? partial.days
      : ["Mon", "Tue", "Wed", "Thu", "Fri"],
    interval: Number(partial.interval || 2),
    monthRule: partial.monthRule || "Last valid day",
    repeatEnd: partial.repeatEnd || "",
    missed: partial.missed || "Keep overdue",
    reminder: partial.reminder || "None",
    tags: partial.tags || "",
    major: Boolean(partial.major),
    vibration: Boolean(partial.vibration),
    linkedNote: partial.linkedNote || "",
    checklist: Array.isArray(partial.checklist) ? partial.checklist : [],
    attachments: Array.isArray(partial.attachments) ? partial.attachments : [],
    occurrences:
      partial.occurrences && typeof partial.occurrences === "object"
        ? partial.occurrences
        : {},
    completedAt: isDoneCol
      ? partial.completedAt || new Date().toISOString()
      : null,
    archived: Boolean(partial.archived),
  };
}

export function filterTasksBySmartView(tasks = [], view = "all", today = TODAY) {
  const isOpen = (t) =>
    !t.archived && !["Completed", "Skipped"].includes(t.status);

  switch (view) {
    case "inbox":
      return tasks.filter((t) => isOpen(t) && !t.date);
    case "upcoming":
      return tasks
        .filter((t) => isOpen(t) && Boolean(t.date) && t.date >= today)
        .sort(
          (a, b) =>
            (a.date || "").localeCompare(b.date || "") ||
            (a.time || "99:99").localeCompare(b.time || "99:99"),
        );
    case "overdue":
      return tasks
        .filter((t) => isOpen(t) && Boolean(t.date) && t.date < today)
        .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    case "completed":
      return tasks
        .filter(
          (t) =>
            t.archived || ["Completed", "Skipped"].includes(t.status),
        )
        .sort((a, b) =>
          String(b.completedAt || b.date || "").localeCompare(
            String(a.completedAt || a.date || ""),
          ),
        );
    case "all":
    default:
      return tasks.filter((t) => isOpen(t));
  }
}

export function addDaysIso(isoDate, deltaDays) {
  const d = new Date(`${isoDate || TODAY}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatShortDate(isoDate, today = TODAY) {
  if (!isoDate) return "";
  if (isoDate === today) return "Today";
  if (isoDate === addDaysIso(today, 1)) return "Tomorrow";
  if (isoDate === addDaysIso(today, -1)) return "Yesterday";
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatLongDate(isoDate) {
  const d = new Date(`${isoDate || TODAY}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate || TODAY;
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function formatHourLabel(hour24) {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

export function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const m = String(timeStr).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  return h * 60 + min;
}

export function formatMinutesToTime(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function getWeekDates(anchorIso = TODAY) {
  const d = new Date(`${anchorIso}T12:00:00`);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMon = (day + 6) % 7;
  d.setDate(d.getDate() - diffToMon);
  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(d);
    cur.setDate(d.getDate() + i);
    return {
      iso: `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`,
      weekday: cur.toLocaleDateString("en-US", { weekday: "short" }),
      dayNum: cur.getDate(),
      monthShort: cur.toLocaleDateString("en-US", { month: "short" }),
    };
  });
}

export function getMonthGrid(year, monthIndex) {
  const first = new Date(year, monthIndex, 1, 12, 0, 0);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const start = new Date(year, monthIndex, 1 - offset, 12, 0, 0);
  return Array.from({ length: 42 }, (_, i) => {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    return {
      iso: `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`,
      dayNum: cur.getDate(),
      inMonth: cur.getMonth() === monthIndex,
    };
  });
}

export function groupUpcomingTasks(tasks = [], today = TODAY) {
  const tomorrow = addDaysIso(today, 1);
  const weekEnd = addDaysIso(today, 7);
  const groups = [
    { key: "today", label: "Today", items: [] },
    { key: "tomorrow", label: "Tomorrow", items: [] },
    { key: "week", label: "Next 7 Days", items: [] },
    { key: "later", label: "Later", items: [] },
  ];
  for (const t of tasks) {
    if (t.date === today) groups[0].items.push(t);
    else if (t.date === tomorrow) groups[1].items.push(t);
    else if (t.date <= weekEnd) groups[2].items.push(t);
    else groups[3].items.push(t);
  }
  return groups.filter((g) => g.items.length > 0);
}


export function formatTaskForClipboard(task) {
  if (!task) return "";
  const lines = [];
  const title = String(task.title || "").trim();
  const notes = String(task.notes || "").trim();
  if (title) lines.push(title);
  if (notes) lines.push(notes);

  const subs = Array.isArray(task.checklist)
    ? task.checklist
        .map((c) => ({
          label: String(c?.title || c?.text || "").trim(),
          done: Boolean(c?.done),
        }))
        .filter((c) => c.label)
    : [];

  if (subs.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push("Subtasks:");
    for (const s of subs) {
      lines.push(`- [${s.done ? "x" : " "}] ${s.label}`);
    }
  }
  return lines.join("\n");
}
