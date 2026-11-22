import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  X,
  Send,
  ArrowRight,
  Check,
  RotateCcw,
  RefreshCw,
  ImagePlus,
} from "lucide-react";
import { useStore } from "./Store";
import { TODAY, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";
import { Button, IconButton, Badge, Field, Select, Mascot } from "./ui";

export default function Assistant() {
  const {
    assistant,
    setAssistant,
    data,
    setData,
    commit,
    undo,
    activeWorkout,
    setActiveWorkout,
    notify,
    serverConnected,
    providers,
    fetchServerWorkspace,
  } = useStore();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [attachedImage, setAttachedImage] = useState(null);
  const [messages, setMessages] = useState([]);
  const [proposal, setProposal] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [result, setResult] = useState(null);
  const scroll = useRef(null);
  const fileInputRef = useRef(null);
  const timeout = useRef(null);
  useEffect(() => () => clearTimeout(timeout.current), []);
  useEffect(() => {
    scroll.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, proposal, thinking]);
  if (!assistant) return null;
  const dog = assistant;
  const name = dog === "badi" ? "Badi" : "Max";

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

  async function request(value, imageOverride = null) {
    const img = imageOverride || attachedImage;
    const promptText = String(value || "").trim();
    if ((!promptText && !img) || thinking) return;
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
    setThinking(true);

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
        }
        return;
      } catch (err) {
        if (err.code === "AI_PROVIDER_ERROR") {
          setThinking(false);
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
      if (/workout|exercise|badi/i.test(value)) {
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
        setProposal({
          type: "workout",
          title: firstPreset?.title || "Home Workout",
          presetId: firstPreset?.id || "",
        });
      } else if (/japan|trip|goal|bucket/i.test(value)) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "A lovely thing to look forward to. Here’s a plan you can make your own. No date is added unless you choose one.",
          },
        ]);
        setProposal({
          type: "goal",
          title: "Plan a Japan trip",
          date: "",
          milestones: [
            "Plan the route",
            "Set a travel budget",
            "Book flights and stays",
            "Learn everyday Japanese",
          ],
        });
      } else if (/task|csit|review|weekday|study|recurr|add/i.test(value)) {
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "Here’s the study task I can add to your workspace. Have a look at the details first.",
          },
        ]);
        setProposal({
          type: "task",
          title: "Review CSIT340 notes",
          date: TODAY,
          time: "19:00",
          duration: 45,
          repeat: "Weekdays",
          reminder: "10 minutes before",
        });
      } else
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "I’m your workspace companion. Try “Add Review CSIT340 notes every weekday at 7 PM for 45 minutes”, “Help me plan a Japan trip”, or “Start my Home Workout”. You can always use the workspace controls, too.",
          },
        ]);
    }, 350);
  }

  async function confirm() {
    const p = proposal;
    if (p.type === "workout") {
      if (activeWorkout) {
        notify("A workout is already active. Finish or resume it first.");
        return;
      }
      const preset = data.presets.find((item) => item.id === p.presetId);
      if (!preset) {
        notify("Create a workout preset first.");
        navigate("/lifestyle/workout-presets");
        setProposal(null);
        return;
      }
      setActiveWorkout({
        preset: structuredClone(preset),
        startedAt: Date.now(),
        pausedMs: 0,
        sets: {},
      });
      notify("Badi started a workout session");
      setResult({
        title: "Your workout is ready",
        path: "/lifestyle/workouts",
        workout: true,
        proposalId: p.id,
      });
    } else if (p.id && serverConnected && !data.settings.offline) {
      try {
        const res = await api.confirmAssistantAction(p.id, p);
        if (res.data?.workspace) {
          setData((prev) => ({ ...prev, ...res.data.workspace }));
        }
        setResult({
          title:
            p.type === "task"
              ? "Task saved to Neon workspace"
              : "Goal and linked task saved to Neon",
          path: p.type === "task" ? "/plan/tasks" : "/goals/bucket-list",
          proposalId: p.id,
        });
        setProposal(null);
        setMessages((m) => [
          ...m,
          {
            role: "assistant",
            text: "All set. Your change is saved to Neon and can be undone anytime.",
          },
        ]);
        return;
      } catch {
        // Fallback to local commit below
      }
    }

    if (p.type === "task") {
      const task = {
        id: uid(),
        ...p,
        type: undefined,
        status: "To do",
        priority: "Medium",
        project: "University",
        notes: "Created from a reviewed Max proposal.",
        checklist: [],
      };
      commit(
        "Max added a task to your workspace",
        (d) => ({ ...d, tasks: [...d.tasks, task] }),
        "/plan/tasks",
      );
      setResult({ title: "Task added", path: "/plan/tasks" });
    } else if (p.type === "goal") {
      const goal = {
        id: uid(),
        title: p.title,
        category: "Travel",
        description: "A thoughtful plan, ready to make your own.",
        date: p.date,
        status: "Planned",
        milestones: p.milestones
          .filter(Boolean)
          .map((title) => ({ title, done: false })),
        memory: "",
      };
      const task = {
        id: uid(),
        title: "Research a Japan itinerary",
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
        "Max added a goal and linked research task",
        (d) => ({ ...d, goals: [...d.goals, goal], tasks: [...d.tasks, task] }),
        "/goals/bucket-list",
      );
      setResult({
        title: "Goal and linked task added",
        path: "/goals/bucket-list",
      });
    }
    setProposal(null);
    setMessages((m) => [
      ...m,
      {
        role: "assistant",
        text: "All set. Your change is saved and can be undone anytime.",
      },
    ]);
  }

  function restartConversation() {
    clearTimeout(timeout.current);
    setThinking(false);
    setMessages([]);
    setProposal(null);
    setResult(null);
    setText("");
    setAttachedImage(null);
    notify("Conversation restarted");
  }

  return (
    <aside className="pw-assistant" aria-label={`${name} companion`}>
      <header>
        <div className="pw-assistant-identity">
          <Mascot
            path={
              thinking || data.profile.quiet
                ? `${dog}/poses/${dog}_pose_${thinking ? "thinking" : "greeting"}_01.png`
                : `animations/helper-loops/${dog}_helper_idle_loop_01.webp`
            }
            reducedPath={`${dog}/poses/${dog}_pose_greeting_01.png`}
            alt={`Original ${name}`}
          />
          <div>
            <h2>{name}</h2>
            <span>
              {dog === "badi"
                ? "A little everyday encouragement"
                : "A little help with your plans"}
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
              await api.saveAiConfig({ mode: nextMode });
              await fetchServerWorkspace();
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
            ? `Engine: Kosmos Local (${providers?.kosmosModel || "kosmos"})`
            : `Engine: Cloud AI (${providers?.aiCloudModel || providers?.aiModel || "gemini"})`}{" "}
          <RefreshCw size={12} />
        </button>
        <button
          onClick={() => {
            setAssistant(dog === "max" ? "badi" : "max");
            setMessages([]);
            setProposal(null);
            setResult(null);
          }}
        >
          Switch to {dog === "max" ? "Badi" : "Max"} <RefreshCw size={12} />
        </button>
      </div>
      <div className="pw-assistant-transcript">
        <div className="pw-assistant-greeting">
          <h3>Hi, {(data.profile.name || "Jon").split(" ")[0]}. A little help?</h3>
          <p>
            {dog === "badi"
              ? "We can start a workout, or make a little space for your wellbeing."
              : "Let’s turn a thought into a small, doable next step."}
          </p>
          <small>
            {providers?.aiConfigured
              ? `Shared AI API (${providers.aiProvider} · ${providers.aiModel}) · Proposals require your confirmation.`
              : "Deterministic command parser · Configure shared AI_API_KEY in Settings → Companions & AI."}
          </small>
        </div>
        <div className="pw-quick-prompts">
          {(dog === "badi"
            ? ["Start my Home Workout", "Help me plan a Japan trip"]
            : ["Add a recurring study task", "Help me plan a Japan trip"]
          ).map((p) => (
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
            {name} is preparing a proposal…
            <span />
            <span />
            <span />
          </div>
        )}
        {proposal && (
          <div className="pw-action-proposal">
            <Badge>Review proposed action</Badge>
            <h3>
              {proposal.type === "task"
                ? "A recurring study task"
                : proposal.type === "goal"
                  ? "A little plan for Japan"
                  : "Ready for a little movement?"}
            </h3>
            {proposal.type !== "workout" && (
              <Field
                label="Title"
                value={proposal.title}
                onChange={(e) =>
                  setProposal({ ...proposal, title: e.target.value })
                }
              />
            )}
            {proposal.type === "task" && (
              <>
                <div className="pw-form-grid">
                  <Field
                    label="Start date"
                    type="date"
                    value={proposal.date}
                    onChange={(e) =>
                      setProposal({ ...proposal, date: e.target.value })
                    }
                  />
                  <Field
                    label="Time"
                    type="time"
                    value={proposal.time}
                    onChange={(e) =>
                      setProposal({ ...proposal, time: e.target.value })
                    }
                  />
                  <Field
                    label="Minutes"
                    type="number"
                    min="1"
                    max="1440"
                    value={proposal.duration}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        duration: Number(e.target.value),
                      })
                    }
                  />
                  <Select
                    label="Repeat"
                    options={["Weekdays", "Daily", "Weekly", "Never"]}
                    value={proposal.repeat}
                    onChange={(e) =>
                      setProposal({ ...proposal, repeat: e.target.value })
                    }
                  />
                </div>
                <Select
                  label="Reminder"
                  options={["None", "10 minutes before", "30 minutes before"]}
                  value={proposal.reminder}
                  onChange={(e) =>
                    setProposal({ ...proposal, reminder: e.target.value })
                  }
                />
              </>
            )}
            {proposal.type === "goal" && (
              <>
                <Field
                  label="Date (optional)"
                  type="date"
                  value={proposal.date}
                  onChange={(e) =>
                    setProposal({ ...proposal, date: e.target.value })
                  }
                />
                <Field label="Milestones (one per line)">
                  <textarea
                    rows="5"
                    value={proposal.milestones.join("\n")}
                    onChange={(e) =>
                      setProposal({
                        ...proposal,
                        milestones: e.target.value.split("\n"),
                      })
                    }
                  />
                </Field>
                <small>
                  Also creates one unscheduled, linked research task.
                </small>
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
                value={proposal.presetId}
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
                disabled={proposal.type !== "workout" && !proposal.title.trim()}
                onClick={confirm}
              >
                Confirm action
              </Button>
            </div>
          </div>
        )}
        {result && (
          <div className="pw-action-result">
            <Check size={19} />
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
                        setData((prev) => ({ ...prev, ...res.data.workspace }));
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
            ? `Powered by ${providers.aiProvider} (${providers.aiModel}) · Images & actions supported`
            : "Deterministic companion · Actions require your confirmation"}
        </small>
      </form>
    </aside>
  );
}
