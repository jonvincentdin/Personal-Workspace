import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Check,
  Flag,
  ArrowRight,
  MoreHorizontal,
  Play,
  Copy,
  Trash2,
  Link2,
  CalendarDays,
  CheckCircle2,
  RotateCcw,
  SlidersHorizontal,
  Folder,
  FolderOpen,
  Sparkles,
  ListTodo,
  X,
} from "lucide-react";
import { useStore } from "./Store";
import { TODAY, uid } from "../data/fixtures";
import { FADE_FAST, SPRING_SNAPPY } from "../lib/motion";
import { useUnifiedDrag } from "../lib/drag";
import {
  Button,
  IconButton,
  Badge,
  Field,
  Select,
  Segments,
  PageTitle,
  SearchField,
  Empty,
  Modal,
  InlineAdd,
  Progress,
  Disclosure,
  InlineBanner,
  Toolbar,
} from "./ui";

function FocusTimer({
  title,
  timerMinutes,
  secondsLeft,
  setSecondsLeft,
  timerRunning,
  setTimerRunning,
  onSwitchMode,
  onStep,
  onBack,
}) {
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(onStep, 1000);
    return () => clearInterval(id);
  }, [timerRunning, onStep]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="pw-focus">
      <h2>{title}</h2>
      <strong className="pw-tabular">
        {mins}:{secs}
      </strong>
      <p>
        {timerRunning
          ? "Focus timer running…"
          : "Choose a focus block for this task."}
      </p>
      <div className="pw-row-wrap">
        <Button
          kind="primary"
          onClick={() => setTimerRunning((r) => !r)}
        >
          {timerRunning ? "Pause timer" : "Start timer"}
        </Button>
        <Button
          onClick={() => {
            setTimerRunning(false);
            setSecondsLeft(timerMinutes * 60);
          }}
        >
          Reset
        </Button>
        <Button onClick={onSwitchMode}>
          {timerMinutes === 25
            ? "Switch to a 5-minute break"
            : "Switch to 25-minute focus"}
        </Button>
        <Button onClick={onBack}>Back to task</Button>
      </div>
    </div>
  );
}

function recurrencePreview(task, count = 4) {
  if (!task?.date || !task.repeat || task.repeat === "Never") return [];
  const result = [];
  const date = new Date(`${task.date}T12:00:00`);
  const days = task.days || ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const isoLocal = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  for (let i = 0; i < 800 && result.length < count; i++) {
    if (i) {
      if (task.repeat === "Weekly") date.setDate(date.getDate() + 7);
      else if (task.repeat === "Monthly") {
        const target = date.getDate();
        date.setDate(1);
        date.setMonth(date.getMonth() + 1);
        const last = new Date(
          date.getFullYear(),
          date.getMonth() + 1,
          0,
        ).getDate();
        if (task.monthRule === "Skip month" && target > last) continue;
        date.setDate(Math.min(target, last));
      } else
        date.setDate(
          date.getDate() +
            (task.repeat === "Custom interval"
              ? Number(task.interval || 2)
              : task.repeat === "After completion"
                ? 7
                : 1),
        );
    }
    const day = date.toLocaleDateString("en-US", { weekday: "short" });
    if (task.repeat === "Weekdays" && [0, 6].includes(date.getDay())) continue;
    if (task.repeat === "Selected weekdays" && !days.includes(day)) continue;
    result.push(isoLocal(date));
  }
  return result;
}
export function TaskDialog({ task, date, onClose }) {
  const { add, update, data, notify } = useStore();
  const [form, setForm] = useState(
    task
      ? {
          title: "",
          date: "",
          time: "",
          duration: 30,
          priority: "None",
          project: "Personal",
          status: "To do",
          repeat: "Never",
          notes: "",
          checklist: [],
          reminder: "None",
          tags: "",
          days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
          ...structuredClone(task),
        }
      : {
          title: "",
          date: date || "",
          time: "",
          duration: 30,
          priority: "None",
          project: "Personal",
          status: "To do",
          repeat: "Never",
          notes: "",
          checklist: [],
          reminder: "None",
          tags: "",
          days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        },
  );
  const [scope, setScope] = useState("This occurrence");
  const [focus, setFocus] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [driveFolder, setDriveFolder] = useState("");
  const [driveSearch, setDriveSearch] = useState("");
  const set = (key, value) => setForm((v) => ({ ...v, [key]: value }));
  const preview = recurrencePreview(form);
  const projectOptions = Array.from(
    new Set([
      "Personal",
      "University",
      "Portfolio",
      ...(data?.projects || []).map((p) => p.title).filter(Boolean),
    ]),
  );

  function toggleTimerMode() {
    const nextMin = timerMinutes === 25 ? 5 : 25;
    setTimerMinutes(nextMin);
    setSecondsLeft(nextMin * 60);
    setTimerRunning(false);
  }

  function stepTimer() {
    setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
  }
  function save(e) {
    e.preventDefault();
    const changes = {
      ...form,
      title: form.title.trim(),
      duration: Number(form.duration),
      scope,
    };
    delete changes._occurrenceDate;
    if (!changes.title) return;
    if (
      task &&
      task.repeat !== "Never" &&
      task._occurrenceDate &&
      scope === "This occurrence"
    ) {
      const original = (data?.tasks || []).find((t) => t.id === task.id);
      update(
        "tasks",
        task.id,
        {
          occurrences: {
            ...(original?.occurrences || {}),
            [task._occurrenceDate]: changes,
          },
        },
        "Recurring occurrence updated; series retained",
        "/plan/tasks",
      );
    } else if (task)
      update(
        "tasks",
        task.id,
        changes,
        "Task updated on this device",
        "/plan/tasks",
      );
    else add("tasks", changes, "Task added on this device", "/plan/tasks");
    onClose();
  }
  return (
    <Modal
      title={
        focus
          ? "A little focus time"
          : task
            ? "Task details"
            : "Make a little plan"
      }
      onClose={onClose}
      wide
    >
      {focus ? (
        <FocusTimer
          title={form.title || "Focused task"}
          timerMinutes={timerMinutes}
          secondsLeft={secondsLeft}
          setSecondsLeft={setSecondsLeft}
          timerRunning={timerRunning}
          setTimerRunning={setTimerRunning}
          onSwitchMode={toggleTimerMode}
          onStep={stepTimer}
          onBack={() => {
            setTimerRunning(false);
            setFocus(false);
          }}
        />
      ) : (
        <form onSubmit={save} className="pw-form">
          <Field
            label="Task title"
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
            required
            autoFocus
            maxLength={180}
            placeholder="What would you like to do?"
          />
          <div className="pw-form-grid">
            <Field
              label="Scheduled date"
              type="date"
              value={form.date}
              onChange={(e) => set("date", e.target.value)}
            />
            <Field
              label="Time (optional)"
              type="time"
              value={form.time}
              onChange={(e) => set("time", e.target.value)}
            />
            <Select
              label="Priority"
              options={["None", "Low", "Medium", "High", "Urgent"]}
              value={form.priority}
              onChange={(e) => set("priority", e.target.value)}
            />
            <Select
              label="Project"
              options={projectOptions}
              value={form.project}
              onChange={(e) => set("project", e.target.value)}
            />
          </div>
          <Disclosure
            title="Recurrence, reminders & details"
            open={form.repeat !== "Never"}
          >
            <div className="pw-form-grid">
              <Select
                label="Repeat"
                options={[
                  "Never",
                  "Daily",
                  "Weekdays",
                  "Selected weekdays",
                  "Weekly",
                  "Monthly",
                  "Custom interval",
                  "After completion",
                ]}
                value={form.repeat}
                onChange={(e) => set("repeat", e.target.value)}
              />
              <Field
                label="Duration (minutes)"
                type="number"
                min="1"
                max="1440"
                value={form.duration}
                onChange={(e) => set("duration", e.target.value)}
              />
            </div>
            {form.repeat === "Selected weekdays" && (
              <div className="pw-day-choices">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                  (day) => (
                    <button
                      type="button"
                      aria-pressed={form.days?.includes(day)}
                      key={day}
                      onClick={() =>
                        set(
                          "days",
                          form.days?.includes(day)
                            ? form.days.filter((d) => d !== day)
                            : [...(form.days || []), day],
                        )
                      }
                    >
                      {day}
                    </button>
                  ),
                )}
              </div>
            )}
            {form.repeat === "Custom interval" && (
              <Field
                label="Every N days"
                type="number"
                min="1"
                max="365"
                value={form.interval || 2}
                onChange={(e) => set("interval", Number(e.target.value))}
              />
            )}
            {form.repeat === "Monthly" && (
              <Select
                label="If the date is missing"
                options={["Last valid day", "Skip month"]}
                value={form.monthRule || "Last valid day"}
                onChange={(e) => set("monthRule", e.target.value)}
              />
            )}
            {form.repeat !== "Never" && (
              <>
                <div className="pw-notice">
                  <strong>Next occurrences</strong>
                  <p>
                    {preview.length
                      ? preview
                          .map((d) =>
                            new Date(d + "T12:00").toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                            }),
                          )
                          .join(" · ")
                      : "Choose a date and at least one weekday to schedule."}
                  </p>
                  {form.repeat === "After completion" && (
                    <p>
                      Repeats seven days after each completion.
                    </p>
                  )}
                </div>
                <div className="pw-form-grid">
                  <Field
                    label="End date (optional)"
                    type="date"
                    min={form.date}
                    value={form.repeatEnd || ""}
                    onChange={(e) => set("repeatEnd", e.target.value)}
                  />
                  <Select
                    label="Missed occurrences"
                    options={[
                      "Keep overdue",
                      "Carry forward",
                      "Skip before next",
                    ]}
                    value={form.missed || "Keep overdue"}
                    onChange={(e) => set("missed", e.target.value)}
                  />
                </div>
                {task && (
                  <Select
                    label="Apply this change to"
                    options={[
                      "This occurrence",
                      "This and future occurrences",
                      "Entire series",
                    ]}
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                  />
                )}
              </>
            )}
            <div className="pw-form-grid">
              <Select
                label="Reminder"
                options={[
                  "None",
                  "At scheduled start",
                  "10 minutes before",
                  "30 minutes before",
                  "1 day before",
                ]}
                value={form.reminder || "None"}
                onChange={(e) => set("reminder", e.target.value)}
              />
              <Field
                label="Deadline (separate from schedule)"
                type="date"
                value={form.deadline || ""}
                onChange={(e) => set("deadline", e.target.value)}
              />
            </div>
            <Select
              label="Status"
              options={[
                "To do",
                "In progress",
                "Blocked",
                "Completed",
                "Skipped",
              ]}
              value={form.status}
              onChange={(e) => set("status", e.target.value)}
            />
            <Field
              label="Tags"
              value={form.tags || ""}
              onChange={(e) => set("tags", e.target.value)}
              placeholder="Study, Design…"
            />
            <label className="pw-checkbox">
              <input
                type="checkbox"
                checked={!!form.major}
                onChange={(e) => set("major", e.target.checked)}
              />{" "}
              Major milestone task
            </label>
            {["High", "Urgent"].includes(form.priority) && (
              <label className="pw-checkbox">
                <input
                  type="checkbox"
                  checked={!!form.vibration}
                  onChange={(e) => set("vibration", e.target.checked)}
                />{" "}
                Gentle vibration reminder
              </label>
            )}
            <Field label="Notes">
              <textarea
                rows="3"
                value={form.notes}
                onChange={(e) => set("notes", e.target.value)}
              />
            </Field>
            <Select
              label="Linked note"
              options={[
                { value: "", label: "No linked note" },
                ...(data?.files || [])
                  .filter((f) => !f.deleted && f.type === "note")
                  .map((f) => ({ value: f.id, label: f.name })),
              ]}
              value={form.linkedNote || ""}
              onChange={(e) => set("linkedNote", e.target.value)}
            />
            <div className="pw-field">
              <span>Attach reference files from Library</span>
              <div className="pw-task-drive-picker">
                <div className="pw-rag-crumbs">
                  <button type="button" onClick={() => setDriveFolder("")}>
                    <FolderOpen size={13} /> Library
                  </button>
                  {driveFolder
                    .split("/")
                    .filter(Boolean)
                    .map((seg, idx, arr) => {
                      const path = arr.slice(0, idx + 1).join("/");
                      return (
                        <span key={path}>
                          {" / "}
                          <button type="button" onClick={() => setDriveFolder(path)}>
                            {seg}
                          </button>
                        </span>
                      );
                    })}
                </div>
                <input
                  className="pw-rag-picker-search"
                  placeholder="Search Library files…"
                  value={driveSearch}
                  onChange={(e) => setDriveSearch(e.target.value)}
                />
                <div className="pw-rag-picker-list">
                  {(() => {
                    const activeDriveFiles = (data?.files || []).filter((f) => !f.deleted);
                    const allDriveFolders = Array.from(
                      new Set(
                        [
                          "Personal",
                          "Projects",
                          "Travel",
                          ...(data?.folders || []),
                          ...activeDriveFiles.map((f) => f.folder).filter(Boolean),
                        ].flatMap((fp) => {
                          const parts = String(fp).split("/").filter(Boolean);
                          return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
                        }),
                      ),
                    );
                    const q = driveSearch.trim().toLowerCase();
                    const childFolders = q
                      ? []
                      : allDriveFolders
                          .filter((fp) => {
                            if (!driveFolder) return !fp.includes("/");
                            if (!fp.startsWith(driveFolder + "/")) return false;
                            const rest = fp.slice(driveFolder.length + 1);
                            return rest.length > 0 && !rest.includes("/");
                          })
                          .sort((a, b) => a.localeCompare(b));
                    const folderFiles = activeDriveFiles.filter((f) => {
                      if (q) {
                        return `${f.name} ${f.type} ${f.folder || ""}`
                          .toLowerCase()
                          .includes(q);
                      }
                      if (!driveFolder) {
                        return !f.folder || !allDriveFolders.includes(f.folder);
                      }
                      return f.folder === driveFolder;
                    });
                    const attachedList = form.attachments || [];
                    const isAttached = (file) =>
                      attachedList.some(
                        (a) =>
                          (typeof a === "string" && a === file.name) ||
                          (typeof a === "object" && a?.id === file.id),
                      );
                    const toggleAttachment = (file) => {
                      if (isAttached(file)) {
                        set(
                          "attachments",
                          attachedList.filter(
                            (a) =>
                              !(
                                (typeof a === "string" && a === file.name) ||
                                (typeof a === "object" && a?.id === file.id)
                              ),
                          ),
                        );
                      } else {
                        set("attachments", [
                          ...attachedList,
                          { id: file.id, name: file.name, type: file.type },
                        ]);
                      }
                    };
                    if (!childFolders.length && !folderFiles.length) {
                      return (
                        <p className="pw-rag-picker-empty">
                          {q
                            ? "No matching files."
                            : !driveFolder
                              ? "No Library files yet."
                              : "This folder is empty."}
                        </p>
                      );
                    }
                    return (
                      <>
                        {childFolders.map((fp) => (
                          <button
                            key={`folder-${fp}`}
                            type="button"
                            className="pw-rag-picker-item folder"
                            onClick={() => setDriveFolder(fp)}
                          >
                            <Folder size={16} />
                            <span className="pw-rag-item-copy">
                              <strong>{fp.split("/").pop()}</strong>
                              <small>Folder</small>
                            </span>
                          </button>
                        ))}
                        {folderFiles.map((f) => {
                          const checked = isAttached(f);
                          return (
                            <button
                              key={f.id}
                              type="button"
                              className={`pw-rag-picker-item ${checked ? "selected" : ""}`}
                              onClick={() => toggleAttachment(f)}
                            >
                              <span className="pw-rag-check">
                                {checked && <Check size={12} />}
                              </span>
                              <span className="pw-rag-item-copy">
                                <strong>{f.name}</strong>
                                <small>
                                  {(f.type || "file").toUpperCase()} · {f.folder || "Library"}
                                </small>
                              </span>
                            </button>
                          );
                        })}
                      </>
                    );
                  })()}
                </div>
                {form.attachments?.length > 0 && (
                  <div className="pw-task-attachments-chips">
                    {form.attachments.map((att, idx) => {
                      const label = typeof att === "string" ? att : att.name;
                      const key = typeof att === "string" ? `${att}-${idx}` : att.id || idx;
                      return (
                        <span className="pw-rag-pill" key={key}>
                          <span className="pw-rag-pill-open">
                            <span>{label}</span>
                          </span>
                          <button
                            type="button"
                            className="pw-rag-pill-remove"
                            aria-label={`Remove ${label}`}
                            onClick={() =>
                              set(
                                "attachments",
                                form.attachments.filter((_, i) => i !== idx),
                              )
                            }
                          >
                            <X size={12} />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </Disclosure>
          <div className="pw-checklist">
            <h3>Little steps</h3>
            {(form.checklist || []).map((c, i) => (
              <label className="pw-checkbox" key={i}>
                <input
                  type="checkbox"
                  checked={c.done}
                  onChange={(e) =>
                    set(
                      "checklist",
                      (form.checklist || []).map((item, j) =>
                        i === j ? { ...item, done: e.target.checked } : item,
                      ),
                    )
                  }
                />
                {c.title}
              </label>
            ))}
            <InlineAdd
              placeholder="Add a step"
              onAdd={(title) =>
                set("checklist", [...(form.checklist || []), { title, done: false }])
              }
            />
          </div>
          {task && (
            <div className="pw-row-wrap">
              <Button type="button" icon={Play} onClick={() => setFocus(true)}>
                Focus
              </Button>
              <Button
                type="button"
                onClick={() => {
                  set("reminder", "Snoozed 15 minutes");
                  notify("Reminder snoozed for 15 minutes. Deadline unchanged.");
                }}
              >
                Snooze reminder
              </Button>
              <Button
                type="button"
                icon={Trash2}
                onClick={() => {
                  update(
                    "tasks",
                    task.id,
                    { archived: true },
                    "Task archived · Undo available",
                    "/plan/history",
                  );
                  onClose();
                }}
              >
                Archive
              </Button>
            </div>
          )}
          <div className="pw-form-actions">
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button kind="primary" type="submit">
              {task ? "Save changes" : "Create task"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
export function TaskRow({ task, onOpen }) {
  const { update } = useStore();
  const done = task.status === "Completed";
  return (
    <div className="pw-task-row">
      <button
        type="button"
        className={`pw-check ${done ? "checked" : ""}`}
        aria-label={`${done ? "Reopen" : "Complete"} ${task.title}`}
        onClick={() =>
          update(
            "tasks",
            task.id,
            {
              status: done ? "To do" : "Completed",
              completedAt: new Date().toISOString(),
            },
            done ? "Task reopened" : "Task completed",
            "/plan/history",
          )
        }
      >
        <AnimatePresence mode="wait" initial={false}>
          {done && (
            <motion.span
              key="check"
              initial={{ scale: 0.65, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.65, opacity: 0 }}
              transition={SPRING_SNAPPY}
              style={{ display: "inline-flex" }}
            >
              <Check size={13} />
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      <button type="button" className="pw-task-title" onClick={() => onOpen(task)}>
        <strong className={done ? "struck" : ""}>
          {task.title}
        </strong>
        <span>
          {task.project || "Personal"}
          {task.time ? ` · ${task.time}` : ""}
          {task.repeat && task.repeat !== "Never" ? ` · ${task.repeat}` : ""}
        </span>
      </button>
      <span className="pw-task-time pw-tabular">{task.time || "Anytime"}</span>
      {task.date && task.date < TODAY && !done && (
        <Badge tone="red">Overdue</Badge>
      )}
      {task.priority && task.priority !== "None" && (
        <span className={`pw-priority ${(task.priority || "").toLowerCase()}`}>
          <Flag size={13} />
          {task.priority}
        </span>
      )}
      <IconButton
        className="pw-desktop-only"
        label={`Edit ${task.title}`}
        onClick={() => onOpen(task)}
      >
        <MoreHorizontal size={18} />
      </IconButton>
    </div>
  );
}

function Calendar({ onTask, onNew }) {
  const { data, setAssistant } = useStore();
  const navigate = useNavigate();
  const { getDragProps, getDropProps } = useUnifiedDrag({ type: "calendar-task" });
  const [month, setMonth] = useState(new Date(TODAY + "T12:00"));
  const [selected, setSelected] = useState(TODAY);
  const [view, setView] = useState(() =>
    typeof window !== "undefined" && window.innerWidth <= 780 ? "Agenda" : "Month",
  );
  const [filter, setFilter] = useState("All");
  const [calFilterOpen, setCalFilterOpen] = useState(false);
  const [unscheduled, setUnscheduled] = useState(false);
  const year = month.getFullYear(),
    mo = month.getMonth();
  const first = new Date(year, mo, 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year, mo, 1 - offset);
  const cells = Array.from(
    {
      length: Math.ceil((offset + new Date(year, mo + 1, 0).getDate()) / 7) * 7,
    },
    (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    },
  );
  const events = useMemo(() => {
    const rows = [];
    (data?.tasks || [])
      .filter((t) => !t.archived && !["Completed", "Skipped"].includes(t.status))
      .forEach((task) => {
        if (!task.date) return;
        const dates =
          !task.repeat || task.repeat === "Never"
            ? [task.date]
            : [task.date, ...recurrencePreview(task, 60)];
        [...new Set(dates)].forEach((date) =>
          rows.push({
            id: task.id,
            date,
            time: task.occurrences?.[date]?.time || task.time,
            title: task.occurrences?.[date]?.title || task.title,
            type: "Task",
            done:
              (task.occurrences?.[date]?.status ||
                (date === task.date ? task.status : "To do")) === "Completed",
            task,
          }),
        );
      });
    (data?.goals || [])
      .filter((g) => g.date && !g.archived)
      .forEach((g) =>
        rows.push({
          id: g.id,
          date: g.date,
          time: "",
          title: g.title,
          type: "Goal",
          path: "/goals/bucket-list",
        }),
      );
    const firstPreset = (data?.presets || []).find((p) => !p.archived);
    if (firstPreset) {
      rows.push({
        id: "workout",
        date: TODAY,
        time: "17:30",
        title: firstPreset.title,
        type: "Workout",
        path: "/lifestyle/workouts",
      });
    }
    rows.push({
      id: "measure",
      date: `${TODAY.slice(0, 7)}-${String(data?.settings?.measurementDay ?? 1).padStart(2, "0")}`,
      time: "08:00",
      title: "Height & weight check-in",
      type: "Reminder",
      path: "/lifestyle/measurements",
    });
    return rows.filter((e) => filter === "All" || e.type === filter);
  }, [data, filter]);
  const open = (e) =>
    e.task
      ? onTask({
          ...e.task,
          ...e.task.occurrences?.[e.date],
          date: e.date,
          _occurrenceDate: e.date,
        })
      : navigate(e.path);
  const selectedEvents = events
    .filter((e) => e.date === selected)
    .sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  const changeMonth = (n) => {
    const d = new Date(year, mo + n, 1);
    setMonth(d);
    setSelected(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`,
    );
  };
  const iso = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(selected + "T12:00");
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i);
    return d;
  });
  const todayCount = events.filter((e) => e.date === TODAY && !e.done).length;
  const unscheduledTasks = (data?.tasks || []).filter((t) => !t.date && !t.archived);
  const unscheduledGoals = (data?.goals || []).filter((g) => !g.date && !g.archived);
  return (
    <>
      <PageTitle
        title="Calendar"
        description="A little structure. A little room to breathe."
      >
        <Button kind="primary" icon={Plus} onClick={() => onNew(selected)}>
          New event
        </Button>
      </PageTitle>
      <InlineBanner
        dismissKey="plan-calendar"
        quiet={data?.profile?.quiet}
        title={
          todayCount > 0
            ? `Today's schedule — ${todayCount} ${todayCount === 1 ? "item" : "items"} on your schedule.`
            : "Your calendar is clear today."
        }
        text={
          todayCount > 0
            ? "Tap any day below to check what’s ahead, or let Folio AI help rearrange your plan."
            : "Add something whenever you’re ready, or ask Folio AI what you want to schedule."
        }
        actions={[
          { label: "Add for today", icon: Plus, onClick: () => onNew(TODAY) },
          {
            label: "Ask Folio AI",
            kind: "text",
            icon: Sparkles,
            onClick: () => setAssistant("max"),
          },
        ]}
      />
      <div className="pw-week-strip" aria-label="Quick 7-day picker">
        {weekDays.map((d) => {
          const date = iso(d);
          const count = events.filter((e) => e.date === date).length;
          return (
            <button
              type="button"
              key={date}
              className={`pw-week-chip ${date === selected ? "active" : ""} ${date === TODAY ? "today" : ""}`}
              onClick={() => {
                setSelected(date);
                setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
              }}
            >
              <span>{d.toLocaleDateString("en-US", { weekday: "short" })}</span>
              <strong className="pw-tabular">{d.getDate()}</strong>
              {count > 0 && <em aria-label={`${count} items`} />}
            </button>
          );
        })}
      </div>
      <div className="pw-calendar-toolbar">
        <div className="pw-row-wrap">
          <h2 className="pw-tabular">
            {month.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <div className="pw-row-wrap">
            <IconButton label="Previous month" onClick={() => changeMonth(-1)}>
              <ChevronLeft size={18} />
            </IconButton>
            <IconButton label="Next month" onClick={() => changeMonth(1)}>
              <ChevronRight size={18} />
            </IconButton>
            <Button
              onClick={() => {
                setMonth(new Date(TODAY + "T12:00"));
                setSelected(TODAY);
              }}
            >
              Today
            </Button>
          </div>
        </div>
        <div className="pw-row-wrap pw-cal-segments-row">
          <Segments
            items={["Month", "Week", "Day", "Agenda"]}
            value={view}
            onChange={setView}
          />
          <Button
            type="button"
            className={`pw-mobile-filter-btn ${calFilterOpen || filter !== "All" ? "selected" : ""}`}
            icon={SlidersHorizontal}
            onClick={() => setCalFilterOpen((v) => !v)}
          >
            {filter !== "All" ? filter : "Filter"}
          </Button>
        </div>
      </div>
      <div className={`pw-calendar-options ${calFilterOpen ? "open" : ""}`}>
        <span>
          <span className="pw-dot blue" /> Tasks{" "}
          <span className="pw-dot teal" /> Lifestyle{" "}
          <span className="pw-dot peach" /> Goals
        </span>
        <select
          aria-label="Filter calendar event types"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {["All", "Task", "Goal", "Workout", "Reminder"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <div className={`pw-calendar-layout ${view.toLowerCase()}`}>
        <section className="pw-calendar-panel">
          {view === "Month" ? (
            <>
              <div className="pw-calendar-weekdays">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="pw-calendar-grid">
                {cells.map((d, i) => {
                  const date = iso(d);
                  const dayEvents = events.filter((e) => e.date === date);
                  const dropProps = getDropProps(date, {
                    mode: "inside",
                    onDrop: (dragData) => {
                      if (!dragData?.task || dragData.fromDate === date) return;
                      onTask({ ...dragData.task, date });
                    },
                  });
                  return (
                    <div
                      key={i}
                      className={`pw-calendar-cell ${d.getMonth() !== mo ? "muted" : ""} ${date === selected ? "selected" : ""}`}
                      {...dropProps}
                    >
                      <button
                        type="button"
                        className={`pw-date-num pw-tabular ${date === TODAY ? "today" : ""}`}
                        aria-label={`Show ${date}`}
                        onClick={() => setSelected(date)}
                        onDoubleClick={() => onNew(date)}
                      >
                        {d.getDate()}
                      </button>
                      {dayEvents.slice(0, 3).map((ev, j) => (
                        <button
                          type="button"
                          {...(ev.task
                            ? getDragProps(`${ev.id}::${ev.date}`, {
                                taskId: ev.id,
                                task: ev.task,
                                fromDate: ev.date,
                              })
                            : {})}
                          key={`${ev.id}-${ev.date}-${j}`}
                          className={`pw-calendar-event ${ev.type.toLowerCase()} ${ev.done ? "done" : ""}`}
                          onClick={() => {
                            setSelected(date);
                            open(ev);
                          }}
                        >
                          <span className="pw-tabular">
                            {ev.time ? ev.time.slice(0, 5) : ev.type}
                          </span>
                          <strong>{ev.title}</strong>
                        </button>
                      ))}
                      {dayEvents.length > 3 && (
                        <button
                          type="button"
                          className="pw-overflow pw-tabular"
                          onClick={() => {
                            setSelected(date);
                            setView("Day");
                          }}
                        >
                          +{dayEvents.length - 3} more
                        </button>
                      )}
                      <button
                        type="button"
                        className="pw-date-add"
                        aria-label={`Add task on ${date}`}
                        onClick={() => onNew(date)}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : view === "Week" ? (
            <div className="pw-week-scroll">
              <div className="pw-week-grid">
                {Array.from({ length: 7 }, (_, i) => {
                  const d = new Date(selected + "T12:00");
                  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i);
                  const date = iso(d);
                  return (
                    <section key={date}>
                      <header className="pw-tabular">
                        {d.toLocaleDateString("en-US", {
                          weekday: "short",
                          day: "numeric",
                        })}
                      </header>
                      {Array.from({ length: 10 }, (_, hour) => (
                        <div key={hour} className="pw-week-hour">
                          <button
                            type="button"
                            className="pw-tabular"
                            aria-label={`Schedule ${date} ${hour + 8}:00`}
                            onClick={() => onNew(date)}
                          >
                            {hour + 8}:00
                          </button>
                          {events
                            .filter(
                              (e) =>
                                e.date === date &&
                                Number(e.time?.slice(0, 2)) === hour + 8,
                            )
                            .map((ev) => (
                              <button
                                type="button"
                                key={ev.id}
                                className="pw-week-event"
                                onClick={() => open(ev)}
                              >
                                {ev.title}
                              </button>
                            ))}
                        </div>
                      ))}
                    </section>
                  );
                })}
              </div>
            </div>
          ) : view === "Day" ? (
            <div className="pw-day-timeline">
              <h3>
                {new Date(selected + "T12:00").toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </h3>
              {Array.from({ length: 15 }, (_, i) => (
                <div className="pw-hour-row" key={i}>
                  <span className="pw-tabular">{String(i + 7).padStart(2, "0")}:00</span>
                  <div>
                    {events
                      .filter(
                        (e) =>
                          e.date === selected &&
                          Number(e.time?.slice(0, 2)) === i + 7,
                      )
                      .map((ev) => (
                        <button
                          type="button"
                          className={`pw-agenda-event ${ev.type.toLowerCase()}`}
                          key={ev.id}
                          onClick={() => open(ev)}
                        >
                          {ev.title}
                        </button>
                      ))}
                    <button
                      type="button"
                      className="pw-empty-slot"
                      aria-label={`Add ${i + 7}:00 event`}
                      onClick={() => onNew(selected)}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="pw-agenda-list">
              {[...new Set(events.map((e) => e.date))]
                .sort()
                .filter((d) =>
                  d.startsWith(`${year}-${String(mo + 1).padStart(2, "0")}`),
                )
                .map((date) => (
                  <section key={date}>
                    <h3>
                      {new Date(date + "T12:00").toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                      })}
                    </h3>
                    {events
                      .filter((e) => e.date === date)
                      .map((ev) => (
                        <button
                          type="button"
                          className="pw-agenda-item"
                          key={ev.id + date}
                          onClick={() => open(ev)}
                        >
                          <span className="pw-tabular">{ev.time || "All day"}</span>
                          <div>
                            <strong>{ev.title}</strong>
                            <small>{ev.type}</small>
                          </div>
                          <ArrowRight size={16} />
                        </button>
                      ))}
                  </section>
                ))}
            </div>
          )}
        </section>
        <aside className="pw-calendar-aside">
          <div className="pw-agenda-heading">
            <span>
              {selected === TODAY
                ? "TODAY"
                : new Date(selected + "T12:00")
                    .toLocaleDateString("en-US", { weekday: "long" })
                    .toUpperCase()}
            </span>
            <strong className="pw-tabular">
              {new Date(selected + "T12:00").toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })}
            </strong>
          </div>
          <p className="pw-muted pw-tabular">
            {selectedEvents.length} things on your calendar
          </p>
          {selectedEvents.length ? (
            selectedEvents.map((ev, i) => (
              <button
                type="button"
                className={`pw-today-event ${ev.type.toLowerCase()}`}
                key={ev.id + i}
                onClick={() => open(ev)}
              >
                <span className="pw-timeline-dot" />
                <div>
                  <small className="pw-tabular">
                    {ev.time
                      ? new Date(`${selected}T${ev.time}`).toLocaleTimeString(
                          "en-US",
                          { hour: "numeric", minute: "2-digit" },
                        )
                      : "All day"}
                  </small>
                  <strong>{ev.title}</strong>
                  <span>
                    {ev.type}
                    {ev.task ? ` · ${ev.task.duration} min` : ""}
                  </span>
                </div>
              </button>
            ))
          ) : (
            <p>A little open space. Add something when you’re ready.</p>
          )}
          <Button kind="text" icon={Plus} onClick={() => onNew(selected)}>
            Add to this day
          </Button>
          <div className="pw-aside-note">
            <h3>Make a little room.</h3>
            <p>
              You don’t have to fill every hour. A good day has breathing room,
              too.
            </p>
          </div>
          <button
            type="button"
            className="pw-unscheduled"
            onClick={() => setUnscheduled(!unscheduled)}
          >
            <CalendarDays size={16} /> Unscheduled{" "}
            <Badge>
              {unscheduledTasks.length + unscheduledGoals.length}
            </Badge>
            <ChevronRight size={16} />
          </button>
          <AnimatePresence initial={false}>
            {unscheduled && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={FADE_FAST}
              >
                {unscheduledTasks.map((t) => (
                  <button
                    type="button"
                    className="pw-plain-row"
                    onClick={() => onTask(t)}
                    key={t.id}
                  >
                    {t.title}
                    <Plus size={14} />
                  </button>
                ))}
                {unscheduledGoals.map((g) => (
                  <button
                    type="button"
                    className="pw-plain-row"
                    onClick={() => navigate("/goals/bucket-list")}
                    key={g.id}
                  >
                    {g.title} (Goal)
                    <ArrowRight size={14} />
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
          <small className="pw-timezone pw-tabular">
            {data?.profile?.timezone || "Asia/Manila"} · Calendar:{" "}
            {month.toLocaleDateString("en-US", {
              month: "short",
              year: "numeric",
            })}
          </small>
        </aside>
      </div>
    </>
  );
}

function Tasks({ onTask, onNew }) {
  const { data, add, setAssistant } = useStore();
  const [segment, setSegment] = useState("All");
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("All priorities");
  const [sort, setSort] = useState("Scheduled");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeTaskFilters =
    (search.trim() ? 1 : 0) +
    (priority !== "All priorities" ? 1 : 0) +
    (sort !== "Scheduled" ? 1 : 0);
  const allTasks = data?.tasks || [];
  let tasks = allTasks.filter(
    (t) =>
      !t.archived &&
      (t.title || "").toLowerCase().includes(search.toLowerCase()) &&
      (priority === "All priorities" || (t.priority || "None") === priority),
  );
  tasks = tasks.filter((t) =>
    segment === "All"
      ? true
      : segment === "Overdue"
        ? t.status !== "Completed" &&
          t.status !== "Skipped" &&
          t.date &&
          t.date < TODAY
        : segment === "Task Inbox"
          ? !t.date && t.status !== "Completed"
          : segment === "Upcoming"
            ? t.date > TODAY && t.status !== "Completed"
            : t.status === "Completed",
  );
  tasks.sort((a, b) => {
    if (segment === "All") {
      const aDone = a.status === "Completed" ? 1 : 0;
      const bDone = b.status === "Completed" ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
    }
    return sort === "Priority"
      ? ["Urgent", "High", "Medium", "Low", "None"].indexOf(a.priority || "None") -
        ["Urgent", "High", "Medium", "Low", "None"].indexOf(b.priority || "None")
      : (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99") ||
        (a.time || "99").localeCompare(b.time || "99");
  });

  const formatDateGroupLabel = (dateKey, groupTasks = []) => {
    if (!dateKey || dateKey === "no-date") return "No date";
    if (dateKey === TODAY) return "Today";
    const tomorrowDate = new Date(TODAY + "T12:00");
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowStr = `${tomorrowDate.getFullYear()}-${String(tomorrowDate.getMonth() + 1).padStart(2, "0")}-${String(tomorrowDate.getDate()).padStart(2, "0")}`;
    if (dateKey === tomorrowStr) return "Tomorrow";
    const formatted = new Date(dateKey + "T12:00").toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const hasOpen = groupTasks.some(
      (t) => t.status !== "Completed" && t.status !== "Skipped",
    );
    return dateKey < TODAY && hasOpen ? `Overdue · ${formatted}` : formatted;
  };

  const groupedByDate =
    segment === "All"
      ? Object.entries(
          tasks.reduce((acc, t) => {
            const key = t.date || "no-date";
            if (!acc[key]) acc[key] = [];
            acc[key].push(t);
            return acc;
          }, {}),
        ).sort(([a], [b]) => {
          const rank = (k) => {
            if (k === "no-date") return 1;
            if (k < TODAY) return 2; // Overdue / past dates below everything
            return 0; // Today & upcoming first
          };
          const ra = rank(a);
          const rb = rank(b);
          if (ra !== rb) return ra - rb;
          if (ra === 2) return b.localeCompare(a); // Most recent overdue first
          return a.localeCompare(b);
        })
      : null;

  return (
    <>
      <PageTitle title="Tasks" description="Small steps, meaningful progress.">
        <Button kind="primary" icon={Plus} onClick={() => onNew()}>
          New task
        </Button>
      </PageTitle>
      <Toolbar>
        <Segments
          items={["All", "Overdue", "Task Inbox", "Upcoming", "Completed"]}
          value={segment}
          onChange={setSegment}
        />
        <div className="pw-row-wrap">
          <Button
            type="button"
            className={`pw-mobile-filter-btn ${filtersOpen || activeTaskFilters > 0 ? "selected" : ""}`}
            icon={SlidersHorizontal}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            Filters{activeTaskFilters > 0 ? ` (${activeTaskFilters})` : ""}
          </Button>
          <Button kind="text" icon={Sparkles} onClick={() => setAssistant("max")}>
            Ask Folio AI
          </Button>
        </div>
      </Toolbar>
      <Toolbar className={`pw-task-filters ${filtersOpen ? "open" : ""}`}>
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Search tasks…"
        />
        <div className="pw-row-wrap">
          <select
            aria-label="Task priority filter"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            {["All priorities", "Urgent", "High", "Medium", "Low", "None"].map(
              (p) => (
                <option key={p}>{p}</option>
              ),
            )}
          </select>
          <select
            aria-label="Task sort"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option>Scheduled</option>
            <option>Priority</option>
          </select>
        </div>
      </Toolbar>
      <div className="pw-section-label">
        <span>{segment.toUpperCase()}</span>
        <span className="pw-tabular">{tasks.length} tasks</span>
      </div>
      <div className="pw-task-list">
        {tasks.length ? (
          groupedByDate ? (
            groupedByDate.map(([dateKey, groupTasks]) => {
              const isOverdueGroup =
                dateKey !== "no-date" &&
                dateKey < TODAY &&
                groupTasks.some(
                  (t) => t.status !== "Completed" && t.status !== "Skipped",
                );
              return (
                <div className="pw-task-date-group" key={dateKey}>
                  <div
                    className={`pw-task-date-heading ${isOverdueGroup ? "overdue" : ""}`}
                  >
                    <span>{formatDateGroupLabel(dateKey, groupTasks)}</span>
                    <span className="pw-tabular">{groupTasks.length}</span>
                  </div>
                  {groupTasks.map((t) => (
                    <TaskRow key={t.id} task={t} onOpen={onTask} />
                  ))}
                </div>
              );
            })
          ) : (
            tasks.map((t) => <TaskRow key={t.id} task={t} onOpen={onTask} />)
          )
        ) : (
          <Empty
            icon={ListTodo}
            title="You’re all clear here."
            text="Add a task below, or ask Folio AI to organize what’s on your mind."
            helperAction={{
              label: "Plan with Folio AI",
              onClick: () => setAssistant("max"),
            }}
          />
        )}
        <InlineAdd
          placeholder="Capture a task. Just a title is enough."
          onAdd={(title) =>
            add(
              "tasks",
              {
                title,
                date: segment === "All" ? TODAY : "",
                time: "",
                priority: "None",
                status: "To do",
                repeat: "Never",
                project: "Personal",
                duration: 30,
                checklist: [],
                notes: "",
              },
              "Task captured",
              "/plan/tasks",
            )
          }
        />
      </div>
      <div className="pw-bottom-note">
        <CheckCircle2 size={17} />
        <span className="pw-tabular">
          {allTasks.filter((t) => t.status === "Completed").length} completed.
          One little step at a time.
        </span>
      </div>
    </>
  );
}
function Projects() {
  const { data, commit, add } = useStore();
  const { getDragProps, getDropProps } = useUnifiedDrag({ type: "project-step" });
  const [selected, setSelected] = useState("p1");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const projects = data?.projects || [];
  const project =
    projects.find((p) => p.id === selected) || projects[0];
  const steps = project?.steps || [];
  return (
    <>
      <PageTitle
        title="Projects"
        description="See the path from an idea to done."
      >
        <Button kind="primary" icon={Plus} onClick={() => setCreating(true)}>
          New project
        </Button>
      </PageTitle>
      <div className="pw-project-layout">
        <aside>
          {projects.map((p) => {
            const pSteps = p.steps || [];
            return (
              <button
                type="button"
                className={`pw-project-link ${project?.id === p.id ? "active" : ""}`}
                onClick={() => setSelected(p.id)}
                key={p.id}
              >
                <Flag size={17} />
                <div>
                  <strong>{p.title}</strong>
                  <small className="pw-tabular">
                    {pSteps.filter((s) => s.done).length} of {pSteps.length}{" "}
                    steps
                  </small>
                </div>
                <ChevronRight size={16} />
              </button>
            );
          })}
        </aside>
        {project ? (
          <motion.section
            key={project.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={FADE_FAST}
            className="pw-project-detail"
          >
            <Badge>Task chain</Badge>
            <h2>{project.title}</h2>
            <p>{project.description}</p>
            <Progress
              value={
                steps.length
                  ? (steps.filter((s) => s.done).length / steps.length) * 100
                  : 0
              }
              label="Project progress"
            />
            <div className="pw-chain">
              {steps.map((s, i) => {
                const prevPending = steps.slice(0, i).some((x) => !x.done);
                const stepId = `${project.id}::${i}`;
                const dragProps = getDragProps(stepId, {
                  projectId: project.id,
                  fromIndex: i,
                });
                const dropProps = getDropProps(stepId, {
                  mode: "edge",
                  acceptTypes: ["project-step"],
                  onDrop: (dragData, { edge }) => {
                    if (!dragData || dragData.projectId !== project.id) return;
                    const from = dragData.fromIndex;
                    if (typeof from !== "number" || from === i) return;
                    let to = edge === "bottom" ? i + 1 : i;
                    if (from < to) to -= 1;
                    if (from === to) return;
                    commit(
                      `Reordered steps in “${project.title}”`,
                      (d) => ({
                        ...d,
                        projects: (d.projects || []).map((p) => {
                          if (p.id !== project.id) return p;
                          const next = [...(p.steps || [])];
                          const [moved] = next.splice(from, 1);
                          next.splice(to, 0, moved);
                          return { ...p, steps: next };
                        }),
                      }),
                      "/plan/projects",
                    );
                  },
                });
                return (
                  <div
                    className={`pw-chain-step ${!s.done && prevPending ? "pending-order" : ""}`}
                    key={`${project.id}-${i}-${s.title}`}
                    {...dragProps}
                    {...dropProps}
                  >
                    <button
                      type="button"
                      aria-label={`${s.done ? "Reopen" : "Complete"} ${s.title}`}
                      className={`pw-chain-check pw-tabular ${s.done ? "checked" : ""}`}
                      onClick={() =>
                        commit(
                          s.done
                            ? `Reopened “${s.title}”`
                            : `Completed “${s.title}”`,
                          (d) => ({
                            ...d,
                            projects: (d.projects || []).map((p) =>
                              p.id === project.id
                                ? {
                                    ...p,
                                    steps: (p.steps || []).map((x, j) =>
                                      j === i ? { ...x, done: !s.done } : x,
                                    ),
                                  }
                                : p,
                            ),
                          }),
                          "/plan/projects",
                        )
                      }
                    >
                      {s.done ? <Check size={18} /> : i + 1}
                    </button>
                    <div>
                      <strong>{s.title}</strong>
                      <p>
                        {s.done
                          ? "Completed"
                          : prevPending
                            ? "Ready (click to complete anytime)"
                            : "Next up"}
                      </p>
                    </div>
                    <Badge tone={s.done ? "teal" : ""}>
                      {s.done ? "Done" : prevPending ? "Open" : "Next up"}
                    </Badge>
                  </div>
                );
              })}
            </div>
            <div className="pw-row-wrap">
              <Button
                icon={Link2}
                onClick={() => {
                  const existingNote = (data?.files || []).find(
                    (f) =>
                      !f.deleted &&
                      (f.id === project.noteId ||
                        (f.name || "").toLowerCase() ===
                          `${project.title || ""} notes`.toLowerCase()),
                  );
                  if (existingNote) {
                    window.location.hash =
                      "/workspace/editor/" + existingNote.id;
                  } else {
                    const created = add(
                      "files",
                      {
                        name: `${project.title} notes`,
                        type: "note",
                        folder: "Projects",
                        source: "App copy",
                        content: `<h1>${project.title.replace(/[<>&]/g, "")}</h1><p>${(project.description || "Project notes and next steps.").replace(/[<>&]/g, "")}</p>`,
                        modified: TODAY,
                      },
                      "Project note created",
                      "/workspace/app-drive",
                    );
                    window.location.hash = "/workspace/editor/" + created.id;
                  }
                }}
              >
                Open project note
              </Button>
              <Button
                icon={Copy}
                onClick={() =>
                  add(
                    "projects",
                    {
                      ...project,
                      id: uid(),
                      title: project.title + " copy",
                      steps: steps.map((s) => ({ ...s, done: false })),
                    },
                    "Project chain duplicated",
                    "/plan/projects",
                  )
                }
              >
                Duplicate chain
              </Button>
              <Button
                kind="danger"
                icon={Trash2}
                onClick={() => {
                  const remaining = projects.filter(
                    (p) => p.id !== project.id,
                  );
                  commit(
                    `Deleted project “${project.title}”`,
                    (d) => ({
                      ...d,
                      projects: (d.projects || []).filter(
                        (p) => p.id !== project.id,
                      ),
                    }),
                    "/plan/projects",
                  );
                  setSelected(remaining[0]?.id || "");
                }}
              >
                Delete project
              </Button>
            </div>
            <Disclosure title="Dependency rules">
              <p>
                This ordered chain activates the next step only when all
                previous steps are complete. Reopening a prerequisite resets
                dependent steps. Circular dependencies cannot be added to this
                linear chain.
              </p>
            </Disclosure>
          </motion.section>
        ) : (
          <Empty />
        )}
      </div>
      {creating && (
        <Modal title="New project" onClose={() => setCreating(false)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              const p = add(
                "projects",
                {
                  title,
                  description: "A new idea, one step at a time.",
                  steps: [
                    "Research",
                    "Outline",
                    "Create",
                    "Review",
                    "Finish",
                  ].map((stepTitle) => ({ title: stepTitle, done: false })),
                },
                "Project created",
                "/plan/projects",
              );
              setSelected(p.id);
              setCreating(false);
            }}
          >
            <Field
              label="Project name"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <Button kind="primary">Create project with five-step chain</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
function Routines() {
  const { data, add, update } = useStore();
  const [tab, setTab] = useState("Templates");
  const [editing, setEditing] = useState(null);
  const routines = data?.routines || [];
  const instances = data?.instances || [];
  return (
    <>
      <PageTitle
        title="Routines"
        description="A familiar rhythm for the things you do often."
      >
        <Button
          kind="primary"
          icon={Plus}
          onClick={() =>
            setEditing({ title: "", steps: [""], repeat: "Daily" })
          }
        >
          New routine
        </Button>
      </PageTitle>
      <Segments
        items={["Templates", "Schedule", "Instances"]}
        value={tab}
        onChange={setTab}
      />
      {tab === "Templates" ? (
        <div className="pw-routines">
          {routines.map((r) => (
            <section className="pw-routine" key={r.id}>
              <div className="pw-row-between">
                <div>
                  <h2>{r.title}</h2>
                  <p className="pw-tabular">
                    {(r.steps || []).length} steps · {r.repeat}
                  </p>
                </div>
                <Badge>Template</Badge>
              </div>
              <ol>
                {(r.steps || []).map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
              <div className="pw-row-wrap">
                <Button
                  kind="primary"
                  icon={Play}
                  onClick={() =>
                    add(
                      "instances",
                      {
                        title: r.title,
                        date: TODAY,
                        steps: (r.steps || []).map((title) => ({
                          title,
                          done: false,
                        })),
                      },
                      "Routine instance started",
                      "/plan/routines",
                    )
                  }
                >
                  Start routine
                </Button>
                <IconButton
                  label={`Edit ${r.title}`}
                  onClick={() => setEditing(r)}
                >
                  <MoreHorizontal size={18} />
                </IconButton>
                <IconButton
                  label={`Duplicate ${r.title}`}
                  onClick={() =>
                    add(
                      "routines",
                      { ...r, id: uid(), title: r.title + " copy" },
                      "Routine duplicated",
                      "/plan/routines",
                    )
                  }
                >
                  <Copy size={17} />
                </IconButton>
              </div>
            </section>
          ))}
        </div>
      ) : tab === "Schedule" ? (
        <div className="pw-list-surface">
          {routines.map((r) => (
            <div className="pw-setting-row" key={r.id}>
              <div>
                <strong>{r.title}</strong>
                <p className="pw-tabular">Next session · {TODAY}</p>
              </div>
              <select
                aria-label={`${r.title} repeat`}
                value={r.repeat}
                onChange={(e) =>
                  update(
                    "routines",
                    r.id,
                    { repeat: e.target.value },
                    "Routine schedule changed",
                    "/plan/routines",
                  )
                }
              >
                {["Daily", "Weekdays", "Weekly", "Paused"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      ) : (
        <div className="pw-list-surface">
          {instances.length ? (
            instances.map((r) => (
              <section key={r.id} className="pw-routine">
                <h2>{r.title}</h2>
                <p className="pw-tabular">
                  {r.date} · Instance changes leave the template unchanged.
                </p>
                {(r.steps || []).map((s, i) => (
                  <label className="pw-checkbox" key={i}>
                    <input
                      type="checkbox"
                      checked={s.done}
                      onChange={(e) =>
                        update(
                          "instances",
                          r.id,
                          {
                            steps: (r.steps || []).map((x, j) =>
                              j === i ? { ...x, done: e.target.checked } : x,
                            ),
                          },
                          "Routine step updated",
                        )
                      }
                    />
                    {s.title}
                  </label>
                ))}
              </section>
            ))
          ) : (
            <Empty
              title="Your next routine starts here."
              text="Start a template to create a separate checklist."
            />
          )}
        </div>
      )}
      {editing && (
        <Modal
          title={editing.id ? "Edit routine template" : "New routine template"}
          onClose={() => setEditing(null)}
        >
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              const item = { ...editing, steps: editing.steps.filter(Boolean) };
              if (!item.steps.length) return;
              if (item.id)
                update(
                  "routines",
                  item.id,
                  item,
                  "Template updated; existing instances unchanged",
                );
              else add("routines", item, "Routine template created");
              setEditing(null);
            }}
          >
            <Field
              label="Routine name"
              value={editing.title}
              onChange={(e) =>
                setEditing({ ...editing, title: e.target.value })
              }
              required
            />
            <Select
              label="Schedule"
              options={["Daily", "Weekdays", "Weekly", "Paused"]}
              value={editing.repeat}
              onChange={(e) =>
                setEditing({ ...editing, repeat: e.target.value })
              }
            />
            <Field label="Steps, one per line">
              <textarea
                rows="5"
                value={editing.steps.join("\n")}
                onChange={(e) =>
                  setEditing({ ...editing, steps: e.target.value.split("\n") })
                }
                required
              />
            </Field>
            <Button kind="primary">Save template</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
function Automations() {
  const { data, add, update, commit, notify } = useStore();
  const [tab, setTab] = useState("Rules");
  const [edit, setEdit] = useState(null);
  const automations = data?.automations || [];
  const runs = data?.runs || [];
  const run = (rule, retry = false) => {
    const prior = runs.find(
      (r) => r.ruleId === rule.id && r.status === "Passed",
    );
    if (prior && !retry) {
      notify("Already ran. Duplicate actions prevented.");
      return;
    }
    add(
      "runs",
      {
        ruleId: rule.id,
        title: rule.title,
        status: "Passed",
        time: new Date().toLocaleTimeString(),
        summary: `${rule.when} → ${rule.then}`,
      },
      "Automation dry-run complete",
      "/plan/automations",
    );
  };
  return (
    <>
      <PageTitle
        title="Automations"
        description="A little less repetition. More room for your work."
      >
        <Button
          kind="primary"
          icon={Plus}
          onClick={() =>
            setEdit({
              title: "",
              when: "A task is completed",
              condition: "Task belongs to a project",
              then: "Add a review reminder",
              enabled: true,
            })
          }
        >
          New rule
        </Button>
      </PageTitle>
      <div className="pw-notice">
        Folio automation rules run locally when triggered by your actions.
      </div>
      <Segments items={["Rules", "Runs"]} value={tab} onChange={setTab} />
      {tab === "Rules" ? (
        automations.map((a) => (
          <section className="pw-automation" key={a.id}>
            <div className="pw-row-between">
              <h2>{a.title}</h2>
              <Badge tone={a.enabled ? "teal" : ""}>
                {a.enabled ? "Enabled" : "Paused"}
              </Badge>
            </div>
            <div className="pw-rule-flow">
              <div>
                <small>WHEN</small>
                <strong>{a.when}</strong>
              </div>
              <ArrowRight size={18} />
              <div>
                <small>IF</small>
                <strong>{a.condition}</strong>
              </div>
              <ArrowRight size={18} />
              <div>
                <small>THEN</small>
                <strong>{a.then}</strong>
              </div>
            </div>
            <div className="pw-row-wrap">
              <Button onClick={() => run(a)} disabled={!a.enabled}>
                Dry run
              </Button>
              <Button
                onClick={() =>
                  update(
                    "automations",
                    a.id,
                    { enabled: !a.enabled },
                    a.enabled ? "Rule paused" : "Rule enabled",
                  )
                }
              >
                {a.enabled ? "Pause" : "Enable"}
              </Button>
              <Button onClick={() => setEdit(a)}>Edit rule</Button>
            </div>
          </section>
        ))
      ) : (
        <div className="pw-list-surface">
          {runs.length ? (
            runs.map((r) => (
              <div className="pw-setting-row" key={r.id}>
                <div>
                  <strong>{r.title}</strong>
                  <p className="pw-tabular">
                    {r.time} · {r.summary}
                  </p>
                </div>
                <Badge tone={r.status === "Failed" ? "red" : "teal"}>
                  {r.status}
                </Badge>
                {r.status === "Failed" && (
                  <Button
                    onClick={() => {
                      commit("Automation retry passed", (d) => ({
                        ...d,
                        runs: (d.runs || []).map((x) =>
                          x.id === r.id
                            ? { ...x, status: "Passed" }
                            : x,
                        ),
                      }));
                    }}
                  >
                    Retry
                  </Button>
                )}
              </div>
            ))
          ) : (
            <Empty
              title="No runs yet."
              text="Dry run a rule to see its result."
            />
          )}
        </div>
      )}
      {edit && (
        <Modal
          title={edit.id ? "Edit rule" : "Create an automation"}
          onClose={() => setEdit(null)}
        >
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (edit.id) update("automations", edit.id, edit, "Rule updated");
              else add("automations", edit, "Rule created");
              setEdit(null);
            }}
          >
            <Field
              label="Rule name"
              value={edit.title}
              onChange={(e) => setEdit({ ...edit, title: e.target.value })}
              required
            />
            <Select
              label="When"
              options={[
                "A task is completed",
                "A note is linked",
                "A routine is started",
              ]}
              value={edit.when}
              onChange={(e) => setEdit({ ...edit, when: e.target.value })}
            />
            <Select
              label="If"
              options={[
                "Task belongs to a project",
                "Task is not completed",
                "Priority is high",
              ]}
              value={edit.condition}
              onChange={(e) => setEdit({ ...edit, condition: e.target.value })}
            />
            <Select
              label="Then"
              options={[
                "Add a review reminder",
                "Suggest next eligible step",
                "Create a local activity entry",
              ]}
              value={edit.then}
              onChange={(e) => setEdit({ ...edit, then: e.target.value })}
            />
            <Button kind="primary">Save rule</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
function History({ onTask }) {
  const { data, update } = useStore();
  const [tab, setTab] = useState("Completed");
  const [search, setSearch] = useState("");
  const rows = (data?.tasks || []).filter(
    (t) =>
      (tab === "Overdue"
        ? t.date &&
          t.date < TODAY &&
          !["Completed", "Skipped"].includes(t.status)
        : tab === "Archived"
          ? t.archived
          : t.status === tab) &&
      (t.title || "").toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <PageTitle
        title="History"
        description="Look back at the small steps that got you here."
      />
      <Toolbar>
        <Segments
          items={["Completed", "Overdue", "Skipped", "Archived"]}
          value={tab}
          onChange={setTab}
        />
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Search history…"
        />
      </Toolbar>
      <div className="pw-list-surface">
        {rows.length ? (
          rows.map((t) => (
            <div className="pw-history-row" key={t.id}>
              <CheckCircle2 size={19} />
              <button type="button" onClick={() => onTask(t)}>
                <strong>{t.title}</strong>
                <p className="pw-tabular">
                  {t.completedAt
                    ? new Date(t.completedAt).toLocaleDateString()
                    : t.date || "Unscheduled"}{" "}
                  · {t.project} · Manual
                  {t.date &&
                  t.completedAt &&
                  t.completedAt.slice(0, 10) > t.date
                    ? " · Completed late"
                    : ""}
                </p>
              </button>
              <Badge>{t.archived ? "Archived" : t.status}</Badge>
              <Button
                icon={RotateCcw}
                onClick={() =>
                  update(
                    "tasks",
                    t.id,
                    { status: "To do", archived: false, completedAt: null },
                    "Task restored",
                    "/plan/tasks",
                  )
                }
              >
                Reopen
              </Button>
            </div>
          ))
        ) : (
          <Empty title="Nothing in this chapter yet." />
        )}
      </div>
    </>
  );
}
export default function Plan() {
  const { view } = useParams();
  const [task, setTask] = useState(null);
  const [creating, setCreating] = useState(false);
  const [date, setDate] = useState("");
  const newTask = (d) => {
    setTask(null);
    setDate(d || "");
    setCreating(true);
  };
  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view || "calendar"}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -2 }}
          transition={FADE_FAST}
        >
          {view === "tasks" ? (
            <Tasks onTask={setTask} onNew={newTask} />
          ) : view === "projects" ? (
            <Projects />
          ) : view === "routines" ? (
            <Routines />
          ) : view === "automations" ? (
            <Automations />
          ) : view === "history" ? (
            <History onTask={setTask} />
          ) : (
            <Calendar onTask={setTask} onNew={newTask} />
          )}
        </motion.div>
      </AnimatePresence>
      {(task || creating) && (
        <TaskDialog
          key={task?.id || "new"}
          task={task}
          date={date}
          onClose={() => {
            setTask(null);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}
