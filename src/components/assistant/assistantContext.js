import { TODAY } from "../../data/fixtures";

/**
 * Pure page-context resolver and proposal helpers for the unified AI Inspector.
 * Zero mascot assets or legacy persona branding.
 */

export function resolvePageContext(pathname = "", data = {}, attachedDocs = []) {
  const path = String(pathname || "");
  const tasks = data?.tasks || [];
  const meals = data?.meals || [];
  const files = (data?.files || []).filter((f) => !f.deleted);

  const openTasks = tasks.filter(
    (t) => !t.archived && !["Completed", "Skipped"].includes(t.status),
  );
  const todayTasksCount = openTasks.filter((t) => t.date === TODAY).length;
  const todayCalories = meals
    .filter((m) => m.date === TODAY)
    .reduce((sum, m) => sum + Number(m.calories || 0), 0);

  // Active editor document context
  const editorMatch = path.match(/^\/workspace\/editor\/([^/?#]+)/);
  if (editorMatch) {
    const activeDoc = files.find((f) => f.id === editorMatch[1]) || null;
    if (activeDoc) {
      const fmt = String(activeDoc.type || "note").toUpperCase();
      return {
        label: activeDoc.name,
        pillLabel: `${activeDoc.name} · ${fmt}`,
        space: "Library",
        activeDoc,
        companionKey: "max",
        summary: `Viewing ${activeDoc.name} (${fmt}). Ask me to summarize, extract action items, or draft new sections.`,
        quickPrompts: [
          `Summarize "${activeDoc.name}" into key takeaways`,
          `Extract action items from "${activeDoc.name}" as tasks`,
          `Suggest improvements and next steps for "${activeDoc.name}"`,
        ],
      };
    }
  }

  if (path.startsWith("/plan/today") || path.startsWith("/plan/calendar")) {
    return {
      label: "Plan · Today",
      pillLabel: "Plan · Today",
      space: "Plan",
      activeDoc: null,
      companionKey: "max",
      summary:
        todayTasksCount > 0
          ? `${todayTasksCount} ${todayTasksCount === 1 ? "task" : "tasks"} scheduled today. Ask me to time-block, add, or reschedule tasks.`
          : "Your schedule is clear today. Ask me to plan focus blocks, tasks, or project milestones.",
      quickPrompts: [
        "Add a 45-minute focused study session today at 7pm",
        "Create 3 tasks to organize my week",
        "Show an overview of my open tasks",
      ],
    };
  }

  if (path.startsWith("/plan/tasks")) {
    return {
      label: "Plan · Tasks",
      pillLabel: "Plan · Tasks",
      space: "Plan",
      activeDoc: null,
      companionKey: "max",
      summary:
        openTasks.length > 0
          ? `${openTasks.length} open ${openTasks.length === 1 ? "task" : "tasks"} (${todayTasksCount} due today). Paste a list or screenshot to create tasks in one go.`
          : "All caught up on tasks. Ask me to add a task, batch a checklist, or build a project.",
      quickPrompts: [
        "Split my study plan into separate tasks for today and tomorrow",
        "Add a high-priority task for today",
        "Show an overview of my open tasks",
      ],
    };
  }

  if (path.startsWith("/plan/projects")) {
    return {
      label: "Plan · Projects",
      pillLabel: "Plan · Projects",
      space: "Plan",
      activeDoc: null,
      companionKey: "max",
      summary:
        "Turn an idea into a Kanban project board with real tasks synced to Today and Tasks.",
      quickPrompts: [
        "Create a Kanban project for a capstone milestone",
        "Draft a project brief document in Projects",
        "Break a goal into scheduled tasks",
      ],
    };
  }

  if (path.startsWith("/goals/")) {
    const isAwards = path.includes("achievements");
    const activeGoals = (data?.goals || []).filter(
      (g) => !g.archived && g.status !== "Completed",
    );
    const viewName = isAwards ? "Goals · Achievements" : "Goals · All Goals";
    return {
      label: viewName,
      pillLabel: viewName,
      space: "Goals",
      activeDoc: null,
      companionKey: "max",
      summary: isAwards
        ? "Track cross-app achievements and capture reflection memories for completed goals."
        : activeGoals.length > 0
          ? `${activeGoals.length} active ${activeGoals.length === 1 ? "goal" : "goals"} in progress. Ask me to add milestones, break down a goal, or create tasks.`
          : "Capture long-term goals with concrete milestones and live links to Plan projects.",
      quickPrompts: [
        "Add a goal with 4 concrete milestones",
        "Draft a planning note for my next big goal",
        "Create tasks for my top priority goal",
      ],
    };
  }

  if (path.startsWith("/workspace/")) {
    const viewName = path.includes("app-drive")
      ? "Library"
      : "Library · Documents";
    return {
      label: viewName,
      pillLabel: viewName,
      space: "Library",
      activeDoc: null,
      companionKey: "max",
      summary:
        attachedDocs.length > 0
          ? `${attachedDocs.length} ${attachedDocs.length === 1 ? "document" : "documents"} attached to context. Ask questions, compare notes, or extract tasks.`
          : `Browse ${files.length} library ${files.length === 1 ? "document" : "documents"}, draft new notes, or attach files for grounded answers.`,
      quickPrompts: [
        "Show a table of all documents in my library",
        "Draft a clean markdown study guide",
        "Attach a document and summarize its key points",
      ],
    };
  }

  if (path.startsWith("/lifestyle/nutrition")) {
    return {
      label: "Lifestyle · Nutrition",
      pillLabel: "Lifestyle · Nutrition",
      space: "Lifestyle",
      activeDoc: null,
      companionKey: "badi",
      summary:
        todayCalories > 0
          ? `${todayCalories.toLocaleString()} kcal logged today. Describe a meal or attach a food photo to log macros.`
          : "Log meals by typing what you ate or attaching a meal photo for calorie and protein estimates.",
      quickPrompts: [
        "Log lunch: grilled chicken rice bowl, 620 kcal, 45g protein",
        "Log a quick high-protein snack",
        "Log today's weight and height check-in",
      ],
    };
  }

  if (path.startsWith("/lifestyle/measurements")) {
    return {
      label: "Lifestyle · Measurements",
      pillLabel: "Lifestyle · Measurements",
      space: "Lifestyle",
      activeDoc: null,
      companionKey: "badi",
      summary:
        "Record weight and height check-ins or review your recent training and nutrition progress.",
      quickPrompts: [
        "Log a body check-in: 70 kg, 172 cm",
        "Build a 20-minute home conditioning preset",
        "Log today's dinner calories",
      ],
    };
  }

  if (path.startsWith("/lifestyle/")) {
    return {
      label: "Lifestyle · Workouts",
      pillLabel: "Lifestyle · Workouts",
      space: "Lifestyle",
      activeDoc: null,
      companionKey: "badi",
      summary:
        "Start a saved workout session, generate a new exercise preset, or log nutrition and body check-ins.",
      quickPrompts: [
        "Create a 20-minute no-equipment workout preset",
        "Start my saved workout session",
        "Log post-workout meal with calories and protein",
      ],
    };
  }

  if (path.startsWith("/inbox/")) {
    return {
      label: "Inbox",
      pillLabel: "Inbox",
      space: "Inbox",
      activeDoc: null,
      companionKey: "max",
      summary:
        "Turn emails or screenshots into scheduled tasks, follow-up notes, or project steps.",
      quickPrompts: [
        "Create follow-up tasks for today",
        "Draft a concise response note",
        "Schedule a reminder task for tomorrow",
      ],
    };
  }

  return {
    label: "Folio",
    pillLabel: "Folio",
    space: "Folio",
    activeDoc: null,
    companionKey: "max",
    summary:
      todayTasksCount > 0
        ? `${todayTasksCount} ${todayTasksCount === 1 ? "task" : "tasks"} scheduled today. Ask me to plan tasks, draft documents, log meals, or search your library.`
        : "Ask me to create tasks, build projects, draft documents, log meals, or answer questions from your files.",
    quickPrompts: [
      "Add a task for today",
      "Show a table of all my documents",
      "Draft a structured note in Personal",
    ],
  };
}

export function getProposalHeading(proposal) {
  switch (proposal.type) {
    case "task":
      return proposal.taskId ? "Reschedule workspace task" : "Add a task";
    case "tasks_batch":
      return `Add ${(proposal.items || []).length} tasks`;
    case "task_complete":
      return "Complete workspace task";
    case "task_update":
      return "Edit workspace task";
    case "task_delete":
      return "Delete workspace task";
    case "goal":
      return "Add a bucket-list goal";
    case "project":
      return "Create a Kanban project";
    case "project_update":
      return `Update "${proposal.projectTitle || "Project"}" board`;
    case "document":
      return `Create ${(proposal.docType || "note").toUpperCase()} document`;
    case "meal":
      return "Log a meal in Nutrition";
    case "measurement":
      return "Log a body check-in";
    case "workout_preset":
      return "Create a workout preset";
    case "workout":
      return "Start a workout session";
    default:
      return "Proposed workspace action";
  }
}

export function getProposalIconName(type) {
  switch (type) {
    case "task":
    case "tasks_batch":
    case "task_complete":
    case "task_update":
    case "task_delete":
      return "Tasks";
    case "goal":
      return "Bucket List";
    case "project":
    case "project_update":
      return "Projects";
    case "document":
      return "All Documents";
    case "meal":
      return "Nutrition";
    case "measurement":
      return "Measurements";
    case "workout":
    case "workout_preset":
      return "Workouts";
    default:
      return "Assistant";
  }
}

export function getResultDestination(type, entityId) {
  switch (type) {
    case "task":
    case "tasks_batch":
    case "task_complete":
    case "task_update":
    case "task_delete":
      return {
        title:
          type === "tasks_batch"
            ? "Tasks saved to workspace"
            : type === "task_complete"
              ? "Task marked completed"
              : type === "task_update"
                ? "Task updated"
                : type === "task_delete"
                  ? "Task deleted"
                  : "Task saved to workspace",
        path: "/plan/tasks",
      };
    case "project":
      return {
        title: "Project created",
        path: entityId ? `/plan/projects?project=${entityId}` : "/plan/projects",
      };
    case "project_update":
      return {
        title: "Project board updated",
        path: entityId ? `/plan/projects?project=${entityId}` : "/plan/projects",
      };
    case "document":
      return {
        title: "Document created in Library",
        path: entityId
          ? `/workspace/editor/${entityId}`
          : "/workspace/all-documents",
      };
    case "meal":
      return { title: "Meal logged in Nutrition", path: "/lifestyle/nutrition" };
    case "measurement":
      return {
        title: "Measurement logged",
        path: "/lifestyle/measurements",
      };
    case "workout_preset":
      return {
        title: "Workout preset saved",
        path: "/lifestyle/workout-presets",
      };
    case "goal":
      return {
        title: "Goal and linked task saved",
        path: "/goals/all-goals",
      };
    default:
      return { title: "Workspace updated", path: "/plan/today" };
  }
}

export function getAreaMetaForType(type, entityId) {
  switch (type) {
    case "task":
    case "tasks_batch":
    case "task_complete":
    case "task_update":
    case "task_delete":
      return { path: "/plan/tasks", area: "Plan → Tasks" };
    case "project":
    case "project_update":
      return { path: "/plan/projects", area: "Plan → Projects" };
    case "goal":
      return { path: "/goals/all-goals", area: "Goals → All Goals" };
    case "document":
      return {
        path: entityId
          ? `/workspace/editor/${entityId}`
          : "/workspace/all-documents",
        area: entityId ? "Library → Editor" : "Library → All Documents",
      };
    case "meal":
      return { path: "/lifestyle/nutrition", area: "Lifestyle → Nutrition" };
    case "measurement":
      return {
        path: "/lifestyle/measurements",
        area: "Lifestyle → Measurements",
      };
    case "workout_preset":
      return {
        path: "/lifestyle/workout-presets",
        area: "Lifestyle → Workout Presets",
      };
    case "workout":
      return { path: "/lifestyle/workouts", area: "Lifestyle → Workouts" };
    default:
      return { path: "/plan/today", area: "Plan → Today" };
  }
}

export function inferTargetFromPrompt(promptText) {
  const v = String(promptText || "");
  if (/\b(task|tasks|subtask|subtasks|assignment|homework|deadline|schedule|calendar|todo|to-do)\b/i.test(v))
    return getAreaMetaForType("task");
  if (/\b(project|kanban|board)\b/i.test(v))
    return getAreaMetaForType("project");
  if (/\b(goal|goals|bucket\s*list)\b/i.test(v))
    return getAreaMetaForType("goal");
  if (/\b(workout\s+preset|create.*workout|build.*workout)\b/i.test(v))
    return getAreaMetaForType("workout_preset");
  if (/\b(workout|exercise|gym|squat|push-?ups?)\b/i.test(v))
    return getAreaMetaForType("workout");
  if (/\b(meal|lunch|dinner|breakfast|snack|kcal|calories?|protein|nutrition)\b/i.test(v))
    return getAreaMetaForType("meal");
  if (/\b(body\s+measurement|weight|height|bmi|check-in)\b/i.test(v))
    return getAreaMetaForType("measurement");
  if (/\b(draft|document|note|markdown|guide|csv|json|docx)\b/i.test(v))
    return getAreaMetaForType("document");
  return null;
}

export function extractBatchTasksLocal(rawText, todayIso) {
  const cleaned = String(rawText || "").trim();
  if (!cleaned) return [];
  const tomorrowDate = new Date(`${todayIso}T12:00:00`);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowIso = `${tomorrowDate.getFullYear()}-${String(tomorrowDate.getMonth() + 1).padStart(2, "0")}-${String(tomorrowDate.getDate()).padStart(2, "0")}`;

  const withoutGreeting = cleaned
    .replace(/^(?:hey|hi|hello)?\s*(?:max|badi|ai|assistant)\s*[,:!-]\s*/i, "")
    .replace(/^(?:please\s+|can you\s+|could you\s+)+/i, "")
    .trim();

  const hasExplicitBatchCue =
    /\b(?:for these|for this|for the following|multiple tasks|several tasks|tasks\s*[:\-–—]|tasks\s+for|to-?do list|checklist)\b/i.test(
      withoutGreeting,
    );

  const body = withoutGreeting
    .replace(
      /^(?:make|create|add|schedule|turn|set up|put)\s+(?:a\s+|some\s+|multiple\s+)?tasks?\s*(?:for\s+(?:these|this|the following|me))?\s*[:\-–—]?\s*/i,
      "",
    )
    .replace(/^(?:here are|these are)\s+(?:my\s+)?tasks?\s*[:\-–—]?\s*/i, "")
    .trim();
  if (!body) return [];

  let segments = [];
  const lines = body
    .split(/\r?\n+/)
    .map((l) => l.replace(/^\s*(?:[-*•◦]|\d+[.)]|\[[ xX]?\])\s*/, "").trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    segments = lines;
  } else {
    const numbered = body
      .split(/(?:^|\s+)\d+[.)]\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (numbered.length >= 2) {
      segments = numbered;
    } else if (/[;,]/.test(body)) {
      const splitList = body
        .split(/\s*[;,]\s*(?:and\s+)?|\s+and\s+(?=(?:also\s+)?[a-z])/i)
        .map((s) => s.replace(/^(?:and\s+|also\s+)?(?:[-*•]\s*)?/i, "").trim())
        .filter((s) => s.length >= 2);
      if (splitList.length >= 2) segments = splitList;
    } else if (hasExplicitBatchCue && /\s+(?:and|&)\s+/i.test(body)) {
      const splitAnd = body
        .split(/\s+(?:and|&)\s+/i)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);
      if (splitAnd.length >= 2) segments = splitAnd;
    }
  }
  if (segments.length < 2) return [];

  return segments.slice(0, 25).map((seg) => {
    let date = todayIso;
    if (/\btomorrow\b/i.test(seg)) date = tomorrowIso;
    else {
      const isoMatch = seg.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (isoMatch) date = isoMatch[1];
    }

    let time = "19:00";
    const timeMatch = seg.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (timeMatch) {
      let hr = Number(timeMatch[1]);
      const min = timeMatch[2] || "00";
      const ampm = timeMatch[3].toLowerCase();
      if (ampm === "pm" && hr < 12) hr += 12;
      if (ampm === "am" && hr === 12) hr = 0;
      time = `${String(hr).padStart(2, "0")}:${min}`;
    }

    const durMatch = seg.match(/\b(\d+)\s*(?:min|minute|minutes)\b/i);
    const priority = /\burgent|asap\b/i.test(seg)
      ? "Urgent"
      : /\bhigh\s*priority|important\b/i.test(seg)
        ? "High"
        : /\blow\s*priority\b/i.test(seg)
          ? "Low"
          : "Medium";

    const title = seg
      .replace(/\b(?:today|tomorrow)\b/gi, "")
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, "")
      .replace(/\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi, "")
      .replace(/\bfor\s+\d+\s*(?:min|minute|minutes)\b/gi, "")
      .replace(/\b(?:urgent|high priority|low priority)\b/gi, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[\s,.\-–—:]+|[\s,.\-–—:]+$/g, "")
      .trim();

    return {
      title: title || seg.trim(),
      date,
      time,
      duration: durMatch ? Number(durMatch[1]) : 45,
      priority,
      project: "Personal",
    };
  });
}
