import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { X, RotateCcw, Sparkles, Plus, FileText } from "lucide-react";
import { useStore } from "./Store";
import { TODAY, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";
import { IconButton } from "./ui";
import { SPRING_SHEET, FADE_FAST } from "../lib/motion";
import {
  resolvePageContext,
  getProposalHeading,
  getResultDestination,
  getAreaMetaForType,
  inferTargetFromPrompt,
  extractBatchTasksLocal,
} from "./assistant/assistantContext";
import AssistantMessages from "./assistant/AssistantMessages";
import AssistantProposalCard from "./assistant/AssistantProposalCard";
import AssistantComposer from "./assistant/AssistantComposer";

export default function Assistant({ embedded = false, onClose } = {}) {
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
    setProviders,
  } = useStore();

  const navigate = useNavigate();
  const location = useLocation();

  const [text, setText] = useState("");
  const [attachedImages, setAttachedImages] = useState([]);
  const [docPickerOpen, setDocPickerOpen] = useState(false);
  const [docPickerMode, setDocPickerMode] = useState("drive");
  const [tempDocs, setTempDocs] = useState([]);
  const [docQuery, setDocQuery] = useState("");
  const [pickerFolder, setPickerFolder] = useState("");
  const [switchingEngine, setSwitchingEngine] = useState(false);

  const [messages, setMessages] = useState([]);
  const [proposal, setProposal] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState(null);

  const scroll = useRef(null);
  const timeout = useRef(null);
  const spectateClearTimer = useRef(null);

  useEffect(
    () => () => {
      clearTimeout(timeout.current);
      clearTimeout(spectateClearTimer.current);
    },
    [],
  );

  const isOpen = embedded || Boolean(assistant);

  useEffect(() => {
    if (isOpen) {
      scroll.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isOpen, messages, proposal, thinking, result]);
  const isOffline = Boolean(data?.settings?.offline);
  const libraryFiles = (data?.files || []).filter((f) => !f.deleted);
  const attachedDocs = assistantDocs
    .map((docId) => libraryFiles.find((f) => f.id === docId))
    .filter(Boolean);

  const pageContext = resolvePageContext(location.pathname, data, attachedDocs);
  // Preserve backend companion contract ("max" | "badi") transparently
  const companionKey =
    assistant === "badi"
      ? "badi"
      : assistant === "max"
        ? "max"
        : pageContext.companionKey;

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
  const aiAvailable = Boolean(serverConnected && !isOffline && aiEngine);

  const pickerFiles = libraryFiles.filter((f) => {
    const q = docQuery.trim().toLowerCase();
    if (!q) return true;
    return `${f.name} ${f.folder || ""} ${f.type || ""}`
      .toLowerCase()
      .includes(q);
  });

  function navigateFromAssistant(path) {
    if (!path) return;
    navigate(path);
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      if (onClose) onClose();
      else setAssistant(null);
    }
  }

  function toggleAttachedDoc(docId) {
    setAssistantDocs((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId],
    );
  }

  async function handleSwitchEngine(nextMode) {
    if (switchingEngine) return;
    setSwitchingEngine(true);
    try {
      const res = await api.saveAiConfig({ mode: nextMode });
      if (res?.data?.providers) {
        setProviders(res.data.providers);
      }
      notify(
        nextMode === "cloud" ? "Switched to Cloud AI." : "Switched to Kosmos (Local).",
      );
    } catch (err) {
      notify(err.message || "Could not switch AI engine.");
    } finally {
      setSwitchingEngine(false);
    }
  }

  function handleImageFiles(fileList) {
    const incoming = [...(fileList || [])].filter(Boolean);
    if (!incoming.length) return;
    for (const file of incoming) {
      if (!file.type.startsWith("image/")) {
        notify(
          `${file.name || "File"}: please select an image file (PNG, JPG, WebP, or GIF).`,
        );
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
    if (followCompanion && meta.path && location.pathname !== meta.path) {
      navigate(meta.path);
    }
    setCompanionActivity({
      phase: "review",
      actionLabel: `Prepared "${nextProposal.title || nextProposal.name || nextProposal.food || getProposalHeading(nextProposal)}" in ${meta.area}. Review to save.`,
      targetPath: meta.path,
      targetArea: meta.area,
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
    if ((!promptText && imgs.length === 0 && activeDocs.length === 0) || thinking)
      return;

    const tempContextBlock = tempDocs.length
      ? `\n\n[Temporary imported files — do NOT save to Library unless explicitly asked]\n` +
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
        text: promptText || effectivePrompt,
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
    setThinking(true);

    const guessed = inferTargetFromPrompt(effectivePrompt);
    if (followCompanion && guessed?.path && location.pathname !== guessed.path) {
      navigate(guessed.path);
    }
    setCompanionActivity({
      phase: "analyzing",
      actionLabel:
        imgs.length > 0
          ? `Analyzing ${imgs.length === 1 ? "attached image" : `${imgs.length} attached images`}…`
          : activeDocs.length > 0
            ? `Reading ${activeDocs.length} attached ${activeDocs.length === 1 ? "document" : "documents"}…`
            : guessed
              ? `Checking ${guessed.area}…`
              : "Analyzing request…",
      targetPath: guessed?.path || location.pathname,
      targetArea:
        activeDocs.length > 0
          ? "Library Documents"
          : guessed?.area || pageContext.label,
      steps: [
        {
          label:
            imgs.length > 0
              ? imgs.length === 1
                ? "Reading image"
                : `Reading ${imgs.length} images`
              : activeDocs.length > 0
                ? `Reading ${activeDocs.length} doc${activeDocs.length === 1 ? "" : "s"}`
                : "Analyzing prompt",
          status: "active",
        },
        {
          label: guessed ? `Inspecting ${guessed.area}` : "Searching documents",
          status: "pending",
        },
        { label: "Preparing answer", status: "pending" },
      ],
    });

    const documentIds = activeDocs
      .filter((d) => !d.temporary)
      .map((d) => d.id);
    const documentDrafts = {};
    for (const d of activeDocs) {
      if (!d.temporary && typeof drafts?.[d.id] === "string") {
        documentDrafts[d.id] = drafts[d.id];
      }
    }

    if (serverConnected && !isOffline) {
      try {
        const res = await api.proposeAssistantAction({
          text: effectivePrompt,
          companion: companionKey,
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
                  _sourceDocs: activeDocs
                    .filter((d) => !d.temporary)
                    .map((d) => ({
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
        setCompanionActivity(null);
        setMessages((m) => [
          ...m,
          { role: "assistant", text: err.message || "Request failed." },
        ]);
        return;
      }
    }

    // Offline / built-in fallback
    timeout.current = setTimeout(() => {
      setThinking(false);
      const v = effectivePrompt;
      const applyProposal = (nextProp) => {
        setProposal(nextProp);
        spectateProposal(nextProp);
      };

      if (
        activeDocs.length > 0 &&
        !/\b(add|create|make|schedule|delete|remove|log|start)\b/i.test(v)
      ) {
        const excerpts = activeDocs.map((doc) => {
          const raw =
            typeof drafts?.[doc.id] === "string"
              ? drafts[doc.id]
              : String(doc.content || "");
          const clean = raw
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim();
          const snippet = clean
            ? clean.length > 240
              ? `${clean.slice(0, 237)}…`
              : clean
            : "(Empty document)";
          return `• ${doc.name}: ${snippet}`;
        });
        setCompanionActivity(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: `Here is what I read from ${activeDocs.map((d) => `“${d.name}”`).join(", ")}:\n\n${excerpts.join("\n\n")}`,
            sources: activeDocs
              .filter((d) => !d.temporary)
              .map((d) => ({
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
        const docs = libraryFiles;
        setCompanionActivity(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: docs.length
              ? `You currently have ${docs.length} ${docs.length === 1 ? "document" : "documents"} in your library. Select any row to open it.`
              : "Your document library is empty. Ask me to draft a note anytime.",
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
            text: "Review the nutrition entry below before logging it to your diary.",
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
            text: "Review your body measurement check-in before saving.",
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
            text: "Here is a workout preset you can review and save.",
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
        const firstPreset = (data?.presets || []).find((p) => !p.archived);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: firstPreset
              ? "Review the saved workout preset below to start your session."
              : "You don't have a saved workout preset yet. Confirm below to open Workout Presets.",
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
            text: "Review the document title, folder, and draft content before saving.",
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
            text: "Review this multi-step project plan before adding it to Plan → Projects.",
          },
        ]);
        applyProposal({
          type: "project",
          title: "Semester Capstone Project",
          description: "Structured milestones from planning to launch.",
          color: "#007AFF",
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
            text: "Review this reusable routine template before saving.",
          },
        ]);
        applyProposal({
          type: "routine",
          title: "Morning Focus Routine",
          repeat: "Daily",
          steps: [
            { title: "Hydrate and stretch", minutes: 10 },
            { title: "Review today's priorities", minutes: 10 },
            { title: "First deep work block", minutes: 45 },
          ],
        });
      } else if (/japan|trip|goal|bucket/i.test(v)) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Review this goal plan before saving. Target date is optional.",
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
              text: `Split into ${batchItems.length} separate tasks. Review or edit them below before saving.`,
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
              text: "Review the task details below before adding it to your workspace.",
            },
          ]);
          applyProposal({
            type: "task",
            title: /csit/i.test(v)
              ? "Review CSIT340 notes"
              : v
                  .replace(
                    /^(?:(?:max|badi|ai),?\s*)?(?:please\s*)?(?:add|create|make|schedule)\s+(?:a\s+)?(?:task\s+(?:for|to)\s+)?/i,
                    "",
                  )
                  .trim() || "Review notes",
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
            text: "I can create tasks, batch schedules, projects, routines, documents, bucket-list goals, workout presets, meals, and body check-ins. Ask anything or attach a file or screenshot.",
          },
        ]);
      }
    }, 300);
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
      phase: "working",
      actionLabel: `Saving "${workingLabel}" in ${initialMeta.area}…`,
      targetPath: initialMeta.path,
      targetArea: initialMeta.area,
      steps: [
        { label: "Analyzed request", status: "done" },
        { label: `Opened ${initialMeta.area}`, status: "done" },
        { label: "Saving to workspace", status: "active" },
      ],
    });

    const finishSpectating = (dest) => {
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
        phase: "done",
        actionLabel: `${dest.title} (${finalMeta.area})`,
        targetPath: dest.path,
        targetArea: finalMeta.area,
        steps: [
          { label: "Analyzed request", status: "done" },
          { label: `Navigated to ${finalMeta.area}`, status: "done" },
          { label: "Saved to workspace", status: "done" },
        ],
      });
      spectateClearTimer.current = setTimeout(() => {
        setCompanionActivity(null);
      }, 4500);
    };

    if (p.type === "workout") {
      if (activeWorkout) {
        notify("A workout is already active. Finish or resume it first.");
        setCompanionActivity(null);
        return;
      }
      const preset = (data?.presets || []).find((item) => item.id === p.presetId);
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
      notify("Workout session started");
      const workoutDest = {
        title: "Workout session is ready",
        path: "/lifestyle/workouts",
        workout: true,
        proposalId: p.id,
      };
      setResult(workoutDest);
      setProposal(null);
      finishSpectating(workoutDest);
      return;
    }

    // Deduplicate tasks before confirming (both server & local fallback)
    const existingTaskTitles = new Set(
      (data?.tasks || [])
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
          {
            role: "assistant",
            text: `“${p.title}” is already in your Tasks list, so I skipped creating a duplicate.`,
          },
        ]);
        finishSpectating(getResultDestination("task", null));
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
        notify(
          `All ${skippedDuplicates} proposed tasks already exist — skipped duplicates.`,
        );
        setProposal(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Those tasks are already in your Tasks list, so I skipped creating duplicates.",
          },
        ]);
        finishSpectating(getResultDestination("tasks_batch", null));
        return;
      }
      p = { ...p, items: dedupedItems };
    }

    // Prepare reference image files if user chose Yes
    let savedImageFiles = [];
    if (
      (p.type === "task" ||
        p.type === "tasks_batch" ||
        p.type === "task_update") &&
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
        ...savedImageFiles.map((f) => ({
          id: f.id,
          name: f.name,
          type: "image",
        })),
        ...(p._sourceDocs || []),
      ];
      p = { ...p, attachments: refAttachments };
    }

    if (p.id && serverConnected && !isOffline) {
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
            (data?.tasks || []).find(
              (t) =>
                !t.archived &&
                t.title.toLowerCase() ===
                  String(
                    confirmPayload.originalTitle || confirmPayload.title || "",
                  ).toLowerCase(),
            ) || (data?.tasks || []).find((t) => !t.archived);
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
        if (p.type === "tasks_batch" && !data?.profile?.quiet) {
          const addedCount = (p.items || []).filter((i) =>
            i?.title?.trim(),
          ).length;
          const totalTasksNow = (
            res.data?.workspace?.tasks ||
            data?.tasks ||
            []
          ).filter(
            (t) => !t.archived && !["Completed", "Skipped"].includes(t.status),
          ).length;
          setCompanionMoment({
            id: `batch-added-${uid()}`,
            kind: "created",
            tone: "cobalt",
            eyebrow: "Batch tasks created",
            title: `${addedCount} tasks added`,
            message: `Added ${addedCount} tasks in one go and synced them to your workspace.`,
            stats: [
              { label: "Added now", value: String(addedCount) },
              { label: "Open tasks", value: String(totalTasksNow) },
            ],
            primaryAction: { label: "View Tasks", path: "/plan/tasks" },
            secondaryAction: { label: "Done", closeOnly: true },
          });
        }
        const dest = getResultDestination(p.type, res.data?.resultEntityId);
        setResult({
          ...dest,
          proposalId: p.id,
        });
        setProposal(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text:
              skippedDuplicates > 0
                ? `Saved to your workspace (skipped ${skippedDuplicates} duplicate ${skippedDuplicates === 1 ? "task" : "tasks"}).`
                : "Saved to your workspace. You can open it directly or undo anytime.",
          },
        ]);
        finishSpectating(dest);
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
        notes: p.notes || "Created from a reviewed AI proposal.",
        checklist: [],
      };
      commit(
        "AI added a task",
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
          notes: "Created from a reviewed AI batch proposal.",
          checklist: [],
        }));
      commit(
        `AI added ${newTasks.length} tasks`,
        (d) => ({ ...d, tasks: [...d.tasks, ...newTasks] }),
        "/plan/tasks",
      );
      if (!data?.profile?.quiet) {
        setCompanionMoment({
          id: `batch-added-local-${uid()}`,
          kind: "created",
          tone: "cobalt",
          eyebrow: "Batch tasks created",
          title: `${newTasks.length} tasks added`,
          message: `Added ${newTasks.length} tasks to your workspace in one go.`,
          stats: [
            { label: "Added now", value: String(newTasks.length) },
            {
              label: "Open tasks",
              value: String(
                (data?.tasks || []).filter(
                  (t) =>
                    !t.archived && !["Completed", "Skipped"].includes(t.status),
                ).length + newTasks.length,
              ),
            },
          ],
          primaryAction: { label: "View Tasks", path: "/plan/tasks" },
          secondaryAction: { label: "Done", closeOnly: true },
        });
      }
    } else if (p.type === "task_complete" && p.taskId) {
      commit(
        "AI completed a task",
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
        "AI updated a task",
        (d) => ({
          ...d,
          folders:
            savedImageFiles.length > 0 &&
            !(d.folders || []).includes("conversation_assets")
              ? [...(d.folders || []), "conversation_assets"]
              : d.folders,
          files:
            savedImageFiles.length > 0
              ? [...(d.files || []), ...savedImageFiles]
              : d.files,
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
                  checklist: Array.isArray(p.checklist)
                    ? p.checklist
                    : t.checklist,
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
        "AI deleted a task",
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
        color: p.color || "#007AFF",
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
        "AI created a project",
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
        "AI created a routine",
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
        source: "AI draft",
        content: p.content || "",
        modified: TODAY,
        lastOpenedAt: new Date().toISOString(),
      };
      commit(
        "AI drafted a document",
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
        "AI logged a meal",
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
        "AI logged a check-in",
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
        "AI created a workout preset",
        (d) => ({ ...d, presets: [...d.presets, preset] }),
        "/lifestyle/workout-presets",
      );
    } else if (p.type === "goal") {
      const goal = {
        id: uid(),
        title: p.title,
        category: p.category || "Travel",
        description: "A structured plan ready to make your own.",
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
        "AI added a goal and linked task",
        (d) => ({ ...d, goals: [...d.goals, goal], tasks: [...d.tasks, task] }),
        "/goals/bucket-list",
      );
    }

    setResult(dest);
    setProposal(null);
    setMessages((m) => [
      ...m,
      {
        role: "assistant",
        text: "Saved. Your change can be undone anytime.",
      },
    ]);
    finishSpectating(dest);
  }

  async function handleUndoResult() {
    if (!result) return;
    if (result.workout) {
      setActiveWorkout(null);
    } else if (result.proposalId && serverConnected && !isOffline) {
      try {
        const res = await api.undoAssistantAction(result.proposalId);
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
  }

  function restartConversation() {
    clearTimeout(timeout.current);
    clearTimeout(spectateClearTimer.current);
    setThinking(false);
    setConfirming(false);
    setMessages([]);
    setProposal(null);
    setResult(null);
    setText("");
    setAttachedImages([]);
    setTempDocs([]);
    setCompanionActivity(null);
    notify("Conversation restarted");
  }

  const firstName = (data?.profile?.name || "there").split(" ")[0];
  const isCurrentDocAttached = Boolean(
    pageContext.activeDoc && assistantDocs.includes(pageContext.activeDoc.id),
  );

  const canToggleEngine =
    !isOffline &&
    !providers?.aiManagedByHost &&
    Boolean(providers?.cloudAiConfigured) &&
    Boolean(providers?.kosmosConfigured);

  const engineLabel = isOffline
    ? "Offline"
    : aiAvailable
      ? aiEngine === "kosmos"
        ? "Kosmos"
        : (providers?.aiCloudProvider || providers?.aiProvider || "Cloud AI")
            .toString()
            .replace(/^./, (c) => c.toUpperCase())
      : "Built-in";

  const engineDotClass = isOffline ? "offline" : aiAvailable ? "" : "builtin";

  useEffect(() => {
    if (!isOpen || embedded) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (onClose) onClose();
        else setAssistant(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, embedded, onClose, setAssistant]);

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

  const assistantBody = (
    <>
      <div className="pw-assistant-transcript">
        <AssistantMessages
          firstName={firstName}
          pageContext={pageContext}
          messages={messages}
          thinking={thinking}
          proposal={proposal}
          result={result}
          onSelectPrompt={(prompt) => request(prompt)}
          onNavigate={navigateFromAssistant}
          onUndoResult={handleUndoResult}
        />

        <AssistantProposalCard
          proposal={proposal}
          setProposal={setProposal}
          data={data}
          confirming={confirming}
          isConfirmDisabled={isConfirmDisabled}
          onConfirm={confirm}
          onCancel={() => {
            setProposal(null);
            setCompanionActivity(null);
            setMessages((m) => [
              ...m,
              {
                role: "assistant",
                text: "No changes made. You can adjust and try again anytime.",
              },
            ]);
          }}
        />

        <div ref={scroll} />
      </div>

      <AssistantComposer
        text={text}
        setText={setText}
        thinking={thinking}
        docPickerOpen={docPickerOpen}
        setDocPickerOpen={setDocPickerOpen}
        docPickerMode={docPickerMode}
        setDocPickerMode={setDocPickerMode}
        docQuery={docQuery}
        setDocQuery={setDocQuery}
        pickerFolder={pickerFolder}
        setPickerFolder={setPickerFolder}
        folders={data?.folders}
        libraryFiles={libraryFiles}
        pickerFiles={pickerFiles}
        assistantDocs={assistantDocs}
        attachedDocs={attachedDocs}
        tempDocs={tempDocs}
        setTempDocs={setTempDocs}
        attachedImages={attachedImages}
        setAttachedImages={setAttachedImages}
        onToggleAttachedDoc={toggleAttachedDoc}
        onRemoveAttachedDoc={removeAssistantDoc}
        onClearAttachedDocs={() => setAssistantDocs([])}
        onOpenDoc={navigateFromAssistant}
        onHandleImageFiles={handleImageFiles}
        onSubmit={(val) => request(val)}
      />
    </>
  );

  if (embedded) {
    return assistantBody;
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            key="pw-assistant-backdrop"
            className="pw-assistant-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE_FAST}
            onClick={() => (onClose ? onClose() : setAssistant(null))}
            aria-hidden="true"
          />

          <motion.aside
            key="pw-assistant-floating"
            className="pw-assistant"
            aria-label="Folio AI"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={SPRING_SHEET}
          >
            <span className="pw-assistant-sheet-grabber" aria-hidden="true" />

            <header className="pw-assistant-header">
              <div className="pw-assistant-identity">
                <Sparkles
                  size={14}
                  className="pw-assistant-glyph-inline"
                  aria-hidden="true"
                />
                <h2>Folio AI</h2>
                <span className="pw-assistant-context-chip" title={pageContext.pillLabel}>
                  {pageContext.activeDoc && <FileText size={11} aria-hidden="true" />}
                  <span>{pageContext.pillLabel}</span>
                </span>
                {pageContext.activeDoc && !isCurrentDocAttached && (
                  <button
                    type="button"
                    className="pw-assistant-attach-mini"
                    onClick={() => toggleAttachedDoc(pageContext.activeDoc.id)}
                    title={`Attach ${pageContext.activeDoc.name} to AI context`}
                    aria-label={`Attach ${pageContext.activeDoc.name}`}
                  >
                    <Plus size={11} />
                  </button>
                )}
              </div>

              <div className="pw-assistant-header-actions">
                <button
                  type="button"
                  className="pw-assistant-engine-mini"
                  disabled={switchingEngine}
                  onClick={() => {
                    if (canToggleEngine) {
                      handleSwitchEngine(aiEngine === "kosmos" ? "cloud" : "kosmos");
                    } else {
                      navigateFromAssistant("/settings?section=ai");
                    }
                  }}
                  title={
                    canToggleEngine
                      ? `${engineLabel} — click to switch engine`
                      : `${engineLabel} — configure in Settings`
                  }
                >
                  <span
                    className={`pw-assistant-engine-dot ${engineDotClass}`}
                    aria-hidden="true"
                  />
                  <span>{switchingEngine ? "…" : engineLabel}</span>
                </button>

                <IconButton
                  label="Restart conversation"
                  size="sm"
                  onClick={restartConversation}
                  disabled={
                    !messages.length &&
                    !proposal &&
                    !result &&
                    !text &&
                    !attachedImages.length
                  }
                >
                  <RotateCcw size={13} />
                </IconButton>
                <IconButton
                  label="Close Folio AI"
                  size="sm"
                  onClick={() => (onClose ? onClose() : setAssistant(null))}
                >
                  <X size={15} />
                </IconButton>
              </div>
            </header>

            {assistantBody}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
