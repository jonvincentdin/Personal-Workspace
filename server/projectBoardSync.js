import crypto from "node:crypto";

export const DEFAULT_BOARD_COLUMNS = [
  { id: "todo", title: "To Do", done: false },
  { id: "doing", title: "Doing", done: false },
  { id: "done", title: "Done", done: true },
];

export function slugifyColumnId(title, existingIds = new Set()) {
  const base =
    String(title || "column")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "column";
  if (!existingIds.has(base)) return base;
  let n = 2;
  while (existingIds.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function normalizeBoardColumns(columns) {
  if (!Array.isArray(columns) || columns.length === 0) {
    return DEFAULT_BOARD_COLUMNS.map((c) => ({ ...c }));
  }
  const seen = new Set();
  const out = [];
  for (let i = 0; i < columns.length; i += 1) {
    const raw = columns[i];
    if (!raw) continue;
    const title = String(typeof raw === "string" ? raw : raw.title || "").trim();
    if (!title) continue;
    const rawId =
      typeof raw === "object" && raw.id ? String(raw.id).trim() : "";
    const id = rawId && !seen.has(rawId) ? rawId : slugifyColumnId(title, seen);
    seen.add(id);
    out.push({
      id,
      title,
      done: Boolean(typeof raw === "object" ? raw.done : title.toLowerCase() === "done"),
    });
  }
  return out.length ? out : DEFAULT_BOARD_COLUMNS.map((c) => ({ ...c }));
}

export function stripTaskMetaAnnotations(rawTitle) {
  return String(rawTitle || "")
    .replace(/\s*\((?:update\s+existing|existing|new|updated)\)\s*$/i, "")
    .trim();
}

export function stripColumnMetaAnnotations(rawTitle) {
  return String(rawTitle || "")
    .replace(/\s*\((?:existing\s+column|new\s+column|existing|new)\)\s*$/i, "")
    .trim();
}

export function findTargetProject(
  projects = [],
  { projectId = "", projectTitle = "", text = "", activeProjectId = "" } = {},
) {
  const list = (Array.isArray(projects) ? projects : []).filter(
    (p) => p && !p.archived && !p.archived_at,
  );
  if (!list.length) return null;

  const cleanId = String(projectId || "").trim();
  if (cleanId) {
    const byId = list.find((p) => p.id === cleanId);
    if (byId) return byId;
  }

  const cleanTitle = String(projectTitle || "").trim().toLowerCase();
  if (cleanTitle) {
    const byTitle = list.find(
      (p) => String(p.title || "").trim().toLowerCase() === cleanTitle,
    );
    if (byTitle) return byTitle;
  }

  const lowerText = String(text || "").toLowerCase();
  if (lowerText) {
    const sorted = [...list].sort(
      (a, b) => String(b.title || "").length - String(a.title || "").length,
    );
    for (const p of sorted) {
      const name = String(p.title || "").trim().toLowerCase();
      if (name.length >= 2 && lowerText.includes(name)) {
        return p;
      }
    }
  }

  const cleanActive = String(activeProjectId || "").trim();
  if (cleanActive) {
    const byActive = list.find((p) => p.id === cleanActive);
    if (byActive) return byActive;
  }

  return null;
}

function findColumnIndex(columns, ref) {
  const clean = stripColumnMetaAnnotations(ref).toLowerCase();
  if (!clean) return -1;
  return columns.findIndex(
    (c) =>
      String(c.id || "").toLowerCase() === clean ||
      String(c.title || "").trim().toLowerCase() === clean,
  );
}

/**
 * Safe Merge for Kanban columns:
 * - Preserves all untouched existing columns & their original IDs.
 * - Matches existing columns by id or case-insensitive title.
 * - Supports explicit `insertBefore` / `insertAfter`, explicit `remove: true`,
 *   AND positional placement inferred from an ordered incoming column array.
 */
export function reconcileProjectColumns(existingColumns = [], incomingColumns = []) {
  const next = normalizeBoardColumns(existingColumns);
  const existingIds = new Set(next.map((c) => c.id));
  const addedColumns = [];
  const removedColumnIds = [];

  if (!Array.isArray(incomingColumns) || incomingColumns.length === 0) {
    return { columns: next, addedColumns, removedColumnIds };
  }

  const parsedIncoming = incomingColumns
    .filter((c) => c && (typeof c === "string" || typeof c === "object"))
    .map((c) => {
      if (typeof c === "string") {
        return {
          id: "",
          title: stripColumnMetaAnnotations(c),
          done: false,
          insertBefore: "",
          insertAfter: "",
          remove: false,
          hasDoneFlag: false,
        };
      }
      return {
        id: String(c.id || "").trim(),
        title: stripColumnMetaAnnotations(c.title || c.name || ""),
        done: Boolean(c.done),
        hasDoneFlag: typeof c.done === "boolean",
        insertBefore: stripColumnMetaAnnotations(c.insertBefore || ""),
        insertAfter: stripColumnMetaAnnotations(c.insertAfter || ""),
        remove: Boolean(c.remove),
      };
    })
    .filter((c) => c.title || c.id);

  // 1. Handle explicit removals first (never remove the last remaining column)
  for (const item of parsedIncoming) {
    if (!item.remove) continue;
    const idx =
      (item.id ? findColumnIndex(next, item.id) : -1) >= 0
        ? findColumnIndex(next, item.id)
        : findColumnIndex(next, item.title);
    if (idx >= 0 && next.length > 1) {
      removedColumnIds.push(next[idx].id);
      next.splice(idx, 1);
    }
  }

  // 2. Process updates & additions in order
  for (let i = 0; i < parsedIncoming.length; i += 1) {
    const item = parsedIncoming[i];
    if (item.remove) continue;

    const existingIdx =
      item.id && findColumnIndex(next, item.id) >= 0
        ? findColumnIndex(next, item.id)
        : findColumnIndex(next, item.title);

    if (existingIdx >= 0) {
      if (item.title) next[existingIdx].title = item.title;
      if (item.hasDoneFlag) next[existingIdx].done = item.done;
      continue;
    }

    // Create new column with stable unique ID
    const newId =
      item.id && !existingIds.has(item.id)
        ? item.id
        : slugifyColumnId(item.title, existingIds);
    existingIds.add(newId);
    const created = {
      id: newId,
      title: item.title,
      done: item.hasDoneFlag ? item.done : item.title.toLowerCase() === "done",
    };

    let insertIdx = -1;
    if (item.insertBefore) {
      insertIdx = findColumnIndex(next, item.insertBefore);
    } else if (item.insertAfter) {
      const afterIdx = findColumnIndex(next, item.insertAfter);
      if (afterIdx >= 0) insertIdx = afterIdx + 1;
    }

    // Infer placement from the next existing column in the ordered incoming array
    if (insertIdx === -1) {
      for (let j = i + 1; j < parsedIncoming.length; j += 1) {
        const later = parsedIncoming[j];
        if (later.remove) continue;
        const laterIdx =
          later.id && findColumnIndex(next, later.id) >= 0
            ? findColumnIndex(next, later.id)
            : findColumnIndex(next, later.title);
        if (laterIdx >= 0) {
          insertIdx = laterIdx;
          break;
        }
      }
    }

    // Fallback: insert right before the first done column, or append
    if (insertIdx === -1) {
      const doneIdx = next.findIndex((c) => c.done);
      insertIdx = doneIdx >= 0 ? doneIdx : next.length;
    }

    next.splice(insertIdx, 0, created);
    addedColumns.push(created);
  }

  return { columns: next, addedColumns, removedColumnIds };
}

export function normalizeChecklistItems(checklist) {
  if (!Array.isArray(checklist)) return [];
  return checklist
    .map((s) => {
      if (typeof s === "string") {
        const clean = s.trim();
        if (!clean) return null;
        return {
          id: crypto.randomUUID(),
          text: clean,
          title: clean,
          done: false,
        };
      }
      if (!s || typeof s !== "object") return null;
      const clean = String(s.title || s.text || "").trim();
      if (!clean) return null;
      return {
        id: String(s.id || crypto.randomUUID()),
        text: clean,
        title: clean,
        done: Boolean(s.done),
      };
    })
    .filter(Boolean);
}

const VALID_PRIORITIES = new Set(["None", "Low", "Medium", "High", "Urgent"]);

function normalizePriority(value, fallback = "None") {
  if (value === undefined || value === null || value === "") return fallback;
  const clean = String(value).trim();
  const matched = [...VALID_PRIORITIES].find(
    (p) => p.toLowerCase() === clean.toLowerCase(),
  );
  return matched || fallback;
}

/**
 * Reconciles incoming tasks for a project board against existing tasks:
 * - Matches existing tasks by taskId first, then case-insensitive title (smart dedup).
 * - Preserves explicitly blank date/time/priority/linkedNote values.
 * - Auto-creates any missing named column before the Done column.
 */
export function reconcileProjectTasks(
  existingProjectTasks = [],
  incomingTasks = [],
  resolvedColumns = DEFAULT_BOARD_COLUMNS,
) {
  const columns = resolvedColumns.map((c) => ({ ...c }));
  const existingColIds = new Set(columns.map((c) => c.id));
  const extraAddedColumns = [];

  const existingList = Array.isArray(existingProjectTasks)
    ? existingProjectTasks
    : [];
  const matchedExistingIds = new Set();

  // Track sortOrder per column starting after existing tasks in that column
  const maxOrderByCol = new Map();
  for (const t of existingList) {
    const cid = t.column_id || t.columnId || columns[0]?.id || "todo";
    const prev = maxOrderByCol.get(cid) ?? -1;
    const ord = Number(t.sort_order ?? t.sortOrder ?? 0);
    maxOrderByCol.set(cid, Math.max(prev, ord));
  }

  const reconciledTasks = [];
  let updatedTasksCount = 0;
  let createdTasksCount = 0;
  let deletedTasksCount = 0;

  for (const raw of Array.isArray(incomingTasks) ? incomingTasks : []) {
    if (!raw || typeof raw !== "object") continue;

    const cleanTitle = stripTaskMetaAnnotations(raw.title || raw.name || "");
    const action = String(raw.action || "upsert").toLowerCase();

    // Match existing task by ID first, then by case-insensitive title
    let existing = null;
    const rawTaskId = String(raw.taskId || raw.id || "").trim();
    if (rawTaskId) {
      existing =
        existingList.find(
          (t) => t.id === rawTaskId && !matchedExistingIds.has(t.id),
        ) || null;
    }
    if (!existing && cleanTitle) {
      const targetLower = cleanTitle.toLowerCase();
      existing =
        existingList.find(
          (t) =>
            !matchedExistingIds.has(t.id) &&
            stripTaskMetaAnnotations(t.title).toLowerCase() === targetLower,
        ) || null;
    }
    if (existing) {
      matchedExistingIds.add(existing.id);
    }

    if (action === "delete") {
      if (existing) {
        deletedTasksCount += 1;
        reconciledTasks.push({
          mode: "delete",
          taskId: existing.id,
          title: existing.title,
          columnId: existing.column_id || existing.columnId || columns[0]?.id || "todo",
          columnTitle:
            columns.find(
              (c) => c.id === (existing.column_id || existing.columnId),
            )?.title ||
            columns[0]?.title ||
            "To Do",
        });
      }
      continue;
    }

    if (!cleanTitle && !existing) continue;

    // Resolve target column
    const colRef = stripColumnMetaAnnotations(
      raw.columnId || raw.column || raw.columnTitle || "",
    );
    let colIdx = colRef ? findColumnIndex(columns, colRef) : -1;
    if (colIdx === -1 && colRef) {
      // Auto-create column before first done column
      const newId = slugifyColumnId(colRef, existingColIds);
      existingColIds.add(newId);
      const createdCol = {
        id: newId,
        title: colRef,
        done: colRef.toLowerCase() === "done",
      };
      const doneIdx = columns.findIndex((c) => c.done);
      const insertAt = doneIdx >= 0 ? doneIdx : columns.length;
      columns.splice(insertAt, 0, createdCol);
      extraAddedColumns.push(createdCol);
      colIdx = insertAt;
    }
    if (colIdx === -1 && existing) {
      colIdx = findColumnIndex(
        columns,
        existing.column_id || existing.columnId || "",
      );
    }
    if (colIdx === -1) colIdx = 0;

    const targetCol = columns[colIdx] || columns[0];
    const hasExplicitChecklist = Array.isArray(raw.checklist) || Array.isArray(raw.subtasks);
    const checklist = hasExplicitChecklist
      ? normalizeChecklistItems(raw.checklist ?? raw.subtasks)
      : existing
        ? normalizeChecklistItems(existing.checklist)
        : [];

    const hasExplicitNotes =
      raw.notes !== undefined || raw.description !== undefined;
    const notes = hasExplicitNotes
      ? String(raw.notes ?? raw.description ?? "").trim()
      : existing
        ? String(existing.notes || "")
        : "";

    const date =
      raw.date !== undefined
        ? String(raw.date || "").trim()
        : existing
          ? String(existing.scheduled_date ?? existing.date ?? "")
          : "";

    const time =
      raw.time !== undefined
        ? String(raw.time || "").trim()
        : existing
          ? String(existing.scheduled_time ?? existing.time ?? "")
          : "";

    const priority =
      raw.priority !== undefined
        ? normalizePriority(raw.priority, "None")
        : existing
          ? normalizePriority(existing.priority, "None")
          : "None";

    const linkedNote =
      raw.linkedNote !== undefined
        ? String(raw.linkedNote || "").trim()
        : existing
          ? String(existing.linked_note_id ?? existing.linked_note ?? existing.linkedNote ?? "")
          : "";

    const status = targetCol.done
      ? "Completed"
      : existing?.status === "Completed"
        ? "To do"
        : String(raw.status || existing?.status || "To do");

    let sortOrder;
    if (existing && (existing.column_id || existing.columnId) === targetCol.id) {
      sortOrder = Number(existing.sort_order ?? existing.sortOrder ?? 0);
    } else {
      const nextOrd = (maxOrderByCol.get(targetCol.id) ?? -1) + 1;
      maxOrderByCol.set(targetCol.id, nextOrd);
      sortOrder = nextOrd;
    }

    if (existing) {
      updatedTasksCount += 1;
      reconciledTasks.push({
        mode: "update",
        taskId: existing.id,
        title: cleanTitle || existing.title,
        notes,
        checklist,
        columnId: targetCol.id,
        columnTitle: targetCol.title,
        sortOrder,
        date,
        time,
        priority,
        linkedNote,
        status,
      });
    } else {
      createdTasksCount += 1;
      reconciledTasks.push({
        mode: "create",
        taskId: "",
        title: cleanTitle,
        notes,
        checklist,
        columnId: targetCol.id,
        columnTitle: targetCol.title,
        sortOrder,
        date,
        time,
        priority,
        linkedNote,
        status,
      });
    }
  }

  return {
    columns,
    extraAddedColumns,
    tasks: reconciledTasks,
    summary: {
      updatedTasksCount,
      createdTasksCount,
      deletedTasksCount,
    },
  };
}

/**
 * Deterministic parser for structured Kanban board prompts with:
 *   COLUMN: <Column Name>
 *   1. Task: <Title>
 *   Description: <Notes>
 *   Subtasks:
 *   - <Subtask 1>
 * Serves as an offline / LLM-fallback safety net.
 */
export function parseStructuredProjectBoardPrompt(
  rawText = "",
  projects = [],
  allTasks = [],
  activeProjectId = "",
) {
  const text = String(rawText || "");
  if (!/(?:^|\n)\s*COLUMN\s*:/im.test(text)) return null;

  const targetProject = findTargetProject(projects, { text, activeProjectId });

  // Detect blank-field directive (e.g. "Leave Date, Time, Priority, and Linked Library Document blank/unset")
  const forceBlankMeta =
    /\b(?:leave|keep)\b[^\n]*\b(?:date|time|priority)\b[^\n]*\b(?:blank|unset|empty)\b/i.test(
      text,
    );

  // Detect positional insert hint like: create two new game columns ("Ball Territory" and "Floor Breaker") before "Doing"
  const insertBeforeMap = new Map();
  const declaredNewColumns = [];
  const beforeRegex =
    /\(([^)]+)\)\s+before\s+["“]([^"”]+)["”]/gi;
  let beforeMatch;
  while ((beforeMatch = beforeRegex.exec(text)) !== null) {
    const beforeCol = stripColumnMetaAnnotations(beforeMatch[2]);
    const quotedNames = [...beforeMatch[1].matchAll(/["“]([^"”]+)["”]/g)].map(
      (m) => stripColumnMetaAnnotations(m[1]),
    );
    for (const colName of quotedNames) {
      if (colName && beforeCol) {
        insertBeforeMap.set(colName.toLowerCase(), beforeCol);
        declaredNewColumns.push({ title: colName, insertBefore: beforeCol });
      }
    }
  }

  const lines = text.split(/\r?\n/);
  const parsedColumns = [...declaredNewColumns];
  const parsedTasks = [];
  let currentColumn = "";
  let currentTask = null;
  let inSubtasks = false;

  const flushTask = () => {
    if (currentTask && currentTask.title) {
      parsedTasks.push(currentTask);
    }
    currentTask = null;
    inSubtasks = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^-{3,}$/.test(line)) continue;

    const colMatch = /^COLUMN\s*:\s*(.+)$/i.exec(line);
    if (colMatch) {
      flushTask();
      const colName = stripColumnMetaAnnotations(colMatch[1]);
      currentColumn = colName;
      if (colName && !parsedColumns.some((c) => c.title.toLowerCase() === colName.toLowerCase())) {
        parsedColumns.push({
          title: colName,
          insertBefore: insertBeforeMap.get(colName.toLowerCase()) || "",
        });
      }
      continue;
    }

    if (!currentColumn) continue;

    const taskMatch = /^(?:\d+[.)]\s*)?Task\s*:\s*(.+)$/i.exec(line);
    if (taskMatch) {
      flushTask();
      currentTask = {
        action: "upsert",
        column: currentColumn,
        title: stripTaskMetaAnnotations(taskMatch[1]),
        notes: "",
        checklist: [],
        ...(forceBlankMeta
          ? { date: "", time: "", priority: "None", linkedNote: "" }
          : {}),
      };
      continue;
    }

    if (!currentTask) continue;

    const descMatch = /^Description\s*:\s*(.*)$/i.exec(line);
    if (descMatch) {
      inSubtasks = false;
      currentTask.notes = descMatch[1].trim();
      continue;
    }

    if (/^Subtasks\s*:\s*$/i.test(line)) {
      inSubtasks = true;
      continue;
    }

    const bulletMatch = /^[-*•]\s+(.+)$/.exec(line);
    if (bulletMatch && (inSubtasks || currentTask.checklist.length > 0)) {
      inSubtasks = true;
      currentTask.checklist.push({ title: bulletMatch[1].trim(), done: false });
      continue;
    }

    if (!inSubtasks && currentTask.notes) {
      currentTask.notes = `${currentTask.notes} ${line}`.trim();
    }
  }
  flushTask();

  if (!parsedTasks.length && !parsedColumns.length) return null;

  if (targetProject) {
    const existingProjectTasks = (allTasks || []).filter(
      (t) =>
        !t.archived &&
        !t.deleted_at &&
        (t.project_id === targetProject.id ||
          t.projectId === targetProject.id ||
          String(t.project_name || t.project || "").toLowerCase() ===
            String(targetProject.title || "").toLowerCase()),
    );
    const colResult = reconcileProjectColumns(
      targetProject.columns,
      parsedColumns,
    );
    const taskResult = reconcileProjectTasks(
      existingProjectTasks,
      parsedTasks,
      colResult.columns,
    );
    const addedColumns = [
      ...colResult.addedColumns,
      ...taskResult.extraAddedColumns,
    ];
    return {
      type: "project_update",
      projectId: targetProject.id,
      projectTitle: targetProject.title,
      columns: taskResult.columns,
      addedColumns,
      removedColumnIds: colResult.removedColumnIds,
      tasks: taskResult.tasks,
      summary: {
        addedColumnsCount: addedColumns.length,
        updatedTasksCount: taskResult.summary.updatedTasksCount,
        createdTasksCount: taskResult.summary.createdTasksCount,
        deletedTasksCount: taskResult.summary.deletedTasksCount,
      },
    };
  }

  // Fallback if no matching existing project: create a new rich project
  const titleMatch =
    /project\s+["“]([^"”]+)["”]/i.exec(text) ||
    /["“]([^"”]+)["”]\s+(?:kanban\s+)?project/i.exec(text);
  const newTitle = titleMatch ? titleMatch[1].trim() : "New Project Board";
  const colResult = reconcileProjectColumns(DEFAULT_BOARD_COLUMNS, parsedColumns);
  const taskResult = reconcileProjectTasks([], parsedTasks, colResult.columns);
  return {
    type: "project",
    title: newTitle,
    description: "",
    color: "#007AFF",
    columns: taskResult.columns,
    tasks: taskResult.tasks,
    steps: taskResult.tasks.map((t) => t.title),
  };
}
