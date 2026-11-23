import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  X,
  Send,
  ArrowRight,
  Check,
  RotateCcw,
  RefreshCw,
  ImagePlus,
  Trash2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useStore } from "./Store";
import { TODAY, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";
import { Button, IconButton, Badge, Field, Select, Mascot } from "./ui";

function getProposalCostume(dog, proposal) {
  if (!proposal) return null;
  switch (proposal.type) {
    case "task":
    case "tasks_batch":
    case "task_complete":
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
  if (pathname.startsWith("/workspace/notes-library"))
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
      return {
        title:
          type === "tasks_batch"
            ? "Tasks saved to Neon workspace"
            : type === "task_complete"
              ? "Task marked completed"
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
          : "/workspace/notes-library",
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

function getQuickPrompts(dog, pathname) {
  if (dog === "badi") {
    if (pathname.startsWith("/lifestyle/nutrition")) {
      return [
        "Log chicken & rice bowl for lunch (580 kcal, 42g protein)",
        "Create a 20-minute no-equipment home workout preset",
        "Log my body check-in (70 kg, 172 cm)",
      ];
    }
    return [
      "Create a 20-minute home workout preset",
      "Log grilled salmon & rice for dinner (620 kcal, 45g protein)",
      "Start my Home Workout",
    ];
  }
  if (pathname.startsWith("/workspace/")) {
    return [
      "Draft a structured study guide note in Personal",
      "Create a 4-step project plan for my semester capstone",
      "Add a recurring study task every weekday at 7 PM",
    ];
  }
  if (pathname.startsWith("/goals/")) {
    return [
      "Help me plan a Japan trip",
      "Create a daily morning routine with 3 steps",
      "Draft a bucket-list planning note",
    ];
  }
  return [
    "Add Review CSIT340 notes every weekday at 7 PM for 45 min",
    "Draft a Markdown study note in Projects",
    "Create a 4-step project plan",
    "Help me plan a Japan trip",
  ];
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
          : "/workspace/notes-library",
        area: entityId ? "Workspace → Editor" : "Workspace → Notes",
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
    setCompanionActivity,
    followCompanion,
    setFollowCompanion,
    data,
    setData,
    commit,
    undo,
    activeWorkout,
    setActiveWorkout,
    notify,
    serverConnected,
    providers,
    setProviders,
  } = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [text, setText] = useState("");
  const [attachedImage, setAttachedImage] = useState(null);
  const [messages, setMessages] = useState([]);
  const [proposal, setProposal] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [result, setResult] = useState(null);
  const scroll = useRef(null);
  const fileInputRef = useRef(null);
  const timeout = useRef(null);
  const spectateClearTimer = useRef(null);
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

  function handleImageFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      notify("Please select an image file (PNG, JPG, WebP, or GIF).");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      notify("Image must be under 8 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
      if (!match) return;
      setAttachedImage({
        name: file.name || "attached-image.png",
        mimeType: match[1],
        base64: match[2],
        dataUrl,
      });
    };
    reader.readAsDataURL(file);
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
    const img = imageOverride || attachedImage;
    const promptText = String(value || "").trim();
    if ((!promptText && !img) || thinking) return;
    clearTimeout(spectateClearTimer.current);
    setMessages((m) => [
      ...m,
      {
        role: "user",
        text: promptText || "Analyze this image.",
        image: img?.dataUrl || null,
        imageName: img?.name || null,
      },
    ]);
    setText("");
    setAttachedImage(null);
    setProposal(null);
    setResult(null);
    setHasError(false);
    setThinking(true);

    const guessed = inferTargetFromPrompt(promptText);
    if (followCompanion && guessed?.path && location.pathname !== guessed.path) {
      navigate(guessed.path);
    }
    setCompanionActivity({
      dog,
      phase: "analyzing",
      actionLabel: img
        ? `${name} is analyzing your attached image…`
        : guessed
          ? `${name} is checking ${guessed.area} and preparing a plan…`
          : `${name} is thinking through your request…`,
      targetPath: guessed?.path || location.pathname,
      targetArea: guessed?.area || "Personal Workspace",
      mascotPath: `${dog}/poses/${dog}_pose_thinking_01.png`,
      steps: [
        { label: img ? "Reading image" : "Analyzing prompt", status: "active" },
        { label: guessed ? `Inspecting ${guessed.area}` : "Checking workspace", status: "pending" },
        { label: "Preparing action", status: "pending" },
      ],
    });

    if (serverConnected && !data.settings.offline) {
      try {
        const res = await api.proposeAssistantAction({
          text: promptText,
          companion: dog,
          ...(img ? { image: img } : {}),
        });
        setThinking(false);
        setMessages((m) => [
          ...m,
          { role: "assistant", text: res.data.reply },
        ]);
        if (res.data.proposal) {
          setProposal(res.data.proposal);
          spectateProposal(res.data.proposal);
        } else {
          setCompanionActivity(null);
        }
        return;
      } catch (err) {
        if (err.code === "AI_PROVIDER_ERROR") {
          setThinking(false);
          setHasError(true);
          setCompanionActivity(null);
          setMessages((m) => [
            ...m,
            { role: "assistant", text: err.message },
          ]);
          return;
        }
        // Fallback to local deterministic parser when server is unreachable
      }
    }

    timeout.current = setTimeout(() => {
      setThinking(false);
      const v = promptText;
      const applyProposal = (nextProp) => {
        setProposal(nextProp);
        spectateProposal(nextProp);
      };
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
      } else if (/task|csit|review|weekday|study|recurr|add/i.test(v)) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Here’s the task I can add to your workspace. Have a look at the details first.",
          },
        ]);
        applyProposal({
          type: "task",
          title: "Review CSIT340 notes",
          date: TODAY,
          time: "19:00",
          duration: 45,
          priority: "Medium",
          project: "Personal",
          repeat: "Weekdays",
          reminder: "10 minutes before",
          notes: "",
        });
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
    const p = proposal;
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

    if (p.id && serverConnected && !data.settings.offline) {
      setConfirming(true);
      try {
        const res = await api.confirmAssistantAction(p.id, p);
        if (res.data?.workspace) {
          setData((prev) => ({ ...prev, ...res.data.workspace }));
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
            text: "All set! Saved to Neon Postgres—you can open it directly or undo anytime.",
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
    setAttachedImage(null);
    setCompanionActivity(null);
    notify("Conversation restarted");
  }

  const quickPrompts = getQuickPrompts(dog, location.pathname);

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
                ? "Workouts, nutrition & wellbeing"
                : "Plans, projects, notes & goals"}
            </span>
          </div>
        </div>
        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          <IconButton
            label="Restart conversation"
            onClick={restartConversation}
            disabled={
              !messages.length && !proposal && !result && !text && !attachedImage
            }
          >
            <RotateCcw size={17} />
          </IconButton>
          <IconButton label="Close assistant" onClick={() => setAssistant(null)}>
            <X size={19} />
          </IconButton>
        </div>
      </header>
      <div className="pw-assistant-meta">
        <button
          title="Switch between Cloud AI and your local Kosmos AI"
          onClick={async () => {
            const nextMode =
              providers?.aiMode === "kosmos" ? "cloud" : "kosmos";
            try {
              const res = await api.saveAiConfig({ mode: nextMode });
              if (res?.data?.providers) {
                setProviders(res.data.providers);
              }
              notify(
                nextMode === "kosmos"
                  ? "Max & Badi switched to Kosmos (Local AI)"
                  : "Max & Badi switched to Cloud AI",
              );
            } catch (err) {
              notify(err.message);
            }
          }}
        >
          {providers?.aiMode === "kosmos"
            ? `Kosmos (${providers?.kosmosModel || "kosmos"})`
            : `Cloud (${providers?.aiCloudModel || providers?.aiModel || "gemini"})`}{" "}
          <RefreshCw size={12} />
        </button>
        <button
          title="Automatically follow Max & Badi to where they are working"
          onClick={() => {
            setFollowCompanion((v) => !v);
            notify(
              followCompanion
                ? "Live spectating follow paused"
                : "Live spectating follow enabled",
            );
          }}
        >
          {followCompanion ? <Eye size={12} /> : <EyeOff size={12} />}{" "}
          {followCompanion ? "Follow: On" : "Follow: Off"}
        </button>
        <button
          onClick={() => {
            setAssistant(dog === "max" ? "badi" : "max");
            setMessages([]);
            setProposal(null);
            setResult(null);
            setHasError(false);
            setCompanionActivity(null);
          }}
        >
          {dog === "max" ? "Badi" : "Max"} <RefreshCw size={12} />
        </button>
      </div>
      <div className="pw-assistant-transcript">
        <div className="pw-assistant-greeting">
          {messages.length === 0 && (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                marginBottom: "10px",
              }}
            >
              <Mascot
                path={
                  routeCostume || "duo/duo_welcome_01.png"
                }
                alt="Max and Badi welcome"
                style={{
                  width: "104px",
                  height: "104px",
                  objectFit: "contain",
                  borderRadius: "14px",
                }}
              />
            </div>
          )}
          <h3>
            Hi, {(data.profile.name || "Jon").split(" ")[0]}. A little help?
          </h3>
          <p>
            {dog === "badi"
              ? "We can build workouts, log meals or food photos, track measurements, and keep your streaks steady."
              : "We can schedule tasks, scan assignment screenshots, build projects & routines, draft notes, and plan goals."}
          </p>
          <small>
            {providers?.aiConfigured
              ? `Shared AI API (${providers.aiProvider} · ${providers.aiModel}) · 11 workspace actions with confirmation.`
              : "Deterministic command parser · Configure AI in Settings → Companions & AI."}
          </small>
        </div>
        <div className="pw-quick-prompts">
          {quickPrompts.map((p) => (
            <button key={p} disabled={thinking} onClick={() => request(p)}>
              {p}
              <ArrowRight size={15} />
            </button>
          ))}
        </div>
        {messages.map((m, i) => (
          <div key={i} className={`pw-chat-message ${m.role}`}>
            <small>{m.role === "user" ? "You" : name}</small>
            {m.image && (
              <img
                src={m.image}
                alt={m.imageName || "Attached image"}
                style={{
                  maxWidth: "100%",
                  maxHeight: "220px",
                  borderRadius: "10px",
                  marginBottom: "8px",
                  objectFit: "contain",
                  display: "block",
                }}
              />
            )}
            <p>{m.text}</p>
          </div>
        ))}
        {thinking && (
          <div className="pw-thinking" role="status">
            <Mascot
              path={`${dog}/poses/${dog}_pose_thinking_01.png`}
              alt={`${name} thinking`}
              style={{ width: "28px", height: "28px", objectFit: "contain" }}
            />
            {name} is thinking…
            <span />
            <span />
            <span />
          </div>
        )}
        {proposal && (
          <div className="pw-action-proposal">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                marginBottom: "8px",
              }}
            >
              <Mascot
                path={
                  proposalCostume || `${dog}/poses/${dog}_pose_attentive_01.png`
                }
                alt={`${name} ready`}
                style={{
                  width: "48px",
                  height: "48px",
                  objectFit: "contain",
                  borderRadius: "10px",
                  flexShrink: 0,
                }}
              />
              <div>
                <Badge>Review proposed action</Badge>
                <h3 style={{ margin: "4px 0 0" }}>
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
              <div style={{ display: "grid", gap: "8px" }}>
                {(proposal.items || []).map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "grid",
                      gap: "6px",
                      padding: "8px",
                      borderRadius: "10px",
                      border: "1px solid var(--border)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        gap: "6px",
                        alignItems: "center",
                      }}
                    >
                      <input
                        value={item.title}
                        onChange={(e) => {
                          const nextItems = [...proposal.items];
                          nextItems[idx] = { ...item, title: e.target.value };
                          setProposal({ ...proposal, items: nextItems });
                        }}
                        style={{ flex: 1 }}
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
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                    <div className="pw-form-grid">
                      <input
                        type="date"
                        value={item.date || ""}
                        onChange={(e) => {
                          const nextItems = [...proposal.items];
                          nextItems[idx] = { ...item, date: e.target.value };
                          setProposal({ ...proposal, items: nextItems });
                        }}
                      />
                      <input
                        type="time"
                        value={item.time || ""}
                        onChange={(e) => {
                          const nextItems = [...proposal.items];
                          nextItems[idx] = { ...item, time: e.target.value };
                          setProposal({ ...proposal, items: nextItems });
                        }}
                      />
                    </div>
                  </div>
                ))}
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
              style={{
                width: "44px",
                height: "44px",
                objectFit: "contain",
                borderRadius: "8px",
                flexShrink: 0,
              }}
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
        <div ref={scroll} />
      </div>
      <form
        className="pw-assistant-composer"
        onSubmit={(e) => {
          e.preventDefault();
          request(text);
        }}
      >
        {attachedImage && (
          <div
            style={{
              gridColumn: "1 / -1",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "6px 8px",
              borderRadius: "10px",
              background: "var(--surface-2, rgba(128,128,128,0.1))",
              marginBottom: "4px",
            }}
          >
            <img
              src={attachedImage.dataUrl}
              alt={attachedImage.name}
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "6px",
                objectFit: "cover",
              }}
            />
            <span
              style={{
                fontSize: "12px",
                flex: 1,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {attachedImage.name}
            </span>
            <IconButton
              label="Remove attached image"
              type="button"
              onClick={() => setAttachedImage(null)}
            >
              <X size={14} />
            </IconButton>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleImageFile(file);
            e.target.value = "";
          }}
        />
        <label className="pw-sr-only" htmlFor="pw-chat">
          Ask {name}
        </label>
        <textarea
          id="pw-chat"
          placeholder={`Ask ${name} or paste/attach an image…`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows="2"
          onPaste={(e) => {
            const items = e.clipboardData?.items || [];
            for (const item of items) {
              if (item.type.startsWith("image/")) {
                const file = item.getAsFile();
                if (file) {
                  e.preventDefault();
                  handleImageFile(file);
                  break;
                }
              }
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              request(text);
            }
          }}
        />
        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          <IconButton
            label="Attach image"
            type="button"
            disabled={thinking}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={18} />
          </IconButton>
          <IconButton
            label="Send message"
            type="submit"
            disabled={(!text.trim() && !attachedImage) || thinking}
          >
            <Send size={18} />
          </IconButton>
        </div>
        <small>
          {providers?.aiConfigured
            ? `Powered by ${providers.aiProvider} (${providers.aiModel}) · 11 workspace actions & vision`
            : "Deterministic companion · Actions require your confirmation"}
        </small>
      </form>
    </aside>
  );
}
