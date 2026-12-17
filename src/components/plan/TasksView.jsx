import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  Check,
  Clock3,
  ListTodo,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useStore } from "../Store";
import { Button, Empty, SearchField, Segments } from "../ui";
import { TODAY } from "../../data/fixtures";
import { playSuccess, playTap } from "../../lib/soundEffects";
import {
  PRIORITY_ORDER,
  addDaysIso,
  createTaskRecord,
  filterTasksBySmartView,
  formatShortDate,
  groupUpcomingTasks,
  toggleTaskCompletion,
} from "./planHelpers";

const SMART_VIEWS = [
  { id: "inbox", label: "Inbox" },
  { id: "upcoming", label: "Upcoming" },
  { id: "all", label: "All" },
  { id: "overdue", label: "Overdue" },
  { id: "completed", label: "Completed" },
];

export function TaskRow({ task, projects = [], selected = false, onOpen, onToggle, onReopen }) {
  const isDone = task.status === "Completed";
  const proj = projects.find(
    (p) =>
      p.id === task.projectId ||
      (!task.projectId &&
        p.title &&
        String(task.project || "").toLowerCase() === p.title.toLowerCase()),
  );
  const subCount = (task.checklist || []).length;
  const subDone = (task.checklist || []).filter((s) => s.done).length;
  const isOverdue = !isDone && task.date && task.date < TODAY;

  return (
    <div
      className={`pw-task-card ${isDone ? "done" : ""} ${selected ? "selected" : ""}`}
      onClick={() => onOpen?.(task.id)}
    >
      <button
        type="button"
        className={`pw-task-check ${isDone ? "checked" : ""} priority-${String(task.priority || "none").toLowerCase()}`}
        aria-label={isDone ? `Reopen ${task.title}` : `Complete ${task.title}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggle?.(task);
        }}
      >
        {isDone && <Check size={11} />}
      </button>

      <div className="pw-task-card-main">
        <span className="pw-task-card-title">{task.title}</span>
        <div className="pw-task-card-meta pw-tabular">
          {task.date && (
            <span className={isOverdue ? "pw-meta-overdue" : "pw-meta-date"}>
              <CalendarDays size={11} /> {formatShortDate(task.date, TODAY)}
            </span>
          )}
          {task.time && (
            <span className="pw-meta-time">
              <Clock3 size={11} /> {task.time}
            </span>
          )}
          {proj && (
            <span className="pw-project-chip">
              <i style={{ background: proj.color || "#007AFF" }} />
              {proj.title}
            </span>
          )}
          {task.priority && task.priority !== "None" && (
            <span
              className={`pw-priority-pill p-${String(task.priority).toLowerCase()}`}
            >
              {task.priority}
            </span>
          )}
          {subCount > 0 && (
            <span className="pw-meta-subtle">
              {subDone}/{subCount}
            </span>
          )}
          {task.archived && <span className="pw-meta-subtle">Archived</span>}
        </div>
      </div>

      {(isDone || task.archived) && onReopen && (
        <Button
          size="sm"
          kind="ghost"
          icon={RotateCcw}
          onClick={(e) => {
            e.stopPropagation();
            onReopen(task);
          }}
        >
          Reopen
        </Button>
      )}
    </div>
  );
}

export default function TasksView({ selectedTaskId, onSelectTask }) {
  const { data, commit, update } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlView = (searchParams.get("view") || "").toLowerCase();
  const activeView = SMART_VIEWS.some((v) => v.id === urlView)
    ? urlView
    : "all";

  const [projectFilter, setProjectFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [sortBy, setSortBy] = useState("date");
  const [queryText, setQueryText] = useState("");

  // Inline Quick-Add state
  const [quickTitle, setQuickTitle] = useState("");
  const [quickDate, setQuickDate] = useState("");
  const [quickPriority, setQuickPriority] = useState("None");
  const [quickProjectId, setQuickProjectId] = useState("");

  const tasks = useMemo(() => data?.tasks || [], [data?.tasks]);
  const projects = useMemo(
    () => (data?.projects || []).filter((p) => !p.archived),
    [data?.projects],
  );

  const counts = useMemo(
    () => ({
      inbox: filterTasksBySmartView(tasks, "inbox", TODAY).length,
      upcoming: filterTasksBySmartView(tasks, "upcoming", TODAY).length,
      all: filterTasksBySmartView(tasks, "all", TODAY).length,
      overdue: filterTasksBySmartView(tasks, "overdue", TODAY).length,
      completed: filterTasksBySmartView(tasks, "completed", TODAY).length,
    }),
    [tasks],
  );

  const filtered = useMemo(() => {
    let list = filterTasksBySmartView(tasks, activeView, TODAY);

    if (projectFilter === "personal") {
      list = list.filter((t) => !t.projectId);
    } else if (projectFilter !== "all") {
      list = list.filter((t) => t.projectId === projectFilter);
    }

    if (priorityFilter !== "All") {
      list = list.filter((t) => (t.priority || "None") === priorityFilter);
    }

    const q = queryText.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          String(t.title || "").toLowerCase().includes(q) ||
          String(t.notes || "").toLowerCase().includes(q) ||
          String(t.project || "").toLowerCase().includes(q),
      );
    }

    if (activeView !== "upcoming" && activeView !== "completed") {
      list = [...list].sort((a, b) => {
        if (sortBy === "priority") {
          return (
            (PRIORITY_ORDER[a.priority || "None"] ?? 4) -
            (PRIORITY_ORDER[b.priority || "None"] ?? 4)
          );
        }
        if (sortBy === "title") {
          return String(a.title || "").localeCompare(String(b.title || ""));
        }
        return (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99");
      });
    }
    return list;
  }, [tasks, activeView, projectFilter, priorityFilter, queryText, sortBy]);

  const upcomingGroups = useMemo(
    () => (activeView === "upcoming" ? groupUpcomingTasks(filtered, TODAY) : []),
    [activeView, filtered],
  );

  function setSmartView(nextId) {
    setSearchParams(nextId === "all" ? {} : { view: nextId }, { replace: true });
  }

  function handleQuickAdd(e) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    playTap();
    const effectiveDate =
      quickDate || (activeView === "upcoming" ? TODAY : "");
    const effectiveProject =
      quickProjectId ||
      (projectFilter !== "all" && projectFilter !== "personal"
        ? projectFilter
        : "");
    const record = createTaskRecord(
      {
        title,
        date: effectiveDate,
        priority: quickPriority,
        projectId: effectiveProject || null,
      },
      projects,
    );
    commit(
      "Task added",
      (d) => ({ ...d, tasks: [...(d.tasks || []), record] }),
      "/plan/tasks",
    );
    setQuickTitle("");
  }

  function handleToggle(task) {
    const updated = toggleTaskCompletion(task, projects);
    if (updated.status === "Completed") playSuccess();
    else playTap();
    update(
      "tasks",
      task.id,
      {
        status: updated.status,
        completedAt: updated.completedAt,
        columnId: updated.columnId,
        archived: updated.status === "Completed" ? task.archived : false,
      },
      updated.status === "Completed" ? "Task completed" : "Task reopened",
    );
  }

  function handleReopen(task) {
    playTap();
    const updated =
      task.status === "Completed"
        ? toggleTaskCompletion(task, projects)
        : { ...task, status: "To do", completedAt: null };
    update(
      "tasks",
      task.id,
      {
        status: "To do",
        completedAt: null,
        archived: false,
        columnId: updated.columnId,
      },
      "Task reopened",
    );
  }

  return (
    <section className="pw-tasks-studio">
      <header className="pw-plan-topbar">
        <div className="pw-plan-topbar-left">
          <h1>Tasks</h1>
          <span className="pw-plan-subtitle pw-tabular">
            {counts.all} open · {counts.overdue} overdue · {counts.completed} completed
          </span>
        </div>

        <div className="pw-plan-topbar-controls">
          <Segments
            value={activeView}
            options={SMART_VIEWS.map((v) => ({
              value: v.id,
              label: `${v.label}${counts[v.id] > 0 && v.id !== "completed" ? ` ${counts[v.id]}` : ""}`,
            }))}
            onChange={setSmartView}
          />
        </div>
      </header>

      {/* Compact Filter Strip */}
      <div className="pw-tasks-filters">
        <SearchField
          value={queryText}
          onChange={setQueryText}
          placeholder="Search tasks…"
        />

        <select
          aria-label="Filter by project"
          className="pw-filter-select"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
        >
          <option value="all">All projects</option>
          <option value="personal">Personal only</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by priority"
          className="pw-filter-select"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="All">Any priority</option>
          <option value="Urgent">Urgent</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>

        {activeView !== "upcoming" && activeView !== "completed" && (
          <select
            aria-label="Sort tasks"
            className="pw-filter-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="date">Sort: Date</option>
            <option value="priority">Sort: Priority</option>
            <option value="title">Sort: A–Z</option>
          </select>
        )}
      </div>

      {/* Instant Quick-Add Bar */}
      {activeView !== "completed" && (
        <form className="pw-tasks-quickadd" onSubmit={handleQuickAdd}>
          <div className="pw-tasks-quickadd-input">
            <Plus size={16} aria-hidden="true" />
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Add a task and press Enter…"
            />
          </div>
          <div className="pw-tasks-quickadd-chips">
            <button
              type="button"
              className={`pw-chip-btn ${quickDate === TODAY ? "active" : ""}`}
              onClick={() => setQuickDate((d) => (d === TODAY ? "" : TODAY))}
            >
              Today
            </button>
            <button
              type="button"
              className={`pw-chip-btn ${quickDate === addDaysIso(TODAY, 1) ? "active" : ""}`}
              onClick={() => {
                const tom = addDaysIso(TODAY, 1);
                setQuickDate((d) => (d === tom ? "" : tom));
              }}
            >
              Tomorrow
            </button>
            <input
              type="date"
              aria-label="Task date"
              className="pw-chip-date pw-tabular"
              value={quickDate}
              onChange={(e) => setQuickDate(e.target.value)}
            />
            <select
              aria-label="Quick add priority"
              className="pw-chip-select"
              value={quickPriority}
              onChange={(e) => setQuickPriority(e.target.value)}
            >
              <option value="None">Priority</option>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
            <select
              aria-label="Quick add project"
              className="pw-chip-select"
              value={quickProjectId}
              onChange={(e) => setQuickProjectId(e.target.value)}
            >
              <option value="">Personal</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <Button
              type="submit"
              size="sm"
              kind="primary"
              disabled={!quickTitle.trim()}
            >
              Add
            </Button>
          </div>
        </form>
      )}

      {/* Task Stream */}
      {filtered.length === 0 ? (
        <Empty
          icon={ListTodo}
          title={
            activeView === "completed"
              ? "No completed tasks yet"
              : activeView === "overdue"
                ? "Zero overdue tasks"
                : activeView === "inbox"
                  ? "Inbox is clear"
                  : "No matching tasks"
          }
          text={
            activeView === "completed"
              ? "Completed and archived tasks will appear here so you can review or reopen them anytime."
              : "Use the quick-add bar above to capture your next task."
          }
        />
      ) : activeView === "upcoming" ? (
        <div className="pw-task-groups">
          {upcomingGroups.map((group) => (
            <div key={group.key} className="pw-task-group">
              <h2 className="pw-task-group-title">
                <span>{group.label}</span>
                <small className="pw-tabular">{group.items.length}</small>
              </h2>
              <div className="pw-task-list">
                {group.items.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    projects={projects}
                    selected={selectedTaskId === t.id}
                    onOpen={onSelectTask}
                    onToggle={handleToggle}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="pw-task-list">
          {filtered.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              projects={projects}
              selected={selectedTaskId === t.id}
              onOpen={onSelectTask}
              onToggle={handleToggle}
              onReopen={activeView === "completed" ? handleReopen : undefined}
            />
          ))}
        </div>
      )}
    </section>
  );
}
