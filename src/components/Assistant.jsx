import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  X,
  Send,
  ArrowRight,
  Check,
  RotateCcw,
  ImagePlus,
  Trash2,
  Sparkles,
  Plus,
  ArrowUpRight,
  FileText,
  BookOpen,
} from "lucide-react";
import { useStore } from "./Store";
import { TODAY, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";
import { Button, IconButton, Badge, Field, Select, Mascot, Icon } from "./ui";
import {
  buildDailySnapshotMoment,
  buildPendingReminders,
} from "../lib/companionMoments";

const HELPER_DESTINATIONS = [
  { group: "Plan", items: [
    { label: "Calendar", desc: "Your schedule & agenda", path: "/plan/calendar", icon: "Calendar" },
    { label: "Tasks", desc: "Today & to-do lists", path: "/plan/tasks", icon: "Tasks" },
    { label: "Projects", desc: "Step-by-step chains", path: "/plan/projects", icon: "Projects" },
    { label: "Routines", desc: "Repeatable checklists", path: "/plan/routines", icon: "Routines" },
  ]},
  { group: "Goals & Notes", items: [
    { label: "Bucket List", desc: "Dreams & milestones", path: "/goals/bucket-list", icon: "Bucket List" },
    { label: "Achievements", desc: "Trophies & progress", path: "/goals/achievements", icon: "Achievements" },
    { label: "All Documents", desc: "Write & organize docs", path: "/workspace/all-documents", icon: "All Documents" },
    { label: "App Drive", desc: "Private stored files", path: "/workspace/app-drive", icon: "App Drive" },
  ]},
  { group: "Lifestyle & More", items: [
    { label: "Workouts", desc: "Sessions & presets", path: "/lifestyle/workouts", icon: "Workouts" },
    { label: "Nutrition", desc: "Meals & daily calories", path: "/lifestyle/nutrition", icon: "Nutrition" },
    { label: "Streaks", desc: "Training rhythm", path: "/lifestyle/streaks", icon: "Streaks" },
    { label: "Inbox", desc: "Read-only mail", path: "/inbox/all-inboxes", icon: "Inbox" },
  ]},
];

function getProposalCostume(dog, proposal) {
  if (!proposal) return null;
  switch (proposal.type) {
    case "task":
    case "tasks_batch":
    case "task_complete":
    case "task_update":
    case "task_delete":
      return `${dog}/costumes/${dog}_costume_tasks_01.png`;
    case "goal":
      return `${dog}/costumes/${dog}_costume_bucket-list_01.png`;
    case "project":
    case "routine":
      return `${dog}/costumes/${dog}_costume_calendar_01.png`;
    case "document":
      return proposal.docType === "note" || proposal.docType === "md"
        ? `${dog}/costumes/${dog}_costume_notes_01.png`
        : `${dog}/costumes/${dog}_costume_files_01.png`;
    case "meal":
      return `${dog}/costumes/${dog}_costume_nutrition_01.png`;
    case "measurement":
      return `${dog}/poses/${dog}_pose_active_01.png`;
    case "workout":
    case "workout_preset":
      return /gym|dumbbell|barbell/i.test(
        `${proposal.equipment || ""} ${proposal.title || ""}`,
      )
        ? `${dog}/costumes/${dog}_costume_gym-workout_01.png`
        : `${dog}/costumes/${dog}_costume_home-workout_01.png`;
    default:
      return `${dog}/poses/${dog}_pose_attentive_01.png`;
  }
}

function getRouteCostume(dog, pathname) {
  if (pathname.startsWith("/plan/calendar"))
    return `${dog}/costumes/${dog}_costume_calendar_01.png`;
  if (pathname.startsWith("/plan/"))
    return `${dog}/costumes/${dog}_costume_tasks_01.png`;
  if (pathname.startsWith("/goals/achievements"))
    return `${dog}/costumes/${dog}_costume_achievements_01.png`;
  if (pathname.startsWith("/goals/"))
    return `${dog}/costumes/${dog}_costume_bucket-list_01.png`;
  if (
    pathname.startsWith("/workspace/all-documents") ||
    pathname.startsWith("/workspace/notes-library")
  )
    return `${dog}/costumes/${dog}_costume_notes_01.png`;
  if (pathname.startsWith("/workspace/"))
    return `${dog}/costumes/${dog}_costume_files_01.png`;
  if (pathname.startsWith("/lifestyle/nutrition"))
    return `${dog}/costumes/${dog}_costume_nutrition_01.png`;
  if (pathname.startsWith("/lifestyle/"))
    return `${dog}/costumes/${dog}_costume_home-workout_01.png`;
  if (pathname.startsWith("/inbox/"))
    return `${dog}/costumes/${dog}_costume_emails_01.png`;
  if (pathname.startsWith("/settings"))
    return `${dog}/costumes/${dog}_costume_settings_01.png`;
  return null;
}

function getProposalHeading(proposal) {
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
      return "Create a multi-step project";
    case "routine":
      return "Create a reusable routine";
    case "document":
      return `Create ${(proposal.docType || "note").toUpperCase()} document`;
    case "meal":
      return "Log a meal in Nutrition";
    case "measurement":
      return "Log a body check-in";
    case "workout_preset":
      return "Create a workout preset";
    case "workout":
      return "Ready for a little movement?";
    default:
      return "Proposed workspace action";
  }
}

function getResultDestination(type, entityId) {
  switch (type) {
    case "task":
    case "tasks_batch":
    case "task_complete":
    case "task_update":
    case "task_delete":
      return {
        title:
          type === "tasks_batch"
            ? "Tasks saved to Neon workspace"
            : type === "task_complete"
              ? "Task marked completed"
              : type === "task_update"
                ? "Task updated in Neon workspace"
                : type === "task_delete"
                  ? "Task deleted from Neon workspace"
                  : "Task saved to Neon workspace",
        path: "/plan/tasks",
      };
    case "project":
      return { title: "Project created in Neon", path: "/plan/projects" };
    case "routine":
      return { title: "Routine template saved", path: "/plan/routines" };
    case "document":
      return {
        title: "Document created in Workspace",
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
        title: "Goal and linked task saved to Neon",
        path: "/goals/bucket-list",
      };
    default:
      return { title: "Workspace updated", path: "/plan/calendar" };
  }
}

function extractBatchTasksLocal(rawText, todayIso) {
  const cleaned = String(rawText || "").trim();
  if (!cleaned) return [];
  const tomorrowDate = new Date(`${todayIso}T12:00:00`);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowIso = `${tomorrowDate.getFullYear()}-${String(tomorrowDate.getMonth() + 1).padStart(2, "0")}-${String(tomorrowDate.getDate()).padStart(2, "0")}`;

  const withoutGreeting = cleaned
    .replace(/^(?:hey|hi|hello)?\s*(?:max|badi)\s*[,:!-]\s*/i, "")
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

function getAreaMetaForType(type, entityId) {
  switch (type) {
    case "task":
    case "tasks_batch":
    case "task_complete":
      return { path: "/plan/tasks", area: "Plan → Tasks" };
    case "project":
      return { path: "/plan/projects", area: "Plan → Projects" };
    case "routine":
      return { path: "/plan/routines", area: "Plan → Routines" };
    case "goal":
      return { path: "/goals/bucket-list", area: "Goals → Bucket List" };
    case "document":
      return {
        path: entityId
          ? `/workspace/editor/${entityId}`
          : "/workspace/all-documents",
        area: entityId ? "Workspace → Editor" : "Workspace → All Documents",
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
      return { path: "/plan/calendar", area: "Plan → Calendar" };
  }
}

function inferTargetFromPrompt(promptText) {
  const v = String(promptText || "");
  if (/meal|lunch|dinner|breakfast|snack|kcal|calor|protein|food/i.test(v))
    return getAreaMetaForType("meal");
  if (/weight|height|check-in|measurement|kg|cm/i.test(v))
    return getAreaMetaForType("measurement");
  if (/preset|create.*workout|build.*workout/i.test(v))
    return getAreaMetaForType("workout_preset");
  if (/workout|exercise|gym|squat/i.test(v))
    return getAreaMetaForType("workout");
  if (/note|draft|document|markdown|guide|write|csv|json|docx/i.test(v))
    return getAreaMetaForType("document");
  if (/project/i.test(v)) return getAreaMetaForType("project");
  if (/routine/i.test(v)) return getAreaMetaForType("routine");
  if (/goal|bucket|trip|japan|dream/i.test(v))
    return getAreaMetaForType("goal");
  if (/task|assignment|homework|deadline|schedule|study|remind|calendar/i.test(v))
    return getAreaMetaForType("task");
  return null;
}

export default function Assistant() {
  const {
    assistant,
    setAssistant,
    assistantDocs,
    setAssistantDocs,
    removeAssistantDoc,
    setCompanionActivity,
    followCompanion,
    data,
    setData,
    drafts,
    commit,
    undo,
    setCompanionMoment,
    activeWorkout,
    setActiveWorkout,
    notify,
    serverConnected,
    providers,
  } = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [text, setText] = useState("");
  const [attachedImages, setAttachedImages] = useState([]);
  const [docPickerOpen, setDocPickerOpen] = useState(false);
  const [docPickerMode, setDocPickerMode] = useState("drive");
  const [tempDocs, setTempDocs] = useState([]);
  const tempDocInputRef = useRef(null);
  const [docQuery, setDocQuery] = useState("");
  const [pickerFolder, setPickerFolder] = useState("");
  const aiEngine =
    providers?.aiMode === "kosmos" && providers?.kosmosConfigured
      ? "kosmos"
      : providers?.cloudAiConfigured
        ? "cloud"
        : providers?.kosmosConfigured
          ? "kosmos"
          : providers?.aiConfigured
            ? "cloud"
            : null;
  const aiAvailable = serverConnected && !data.settings.offline && aiEngine;
  const [messages, setMessages] = useState([]);
  const [proposal, setProposal] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [result, setResult] = useState(null);
  const [hubTab, setHubTab] = useState("chat");
  const prevDocCountRef = useRef(0);
  const scroll = useRef(null);
  const fileInputRef = useRef(null);
  const timeout = useRef(null);
  const spectateClearTimer = useRef(null);
  useEffect(() => {
    if (assistantDocs.length > prevDocCountRef.current) {
      const id = setTimeout(() => setHubTab("chat"), 0);
      prevDocCountRef.current = assistantDocs.length;
      return () => clearTimeout(id);
    }
    prevDocCountRef.current = assistantDocs.length;
  }, [assistantDocs.length]);
  useEffect(
    () => () => {
      clearTimeout(timeout.current);
      clearTimeout(spectateClearTimer.current);
    },
    [],
  );
  useEffect(() => {
    scroll.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, proposal, thinking, result]);
  if (!assistant) return null;
  const dog = assistant;
  const name = dog === "badi" ? "Badi" : "Max";

  const libraryFiles = (data.files || []).filter((f) => !f.deleted);
  const attachedDocs = assistantDocs
    .map((docId) => libraryFiles.find((f) => f.id === docId))
    .filter(Boolean);
  const pickerFiles = libraryFiles.filter((f) => {
    const q = docQuery.trim().toLowerCase();
    if (!q) return true;
    return `${f.name} ${f.folder || ""} ${f.type || ""}`.toLowerCase().includes(q);
  });

  function toggleAttachedDoc(docId) {
    setAssistantDocs((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  }

  const proposalCostume = getProposalCostume(dog, proposal);
  const routeCostume = getRouteCostume(dog, location.pathname);

  let headerMascotPath = `animations/helper-loops/${dog}_helper_idle_loop_01.webp`;
  if (data.settings.offline) {
    headerMascotPath = `${dog}/poses/${dog}_pose_offline_01.png`;
  } else if (hasError) {
    headerMascotPath = `${dog}/poses/${dog}_pose_error_01.png`;
  } else if (thinking) {
    headerMascotPath = `${dog}/poses/${dog}_pose_thinking_01.png`;
  } else if (confirming) {
    headerMascotPath = `${dog}/poses/${dog}_pose_working_01.png`;
  } else if (proposalCostume) {
    headerMascotPath = proposalCostume;
  } else if (result) {
    headerMascotPath = `${dog}/poses/${dog}_pose_success_01.png`;
  } else if (data.profile.quiet) {
    headerMascotPath =
      routeCostume || `${dog}/poses/${dog}_pose_greeting_01.png`;
  } else if (routeCostume && messages.length > 0) {
    headerMascotPath = routeCostume;
  }

  function handleImageFiles(fileList) {
    const incoming = [...(fileList || [])].filter(Boolean);
    if (!incoming.length) return;
    for (const file of incoming) {
      if (!file.type.startsWith("image/")) {
        notify(`${file.name || "File"}: please select an image file (PNG, JPG, WebP, or GIF).`);
        continue;
      }
      if (file.size > 8 * 1024 * 1024) {
        notify(`${file.name || "Image"}: must be under 8 MB.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
        if (!match) return;
        setAttachedImages((prev) => {
          if (prev.length >= 6) {
            notify("You can attach up to 6 images per message.");
            return prev;
          }
          return [
            ...prev,
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: file.name || "attached-image.png",
              mimeType: match[1],
              base64: match[2],
              dataUrl,
            },
          ];
        });
      };
      reader.readAsDataURL(file);
    }
  }

  function spectateProposal(nextProposal) {
    clearTimeout(spectateClearTimer.current);
    const meta = getAreaMetaForType(nextProposal.type);
    const costume =
      getProposalCostume(dog, nextProposal) ||
      `${dog}/poses/${dog}_pose_attentive_01.png`;
    if (followCompanion && meta.path && location.pathname !== meta.path) {
      navigate(meta.path);
    }
    setCompanionActivity({
      dog,
      phase: "review",
      actionLabel: `${name} prepared "${nextProposal.title || nextProposal.name || nextProposal.food || getProposalHeading(nextProposal)}" in ${meta.area}. Review & confirm to write.`,
      targetPath: meta.path,
      targetArea: meta.area,
      mascotPath: costume,
      steps: [
        { label: "Analyzed request", status: "done" },
        { label: `Opened ${meta.area}`, status: "done" },
        { label: "Awaiting confirmation", status: "active" },
      ],
    });
  }

  async function request(value, imageOverride = null) {
    const imgs = imageOverride
      ? Array.isArray(imageOverride)
        ? imageOverride
        : [imageOverride]
      : attachedImages;
    const img = imgs[0] || null;
    const activeDocs = [...attachedDocs, ...tempDocs];
    const promptText = String(value || "").trim();
    if ((!promptText && imgs.length === 0 && activeDocs.length === 0) || thinking) return;
    const tempContextBlock = tempDocs.length
      ? `\n\n[Temporary imported files — do NOT save to App Drive unless explicitly asked]\n` +
        tempDocs
          .map(
            (td) =>
              `--- File: ${td.name} ---\n${String(td.content || "").slice(0, 12000)}`,
          )
          .join("\n\n")
      : "";
    const effectivePrompt =
      (promptText ||
        (imgs.length > 0
          ? imgs.length === 1
            ? "Analyze this image."
            : `Analyze these ${imgs.length} images.`
          : `Summarize and explain the key points in ${activeDocs.map((d) => `"${d.name}"`).join(", ")}.`)) +
      tempContextBlock;
    clearTimeout(spectateClearTimer.current);
    setDocPickerOpen(false);
    setTempDocs([]);
    setMessages((m) => [
      ...m,
      {
        role: "user",
        text: effectivePrompt,
        image: img?.dataUrl || null,
        imageName: img?.name || null,
        images: imgs.map((i) => ({ dataUrl: i.dataUrl, name: i.name })),
        attachedDocs: activeDocs.map((d) => ({
          id: d.id,
          name: d.name,
          type: String(d.type || "note").toUpperCase(),
          path: `/workspace/editor/${d.id}`,
        })),
      },
    ]);
    setText("");
    setAttachedImages([]);
    setProposal(null);
    setResult(null);
    setHasError(false);
    setThinking(true);

    const guessed = inferTargetFromPrompt(effectivePrompt);
    if (followCompanion && guessed?.path && location.pathname !== guessed.path) {
      navigate(guessed.path);
    }
    setCompanionActivity({
      dog,
      phase: "analyzing",
      actionLabel: imgs.length > 0
        ? `${name} is analyzing ${imgs.length === 1 ? "your attached image" : `${imgs.length} attached images`}…`
        : activeDocs.length > 0
          ? `${name} is reading ${activeDocs.length} attached ${activeDocs.length === 1 ? "document" : "documents"}…`
          : guessed
            ? `${name} is checking ${guessed.area} and preparing a plan…`
            : `${name} is thinking through your request…`,
      targetPath: guessed?.path || location.pathname,
      targetArea: activeDocs.length > 0 ? "All Documents (RAG)" : guessed?.area || "Personal Workspace",
      mascotPath: `${dog}/poses/${dog}_pose_thinking_01.png`,
      steps: [
        {
          label: imgs.length > 0
            ? imgs.length === 1
              ? "Reading image"
              : `Reading ${imgs.length} images`
            : activeDocs.length > 0
              ? `Reading ${activeDocs.length} doc${activeDocs.length === 1 ? "" : "s"}`
              : "Analyzing prompt",
          status: "active",
        },
        { label: guessed ? `Inspecting ${guessed.area}` : "Searching documents", status: "pending" },
        { label: "Preparing answer", status: "pending" },
      ],
    });

    const documentIds = activeDocs.map((d) => d.id);
    const documentDrafts = {};
    for (const d of activeDocs) {
      if (typeof drafts?.[d.id] === "string") {
        documentDrafts[d.id] = drafts[d.id];
      }
    }

    if (serverConnected && !data.settings.offline) {
      try {
        const res = await api.proposeAssistantAction({
          text: effectivePrompt,
          companion: dog,
          ...(aiEngine ? { engine: aiEngine } : {}),
          ...(img ? { image: img } : {}),
          ...(imgs.length ? { images: imgs } : {}),
          ...(documentIds.length ? { documentIds } : {}),
          ...(Object.keys(documentDrafts).length ? { documentDrafts } : {}),
        });
        setThinking(false);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: res.data.reply,
            table: res.data.table || null,
            sources: res.data.sources || [],
          },
        ]);
        if (res.data.proposal) {
          const nextProp =
            imgs.length > 0 &&
            (res.data.proposal.type === "task" ||
              res.data.proposal.type === "tasks_batch" ||
              res.data.proposal.type === "task_update")
              ? {
                  ...res.data.proposal,
                  _sourceImages: imgs,
                  _sourceDocs: activeDocs.map((d) => ({
                    id: d.id,
                    name: d.name,
                    type: d.type || "note",
                  })),
                  attachSourceRefs: true,
                }
              : res.data.proposal;
          setProposal(nextProp);
          spectateProposal(nextProp);
        } else {
          setCompanionActivity(null);
        }
        return;
      } catch (err) {
        setThinking(false);
        setHasError(true);
        setCompanionActivity(null);
        setMessages((m) => [
          ...m,
          { role: "assistant", text: err.message },
        ]);
        return;
      }
    }

    timeout.current = setTimeout(() => {
      setThinking(false);
      const v = effectivePrompt;
      const applyProposal = (nextProp) => {
        setProposal(nextProp);
        spectateProposal(nextProp);
      };
      if (activeDocs.length > 0 && !/\b(add|create|make|schedule|delete|remove|log|start)\b/i.test(v)) {
        const excerpts = activeDocs.map((doc) => {
          const raw = typeof drafts?.[doc.id] === "string" ? drafts[doc.id] : String(doc.content || "");
          const clean = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          const snippet = clean ? (clean.length > 240 ? `${clean.slice(0, 237)}…` : clean) : "(Empty document)";
          return `• ${doc.name}: ${snippet}`;
        });
        setCompanionActivity(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: `Here’s what I read from ${activeDocs.map((d) => `“${d.name}”`).join(", ")}:\n\n${excerpts.join("\n\n")}`,
            sources: activeDocs.map((d) => ({
              id: d.id,
              name: d.name,
              type: String(d.type || "note").toUpperCase(),
              folder: d.folder || "Personal",
              pinned: true,
              path: `/workspace/editor/${d.id}`,
            })),
          },
        ]);
        return;
      }
      const isReadQuery =
        /\b(what(?:'s| is| are)|show|list|table|inside|all (?:my|the)|overview|inventory|summary|check|see|view|tell me)\b/i.test(
          v,
        ) &&
        !/\b(add|create|make|schedule|delete|remove|log|start|move|reschedule|complete|finish)\b/i.test(
          v,
        );
      if (
        (isReadQuery || /\btable\b/i.test(v)) &&
        /\b(library|document|documents|doc|docs|file|files|note|notes|drive)\b/i.test(
          v,
        )
      ) {
        const docs = (data.files || []).filter((f) => !f.deleted);
        setCompanionActivity(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: docs.length
              ? `You currently have ${docs.length} ${docs.length === 1 ? "document" : "documents"} in your library. Tap any row to open it.`
              : "Your document library is currently empty. Ask me to draft a note anytime!",
            table: {
              title: `Document Library (${docs.length})`,
              columns: ["Document", "Format", "Folder", "Modified"],
              rows: docs.map((f) => ({
                cells: [
                  f.name,
                  String(f.type || "note").toUpperCase(),
                  f.folder || "Personal",
                  f.modified || TODAY,
                ],
                path: `/workspace/editor/${f.id}`,
              })),
            },
          },
        ]);
        return;
      }
      if (/meal|lunch|dinner|breakfast|snack|kcal|calor|protein/i.test(v)) {
        const calMatch = v.match(/(\d+)\s*kcal/i);
        const proMatch = v.match(/(\d+)\s*g\s*protein/i);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Got it! Review the nutrition entry below before I log it to your diary.",
          },
        ]);
        applyProposal({
          type: "meal",
          food: v.replace(/^(log|add)\s+/i, "").slice(0, 60) || "Logged Meal",
          mealType: /breakfast/i.test(v)
            ? "Breakfast"
            : /dinner/i.test(v)
              ? "Dinner"
              : /snack/i.test(v)
                ? "Snack"
                : "Lunch",
          portion: "1 serving",
          calories: calMatch ? Number(calMatch[1]) : 500,
          protein: proMatch ? Number(proMatch[1]) : 30,
          date: TODAY,
          notes: "",
        });
      } else if (/weight|height|check-in|measurement|kg|cm/i.test(v)) {
        const wMatch = v.match(/(\d+(?:\.\d+)?)\s*kg/i);
        const hMatch = v.match(/(\d+(?:\.\d+)?)\s*cm/i);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Here’s your body measurement check-in ready to log.",
          },
        ]);
        applyProposal({
          type: "measurement",
          weight: wMatch ? Number(wMatch[1]) : 70,
          height: hMatch ? Number(hMatch[1]) : 170,
          date: TODAY,
          notes: "",
        });
      } else if (/preset|create.*workout|build.*workout/i.test(v)) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Let’s build a fresh workout preset you can start anytime!",
          },
        ]);
        applyProposal({
          type: "workout_preset",
          title: "20-Min Home Conditioning",
          equipment: "No equipment",
          duration: 20,
          exercises: [
            { name: "Bodyweight Squats", sets: 3, reps: "15", rest: 45 },
            { name: "Push-ups", sets: 3, reps: "12", rest: 45 },
            { name: "Plank Hold", sets: 3, reps: "45s", rest: 30 },
          ],
        });
      } else if (/workout|exercise|badi/i.test(v)) {
        const firstPreset = data.presets.find((p) => !p.archived);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: firstPreset
              ? "Let’s make a little time for movement. Here’s your saved workout. Review it before we start."
              : "You don’t have a saved workout preset yet. Confirm below to open Workout Presets and create one.",
          },
        ]);
        applyProposal({
          type: "workout",
          title: firstPreset?.title || "Home Workout",
          presetId: firstPreset?.id || "",
        });
      } else if (/note|draft|document|markdown|guide|write/i.test(v)) {
        const isMd = /markdown|\.md/i.test(v);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "I drafted a workspace document for you. Review the title, folder, and content before saving.",
          },
        ]);
        applyProposal({
          type: "document",
          name: "Study Guide Draft",
          docType: isMd ? "md" : "note",
          folder: /project/i.test(v) ? "Projects" : "Personal",
          content: isMd
            ? "# Study Guide Draft\n\n- Key concepts\n- Review questions\n- Next steps\n"
            : "<h1>Study Guide Draft</h1><p>Key concepts, review questions, and next steps.</p>",
        });
      } else if (/project/i.test(v)) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Here’s a multi-step project plan ready to add to Plan → Projects.",
          },
        ]);
        applyProposal({
          type: "project",
          title: "Semester Capstone Project",
          description: "Structured milestones from planning to launch.",
          color: "#4169E1",
          steps: [
            "Define scope and architecture",
            "Build core prototype",
            "Test and refine edge cases",
            "Prepare final presentation",
          ],
        });
      } else if (/routine/i.test(v)) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Here’s a reusable routine template you can run whenever you’re ready.",
          },
        ]);
        applyProposal({
          type: "routine",
          title: "Morning Focus Routine",
          repeat: "Daily",
          steps: [
            { title: "Hydrate and stretch", minutes: 10 },
            { title: "Review today’s priorities", minutes: 10 },
            { title: "First deep work block", minutes: 45 },
          ],
        });
      } else if (/japan|trip|goal|bucket/i.test(v)) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "A lovely thing to look forward to. Here’s a plan you can make your own. No date is added unless you choose one.",
          },
        ]);
        applyProposal({
          type: "goal",
          title: "Plan a Japan trip",
          category: "Travel",
          date: "",
          milestones: [
            "Plan the route",
            "Set a travel budget",
            "Book flights and stays",
            "Learn everyday Japanese",
          ],
        });
      } else if (
        /task|csit|review|weekday|study|recurr|add|schedule|make.*for these|create.*for these/i.test(
          v,
        ) ||
        extractBatchTasksLocal(v, TODAY).length >= 2
      ) {
        const batchItems = extractBatchTasksLocal(v, TODAY);
        if (batchItems.length >= 2) {
          setMessages((m) => [
            ...m,
            {
              role: "assistant",
              text: `I split that into ${batchItems.length} separate tasks! Review, edit, or add more below before I save them all at once.`,
            },
          ]);
          applyProposal({
            type: "tasks_batch",
            title: `Add ${batchItems.length} tasks`,
            items: batchItems,
          });
        } else {
          setMessages((m) => [
            ...m,
            {
              role: "assistant",
              text: "Here’s the task I can add to your workspace. Have a look at the details first.",
            },
          ]);
          applyProposal({
            type: "task",
            title: /csit/i.test(v)
              ? "Review CSIT340 notes"
              : v
                  .replace(
                    /^(max,?\s*)?(please\s*)?(add|create|make|schedule)\s+(?:a\s+)?(?:task\s+(?:for|to)\s+)?/i,
                    "",
                  )
                  .trim() || "Review CSIT340 notes",
            date: TODAY,
            time: "19:00",
            duration: 45,
            priority: "Medium",
            project: "Personal",
            repeat: /weekday/i.test(v) ? "Weekdays" : "Never",
            reminder: "10 minutes before",
            notes: "",
          });
        }
      } else {
        setCompanionActivity(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "I can create tasks, batch schedules, projects, routines, notes/documents, bucket-list goals, workout presets, meals, and body check-ins. Ask me anything or attach a screenshot!",
          },
        ]);
      }
    }, 350);
  }

  async function confirm() {
    let p = proposal;
    if (!p) return;

    const initialMeta = getAreaMetaForType(p.type);
    const workingLabel = p.title || p.name || p.food || getProposalHeading(p);
    clearTimeout(spectateClearTimer.current);

    if (followCompanion && initialMeta.path && location.pathname !== initialMeta.path) {
      navigate(initialMeta.path);
    }
    setCompanionActivity({
      dog,
      phase: "working",
      actionLabel: `${name} is working on "${workingLabel}" in ${initialMeta.area}…`,
      targetPath: initialMeta.path,
      targetArea: initialMeta.area,
      mascotPath: `${dog}/poses/${dog}_pose_working_01.png`,
      steps: [
        { label: "Analyzed request", status: "done" },
        { label: `Opened ${initialMeta.area}`, status: "done" },
        { label: "Writing to Neon Postgres", status: "active" },
      ],
    });

    const finishSpectating = (dest, celebrate) => {
      if (followCompanion && dest.path) {
        navigate(dest.path);
        setTimeout(() => {
          document
            .getElementById("pw-main")
            ?.scrollTo({ top: 0, behavior: "smooth" });
        }, 80);
      }
      const finalMeta = getAreaMetaForType(
        p.type,
        dest.path?.includes("/editor/") ? dest.path.split("/editor/")[1] : null,
      );
      setCompanionActivity({
        dog,
        phase: "done",
        actionLabel: `${name} finished: ${dest.title} in ${finalMeta.area}!`,
        targetPath: dest.path,
        targetArea: finalMeta.area,
        mascotPath: celebrate
          ? "duo/duo_celebration_01.png"
          : `${dog}/poses/${dog}_pose_success_01.png`,
        steps: [
          { label: "Analyzed request", status: "done" },
          { label: `Navigated to ${finalMeta.area}`, status: "done" },
          { label: "Saved to workspace", status: "done" },
        ],
      });
      spectateClearTimer.current = setTimeout(() => {
        setCompanionActivity(null);
      }, 5500);
    };

    if (p.type === "workout") {
      if (activeWorkout) {
        notify("A workout is already active. Finish or resume it first.");
        setCompanionActivity(null);
        return;
      }
      const preset = data.presets.find((item) => item.id === p.presetId);
      if (!preset) {
        notify("Create a workout preset first.");
        navigate("/lifestyle/workout-presets");
        setProposal(null);
        setCompanionActivity(null);
        return;
      }
      setActiveWorkout({
        preset: structuredClone(preset),
        startedAt: Date.now(),
        pausedMs: 0,
        sets: {},
      });
      notify("Badi started a workout session");
      const workoutDest = {
        title: "Your workout is ready",
        path: "/lifestyle/workouts",
        workout: true,
        proposalId: p.id,
        celebrate: true,
      };
      setResult(workoutDest);
      setProposal(null);
      finishSpectating(workoutDest, true);
      return;
    }

    // Deduplicate tasks before confirming (both server & local fallback)
    const existingTaskTitles = new Set(
      (data.tasks || [])
        .filter((t) => !t.archived && !t.deleted)
        .map((t) => String(t.title || "").trim().toLowerCase()),
    );
    let skippedDuplicates = 0;
    if (p.type === "task") {
      const norm = String(p.title || "").trim().toLowerCase();
      if (norm && existingTaskTitles.has(norm)) {
        notify(`Skipped duplicate task “${p.title}” — already exists in Tasks.`);
        setProposal(null);
        setMessages((m) => [
          ...m,
          { role: "assistant", text: `“${p.title}” is already in your Tasks, so I skipped creating a duplicate.` },
        ]);
        finishSpectating(getResultDestination("task", null), false);
        return;
      }
    } else if (p.type === "tasks_batch") {
      const seenBatch = new Set();
      const dedupedItems = [];
      for (const item of p.items || []) {
        const norm = String(item?.title || "").trim().toLowerCase();
        if (!norm) continue;
        if (existingTaskTitles.has(norm) || seenBatch.has(norm)) {
          skippedDuplicates++;
          continue;
        }
        seenBatch.add(norm);
        dedupedItems.push(item);
      }
      if (!dedupedItems.length) {
        notify(`All ${skippedDuplicates} proposed tasks already exist — skipped duplicates.`);
        setProposal(null);
        setMessages((m) => [
          ...m,
          { role: "assistant", text: "Those tasks are already in your Tasks list, so I skipped creating duplicates." },
        ]);
        finishSpectating(getResultDestination("tasks_batch", null), false);
        return;
      }
      p = { ...p, items: dedupedItems };
    }

    // Prepare reference image files if user chose Yes (saved AFTER server confirm to avoid stale sync race)
    let savedImageFiles = [];
    if (
      (p.type === "task" || p.type === "tasks_batch" || p.type === "task_update") &&
      p._sourceImages?.length > 0 &&
      p.attachSourceRefs !== false
    ) {
      savedImageFiles = p._sourceImages.map((im, idx) => ({
        id: uid(),
        name: im.name || `Task reference ${idx + 1}.png`,
        type: "image",
        folder: "conversation_assets",
        source: "Assistant attachment",
        content: im.dataUrl,
        mediaUrl: im.dataUrl,
        modified: TODAY,
      }));
      const refAttachments = [
        ...savedImageFiles.map((f) => ({ id: f.id, name: f.name, type: "image" })),
        ...(p._sourceDocs || []),
      ];
      p = { ...p, attachments: refAttachments };
    }

    if (p.id && serverConnected && !data.settings.offline) {
      setConfirming(true);
      try {
        const confirmPayload = { ...p };
        delete confirmPayload._sourceImages;
        delete confirmPayload._sourceDocs;
        if (
          (confirmPayload.type === "task_update" ||
            confirmPayload.type === "task_delete") &&
          !confirmPayload.taskId
        ) {
          const fallbackTask =
            data.tasks.find(
              (t) =>
                !t.archived &&
                t.title.toLowerCase() ===
                  String(confirmPayload.originalTitle || confirmPayload.title || "").toLowerCase(),
            ) || data.tasks.find((t) => !t.archived);
          if (fallbackTask) confirmPayload.taskId = fallbackTask.id;
        }
        const res = await api.confirmAssistantAction(p.id, confirmPayload);
        if (res.data?.workspace) {
          if (savedImageFiles.length > 0) {
            commit(
              `Saved ${savedImageFiles.length} reference ${savedImageFiles.length === 1 ? "image" : "images"} to conversation_assets`,
              (prev) => {
                const merged = { ...prev, ...res.data.workspace };
                return {
                  ...merged,
                  folders: (merged.folders || []).includes("conversation_assets")
                    ? merged.folders
                    : [...(merged.folders || []), "conversation_assets"],
                  files: [...(merged.files || []), ...savedImageFiles],
                };
              },
              null,
              { undo: false },
            );
          } else {
            setData((prev) => ({ ...prev, ...res.data.workspace }));
          }
        }
        if (p.type === "tasks_batch" && !data.profile?.quiet) {
          const addedCount = (p.items || []).filter((i) => i?.title?.trim()).length;
          const totalTasksNow = (res.data?.workspace?.tasks || data.tasks || []).filter(
            (t) => !t.archived && !["Completed", "Skipped"].includes(t.status),
          ).length;
          setCompanionMoment({
            id: `batch-added-${uid()}`,
            kind: "created",
            tone: "cobalt",
            dog: "max",
            mascot: "max/costumes/max_costume_tasks_01.png",
            eyebrow: "Batch tasks created",
            title: `${addedCount} TASKS ADDED!`,
            message: `${name} created all ${addedCount} tasks in one go and synced them to Neon Postgres.`,
            stats: [
              { label: "Added now", value: String(addedCount) },
              { label: "Open tasks", value: String(totalTasksNow) },
            ],
            primaryAction: { label: "View Tasks", path: "/plan/tasks" },
            secondaryAction: { label: "Awesome!", closeOnly: true },
          });
        }
        const dest = getResultDestination(p.type, res.data?.resultEntityId);
        const celebrate = [
          "goal",
          "project",
          "tasks_batch",
          "task_complete",
          "workout_preset",
          "document",
        ].includes(p.type);
        setResult({
          ...dest,
          proposalId: p.id,
          celebrate,
        });
        setProposal(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text:
              skippedDuplicates > 0
                ? `All set! Saved to Neon Postgres (skipped ${skippedDuplicates} duplicate ${skippedDuplicates === 1 ? "task" : "tasks"}).`
                : "All set! Saved to Neon Postgres—you can open it directly or undo anytime.",
          },
        ]);
        finishSpectating(dest, celebrate);
        return;
      } catch {
        // Fallback to local commit below
      } finally {
        setConfirming(false);
      }
    }

    // Local / offline fallback commit for every action type
    let dest = getResultDestination(p.type, null);
    if (p.type === "task") {
      const task = {
        id: uid(),
        ...p,
        type: undefined,
        status: "To do",
        priority: p.priority || "Medium",
        project: p.project || "Personal",
        notes: p.notes || `Created from a reviewed ${name} proposal.`,
        checklist: [],
      };
      commit(
        `${name} added a task`,
        (d) => ({ ...d, tasks: [...d.tasks, task] }),
        "/plan/tasks",
      );
    } else if (p.type === "tasks_batch") {
      const newTasks = (p.items || [])
        .filter((item) => item?.title?.trim())
        .map((item) => ({
          id: uid(),
          title: item.title.trim(),
          date: item.date || TODAY,
          time: item.time || "19:00",
          duration: Number(item.duration || 45),
          priority: item.priority || "Medium",
          project: item.project || "Personal",
          status: "To do",
          repeat: "Never",
          reminder: "10 minutes before",
          notes: `Created from ${name} batch proposal.`,
          checklist: [],
        }));
      commit(
        `${name} added ${newTasks.length} tasks`,
        (d) => ({ ...d, tasks: [...d.tasks, ...newTasks] }),
        "/plan/tasks",
      );
      if (!data.profile?.quiet) {
        setCompanionMoment({
          id: `batch-added-local-${uid()}`,
          kind: "created",
          tone: "cobalt",
          dog: "max",
          mascot: "max/costumes/max_costume_tasks_01.png",
          eyebrow: "Batch tasks created",
          title: `${newTasks.length} TASKS ADDED!`,
          message: `${name} added all ${newTasks.length} tasks to your workspace in one go.`,
          stats: [
            { label: "Added now", value: String(newTasks.length) },
            {
              label: "Open tasks",
              value: String(
                data.tasks.filter(
                  (t) =>
                    !t.archived && !["Completed", "Skipped"].includes(t.status),
                ).length + newTasks.length,
              ),
            },
          ],
          primaryAction: { label: "View Tasks", path: "/plan/tasks" },
          secondaryAction: { label: "Awesome!", closeOnly: true },
        });
      }
    } else if (p.type === "task_complete" && p.taskId) {
      commit(
        `${name} completed a task`,
        (d) => ({
          ...d,
          tasks: d.tasks.map((t) =>
            t.id === p.taskId ? { ...t, status: "Completed" } : t,
          ),
        }),
        "/plan/tasks",
      );
    } else if (p.type === "task_update" && p.taskId) {
      commit(
        `${name} updated a task`,
        (d) => ({
          ...d,
          folders:
            savedImageFiles.length > 0 && !(d.folders || []).includes("conversation_assets")
              ? [...(d.folders || []), "conversation_assets"]
              : d.folders,
          files: savedImageFiles.length > 0 ? [...(d.files || []), ...savedImageFiles] : d.files,
          tasks: d.tasks.map((t) =>
            t.id === p.taskId
              ? {
                  ...t,
                  title: (p.title || t.title).trim(),
                  date: p.date !== undefined ? p.date : t.date,
                  time: p.time !== undefined ? p.time : t.time,
                  duration: Number(p.duration || t.duration || 30),
                  repeat: p.repeat || t.repeat || "Never",
                  reminder: p.reminder || t.reminder || "None",
                  priority: p.priority || t.priority,
                  status: p.status || t.status,
                  project: p.project || t.project,
                  notes: p.notes !== undefined ? p.notes : t.notes,
                  checklist: Array.isArray(p.checklist) ? p.checklist : t.checklist,
                  attachments:
                    Array.isArray(p.attachments) && p.attachments.length
                      ? [...(t.attachments || []), ...p.attachments]
                      : t.attachments,
                }
              : t,
          ),
        }),
        "/plan/tasks",
      );
    } else if (p.type === "task_delete" && p.taskId) {
      commit(
        `${name} deleted a task`,
        (d) => ({
          ...d,
          tasks: d.tasks.filter((t) => t.id !== p.taskId),
        }),
        "/plan/tasks",
      );
    } else if (p.type === "project") {
      const project = {
        id: uid(),
        title: p.title || "New Project",
        description: p.description || "",
        color: p.color || "#4169E1",
        status: "active",
        steps: (p.steps || [])
          .filter(Boolean)
          .map((s) => ({
            id: uid(),
            title: typeof s === "string" ? s : s.title,
            done: false,
          })),
      };
      commit(
        `${name} created a project`,
        (d) => ({ ...d, projects: [...d.projects, project] }),
        "/plan/projects",
      );
    } else if (p.type === "routine") {
      const routine = {
        id: uid(),
        title: p.title || "Daily Routine",
        repeat: p.repeat || "Daily",
        steps: (p.steps || []).filter(Boolean),
      };
      commit(
        `${name} created a routine`,
        (d) => ({ ...d, routines: [...d.routines, routine] }),
        "/plan/routines",
      );
    } else if (p.type === "document") {
      const fileId = uid();
      const doc = {
        id: fileId,
        name: p.name || "Untitled Note",
        type: p.docType || "note",
        folder: p.folder || "Personal",
        source: `${name} draft`,
        content: p.content || "",
        modified: TODAY,
        lastOpenedAt: new Date().toISOString(),
      };
      commit(
        `${name} drafted a document`,
        (d) => ({ ...d, files: [...d.files, doc] }),
        `/workspace/editor/${fileId}`,
      );
      dest = getResultDestination("document", fileId);
    } else if (p.type === "meal") {
      const meal = {
        id: uid(),
        date: p.date || TODAY,
        type: p.mealType || "Lunch",
        food: p.food || "Logged Meal",
        portion: p.portion || "1 serving",
        calories: Number(p.calories || 0),
        protein: Number(p.protein || 0),
        notes: p.notes || "",
      };
      commit(
        `${name} logged a meal`,
        (d) => ({ ...d, meals: [...d.meals, meal] }),
        "/lifestyle/nutrition",
      );
    } else if (p.type === "measurement") {
      const meas = {
        id: uid(),
        date: p.date || TODAY,
        weight: Number(p.weight || 70),
        height: Number(p.height || 170),
        notes: p.notes || "",
      };
      commit(
        `${name} logged a check-in`,
        (d) => ({ ...d, measurements: [...d.measurements, meas] }),
        "/lifestyle/measurements",
      );
    } else if (p.type === "workout_preset") {
      const preset = {
        id: uid(),
        title: p.title || "Custom Workout",
        equipment: p.equipment || "No equipment",
        duration: Number(p.duration || 25),
        exercises: p.exercises || [],
      };
      commit(
        `${name} created a workout preset`,
        (d) => ({ ...d, presets: [...d.presets, preset] }),
        "/lifestyle/workout-presets",
      );
    } else if (p.type === "goal") {
      const goal = {
        id: uid(),
        title: p.title,
        category: p.category || "Travel",
        description: "A thoughtful plan, ready to make your own.",
        date: p.date,
        status: "Planned",
        milestones: (p.milestones || [])
          .filter(Boolean)
          .map((title) => ({ title, done: false })),
        memory: "",
      };
      const task = {
        id: uid(),
        title: `First step: ${goal.title}`,
        date: "",
        time: "",
        duration: 30,
        priority: "Low",
        project: "Personal",
        status: "To do",
        repeat: "Never",
        checklist: [],
        notes: "Linked goal: " + goal.title,
        goalId: goal.id,
      };
      commit(
        `${name} added a goal and linked task`,
        (d) => ({ ...d, goals: [...d.goals, goal], tasks: [...d.tasks, task] }),
        "/goals/bucket-list",
      );
    }

    const celebrate = [
      "goal",
      "project",
      "tasks_batch",
      "task_complete",
      "workout_preset",
      "document",
    ].includes(p.type);
    setResult({
      ...dest,
      celebrate,
    });
    setProposal(null);
    setMessages((m) => [
      ...m,
      {
        role: "assistant",
        text: "All set. Your change is saved and can be undone anytime.",
      },
    ]);
    finishSpectating(dest, celebrate);
  }

  function restartConversation() {
    clearTimeout(timeout.current);
    clearTimeout(spectateClearTimer.current);
    setThinking(false);
    setConfirming(false);
    setHasError(false);
    setMessages([]);
    setProposal(null);
    setResult(null);
    setText("");
    setAttachedImages([]);
    setCompanionActivity(null);
    setHubTab("chat");
    notify("Conversation restarted");
  }

  const pendingAlerts = buildPendingReminders(data);
  const todayTasksCount = data.tasks.filter(
    (t) => !t.archived && !["Completed", "Skipped"].includes(t.status) && t.date === TODAY,
  ).length;
  const todayCalories = data.meals
    .filter((m) => m.date === TODAY)
    .reduce((sum, m) => sum + Number(m.calories || 0), 0);
  const activeTab = hubTab === "go" ? "go" : "chat";

  const isConfirmDisabled =
    confirming ||
    (proposal?.type === "document" && !proposal.name?.trim()) ||
    (proposal?.type === "meal" && !proposal.food?.trim()) ||
    (proposal?.type === "tasks_batch" &&
      !(proposal.items || []).some((i) => i.title?.trim())) ||
    ([
      "task",
      "goal",
      "project",
      "routine",
      "workout_preset",
    ].includes(proposal?.type) &&
      !proposal?.title?.trim());

  return (
    <aside className="pw-assistant" aria-label={`${name} companion`}>
      <header>
        <div className="pw-assistant-identity">
          <Mascot
            path={headerMascotPath}
            reducedPath={`${dog}/poses/${dog}_pose_greeting_01.png`}
            alt={`Original ${name}`}
          />
          <div>
            <h2>{name}</h2>
            <span>
              {dog === "badi"
                ? "Workouts, meals & wellbeing"
                : "Tasks, notes, plans & goals"}
            </span>
          </div>
        </div>
        <div className="pw-assistant-header-actions">
          <IconButton
            label="Restart conversation"
            onClick={restartConversation}
            disabled={
              !messages.length && !proposal && !result && !text && !attachedImages.length
            }
          >
            <RotateCcw size={17} />
          </IconButton>
          <IconButton label="Close assistant" onClick={() => setAssistant(null)}>
            <X size={19} />
          </IconButton>
        </div>
      </header>
      <div className="pw-assistant-transcript">
        {activeTab === "go" ? (
          <div className="pw-helper-nav">
            <div className="pw-helper-nav-intro">
              <h3>Where would you like to go?</h3>
              <p>Tap any space below and {name} will take you right there.</p>
            </div>
            {HELPER_DESTINATIONS.map((section) => (
              <div className="pw-helper-nav-group" key={section.group}>
                <span>{section.group}</span>
                <div className="pw-helper-nav-grid">
                  {section.items.map((item) => (
                    <button
                      type="button"
                      key={item.path}
                      className={`pw-helper-nav-card ${location.pathname === item.path ? "active" : ""}`}
                      onClick={() => {
                        navigate(item.path);
                        if (window.innerWidth <= 780) setAssistant(null);
                      }}
                    >
                      <span className="pw-helper-nav-icon">
                        <Icon name={item.icon} size={18} />
                      </span>
                      <strong>{item.label}</strong>
                      <small>{item.desc}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {messages.length === 0 && !proposal && !result && (
              <div className="pw-assistant-greeting">
                <div className="pw-assistant-hero-wrap">
                  <Mascot
                    path={routeCostume || "duo/duo_welcome_01.png"}
                    alt="Max and Badi welcome"
                    className="pw-assistant-hero-mascot"
                  />
                </div>
                <h3>
                  Hi, {(data.profile.name || "Jon").split(" ")[0]}. How can{" "}
                  {name} help?
                </h3>
                <p>
                  {dog === "badi"
                    ? todayCalories > 0
                      ? `You’ve logged ${todayCalories.toLocaleString()} kcal today. Tell Badi what you ate, upload a meal photo, or ask to build a workout.`
                      : "Tell Badi what you ate, attach a food photo, update your BMI, or start a workout."
                    : todayTasksCount > 0
                      ? `You have ${todayTasksCount} ${todayTasksCount === 1 ? "task" : "tasks"} scheduled today. Ask Max to add one or multiple tasks, build a project, or draft a note.`
                      : "Ask Max to create single or multiple tasks at once, draft a note, or plan a goal."}
                </p>
                <div className="pw-hub-moment-row">
                  <button
                    type="button"
                    className="pw-hub-moment-btn primary"
                    onClick={() => {
                      setCompanionMoment(
                        pendingAlerts.length > 0
                          ? pendingAlerts[0]
                          : buildDailySnapshotMoment(data),
                      );
                      if (window.innerWidth <= 780) setAssistant(null);
                    }}
                  >
                    <Sparkles size={16} />
                    <span>
                      {pendingAlerts.length > 0
                        ? `View ${pendingAlerts.length} check-in${pendingAlerts.length === 1 ? "" : "s"}`
                        : "Daily pulse & stats"}
                    </span>
                  </button>
                </div>
              </div>
            )}
            <div className="pw-chat-stream">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`pw-chat-message ${m.role} ${m.table ? "has-table" : ""}`}
              >
                <small>{m.role === "user" ? "You" : name}</small>
                {m.attachedDocs?.length > 0 && (
                  <div className="pw-msg-attached-docs">
                    {m.attachedDocs.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        className="pw-source-chip subtle"
                        onClick={() => {
                          navigate(doc.path);
                          if (window.innerWidth <= 780) setAssistant(null);
                        }}
                      >
                        <FileText size={13} />
                        <span>{doc.name}</span>
                      </button>
                    ))}
                  </div>
                )}
                {m.images?.length > 0 ? (
                  <div className="pw-chat-images">
                    {m.images.map((im, idx) => (
                      <img
                        key={idx}
                        src={im.dataUrl}
                        alt={im.name || `Attached image ${idx + 1}`}
                        className="pw-chat-image"
                      />
                    ))}
                  </div>
                ) : m.image ? (
                  <img
                    src={m.image}
                    alt={m.imageName || "Attached image"}
                    className="pw-chat-image"
                  />
                ) : null}
                <p>{m.text}</p>
                {m.sources?.length > 0 && (
                  <div className="pw-msg-sources">
                    <span>Sources</span>
                    <div className="pw-msg-sources-list">
                      {m.sources.map((src) => (
                        <button
                          key={src.id}
                          type="button"
                          className="pw-source-chip"
                          onClick={() => {
                            navigate(src.path || `/workspace/editor/${src.id}`);
                            if (window.innerWidth <= 780) setAssistant(null);
                          }}
                        >
                          <BookOpen size={13} />
                          <span>{src.name}</span>
                          <ArrowUpRight size={13} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {m.table && (
                  <div className="pw-chat-table-card">
                    <div className="pw-chat-table-head">
                      <strong>{m.table.title}</strong>
                      <span>
                        {(m.table.rows || []).length}{" "}
                        {(m.table.rows || []).length === 1 ? "item" : "items"}
                      </span>
                    </div>
                    {m.table.rows?.length ? (
                      <div className="pw-chat-table-scroll">
                        <table className="pw-chat-table">
                          <thead>
                            <tr>
                              {m.table.columns.map((col, ci) => (
                                <th key={ci}>{col}</th>
                              ))}
                              <th aria-label="Open" />
                            </tr>
                          </thead>
                          <tbody>
                            {m.table.rows.map((row, ri) => (
                              <tr
                                key={ri}
                                className={row.path ? "clickable" : ""}
                                onClick={() => {
                                  if (!row.path) return;
                                  navigate(row.path);
                                  if (window.innerWidth <= 780)
                                    setAssistant(null);
                                }}
                              >
                                {(row.cells || []).map((cell, ci) => (
                                  <td key={ci}>{cell}</td>
                                ))}
                                <td className="pw-chat-table-arrow">
                                  {row.path && <ArrowUpRight size={15} />}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="pw-chat-table-empty">
                        No records found yet.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}
            </div>
            {thinking && (
              <div className="pw-thinking" role="status">
                <Mascot
                  path={`${dog}/poses/${dog}_pose_thinking_01.png`}
                  alt={`${name} thinking`}
                  className="pw-thinking-mascot"
                />
                {name} is thinking…
                <span />
                <span />
                <span />
              </div>
            )}
            {proposal && (
              <div className="pw-action-proposal">
                <div className="pw-proposal-head">
                  <Mascot
                    path={
                      proposalCostume ||
                      `${dog}/poses/${dog}_pose_attentive_01.png`
                    }
                    alt={`${name} ready`}
                    className="pw-proposal-mascot"
                  />
                  <div>
                    <Badge>Review proposed action</Badge>
                    <h3 className="pw-proposal-title">
                      {getProposalHeading(proposal)}
                    </h3>
                  </div>
                </div>

            {proposal.type === "task" && (
              <>
                <Field
                  label="Title"
                  value={proposal.title}
                  onChange={(e) =>
                    setProposal({ ...proposal, title: e.target.value })
                  }
                />
                <div className="pw-form-grid">
                  <Field
                    label="Start date"
                    type="date"
                    value={proposal.date || ""}
                    onChange={(e) =>
                      setProposal({ ...proposal, date: e.target.value })
                    }
                  />
                  <Field
                    label="Time"
                    type="time"
                    value={proposal.time || ""}
                    onChange={(e) =>
                      setProposal({ ...proposal, time: e.target.value })
                    }
                  />
                  <Field
                    label="Minutes"
                    type="number"
                    min="1"
                    max="1440"
                    value={proposal.duration || 45}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        duration: Number(e.target.value),
                      })
                    }
                  />
                  <Select
                    label="Repeat"
                    options={["Never", "Weekdays", "Daily", "Weekly"]}
                    value={proposal.repeat || "Never"}
                    onChange={(e) =>
                      setProposal({ ...proposal, repeat: e.target.value })
                    }
                  />
                </div>
                <div className="pw-form-grid">
                  <Select
                    label="Priority"
                    options={["None", "Low", "Medium", "High", "Urgent"]}
                    value={proposal.priority || "Medium"}
                    onChange={(e) =>
                      setProposal({ ...proposal, priority: e.target.value })
                    }
                  />
                  <Select
                    label="Reminder"
                    options={["None", "10 minutes before", "30 minutes before"]}
                    value={proposal.reminder || "10 minutes before"}
                    onChange={(e) =>
                      setProposal({ ...proposal, reminder: e.target.value })
                    }
                  />
                </div>
              </>
            )}

            {proposal.type === "tasks_batch" && (
              <div className="pw-batch-list">
                {(proposal.items || []).map((item, idx) => (
                  <div key={idx} className="pw-batch-card">
                    <div className="pw-batch-row">
                      <span className="pw-batch-num">{idx + 1}</span>
                      <input
                        aria-label={`Task ${idx + 1} title`}
                        placeholder="Task title"
                        value={item.title}
                        onChange={(e) => {
                          const nextItems = [...proposal.items];
                          nextItems[idx] = { ...item, title: e.target.value };
                          setProposal({ ...proposal, items: nextItems });
                        }}
                      />
                      <IconButton
                        label="Remove task from batch"
                        onClick={() =>
                          setProposal({
                            ...proposal,
                            items: proposal.items.filter((_, j) => j !== idx),
                          })
                        }
                      >
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                    <div className="pw-batch-meta">
                      <input
                        type="date"
                        aria-label={`Task ${idx + 1} date`}
                        value={item.date || ""}
                        onChange={(e) => {
                          const nextItems = [...proposal.items];
                          nextItems[idx] = { ...item, date: e.target.value };
                          setProposal({ ...proposal, items: nextItems });
                        }}
                      />
                      <input
                        type="time"
                        aria-label={`Task ${idx + 1} time`}
                        value={item.time || ""}
                        onChange={(e) => {
                          const nextItems = [...proposal.items];
                          nextItems[idx] = { ...item, time: e.target.value };
                          setProposal({ ...proposal, items: nextItems });
                        }}
                      />
                      <select
                        aria-label={`Task ${idx + 1} priority`}
                        value={item.priority || "Medium"}
                        onChange={(e) => {
                          const nextItems = [...proposal.items];
                          nextItems[idx] = { ...item, priority: e.target.value };
                          setProposal({ ...proposal, items: nextItems });
                        }}
                      >
                        {["None", "Low", "Medium", "High", "Urgent"].map((pr) => (
                          <option key={pr}>{pr}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  icon={Plus}
                  onClick={() =>
                    setProposal({
                      ...proposal,
                      items: [
                        ...(proposal.items || []),
                        {
                          title: "",
                          date: TODAY,
                          time: "19:00",
                          duration: 45,
                          priority: "Medium",
                          project: "Personal",
                        },
                      ],
                    })
                  }
                >
                  Add another task
                </Button>
              </div>
            )}

            {(proposal.type === "task" ||
              proposal.type === "tasks_batch" ||
              proposal.type === "task_update") &&
              proposal._sourceImages?.length > 0 && (
                <div className="pw-notice">
                  <strong>Attach message files as task references?</strong>
                  <p>
                    Save {proposal._sourceImages.length}{" "}
                    {proposal._sourceImages.length === 1 ? "image" : "images"} to{" "}
                    <code>conversation_assets</code>
                    {proposal._sourceDocs?.length
                      ? ` and link ${proposal._sourceDocs.length} attached ${proposal._sourceDocs.length === 1 ? "file" : "files"}`
                      : ""}{" "}
                    as reference attachments on this task.
                  </p>
                  <div className="pw-row-wrap" style={{ marginTop: 8 }}>
                    <Button
                      type="button"
                      kind={proposal.attachSourceRefs !== false ? "primary" : ""}
                      onClick={() =>
                        setProposal({ ...proposal, attachSourceRefs: true })
                      }
                    >
                      Yes
                    </Button>
                    <Button
                      type="button"
                      kind={proposal.attachSourceRefs === false ? "primary" : ""}
                      onClick={() =>
                        setProposal({ ...proposal, attachSourceRefs: false })
                      }
                    >
                      No
                    </Button>
                  </div>
                </div>
              )}

            {proposal.type === "task_complete" && (
              <Select
                label="Task to mark completed"
                options={
                  data.tasks.filter(
                    (t) => !t.archived && t.status !== "Completed",
                  ).length
                    ? data.tasks
                        .filter((t) => !t.archived && t.status !== "Completed")
                        .map((t) => ({ value: t.id, label: t.title }))
                    : [{ value: proposal.taskId || "", label: proposal.title }]
                }
                value={proposal.taskId || ""}
                onChange={(e) => {
                  const chosen = data.tasks.find(
                    (t) => t.id === e.target.value,
                  );
                  setProposal({
                    ...proposal,
                    taskId: e.target.value,
                    title: chosen?.title || proposal.title,
                  });
                }}
              />
            )}

            {proposal.type === "task_update" && (
              <>
                <Select
                  label="Task to edit"
                  options={
                    data.tasks.filter((t) => !t.archived).length
                      ? data.tasks
                          .filter((t) => !t.archived)
                          .map((t) => ({ value: t.id, label: t.title }))
                      : [{ value: proposal.taskId || "", label: proposal.originalTitle || proposal.title }]
                  }
                  value={proposal.taskId || ""}
                  onChange={(e) => {
                    const chosen = data.tasks.find((t) => t.id === e.target.value);
                    setProposal({
                      ...proposal,
                      taskId: e.target.value,
                      originalTitle: chosen?.title || proposal.originalTitle,
                      title: chosen?.title || proposal.title,
                      date: chosen?.date || proposal.date,
                      time: chosen?.time || proposal.time,
                      duration: chosen?.duration || proposal.duration || 45,
                      repeat: chosen?.repeat || proposal.repeat || "Never",
                      priority: chosen?.priority || proposal.priority || "Medium",
                      reminder: chosen?.reminder || proposal.reminder || "None",
                      status: chosen?.status || proposal.status || "To do",
                      notes: chosen?.notes || proposal.notes || "",
                    });
                  }}
                />
                <Field
                  label="Title"
                  value={proposal.title || ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, title: e.target.value })
                  }
                />
                <div className="pw-form-grid">
                  <Field
                    label="Date"
                    type="date"
                    value={proposal.date || ""}
                    onChange={(e) =>
                      setProposal({ ...proposal, date: e.target.value })
                    }
                  />
                  <Field
                    label="Time"
                    type="time"
                    value={proposal.time || ""}
                    onChange={(e) =>
                      setProposal({ ...proposal, time: e.target.value })
                    }
                  />
                  <Field
                    label="Minutes"
                    type="number"
                    min="1"
                    max="1440"
                    value={proposal.duration || 45}
                    onChange={(e) =>
                      setProposal({ ...proposal, duration: Number(e.target.value) || 30 })
                    }
                  />
                  <Select
                    label="Repeat"
                    options={["Never", "Daily", "Weekdays", "Weekly", "Monthly"]}
                    value={proposal.repeat || "Never"}
                    onChange={(e) =>
                      setProposal({ ...proposal, repeat: e.target.value })
                    }
                  />
                  <Select
                    label="Priority"
                    options={["None", "Low", "Medium", "High", "Urgent"]}
                    value={proposal.priority || "Medium"}
                    onChange={(e) =>
                      setProposal({ ...proposal, priority: e.target.value })
                    }
                  />
                  <Select
                    label="Reminder"
                    options={[
                      "None",
                      "At scheduled start",
                      "10 minutes before",
                      "30 minutes before",
                      "1 day before",
                    ]}
                    value={proposal.reminder || "None"}
                    onChange={(e) =>
                      setProposal({ ...proposal, reminder: e.target.value })
                    }
                  />
                  <Select
                    label="Status"
                    options={["To do", "In progress", "Blocked", "Completed", "Skipped"]}
                    value={proposal.status || "To do"}
                    onChange={(e) =>
                      setProposal({ ...proposal, status: e.target.value })
                    }
                  />
                </div>
                <Field
                  label="Notes"
                  value={proposal.notes || ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, notes: e.target.value })
                  }
                />
                <div className="pw-batch-list">
                  <strong>Steps ({(proposal.checklist || []).length})</strong>
                  {(proposal.checklist || []).map((step, idx) => {
                    const stepTitle = typeof step === "string" ? step : step.title || "";
                    return (
                      <div className="pw-batch-row" key={idx}>
                        <input
                          aria-label={`Step ${idx + 1}`}
                          value={stepTitle}
                          onChange={(e) => {
                            const next = [...(proposal.checklist || [])];
                            next[idx] = {
                              title: e.target.value,
                              done: typeof step === "object" ? Boolean(step.done) : false,
                            };
                            setProposal({ ...proposal, checklist: next });
                          }}
                        />
                        <IconButton
                          type="button"
                          label={`Remove step ${idx + 1}`}
                          onClick={() =>
                            setProposal({
                              ...proposal,
                              checklist: (proposal.checklist || []).filter((_, j) => j !== idx),
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </IconButton>
                      </div>
                    );
                  })}
                  <Button
                    type="button"
                    kind="text"
                    icon={Plus}
                    onClick={() =>
                      setProposal({
                        ...proposal,
                        checklist: [
                          ...(proposal.checklist || []),
                          { title: "New step", done: false },
                        ],
                      })
                    }
                  >
                    Add step
                  </Button>
                </div>
              </>
            )}

            {proposal.type === "task_delete" && (() => {
              const targetTask = data.tasks.find((t) => t.id === proposal.taskId);
              return (
                <>
                  <Select
                    label="Task to delete"
                    options={
                      data.tasks.filter((t) => !t.archived).length
                        ? data.tasks
                            .filter((t) => !t.archived)
                            .map((t) => ({ value: t.id, label: t.title }))
                        : [{ value: proposal.taskId || "", label: proposal.title }]
                    }
                    value={proposal.taskId || ""}
                    onChange={(e) => {
                      const chosen = data.tasks.find((t) => t.id === e.target.value);
                      setProposal({
                        ...proposal,
                        taskId: e.target.value,
                        title: chosen?.title || proposal.title,
                      });
                    }}
                  />
                  {targetTask && (
                    <div className="pw-notice">
                      <strong>{targetTask.title}</strong>
                      <p>
                        {targetTask.date || "Unscheduled"}
                        {targetTask.time ? ` · ${targetTask.time}` : ""}
                        {targetTask.priority ? ` · ${targetTask.priority} priority` : ""}
                        {targetTask.status ? ` · ${targetTask.status}` : ""}
                      </p>
                    </div>
                  )}
                </>
              );
            })()}

            {proposal.type === "goal" && (
              <>
                <Field
                  label="Title"
                  value={proposal.title}
                  onChange={(e) =>
                    setProposal({ ...proposal, title: e.target.value })
                  }
                />
                <div className="pw-form-grid">
                  <Select
                    label="Category"
                    options={[
                      "Personal",
                      "Travel",
                      "Learning",
                      "Health",
                      "Creative",
                    ]}
                    value={proposal.category || "Personal"}
                    onChange={(e) =>
                      setProposal({ ...proposal, category: e.target.value })
                    }
                  />
                  <Field
                    label="Target date (optional)"
                    type="date"
                    value={proposal.date || ""}
                    onChange={(e) =>
                      setProposal({ ...proposal, date: e.target.value })
                    }
                  />
                </div>
                <Field label="Milestones (one per line)">
                  <textarea
                    rows="4"
                    value={(proposal.milestones || []).join("\n")}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        milestones: e.target.value.split("\n"),
                      })
                    }
                  />
                </Field>
                <small>
                  Also creates one unscheduled, linked first-step task.
                </small>
              </>
            )}

            {proposal.type === "project" && (
              <>
                <Field
                  label="Project title"
                  value={proposal.title}
                  onChange={(e) =>
                    setProposal({ ...proposal, title: e.target.value })
                  }
                />
                <Field
                  label="Description"
                  value={proposal.description || ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, description: e.target.value })
                  }
                />
                <Field label="Ordered steps (one per line)">
                  <textarea
                    rows="4"
                    value={(proposal.steps || []).join("\n")}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        steps: e.target.value.split("\n"),
                      })
                    }
                  />
                </Field>
              </>
            )}

            {proposal.type === "routine" && (
              <>
                <Field
                  label="Routine title"
                  value={proposal.title}
                  onChange={(e) =>
                    setProposal({ ...proposal, title: e.target.value })
                  }
                />
                <Select
                  label="Repeat"
                  options={["Daily", "Weekdays", "Weekly"]}
                  value={proposal.repeat || "Daily"}
                  onChange={(e) =>
                    setProposal({ ...proposal, repeat: e.target.value })
                  }
                />
                <Field label="Steps (one per line)">
                  <textarea
                    rows="4"
                    value={(proposal.steps || [])
                      .map((s) => (typeof s === "string" ? s : s.title))
                      .join("\n")}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        steps: e.target.value.split("\n").map((line) => ({
                          title: line,
                          minutes: 10,
                        })),
                      })
                    }
                  />
                </Field>
              </>
            )}

            {proposal.type === "document" && (
              <>
                <Field
                  label="Document title"
                  value={proposal.name || ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, name: e.target.value })
                  }
                />
                <div className="pw-form-grid">
                  <Select
                    label="Format"
                    options={[
                      { value: "note", label: "Personal Note (.note)" },
                      { value: "md", label: "Markdown (.md)" },
                      { value: "docx", label: "Word Document (.docx)" },
                      { value: "txt", label: "Plain Text (.txt)" },
                      { value: "csv", label: "CSV Table (.csv)" },
                      { value: "json", label: "JSON (.json)" },
                    ]}
                    value={proposal.docType || "note"}
                    onChange={(e) =>
                      setProposal({ ...proposal, docType: e.target.value })
                    }
                  />
                  <Select
                    label="Folder"
                    options={
                      data.folders?.length
                        ? data.folders
                        : ["Personal", "Projects", "Travel"]
                    }
                    value={proposal.folder || "Personal"}
                    onChange={(e) =>
                      setProposal({ ...proposal, folder: e.target.value })
                    }
                  />
                </div>
                <Field label="Draft content">
                  <textarea
                    rows="5"
                    value={proposal.content || ""}
                    onChange={(e) =>
                      setProposal({ ...proposal, content: e.target.value })
                    }
                  />
                </Field>
              </>
            )}

            {proposal.type === "meal" && (
              <>
                <Field
                  label="Food / Meal"
                  value={proposal.food || ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, food: e.target.value })
                  }
                />
                <div className="pw-form-grid">
                  <Select
                    label="Meal type"
                    options={["Breakfast", "Lunch", "Dinner", "Snack"]}
                    value={proposal.mealType || "Lunch"}
                    onChange={(e) =>
                      setProposal({ ...proposal, mealType: e.target.value })
                    }
                  />
                  <Field
                    label="Date"
                    type="date"
                    value={proposal.date || TODAY}
                    onChange={(e) =>
                      setProposal({ ...proposal, date: e.target.value })
                    }
                  />
                  <Field
                    label="Calories (kcal)"
                    type="number"
                    min="0"
                    value={proposal.calories ?? 0}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        calories: Number(e.target.value),
                      })
                    }
                  />
                  <Field
                    label="Protein (g)"
                    type="number"
                    min="0"
                    value={proposal.protein ?? 0}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        protein: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <Field
                  label="Portion"
                  value={proposal.portion || "1 serving"}
                  onChange={(e) =>
                    setProposal({ ...proposal, portion: e.target.value })
                  }
                />
              </>
            )}

            {proposal.type === "measurement" && (
              <div className="pw-form-grid">
                <Field
                  label="Weight (kg)"
                  type="number"
                  step="0.1"
                  value={proposal.weight ?? 70}
                  onChange={(e) =>
                    setProposal({
                      ...proposal,
                      weight: Number(e.target.value),
                    })
                  }
                />
                <Field
                  label="Height (cm)"
                  type="number"
                  step="0.1"
                  value={proposal.height ?? 170}
                  onChange={(e) =>
                    setProposal({
                      ...proposal,
                      height: Number(e.target.value),
                    })
                  }
                />
                <Field
                  label="Date"
                  type="date"
                  value={proposal.date || TODAY}
                  onChange={(e) =>
                    setProposal({ ...proposal, date: e.target.value })
                  }
                />
              </div>
            )}

            {proposal.type === "workout_preset" && (
              <>
                <Field
                  label="Preset title"
                  value={proposal.title || ""}
                  onChange={(e) =>
                    setProposal({ ...proposal, title: e.target.value })
                  }
                />
                <div className="pw-form-grid">
                  <Select
                    label="Equipment"
                    options={["No equipment", "Dumbbells", "Full gym"]}
                    value={proposal.equipment || "No equipment"}
                    onChange={(e) =>
                      setProposal({ ...proposal, equipment: e.target.value })
                    }
                  />
                  <Field
                    label="Minutes"
                    type="number"
                    min="5"
                    max="180"
                    value={proposal.duration || 25}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        duration: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <Field label="Exercises (Name · Sets x Reps, one per line)">
                  <textarea
                    rows="4"
                    value={(proposal.exercises || [])
                      .map(
                        (ex) => `${ex.name} - ${ex.sets || 3}x${ex.reps || "12"}`,
                      )
                      .join("\n")}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        exercises: e.target.value
                          .split("\n")
                          .filter(Boolean)
                          .map((line) => {
                            const [exName, sr] = line.split("-").map((s) => s.trim());
                            const match = /(\d+)\s*x\s*(.+)/i.exec(sr || "");
                            return {
                              name: exName || "Exercise",
                              sets: match ? Number(match[1]) : 3,
                              reps: match ? match[2].trim() : "12",
                              rest: 45,
                            };
                          }),
                      })
                    }
                  />
                </Field>
              </>
            )}

            {proposal.type === "workout" && (
              <Select
                label="Saved preset"
                options={
                  data.presets.filter((p) => !p.archived).length
                    ? data.presets
                        .filter((p) => !p.archived)
                        .map((p) => ({
                          value: p.id,
                          label: `${p.title} · ${p.duration} min`,
                        }))
                    : [{ value: "", label: "No presets yet (open presets)" }]
                }
                value={proposal.presetId || ""}
                onChange={(e) =>
                  setProposal({ ...proposal, presetId: e.target.value })
                }
              />
            )}

            <p>Changes are persisted to your workspace after confirmation.</p>
            <div className="pw-row-wrap">
              <Button
                onClick={() => {
                  setProposal(null);
                  setCompanionActivity(null);
                  setMessages((m) => [
                    ...m,
                    {
                      role: "assistant",
                      text: "No changes made. We can come back to it whenever you like.",
                    },
                  ]);
                }}
              >
                Cancel
              </Button>
              <Button
                kind="primary"
                icon={Check}
                disabled={isConfirmDisabled}
                onClick={confirm}
              >
                {confirming ? "Saving…" : "Confirm action"}
              </Button>
            </div>
          </div>
        )}
        {result && (
          <div className="pw-action-result">
            <Mascot
              path={
                result.celebrate
                  ? "duo/duo_celebration_01.png"
                  : `${dog}/poses/${dog}_pose_success_01.png`
              }
              alt="Action saved"
              className={
                result.celebrate
                  ? "pw-action-result-mascot is-duo"
                  : "pw-action-result-mascot"
              }
            />
            <div style={{ flex: 1 }}>
              <strong>{result.title}</strong>
              <div className="pw-row-wrap">
                <Button
                  kind="text"
                  onClick={() => {
                    navigate(result.path);
                    if (window.innerWidth < 1000) setAssistant(null);
                  }}
                >
                  Open <ArrowRight size={14} />
                </Button>
                <Button
                  kind="text"
                  icon={RotateCcw}
                  onClick={async () => {
                    if (result.workout) {
                      setActiveWorkout(null);
                    } else if (
                      result.proposalId &&
                      serverConnected &&
                      !data.settings.offline
                    ) {
                      try {
                        const res = await api.undoAssistantAction(
                          result.proposalId,
                        );
                        if (res.data?.workspace) {
                          setData((prev) => ({
                            ...prev,
                            ...res.data.workspace,
                          }));
                        }
                      } catch {
                        undo();
                      }
                    } else {
                      undo();
                    }
                    setResult(null);
                    setMessages((m) => [
                      ...m,
                      {
                        role: "assistant",
                        text: "Undone. The change has been reversed.",
                      },
                    ]);
                  }}
                >
                  Undo
                </Button>
              </div>
            </div>
          </div>
        )}
          </>
        )}
        <div ref={scroll} />
      </div>
      <form
        className="pw-assistant-composer"
        onSubmit={(e) => {
          e.preventDefault();
          setHubTab("chat");
          request(text);
        }}
      >
        {docPickerOpen && (() => {
          const allDriveFolders = Array.from(
            new Set([
              "Personal",
              "Projects",
              "Travel",
              ...(data.folders || []),
              ...libraryFiles.map((f) => f.folder).filter(Boolean),
            ].flatMap((fp) => {
              const parts = String(fp).split("/").filter(Boolean);
              return parts.map((_, idx) => parts.slice(0, idx + 1).join("/"));
            })),
          );
          const childFolders = docQuery.trim()
            ? []
            : allDriveFolders
                .filter((fp) => {
                  if (!pickerFolder) return !fp.includes("/");
                  if (!fp.startsWith(pickerFolder + "/")) return false;
                  const rest = fp.slice(pickerFolder.length + 1);
                  return rest.length > 0 && !rest.includes("/");
                })
                .sort((a, b) => a.localeCompare(b));
          const shownFiles = docQuery.trim()
            ? pickerFiles
            : libraryFiles.filter((f) =>
                pickerFolder ? f.folder === pickerFolder : !f.folder || !allDriveFolders.includes(f.folder),
              );
          const crumbs = pickerFolder ? pickerFolder.split("/").filter(Boolean) : [];
          return (
            <div className="pw-rag-picker" role="region" aria-label="Attach documents">
              <div className="pw-rag-picker-head">
                <div className="pw-rag-mode-tabs" role="tablist" aria-label="Document source">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={docPickerMode === "drive"}
                    className={docPickerMode === "drive" ? "active" : ""}
                    onClick={() => setDocPickerMode("drive")}
                  >
                    App Drive
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={docPickerMode === "import"}
                    className={docPickerMode === "import" ? "active" : ""}
                    onClick={() => setDocPickerMode("import")}
                  >
                    Import (Temp)
                  </button>
                </div>
                <IconButton
                  label="Close reference browser"
                  type="button"
                  onClick={() => setDocPickerOpen(false)}
                >
                  <X size={15} />
                </IconButton>
              </div>
              {docPickerMode === "import" ? (
                <div className="pw-rag-temp-import">
                  <p className="pw-muted" style={{ margin: "0 0 8px", fontSize: "0.82rem" }}>
                    Import a file for this chat only — it will not be saved to App Drive.
                  </p>
                  <input
                    ref={tempDocInputRef}
                    type="file"
                    multiple
                    accept=".txt,.md,.csv,.json,.html,.xml,.js,.ts,.jsx,.tsx,.py,.css"
                    hidden
                    onChange={async (e) => {
                      const picked = Array.from(e.target.files || []);
                      e.target.value = "";
                      if (!picked.length) return;
                      const loaded = await Promise.all(
                        picked.map(async (file) => ({
                          id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          name: file.name,
                          type: file.name.split(".").pop()?.toLowerCase() || "txt",
                          content: await file.text().catch(() => ""),
                          temporary: true,
                        })),
                      );
                      setTempDocs((prev) => [...prev, ...loaded]);
                    }}
                  />
                  <Button
                    type="button"
                    kind="primary"
                    onClick={() => tempDocInputRef.current?.click()}
                  >
                    Choose file from device
                  </Button>
                  {tempDocs.length > 0 && (
                    <div className="pw-rag-picker-list" style={{ marginTop: 8 }}>
                      {tempDocs.map((td) => (
                        <div key={td.id} className="pw-rag-picker-item selected">
                          <span className="pw-rag-item-copy">
                            <strong>{td.name}</strong>
                            <small>Temporary · not saved to App Drive</small>
                          </span>
                          <IconButton
                            label={`Remove ${td.name}`}
                            type="button"
                            onClick={() =>
                              setTempDocs((prev) => prev.filter((item) => item.id !== td.id))
                            }
                          >
                            <X size={13} />
                          </IconButton>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
              <div className="pw-rag-crumbs">
                <button type="button" onClick={() => setPickerFolder("")}>
                  App Drive
                </button>
                {crumbs.map((seg, i) => {
                  const path = crumbs.slice(0, i + 1).join("/");
                  return (
                    <span key={path}>
                      {" / "}
                      <button type="button" onClick={() => setPickerFolder(path)}>
                        {seg}
                      </button>
                    </span>
                  );
                })}
              </div>
              <input
                type="text"
                className="pw-rag-picker-search"
                placeholder="Search App Drive files…"
                value={docQuery}
                onChange={(e) => setDocQuery(e.target.value)}
              />
              <div className="pw-rag-picker-list">
                {childFolders.map((fp) => (
                  <button
                    key={fp}
                    type="button"
                    className="pw-rag-picker-item folder"
                    onClick={() => setPickerFolder(fp)}
                  >
                    <span className="pw-rag-item-copy">
                      <strong>📁 {fp.split("/").pop()}</strong>
                      <small>Folder</small>
                    </span>
                  </button>
                ))}
                {shownFiles.length ? (
                  shownFiles.map((file) => {
                    const checked = assistantDocs.includes(file.id);
                    return (
                      <button
                        key={file.id}
                        type="button"
                        className={`pw-rag-picker-item ${checked ? "selected" : ""}`}
                        onClick={() => toggleAttachedDoc(file.id)}
                      >
                        <span className="pw-rag-check">
                          {checked && <Check size={13} />}
                        </span>
                        <span className="pw-rag-item-copy">
                          <strong>{file.name}</strong>
                          <small>
                            {String(file.type || "note").toUpperCase()} · {file.folder || "App Drive"}
                          </small>
                        </span>
                      </button>
                    );
                  })
                ) : childFolders.length === 0 ? (
                  <p className="pw-rag-picker-empty">No files in this folder.</p>
                ) : null}
              </div>
                </>
              )}
            </div>
          );
        })()}
        {attachedDocs.length > 0 && (
          <div className="pw-rag-bar" aria-label="Attached knowledge documents">
            <span className="pw-rag-bar-label">
              <BookOpen size={13} /> Context ({attachedDocs.length})
            </span>
            <div className="pw-rag-pills">
              {attachedDocs.map((doc) => (
                <span key={doc.id} className="pw-rag-pill">
                  <button
                    type="button"
                    className="pw-rag-pill-open"
                    onClick={() => {
                      navigate(`/workspace/editor/${doc.id}`);
                      if (window.innerWidth <= 780) setAssistant(null);
                    }}
                  >
                    <em>{String(doc.type || "note").toUpperCase()}</em>
                    <span>{doc.name}</span>
                  </button>
                  <button
                    type="button"
                    className="pw-rag-pill-remove"
                    aria-label={`Remove ${doc.name} from context`}
                    onClick={() => removeAssistantDoc(doc.id)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
              {attachedDocs.length > 1 && (
                <button
                  type="button"
                  className="pw-rag-clear"
                  onClick={() => setAssistantDocs([])}
                >
                  Clear all
                </button>
              )}
            </div>
          </div>
        )}
        {attachedImages.length > 0 && (
          <div className="pw-attach-list">
            {attachedImages.map((im) => (
              <div className="pw-attach-preview" key={im.id}>
                <img src={im.dataUrl} alt={im.name} />
                <span>{im.name}</span>
                <IconButton
                  label={`Remove ${im.name}`}
                  type="button"
                  onClick={() =>
                    setAttachedImages((prev) => prev.filter((x) => x.id !== im.id))
                  }
                >
                  <X size={14} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: "none" }}
          onChange={(e) => {
            if (e.target.files?.length) {
              setHubTab("chat");
              handleImageFiles(e.target.files);
            }
            e.target.value = "";
          }}
        />
        <div className="pw-composer-box">
          <label className="pw-sr-only" htmlFor="pw-chat">
            Ask {name}
          </label>
          <textarea
            id="pw-chat"
            placeholder={
              attachedDocs.length > 0
                ? `Ask ${name} about ${attachedDocs.length === 1 ? `“${attachedDocs[0].name}”` : `these ${attachedDocs.length} documents`}…`
                : `Message ${name}…`
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows="2"
            onPaste={(e) => {
              const items = e.clipboardData?.items || [];
              const pastedImages = [];
              for (const item of items) {
                if (item.type.startsWith("image/")) {
                  const file = item.getAsFile();
                  if (file) pastedImages.push(file);
                }
              }
              if (pastedImages.length) {
                e.preventDefault();
                setHubTab("chat");
                handleImageFiles(pastedImages);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                setHubTab("chat");
                request(text);
              }
            }}
          />
          <div className="pw-composer-actions">
            <IconButton
              label="Attach documents from App Drive"
              type="button"
              className={docPickerOpen || attachedDocs.length > 0 ? "pw-rag-attached-btn" : ""}
              disabled={thinking}
              onClick={() => {
                setHubTab("chat");
                setDocPickerOpen((v) => !v);
              }}
            >
              <FileText size={19} />
            </IconButton>
            <IconButton
              label="Attach image"
              type="button"
              disabled={thinking}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={19} />
            </IconButton>
            <IconButton
              label="Send message"
              type="submit"
              className="pw-send-btn"
              disabled={(!text.trim() && attachedImages.length === 0 && attachedDocs.length === 0) || thinking}
            >
              <Send size={18} />
            </IconButton>
          </div>
        </div>
        <small>
          {aiAvailable
            ? aiEngine === "kosmos"
              ? `Kosmos (${providers.kosmosModel}) · Always asks before saving`
              : `${providers.aiCloudProvider} (${providers.aiCloudModel}) · Always asks before saving`
            : "Built-in helper · Always asks before saving"}
        </small>
      </form>
    </aside>
  );
}
