import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  FileText,
  Flag,
  FolderKanban,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { useStore } from "../Store";
import { Button, Field, IconButton, Modal, Select } from "../ui";
import { TODAY, uid } from "../../data/fixtures";
import { playSuccess, playDelete, playTap } from "../../lib/soundEffects";
import { FADE_FAST, SPRING_SHEET } from "../../lib/motion";
import {
  createTaskRecord,
  formatTaskForClipboard,
  getDoneColumnId,
  getFirstOpenColumnId,
  normalizeProjectColumns,
  resolveTaskColumnId,
  toggleTaskCompletion,
} from "./planHelpers";

export function FocusTimer({ title, defaultMinutes = 25, onComplete, onClose }) {
  const [minutes, setMinutes] = useState(defaultMinutes);
  const [secondsLeft, setSecondsLeft] = useState(defaultMinutes * 60);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [running]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  return (
    <div className="pw-focus-card">
      <div className="pw-focus-card-head">
        <span className="pw-focus-badge">
          <Timer size={13} /> Focus Session
        </span>
        <IconButton label="Close focus timer" size="sm" onClick={onClose}>
          <X size={14} />
        </IconButton>
      </div>
      <div className="pw-focus-time pw-tabular">
        {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
      </div>
      <p className="pw-focus-title">{title}</p>
      <div className="pw-focus-presets">
        {[15, 25, 45].map((m) => (
          <button
            key={m}
            type="button"
            className={`pw-chip-btn pw-tabular ${minutes === m ? "active" : ""}`}
            onClick={() => {
              setMinutes(m);
              setSecondsLeft(m * 60);
              setRunning(true);
            }}
          >
            {m}m
          </button>
        ))}
      </div>
      <div className="pw-focus-actions">
        <Button
          size="sm"
          icon={running ? Pause : Play}
          onClick={() => setRunning((v) => !v)}
        >
          {running ? "Pause" : "Resume"}
        </Button>
        <Button
          size="sm"
          kind="primary"
          icon={Check}
          onClick={() => {
            playSuccess();
            onComplete?.();
            onClose?.();
          }}
        >
          Complete task
        </Button>
      </div>
    </div>
  );
}

export function TaskInspector({ taskId, onClose }) {
  const { data, commit, update, notify } = useStore();
  const navigate = useNavigate();
  const projects = (data?.projects || []).filter((p) => !p.archived);
  const files = (data?.files || []).filter((f) => !f.deleted);
  const task = (data?.tasks || []).find((t) => t.id === taskId) || null;

  const [subtaskDraft, setSubtaskDraft] = useState("");
  const [focusOpen, setFocusOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const notesRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    const el = notesRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(320, Math.max(88, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
  }, [task?.id, task?.notes]);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  useEffect(() => {
    if (!task) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [task, onClose]);

  const linkedProject = task
    ? projects.find(
        (p) =>
          p.id === task.projectId ||
          (!task.projectId &&
            p.title &&
            String(task.project || "").toLowerCase() ===
              p.title.toLowerCase()),
      ) || null
    : null;

  const projectColumns = linkedProject
    ? normalizeProjectColumns(linkedProject.columns)
    : [];

  const activeColumnId =
    task && linkedProject ? resolveTaskColumnId(task, linkedProject) : "";

  function patch(changes, toastMsg = "") {
    if (!task) return;
    update("tasks", task.id, changes, toastMsg);
  }

  function handleProjectChange(nextProjectId) {
    if (!task) return;
    if (!nextProjectId) {
      patch({ projectId: null, project: "Personal", columnId: "" });
      return;
    }
    const target = projects.find((p) => p.id === nextProjectId);
    if (!target) return;
    const nextCol =
      task.status === "Completed"
        ? getDoneColumnId(target)
        : getFirstOpenColumnId(target);
    patch({
      projectId: target.id,
      project: target.title,
      columnId: nextCol,
    });
  }

  function handleColumnChange(nextColId) {
    if (!task || !linkedProject) return;
    const col = projectColumns.find((c) => c.id === nextColId);
    const isDone = Boolean(col?.done);
    patch({
      columnId: nextColId,
      status: isDone ? "Completed" : "To do",
      completedAt: isDone ? task.completedAt || new Date().toISOString() : null,
    });
  }

  function addSubtask(e) {
    e.preventDefault();
    const label = subtaskDraft.trim();
    if (!label || !task) return;
    playTap();
    patch({
      checklist: [...(task.checklist || []), { id: uid(), text: label, done: false }],
    });
    setSubtaskDraft("");
  }

  function toggleSubtask(idx) {
    if (!task) return;
    playTap();
    const next = (task.checklist || []).map((item, i) =>
      i === idx ? { ...item, done: !item.done } : item,
    );
    patch({ checklist: next });
  }

  function removeSubtask(idx) {
    if (!task) return;
    patch({
      checklist: (task.checklist || []).filter((_, i) => i !== idx),
    });
  }

  function handleToggleDone() {
    if (!task) return;
    const updated = toggleTaskCompletion(task, projects);
    if (updated.status === "Completed") playSuccess();
    else playTap();
    patch(
      {
        status: updated.status,
        completedAt: updated.completedAt,
        columnId: updated.columnId,
      },
      updated.status === "Completed" ? "Task completed" : "Task reopened",
    );
  }

  async function handleCopyTask() {
    if (!task) return;
    const text = formatTaskForClipboard(task);
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      playTap();
      setCopied(true);
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
      notify?.("Task copied to clipboard");
    } catch {
      notify?.("Could not copy task to clipboard");
    }
  }

  function handleDelete() {
    if (!task) return;
    playDelete();
    commit(
      "Task deleted",
      (d) => ({ ...d, tasks: (d.tasks || []).filter((t) => t.id !== task.id) }),
      "/plan/tasks",
    );
    onClose?.();
  }

  const checklist = task?.checklist || [];
  const doneSubs = checklist.filter((c) => c.done).length;

  return (
    <AnimatePresence>
      {task && (
        <div className="pw-task-inspector-layer">
          <motion.div
            key="pw-task-inspector-backdrop"
            className="pw-task-inspector-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE_FAST}
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.aside
            key={`pw-task-inspector-${task.id}`}
            className="pw-task-inspector"
            aria-label="Task details"
            initial={{ opacity: 0, x: 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={SPRING_SHEET}
          >
            <span className="pw-sheet-grabber" aria-hidden="true" />

            <header className="pw-task-inspector-head">
              <button
                type="button"
                className={`pw-task-done-pill ${task.status === "Completed" ? "done" : ""}`}
                onClick={handleToggleDone}
              >
                <span className="pw-check-circle">
                  {task.status === "Completed" && <Check size={11} />}
                </span>
                <span>
                  {task.status === "Completed" ? "Completed" : "Mark done"}
                </span>
              </button>

              <div className="pw-task-inspector-head-actions">
                <IconButton
                  label={copied ? "Copied task" : "Copy task"}
                  size="sm"
                  onClick={handleCopyTask}
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                </IconButton>
                <IconButton
                  label="Start focus timer"
                  size="sm"
                  onClick={() => setFocusOpen((v) => !v)}
                >
                  <Timer size={15} />
                </IconButton>
                <IconButton
                  label={task.archived ? "Restore task" : "Archive task"}
                  size="sm"
                  onClick={() =>
                    patch(
                      { archived: !task.archived },
                      task.archived ? "Task restored" : "Task archived",
                    )
                  }
                >
                  {task.archived ? <RotateCcw size={15} /> : <Archive size={15} />}
                </IconButton>
                <IconButton
                  label="Delete task"
                  size="sm"
                  onClick={handleDelete}
                >
                  <Trash2 size={15} />
                </IconButton>
                <IconButton label="Close inspector" size="sm" onClick={onClose}>
                  <X size={16} />
                </IconButton>
              </div>
            </header>

            <div className="pw-task-inspector-body">
              {focusOpen && (
                <FocusTimer
                  title={task.title}
                  defaultMinutes={Math.min(60, Math.max(15, Number(task.duration || 25)))}
                  onComplete={() => {
                    if (task.status !== "Completed") handleToggleDone();
                  }}
                  onClose={() => setFocusOpen(false)}
                />
              )}

              <input
                type="text"
                className={`pw-task-inspector-title ${task.status === "Completed" ? "done" : ""}`}
                value={task.title}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="Task title"
                aria-label="Task title"
              />

              <textarea
                ref={notesRef}
                className="pw-task-inspector-notes"
                rows={3}
                value={task.notes || ""}
                onChange={(e) => patch({ notes: e.target.value })}
                placeholder="Add notes, links, or details…"
                aria-label="Task notes"
              />

              <div className="pw-task-props-grid">
                <label className="pw-task-prop">
                  <span>
                    <CalendarDays size={13} /> Date
                  </span>
                  <input
                    type="date"
                    className="pw-tabular"
                    value={task.date || ""}
                    onChange={(e) => patch({ date: e.target.value })}
                  />
                </label>

                <label className="pw-task-prop">
                  <span>
                    <Clock3 size={13} /> Time
                  </span>
                  <input
                    type="time"
                    className="pw-tabular"
                    value={task.time || ""}
                    onChange={(e) => patch({ time: e.target.value })}
                  />
                </label>

                <label className="pw-task-prop">
                  <span>
                    <Timer size={13} /> Duration
                  </span>
                  <select
                    className="pw-tabular"
                    value={String(task.duration || 30)}
                    onChange={(e) => patch({ duration: Number(e.target.value) })}
                  >
                    <option value="15">15 min</option>
                    <option value="30">30 min</option>
                    <option value="45">45 min</option>
                    <option value="60">1 hour</option>
                    <option value="90">1.5 hours</option>
                    <option value="120">2 hours</option>
                  </select>
                </label>

                <label className="pw-task-prop">
                  <span>
                    <Flag size={13} /> Priority
                  </span>
                  <select
                    value={task.priority || "None"}
                    onChange={(e) => patch({ priority: e.target.value })}
                  >
                    <option value="None">None</option>
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </label>

                <label className="pw-task-prop">
                  <span>
                    <FolderKanban size={13} /> Project
                  </span>
                  <select
                    value={linkedProject?.id || ""}
                    onChange={(e) => handleProjectChange(e.target.value)}
                  >
                    <option value="">Personal (No project)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </label>

                {linkedProject ? (
                  <label className="pw-task-prop">
                    <span>Column</span>
                    <select
                      value={activeColumnId}
                      onChange={(e) => handleColumnChange(e.target.value)}
                    >
                      {projectColumns.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="pw-task-prop">
                    <span>
                      <Repeat size={13} /> Repeat
                    </span>
                    <select
                      value={task.repeat || "Never"}
                      onChange={(e) => patch({ repeat: e.target.value })}
                    >
                      <option value="Never">Never</option>
                      <option value="Daily">Daily</option>
                      <option value="Weekdays">Weekdays</option>
                      <option value="Weekly">Weekly</option>
                      <option value="Monthly">Monthly</option>
                    </select>
                  </label>
                )}
              </div>

              {/* Linked Library Note */}
              <div className="pw-task-inspector-section">
                <div className="pw-task-section-head">
                  <span>
                    <FileText size={13} /> Linked Library Document
                  </span>
                  {task.linkedNote && (
                    <button
                      type="button"
                      className="pw-inline-link"
                      onClick={() => {
                        onClose?.();
                        navigate(`/workspace/editor/${task.linkedNote}`);
                      }}
                    >
                      Open
                    </button>
                  )}
                </div>
                <select
                  className="pw-task-select-full"
                  value={task.linkedNote || ""}
                  onChange={(e) => patch({ linkedNote: e.target.value })}
                >
                  <option value="">None</option>
                  {files.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Subtasks Checklist */}
              <div className="pw-task-inspector-section">
                <div className="pw-task-section-head">
                  <span>Subtasks</span>
                  {checklist.length > 0 && (
                    <small className="pw-tabular">
                      {doneSubs}/{checklist.length}
                    </small>
                  )}
                </div>

                {checklist.length > 0 && (
                  <ul className="pw-subtask-list">
                    {checklist.map((item, idx) => (
                      <li key={item.id || idx} className={item.done ? "done" : ""}>
                        <button
                          type="button"
                          className="pw-subtask-check"
                          onClick={() => toggleSubtask(idx)}
                          aria-label={item.done ? "Mark subtask incomplete" : "Complete subtask"}
                        >
                          {item.done && <Check size={11} />}
                        </button>
                        <span>{item.text || item.title}</span>
                        <button
                          type="button"
                          className="pw-subtask-remove"
                          onClick={() => removeSubtask(idx)}
                          aria-label="Remove subtask"
                        >
                          <X size={12} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <form className="pw-subtask-add" onSubmit={addSubtask}>
                  <Plus size={14} aria-hidden="true" />
                  <input
                    type="text"
                    value={subtaskDraft}
                    onChange={(e) => setSubtaskDraft(e.target.value)}
                    placeholder="Add a subtask…"
                  />
                </form>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

/**
 * Compact modal kept exported for Global Quick Add (`+` in top toolbar)
 * and one-off timed slot creation on Calendar.
 */
export function TaskDialog({
  task,
  date = "",
  time = "",
  projectId = "",
  columnId = "",
  onClose,
}) {
  const { data, commit } = useStore();
  const projects = (data?.projects || []).filter((p) => !p.archived);
  const [title, setTitle] = useState(task?.title || "");
  const [notes, setNotes] = useState(task?.notes || "");
  const [taskDate, setTaskDate] = useState(task?.date || date || TODAY);
  const [taskTime, setTaskTime] = useState(task?.time || time || "");
  const [duration, setDuration] = useState(String(task?.duration || 30));
  const [priority, setPriority] = useState(task?.priority || "None");
  const [selectedProjectId, setSelectedProjectId] = useState(
    task?.projectId || projectId || "",
  );

  function save(e) {
    e?.preventDefault();
    if (!title.trim()) return;
    const record = createTaskRecord(
      {
        ...(task || {}),
        title: title.trim(),
        notes,
        date: taskDate,
        time: taskTime,
        duration: Number(duration || 30),
        priority,
        projectId: selectedProjectId || null,
        columnId: columnId || task?.columnId || "",
      },
      projects,
    );
    commit(
      task ? "Task updated" : "Task added",
      (d) => ({
        ...d,
        tasks: task
          ? (d.tasks || []).map((t) => (t.id === task.id ? record : t))
          : [...(d.tasks || []), record],
      }),
      "/plan/tasks",
    );
    playTap();
    onClose?.();
  }

  return (
    <Modal title={task ? "Edit task" : "New task"} onClose={onClose}>
      <form className="pw-form-stack" onSubmit={save}>
        <Field
          label="Title"
          value={title}
          autoFocus
          placeholder="What needs to get done?"
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="pw-form-row-2">
          <Field
            label="Date"
            type="date"
            value={taskDate}
            onChange={(e) => setTaskDate(e.target.value)}
          />
          <Field
            label="Time (optional)"
            type="time"
            value={taskTime}
            onChange={(e) => setTaskTime(e.target.value)}
          />
        </div>
        <div className="pw-form-row-2">
          <Select
            label="Priority"
            value={priority}
            options={["None", "Low", "Medium", "High", "Urgent"]}
            onChange={(e) => setPriority(e.target.value)}
          />
          <Select
            label="Duration"
            value={duration}
            options={[
              { value: "15", label: "15 min" },
              { value: "30", label: "30 min" },
              { value: "45", label: "45 min" },
              { value: "60", label: "1 hour" },
              { value: "90", label: "1.5 hours" },
            ]}
            onChange={(e) => setDuration(e.target.value)}
          />
        </div>
        <Select
          label="Project"
          value={selectedProjectId}
          options={[
            { value: "", label: "Personal (No project)" },
            ...projects.map((p) => ({ value: p.id, label: p.title })),
          ]}
          onChange={(e) => setSelectedProjectId(e.target.value)}
        />
        <Field label="Notes">
          <textarea
            rows="3"
            value={notes}
            placeholder="Optional details…"
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        <div className="pw-modal-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" kind="primary" disabled={!title.trim()}>
            {task ? "Save changes" : "Add task"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
