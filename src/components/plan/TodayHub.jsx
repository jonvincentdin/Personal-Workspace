import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Inbox,
  Plus,
  Target,
  Timer,
} from "lucide-react";
import { useStore } from "../Store";
import { Button, Empty, IconButton, Segments } from "../ui";
import { TODAY } from "../../data/fixtures";
import { playSuccess, playTap } from "../../lib/soundEffects";
import { useUnifiedDrag } from "../../lib/drag";
import {
  TIMELINE_HOURS,
  addDaysIso,
  createTaskRecord,
  formatHourLabel,
  formatLongDate,
  formatShortDate,
  getMonthGrid,
  getWeekDates,
  isPersonalTask,
  parseTimeToMinutes,
  toggleTaskCompletion,
} from "./planHelpers";

function getNowMinutes() {
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
}

export default function TodayHub({ selectedTaskId, onSelectTask, onNewTask }) {
  const { data, commit, update } = useStore();
  const navigate = useNavigate();

  const [mode, setMode] = useState("Today"); // "Today" | "Week" | "Month"
  const [anchorDate, setAnchorDate] = useState(TODAY);
  const [overdueExpanded, setOverdueExpanded] = useState(true);
  const [unscheduledOpen, setUnscheduledOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [nowMinutes, setNowMinutes] = useState(getNowMinutes);

  const tasks = useMemo(() => data?.tasks || [], [data?.tasks]);
  const allProjects = useMemo(() => data?.projects || [], [data?.projects]);
  const projects = useMemo(
    () => allProjects.filter((p) => !p.archived),
    [allProjects],
  );
  const goals = useMemo(
    () => (data?.goals || []).filter((g) => !g.archived && g.date),
    [data?.goals],
  );

  const projectMap = useMemo(() => {
    const map = new Map();
    for (const p of projects) {
      map.set(p.id, p);
      map.set(p.title.toLowerCase(), p);
    }
    return map;
  }, [projects]);

  useEffect(() => {
    const id = setInterval(() => setNowMinutes(getNowMinutes()), 60000);
    return () => clearInterval(id);
  }, []);

  const drag = useUnifiedDrag({ type: "task" });

  function handleScheduleDrop(payload, { targetId }) {
    const taskId = payload?.taskId || payload?.id;
    if (!taskId || !targetId) return;
    if (targetId.startsWith("slot:")) {
      const [, iso, hourStr] = targetId.split(":");
      const hh = String(Number(hourStr)).padStart(2, "0");
      playTap();
      update(
        "tasks",
        taskId,
        { date: iso, time: `${hh}:00` },
        `Scheduled for ${formatHourLabel(Number(hourStr))}`,
      );
    } else if (targetId.startsWith("day:")) {
      const iso = targetId.slice(4);
      playTap();
      update(
        "tasks",
        taskId,
        { date: iso },
        `Moved to ${formatShortDate(iso, TODAY)}`,
      );
    }
  }

  const activeTasks = useMemo(
    () => tasks.filter((t) => !t.archived),
    [tasks],
  );

  const overdueTasks = useMemo(
    () =>
      activeTasks
        .filter(
          (t) =>
            !["Completed", "Skipped"].includes(t.status) &&
            t.date &&
            t.date < TODAY,
        )
        .sort((a, b) => (a.date || "").localeCompare(b.date || "")),
    [activeTasks],
  );

  const unscheduledTasks = useMemo(
    () =>
      activeTasks.filter(
        (t) =>
          !["Completed", "Skipped"].includes(t.status) &&
          !t.date &&
          isPersonalTask(t, allProjects),
      ),
    [activeTasks, allProjects],
  );

  const dayTasks = useMemo(
    () =>
      activeTasks
        .filter((t) => t.date === anchorDate)
        .sort((a, b) => {
          const aDone = a.status === "Completed" ? 1 : 0;
          const bDone = b.status === "Completed" ? 1 : 0;
          if (aDone !== bDone) return aDone - bDone;
          return (a.time || "99:99").localeCompare(b.time || "99:99");
        }),
    [activeTasks, anchorDate],
  );

  const timedDayTasks = useMemo(
    () => dayTasks.filter((t) => parseTimeToMinutes(t.time) !== null),
    [dayTasks],
  );

  const dayGoals = useMemo(
    () => goals.filter((g) => g.date === anchorDate),
    [goals, anchorDate],
  );

  const dayDoneCount = dayTasks.filter((t) => t.status === "Completed").length;

  function findTaskProject(task) {
    return (
      projectMap.get(task.projectId) ||
      projectMap.get(String(task.project || "").toLowerCase()) ||
      null
    );
  }

  function handleToggleDone(task, e) {
    e?.stopPropagation();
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
      },
      updated.status === "Completed" ? "Task completed" : "Task reopened",
    );
  }

  function handleMoveAllOverdueToday() {
    if (!overdueTasks.length) return;
    playTap();
    const overdueIds = new Set(overdueTasks.map((t) => t.id));
    commit(
      `Moved ${overdueTasks.length} overdue ${overdueTasks.length === 1 ? "task" : "tasks"} to Today`,
      (d) => ({
        ...d,
        tasks: (d.tasks || []).map((t) =>
          overdueIds.has(t.id) ? { ...t, date: TODAY } : t,
        ),
      }),
      "/plan/today",
    );
  }

  function handleQuickAddDay(e) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    playTap();
    const record = createTaskRecord(
      { title, date: anchorDate },
      projects,
    );
    commit(
      "Task scheduled",
      (d) => ({ ...d, tasks: [...(d.tasks || []), record] }),
      "/plan/today",
    );
    setQuickTitle("");
  }

  function shiftRange(dir) {
    if (mode === "Today") {
      setAnchorDate((d) => addDaysIso(d, dir));
    } else if (mode === "Week") {
      setAnchorDate((d) => addDaysIso(d, dir * 7));
    } else {
      const cur = new Date(`${anchorDate}T12:00:00`);
      cur.setMonth(cur.getMonth() + dir);
      setAnchorDate(
        `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-01`,
      );
    }
  }

  const weekDates = useMemo(() => getWeekDates(anchorDate), [anchorDate]);
  const anchorObj = new Date(`${anchorDate}T12:00:00`);
  const monthGrid = useMemo(() => {
    const d = new Date(`${anchorDate}T12:00:00`);
    return getMonthGrid(d.getFullYear(), d.getMonth());
  }, [anchorDate]);

  const rangeHeading =
    mode === "Today"
      ? formatLongDate(anchorDate)
      : mode === "Week"
        ? `${weekDates[0].monthShort} ${weekDates[0].dayNum} – ${weekDates[6].monthShort} ${weekDates[6].dayNum}`
        : anchorObj.toLocaleDateString("en-US", {
            month: "long",
            year: "numeric",
          });

  // Live current-time bar offset (6 AM = 360 min, each hour = 52px)
  const HOUR_HEIGHT = 52;
  const showNowLine =
    anchorDate === TODAY && nowMinutes >= 6 * 60 && nowMinutes <= 24 * 60;
  const nowTopPx = ((nowMinutes - 6 * 60) / 60) * HOUR_HEIGHT;

  return (
    <section className="pw-plan-hub">
      {/* Top Studio Bar */}
      <header className="pw-plan-topbar">
        <div className="pw-plan-topbar-left">
          <h1>{mode === "Today" && anchorDate === TODAY ? "Today" : rangeHeading}</h1>
          <span className="pw-plan-subtitle pw-tabular">
            {mode === "Today" && anchorDate === TODAY
              ? `${formatLongDate(TODAY)} · ${dayDoneCount}/${dayTasks.length} done`
              : mode === "Today"
                ? `${dayDoneCount}/${dayTasks.length} done`
                : `${activeTasks.filter((t) => t.status !== "Completed").length} open tasks`}
          </span>
        </div>

        <div className="pw-plan-topbar-controls">
          <div className="pw-date-nav">
            <IconButton
              label="Previous"
              size="sm"
              onClick={() => shiftRange(-1)}
            >
              <ChevronLeft size={15} />
            </IconButton>
            <button
              type="button"
              className="pw-date-today-btn"
              onClick={() => setAnchorDate(TODAY)}
            >
              Today
            </button>
            <IconButton label="Next" size="sm" onClick={() => shiftRange(1)}>
              <ChevronRight size={15} />
            </IconButton>
          </div>

          <Segments
            value={mode}
            options={["Today", "Week", "Month"]}
            onChange={setMode}
          />

          {mode !== "Today" && (
            <Button
              size="sm"
              icon={Inbox}
              kind={unscheduledOpen ? "primary" : ""}
              onClick={() => setUnscheduledOpen((v) => !v)}
            >
              Unscheduled ({unscheduledTasks.length})
            </Button>
          )}

          <Button
            size="sm"
            kind="primary"
            icon={Plus}
            onClick={() => onNewTask?.({ date: anchorDate })}
          >
            New task
          </Button>
        </div>
      </header>

      {/* MODE 1: TODAY SPLIT VIEW (Left Agenda + Right Hourly Timeline) */}
      {mode === "Today" && (
        <div className="pw-today-split">
          {/* Left Column: Focus & Agenda */}
          <div className="pw-today-agenda">
            {overdueTasks.length > 0 && anchorDate === TODAY && (
              <div className="pw-overdue-card">
                <div className="pw-overdue-head">
                  <button
                    type="button"
                    className="pw-overdue-toggle"
                    onClick={() => setOverdueExpanded((v) => !v)}
                  >
                    <AlertCircle size={14} />
                    <span>Overdue</span>
                    <em className="pw-tabular">{overdueTasks.length}</em>
                    <ChevronDown
                      size={13}
                      className={overdueExpanded ? "open" : ""}
                    />
                  </button>
                  <button
                    type="button"
                    className="pw-overdue-move-btn"
                    onClick={handleMoveAllOverdueToday}
                  >
                    Move all to Today
                  </button>
                </div>

                {overdueExpanded && (
                  <div className="pw-task-list compact">
                    {overdueTasks.map((t) => {
                      const proj = findTaskProject(t);
                      return (
                        <div
                          key={t.id}
                          className={`pw-task-card ${selectedTaskId === t.id ? "selected" : ""}`}
                          {...drag.getDragProps(t.id, { taskId: t.id })}
                          onClick={() => onSelectTask?.(t.id)}
                        >
                          <button
                            type="button"
                            className="pw-task-check"
                            aria-label={`Complete ${t.title}`}
                            onClick={(e) => handleToggleDone(t, e)}
                          />
                          <div className="pw-task-card-main">
                            <span className="pw-task-card-title">{t.title}</span>
                            <div className="pw-task-card-meta pw-tabular">
                              <span className="pw-meta-overdue">
                                {formatShortDate(t.date, TODAY)}
                              </span>
                              {proj && (
                                <span className="pw-project-chip">
                                  <i style={{ background: proj.color || "#007AFF" }} />
                                  {proj.title}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Inline Quick-Add */}
            <form className="pw-quick-add-row" onSubmit={handleQuickAddDay}>
              <Plus size={15} aria-hidden="true" />
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder={`Add a task for ${formatShortDate(anchorDate, TODAY)}…`}
              />
              {quickTitle.trim() && (
                <Button type="submit" size="sm" kind="primary">
                  Add
                </Button>
              )}
            </form>

            {/* Day's Tasks */}
            {dayTasks.length > 0 ? (
              <div className="pw-task-list">
                {dayTasks.map((t) => {
                  const proj = findTaskProject(t);
                  const isDone = t.status === "Completed";
                  const subCount = (t.checklist || []).length;
                  const subDone = (t.checklist || []).filter((s) => s.done).length;
                  return (
                    <div
                      key={t.id}
                      className={`pw-task-card ${isDone ? "done" : ""} ${selectedTaskId === t.id ? "selected" : ""}`}
                      {...drag.getDragProps(t.id, { taskId: t.id })}
                      onClick={() => onSelectTask?.(t.id)}
                    >
                      <button
                        type="button"
                        className={`pw-task-check ${isDone ? "checked" : ""} priority-${String(t.priority || "none").toLowerCase()}`}
                        aria-label={isDone ? `Reopen ${t.title}` : `Complete ${t.title}`}
                        onClick={(e) => handleToggleDone(t, e)}
                      >
                        {isDone && <Check size={11} />}
                      </button>

                      <div className="pw-task-card-main">
                        <span className="pw-task-card-title">{t.title}</span>
                        <div className="pw-task-card-meta pw-tabular">
                          {t.time && (
                            <span className="pw-meta-time">
                              <Clock3 size={11} /> {t.time}
                              {t.duration ? ` · ${t.duration}m` : ""}
                            </span>
                          )}
                          {proj && (
                            <span className="pw-project-chip">
                              <i style={{ background: proj.color || "#007AFF" }} />
                              {proj.title}
                            </span>
                          )}
                          {subCount > 0 && (
                            <span className="pw-meta-subtle">
                              {subDone}/{subCount} steps
                            </span>
                          )}
                        </div>
                      </div>

                      {!isDone && (
                        <IconButton
                          label={`Open details for ${t.title}`}
                          size="sm"
                          className="pw-task-focus-hint"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTask?.(t.id);
                          }}
                        >
                          <Timer size={14} />
                        </IconButton>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <Empty
                icon={CalendarDays}
                title={
                  anchorDate === TODAY
                    ? "Your day is open"
                    : `Nothing planned for ${formatShortDate(anchorDate, TODAY)}`
                }
                text="Add a task above, or drag one onto the timeline to block focus time."
              />
            )}

            {/* Goals Due This Day */}
            {dayGoals.length > 0 && (
              <div className="pw-today-goals-strip">
                <div className="pw-section-kicker">
                  <Target size={13} /> Goals due
                </div>
                {dayGoals.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className="pw-today-goal-row"
                    onClick={() => navigate("/goals/in-progress")}
                  >
                    <strong>{g.title}</strong>
                    <span>{g.category}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Hourly Timeline (6 AM – 11 PM) */}
          <div className="pw-today-timeline-card">
            <div className="pw-timeline-header">
              <span>Timeline</span>
              <small className="pw-tabular">
                Drag tasks onto an hour to time-block
              </small>
            </div>

            <div className="pw-timeline-scroll">
              <div
                className="pw-timeline-grid"
                style={{ height: `${TIMELINE_HOURS.length * HOUR_HEIGHT}px` }}
              >
                {TIMELINE_HOURS.map((hour) => {
                  const slotKey = `slot:${anchorDate}:${hour}`;
                  return (
                    <div
                      key={hour}
                      className="pw-timeline-row"
                      style={{ height: `${HOUR_HEIGHT}px` }}
                      {...drag.getDropProps(slotKey, {
                        onDrop: handleScheduleDrop,
                      })}
                      onClick={() =>
                        onNewTask?.({
                          date: anchorDate,
                          time: `${String(hour).padStart(2, "0")}:00`,
                        })
                      }
                    >
                      <span className="pw-timeline-hour pw-tabular">
                        {formatHourLabel(hour)}
                      </span>
                      <div className="pw-timeline-slot" />
                    </div>
                  );
                })}

                {showNowLine && (
                  <div
                    className="pw-timeline-now"
                    style={{ top: `${nowTopPx}px` }}
                    aria-hidden="true"
                  >
                    <span />
                  </div>
                )}

                {/* Scheduled Time Blocks */}
                <div className="pw-timeline-blocks">
                  {timedDayTasks.map((t) => {
                    const startMin = parseTimeToMinutes(t.time);
                    if (startMin === null) return null;
                    const clampedStart = Math.max(6 * 60, startMin);
                    const topPx = ((clampedStart - 6 * 60) / 60) * HOUR_HEIGHT;
                    const durationMin = Math.max(25, Number(t.duration || 30));
                    const heightPx = Math.max(
                      30,
                      (durationMin / 60) * HOUR_HEIGHT - 3,
                    );
                    const proj = findTaskProject(t);
                    const accent = proj?.color || "var(--brand)";

                    return (
                      <button
                        key={t.id}
                        type="button"
                        className={`pw-time-block ${t.status === "Completed" ? "done" : ""} ${selectedTaskId === t.id ? "selected" : ""}`}
                        style={{
                          top: `${topPx + 1}px`,
                          height: `${heightPx}px`,
                          "--block-accent": accent,
                        }}
                        {...drag.getDragProps(t.id, { taskId: t.id })}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask?.(t.id);
                        }}
                      >
                        <strong className="pw-time-block-title">{t.title}</strong>
                        <span className="pw-time-block-meta pw-tabular">
                          {t.time} · {durationMin}m
                          {proj ? ` · ${proj.title}` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2 & 3: WEEK & MONTH CALENDAR WITH OPTIONAL UNSCHEDULED TRAY */}
      {mode !== "Today" && (
        <div
          className={`pw-calendar-layout ${unscheduledOpen ? "with-tray" : ""}`}
        >
          {unscheduledOpen && (
            <aside className="pw-unscheduled-tray" aria-label="Unscheduled tasks">
              <div className="pw-unscheduled-head">
                <strong>Unscheduled</strong>
                <span className="pw-tabular">{unscheduledTasks.length}</span>
              </div>
              {unscheduledTasks.length > 0 ? (
                <div className="pw-unscheduled-list">
                  {unscheduledTasks.map((t) => {
                    const proj = findTaskProject(t);
                    return (
                      <div
                        key={t.id}
                        className="pw-unscheduled-pill"
                        {...drag.getDragProps(t.id, { taskId: t.id })}
                        onClick={() => onSelectTask?.(t.id)}
                      >
                        <span>{t.title}</span>
                        {proj && (
                          <small style={{ color: proj.color || "var(--muted)" }}>
                            {proj.title}
                          </small>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="pw-muted" style={{ fontSize: "12.5px", margin: 0 }}>
                  Every open task has a date.
                </p>
              )}
            </aside>
          )}

          {mode === "Week" ? (
            <div className="pw-week-grid">
              {weekDates.map((d) => {
                const items = activeTasks
                  .filter((t) => t.date === d.iso)
                  .sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
                const isToday = d.iso === TODAY;
                return (
                  <div
                    key={d.iso}
                    className={`pw-week-col ${isToday ? "today" : ""}`}
                    {...drag.getDropProps(`day:${d.iso}`, {
                      onDrop: handleScheduleDrop,
                    })}
                  >
                    <div className="pw-week-col-head">
                      <button
                        type="button"
                        className="pw-week-day-jump"
                        onClick={() => {
                          setAnchorDate(d.iso);
                          setMode("Today");
                        }}
                      >
                        <span>{d.weekday}</span>
                        <strong className="pw-tabular">{d.dayNum}</strong>
                      </button>
                      <IconButton
                        label={`Add task on ${d.iso}`}
                        size="sm"
                        onClick={() => onNewTask?.({ date: d.iso })}
                      >
                        <Plus size={13} />
                      </IconButton>
                    </div>

                    <div className="pw-week-col-items">
                      {items.map((t) => {
                        const proj = findTaskProject(t);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            className={`pw-cal-event-pill ${t.status === "Completed" ? "done" : ""}`}
                            style={{
                              "--event-accent": proj?.color || "var(--brand)",
                            }}
                            {...drag.getDragProps(t.id, { taskId: t.id })}
                            onClick={() => onSelectTask?.(t.id)}
                          >
                            {t.time && (
                              <em className="pw-tabular">{t.time}</em>
                            )}
                            <span>{t.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="pw-month-grid-wrap">
              <div className="pw-month-weekdays">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((wd) => (
                  <span key={wd}>{wd}</span>
                ))}
              </div>
              <div className="pw-month-grid">
                {monthGrid.map((cell) => {
                  const items = activeTasks.filter((t) => t.date === cell.iso);
                  const cellGoals = goals.filter((g) => g.date === cell.iso);
                  const isToday = cell.iso === TODAY;
                  return (
                    <div
                      key={cell.iso}
                      className={`pw-month-cell ${!cell.inMonth ? "outside" : ""} ${isToday ? "today" : ""}`}
                      {...drag.getDropProps(`day:${cell.iso}`, {
                        onDrop: handleScheduleDrop,
                      })}
                      onClick={() => {
                        setAnchorDate(cell.iso);
                        setMode("Today");
                      }}
                    >
                      <span className="pw-month-day-num pw-tabular">
                        {cell.dayNum}
                      </span>
                      <div className="pw-month-cell-events">
                        {items.slice(0, 3).map((t) => {
                          const proj = findTaskProject(t);
                          return (
                            <button
                              key={t.id}
                              type="button"
                              className={`pw-month-pill ${t.status === "Completed" ? "done" : ""}`}
                              style={{
                                "--event-accent": proj?.color || "var(--brand)",
                              }}
                              {...drag.getDragProps(t.id, { taskId: t.id })}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTask?.(t.id);
                              }}
                            >
                              {t.title}
                            </button>
                          );
                        })}
                        {cellGoals.slice(0, 1).map((g) => (
                          <span key={g.id} className="pw-month-pill goal">
                            {g.title}
                          </span>
                        ))}
                        {items.length > 3 && (
                          <small className="pw-month-more pw-tabular">
                            +{items.length - 3} more
                          </small>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
