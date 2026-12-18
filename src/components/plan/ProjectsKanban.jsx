import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  Check,
  FileText,
  FolderKanban,
  MoreHorizontal,
  Plus,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { useStore } from "../Store";
import { Button, Confirm, Empty, Field, IconButton, Modal, Progress } from "../ui";
import { TODAY, uid } from "../../data/fixtures";
import { api } from "../../lib/apiClient";
import { playSuccess, playDelete, playTap } from "../../lib/soundEffects";
import { useUnifiedDrag } from "../../lib/drag";
import {
  DEFAULT_PROJECT_COLUMNS,
  PROJECT_COLORS,
  createTaskRecord,
  formatShortDate,
  getProjectProgress,
  getProjectTasks,
  moveTaskToColumn,
  normalizeProjectColumns,
  resolveTaskColumnId,
  toggleTaskCompletion,
} from "./planHelpers";

export default function ProjectsKanban({ selectedTaskId, onSelectTask }) {
  const {
    data,
    commit,
    update,
    serverConnected,
    activeProjectId,
    setActiveProjectId,
  } = useStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryProjectId = searchParams.get("project") || "";

  const [showArchived, setShowArchived] = useState(false);
  const [localProjectId, setLocalProjectId] = useState("");
  const [mobileBoardOpen, setMobileBoardOpen] = useState(false);

  const selectedProjectId =
    localProjectId || queryProjectId || activeProjectId || "";
  const selectProject = (id) => {
    setLocalProjectId(id);
    setActiveProjectId?.(id);
  };

  // Create project modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newColor, setNewColor] = useState(PROJECT_COLORS[0]);
  const [newTargetDate, setNewTargetDate] = useState("");

  // Settings & Delete confirm modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(null);

  // Inline column add / rename + inline card add
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColTitle, setNewColTitle] = useState("");
  const [editingColId, setEditingColId] = useState(null);
  const [editingColTitle, setEditingColTitle] = useState("");
  const [openColMenuId, setOpenColMenuId] = useState(null);
  const [cardDrafts, setCardDrafts] = useState({});

  const allProjects = useMemo(() => data?.projects || [], [data?.projects]);
  const tasks = useMemo(() => data?.tasks || [], [data?.tasks]);
  const files = useMemo(
    () => (data?.files || []).filter((f) => !f.deleted),
    [data?.files],
  );

  const visibleProjects = useMemo(
    () => allProjects.filter((p) => Boolean(p.archived) === showArchived),
    [allProjects, showArchived],
  );

  const activeProject = useMemo(() => {
    if (!visibleProjects.length) return null;
    return (
      visibleProjects.find((p) => p.id === selectedProjectId) ||
      visibleProjects[0]
    );
  }, [visibleProjects, selectedProjectId]);

  const activeColumns = useMemo(
    () => (activeProject ? normalizeProjectColumns(activeProject.columns) : []),
    [activeProject],
  );

  const projectTasks = useMemo(
    () => (activeProject ? getProjectTasks(tasks, activeProject) : []),
    [tasks, activeProject],
  );

  const activeProgress = useMemo(
    () =>
      activeProject
        ? getProjectProgress(activeProject, tasks)
        : { total: 0, done: 0, pct: 0 },
    [activeProject, tasks],
  );

  const drag = useUnifiedDrag({ type: "kanban-card" });

  function handleBoardDrop(payload, { targetId }) {
    const taskId = payload?.taskId || payload?.id;
    if (!activeProject || !taskId || !targetId) return;
    if (targetId.startsWith("col:")) {
      const colId = targetId.slice(4);
      playTap();
      commit(
        "Card moved",
        (d) => ({
          ...d,
          tasks: moveTaskToColumn(
            d.tasks || [],
            taskId,
            activeProject,
            colId,
            null,
          ),
        }),
        "/plan/projects",
      );
    } else if (targetId.startsWith("card:")) {
      const [, colId, beforeTaskId] = targetId.split(":");
      if (beforeTaskId === taskId) return;
      playTap();
      commit(
        "Card reordered",
        (d) => ({
          ...d,
          tasks: moveTaskToColumn(
            d.tasks || [],
            taskId,
            activeProject,
            colId,
            beforeTaskId,
          ),
        }),
        "/plan/projects",
      );
    }
  }

  function handleCreateProject(e) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    playTap();
    const project = {
      id: uid(),
      title,
      description: newDesc.trim(),
      color: newColor,
      status: "active",
      columns: DEFAULT_PROJECT_COLUMNS.map((c) => ({ ...c })),
      targetDate: newTargetDate,
      linkedNoteId: "",
      archived: false,
    };
    commit(
      "Project created",
      (d) => ({ ...d, projects: [...(d.projects || []), project] }),
      "/plan/projects",
    );
    selectProject(project.id);
    setMobileBoardOpen(true);
    setShowArchived(false);
    setCreateOpen(false);
    setNewTitle("");
    setNewDesc("");
    setNewTargetDate("");
    setNewColor(PROJECT_COLORS[0]);
  }

  function handleAddColumn(e) {
    e.preventDefault();
    if (!activeProject) return;
    const title = newColTitle.trim();
    if (!title) return;
    playTap();
    const nextCols = [
      ...activeColumns,
      { id: `col-${uid().slice(0, 8)}`, title, done: false },
    ];
    update("projects", activeProject.id, { columns: nextCols }, "Column added");
    setNewColTitle("");
    setAddingColumn(false);
  }

  function handleRenameColumn(colId) {
    if (!activeProject) return;
    const title = editingColTitle.trim();
    setEditingColId(null);
    if (!title) return;
    const nextCols = activeColumns.map((c) =>
      c.id === colId ? { ...c, title } : c,
    );
    update("projects", activeProject.id, { columns: nextCols });
  }

  function handleMoveColumn(colId, delta) {
    if (!activeProject) return;
    const idx = activeColumns.findIndex((c) => c.id === colId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= activeColumns.length) return;
    const nextCols = [...activeColumns];
    const [moved] = nextCols.splice(idx, 1);
    nextCols.splice(targetIdx, 0, moved);
    update("projects", activeProject.id, { columns: nextCols });
    setOpenColMenuId(null);
  }

  function handleToggleDoneColumn(colId) {
    if (!activeProject) return;
    const nextCols = activeColumns.map((c) =>
      c.id === colId ? { ...c, done: !c.done } : c,
    );
    update("projects", activeProject.id, { columns: nextCols });
    setOpenColMenuId(null);
  }

  function handleDeleteColumn(colId) {
    if (!activeProject || activeColumns.length <= 1) return;
    playDelete();
    const nextCols = activeColumns.filter((c) => c.id !== colId);
    const fallbackCol = nextCols[0];
    commit(
      "Column removed",
      (d) => ({
        ...d,
        projects: (d.projects || []).map((p) =>
          p.id === activeProject.id ? { ...p, columns: nextCols } : p,
        ),
        tasks: (d.tasks || []).map((t) =>
          t.projectId === activeProject.id && t.columnId === colId
            ? {
                ...t,
                columnId: fallbackCol.id,
                status: fallbackCol.done ? "Completed" : "To do",
              }
            : t,
        ),
      }),
      "/plan/projects",
    );
    setOpenColMenuId(null);
  }

  function handleAddCard(colId, e) {
    e.preventDefault();
    if (!activeProject) return;
    const title = String(cardDrafts[colId] || "").trim();
    if (!title) return;
    playTap();
    const colCards = projectTasks.filter(
      (t) => resolveTaskColumnId(t, activeProject) === colId,
    );
    const record = createTaskRecord(
      {
        title,
        projectId: activeProject.id,
        project: activeProject.title,
        columnId: colId,
        sortOrder: colCards.length,
      },
      allProjects,
    );
    commit(
      "Task added to board",
      (d) => ({ ...d, tasks: [...(d.tasks || []), record] }),
      "/plan/projects",
    );
    setCardDrafts((prev) => ({ ...prev, [colId]: "" }));
  }

  function handleToggleCardDone(task, e) {
    e.stopPropagation();
    const updated = toggleTaskCompletion(task, allProjects);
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

  function handleCreateProjectNote() {
    if (!activeProject) return;
    const noteId = uid();
    const doc = {
      id: noteId,
      name: `${activeProject.title} — Brief`,
      type: "note",
      folder: "Projects",
      source: "Project brief",
      content: `<h1>${activeProject.title}</h1><p>${activeProject.description || "Project overview, notes, and key decisions."}</p>`,
      modified: TODAY,
      lastOpenedAt: new Date().toISOString(),
    };
    commit(
      "Project brief created",
      (d) => ({
        ...d,
        files: [...(d.files || []), doc],
        projects: (d.projects || []).map((p) =>
          p.id === activeProject.id ? { ...p, linkedNoteId: noteId } : p,
        ),
      }),
      `/workspace/editor/${noteId}`,
    );
    navigate(`/workspace/editor/${noteId}`);
  }

  function handleChangeProjectColor(projectId, hex) {
    if (!projectId || !hex) return;
    playTap();
    update("projects", projectId, { color: hex }, "Project color updated");
    if (serverConnected && !data?.settings?.offline) {
      api.updateProject(projectId, { color: hex }).catch(() => {});
    }
  }

  function handleChangeProjectBrief(projectId, linkedNoteId) {
    if (!projectId) return;
    playTap();
    update(
      "projects",
      projectId,
      { linkedNoteId },
      linkedNoteId ? "Project brief updated" : "Project brief unlinked",
    );
    if (serverConnected && !data?.settings?.offline) {
      api.updateProject(projectId, { linkedNoteId }).catch(() => {});
    }
  }

  function handleDeleteProject(targetProj = activeProject) {
    if (!targetProj?.id) return;
    playDelete();
    const delId = targetProj.id;
    commit(
      "Project deleted",
      (d) => ({
        ...d,
        projects: (d.projects || []).filter((p) => p.id !== delId),
        tasks: (d.tasks || []).map((t) =>
          t.projectId === delId
            ? { ...t, projectId: null, project: "Personal", columnId: "" }
            : t,
        ),
        goals: (d.goals || []).map((g) =>
          g.project === delId ? { ...g, project: "" } : g,
        ),
      }),
      "/plan/projects",
      { forceSync: true },
    );
    if (serverConnected && !data?.settings?.offline) {
      api.deleteProject(delId).catch(() => {});
    }
    setConfirmDeleteProject(null);
    if (activeProject?.id === delId) {
      setSettingsOpen(false);
      setMobileBoardOpen(false);
      selectProject("");
    }
    if (queryProjectId === delId) {
      navigate("/plan/projects", { replace: true });
    }
  }

  return (
    <section
      className={`pw-projects-split ${mobileBoardOpen && activeProject ? "mobile-board-open" : ""}`}
    >
      {/* Left Projects Rail (Desktop persistent; Mobile overview screen) */}
      <aside className="pw-projects-rail" aria-label="Projects list">
        <div className="pw-projects-rail-head">
          <h1>Projects</h1>
          <Button
            size="sm"
            kind="primary"
            icon={Plus}
            onClick={() => setCreateOpen(true)}
          >
            New
          </Button>
        </div>

        <div className="pw-projects-rail-filter">
          <button
            type="button"
            className={!showArchived ? "active" : ""}
            onClick={() => setShowArchived(false)}
          >
            Active ({allProjects.filter((p) => !p.archived).length})
          </button>
          <button
            type="button"
            className={showArchived ? "active" : ""}
            onClick={() => setShowArchived(true)}
          >
            Archived ({allProjects.filter((p) => p.archived).length})
          </button>
        </div>

        {visibleProjects.length === 0 ? (
          <div className="pw-projects-rail-empty">
            <p className="pw-muted">
              {showArchived
                ? "No archived projects."
                : "Create your first Kanban project board."}
            </p>
            {!showArchived && (
              <Button size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
                New project
              </Button>
            )}
          </div>
        ) : (
          <div className="pw-projects-rail-list">
            {visibleProjects.map((p) => {
              const prog = getProjectProgress(p, tasks);
              const isSelected = activeProject?.id === p.id;
              return (
                <div
                  key={p.id}
                  className={`pw-project-rail-item ${isSelected ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="pw-project-rail-main"
                    onClick={() => {
                      playTap();
                      selectProject(p.id);
                      setMobileBoardOpen(true);
                    }}
                  >
                    <div className="pw-project-rail-row">
                      <span
                        className="pw-project-dot"
                        style={{ background: p.color || "#007AFF" }}
                        aria-hidden="true"
                      />
                      <strong className="pw-project-rail-title">{p.title}</strong>
                      <span className="pw-project-rail-count pw-tabular">
                        {prog.done}/{prog.total}
                      </span>
                    </div>
                    <div className="pw-project-rail-bar">
                      <span
                        style={{
                          width: `${prog.pct}%`,
                          background: p.color || "var(--brand)",
                        }}
                      />
                    </div>
                    {p.targetDate && (
                      <span className="pw-project-rail-date pw-tabular">
                        Target {formatShortDate(p.targetDate, TODAY)}
                      </span>
                    )}
                  </button>
                  <div className="pw-project-rail-actions">
                    <button
                      type="button"
                      className="pw-project-rail-icon"
                      aria-label={`Project settings for ${p.title}`}
                      title="Color & settings"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectProject(p.id);
                        setSettingsOpen(true);
                      }}
                    >
                      <Settings2 size={13} />
                    </button>
                    <button
                      type="button"
                      className="pw-project-rail-icon danger"
                      aria-label={`Delete project ${p.title}`}
                      title="Delete project"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteProject(p);
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </aside>

      {/* Right Live Kanban Workspace */}
      <div className="pw-kanban-workspace">
        {!activeProject ? (
          <Empty
            icon={FolderKanban}
            title="Organize work into Kanban boards"
            text="Every card on a project board is a real task synced with Today and Tasks."
          >
            <Button kind="primary" icon={Plus} onClick={() => setCreateOpen(true)}>
              Create project
            </Button>
          </Empty>
        ) : (
          <>
            <header className="pw-kanban-header">
              <div className="pw-kanban-header-left">
                <IconButton
                  label="All projects"
                  size="sm"
                  className="pw-kanban-mobile-back"
                  onClick={() => setMobileBoardOpen(false)}
                >
                  <ArrowLeft size={16} />
                </IconButton>
                <button
                  type="button"
                  className="pw-project-dot-btn"
                  title="Change project color"
                  aria-label="Change project color"
                  onClick={() => setSettingsOpen(true)}
                >
                  <span
                    className="pw-project-dot lg"
                    style={{ background: activeProject.color || "#007AFF" }}
                    aria-hidden="true"
                  />
                </button>
                <div className="pw-kanban-title-wrap">
                  <h2>{activeProject.title}</h2>
                  {activeProject.description && (
                    <p>{activeProject.description}</p>
                  )}
                </div>
              </div>

              <div className="pw-kanban-header-right">
                <div className="pw-kanban-progress pw-tabular">
                  <span>
                    {activeProgress.done}/{activeProgress.total} done ({activeProgress.pct}%)
                  </span>
                  <Progress value={activeProgress.pct} />
                </div>

                {activeProject.targetDate && (
                  <span className="pw-kanban-target pw-tabular">
                    <CalendarDays size={12} />{" "}
                    {formatShortDate(activeProject.targetDate, TODAY)}
                  </span>
                )}

                {activeProject.linkedNoteId &&
                files.some((f) => f.id === activeProject.linkedNoteId) ? (
                  <Button
                    size="sm"
                    icon={FileText}
                    onClick={() =>
                      navigate(`/workspace/editor/${activeProject.linkedNoteId}`)
                    }
                  >
                    Brief
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    kind="ghost"
                    icon={FileText}
                    onClick={handleCreateProjectNote}
                  >
                    Add brief
                  </Button>
                )}

                <Button
                  size="sm"
                  icon={Settings2}
                  onClick={() => setSettingsOpen(true)}
                >
                  Settings
                </Button>
                <IconButton
                  label="Delete project"
                  size="sm"
                  onClick={() => setConfirmDeleteProject(activeProject)}
                >
                  <Trash2 size={15} />
                </IconButton>
              </div>
            </header>

            {/* Draggable Kanban Columns */}
            <div className="pw-kanban-board">
              {activeColumns.map((col, colIndex) => {
                const colCards = projectTasks.filter(
                  (t) => resolveTaskColumnId(t, activeProject) === col.id,
                );
                return (
                  <div
                    key={col.id}
                    className={`pw-kanban-col ${col.done ? "is-done-col" : ""}`}
                    {...drag.getDropProps(`col:${col.id}`, {
                      onDrop: handleBoardDrop,
                    })}
                  >
                    <div className="pw-kanban-col-head">
                      {editingColId === col.id ? (
                        <input
                          type="text"
                          className="pw-kanban-col-rename"
                          value={editingColTitle}
                          autoFocus
                          onChange={(e) => setEditingColTitle(e.target.value)}
                          onBlur={() => handleRenameColumn(col.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenameColumn(col.id);
                            if (e.key === "Escape") setEditingColId(null);
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="pw-kanban-col-title"
                          onClick={() => {
                            setEditingColId(col.id);
                            setEditingColTitle(col.title);
                          }}
                          title="Click to rename column"
                        >
                          <span>{col.title}</span>
                          <em className="pw-tabular">{colCards.length}</em>
                        </button>
                      )}

                      <div className="pw-kanban-col-menu-wrap">
                        <IconButton
                          label={`Column options for ${col.title}`}
                          size="sm"
                          onClick={() =>
                            setOpenColMenuId((cur) =>
                              cur === col.id ? null : col.id,
                            )
                          }
                        >
                          <MoreHorizontal size={15} />
                        </IconButton>
                        {openColMenuId === col.id && (
                          <div className="pw-kanban-col-menu" role="menu">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingColId(col.id);
                                setEditingColTitle(col.title);
                                setOpenColMenuId(null);
                              }}
                            >
                              Rename column
                            </button>
                            <button
                              type="button"
                              disabled={colIndex === 0}
                              onClick={() => handleMoveColumn(col.id, -1)}
                            >
                              Move left
                            </button>
                            <button
                              type="button"
                              disabled={colIndex === activeColumns.length - 1}
                              onClick={() => handleMoveColumn(col.id, 1)}
                            >
                              Move right
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleDoneColumn(col.id)}
                            >
                              {col.done
                                ? "Unmark as Done column"
                                : "Mark as Done column"}
                            </button>
                            {activeColumns.length > 1 && (
                              <button
                                type="button"
                                className="danger"
                                onClick={() => handleDeleteColumn(col.id)}
                              >
                                Delete column
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pw-kanban-cards">
                      {colCards.map((card) => {
                        const isDone = card.status === "Completed";
                        const subTotal = (card.checklist || []).length;
                        const subDone = (card.checklist || []).filter(
                          (s) => s.done,
                        ).length;
                        const isOverdue =
                          !isDone && card.date && card.date < TODAY;

                        return (
                          <div
                            key={card.id}
                            className={`pw-kanban-card ${isDone ? "done" : ""} ${selectedTaskId === card.id ? "selected" : ""}`}
                            {...drag.getDragProps(card.id, { taskId: card.id })}
                            {...drag.getDropProps(`card:${col.id}:${card.id}`, {
                              onDrop: handleBoardDrop,
                              mode: "edge",
                            })}
                            onClick={() => onSelectTask?.(card.id)}
                          >
                            <div className="pw-kanban-card-top">
                              <button
                                type="button"
                                className={`pw-task-check ${isDone ? "checked" : ""} priority-${String(card.priority || "none").toLowerCase()}`}
                                aria-label={
                                  isDone
                                    ? `Reopen ${card.title}`
                                    : `Complete ${card.title}`
                                }
                                onClick={(e) => handleToggleCardDone(card, e)}
                              >
                                {isDone && <Check size={11} />}
                              </button>
                              <span className="pw-kanban-card-title">
                                {card.title}
                              </span>
                            </div>

                            {(card.date ||
                              (card.priority && card.priority !== "None") ||
                              subTotal > 0) && (
                              <div className="pw-kanban-card-meta pw-tabular">
                                {card.date && (
                                  <span
                                    className={
                                      isOverdue ? "pw-meta-overdue" : "pw-meta-date"
                                    }
                                  >
                                    <CalendarDays size={11} />{" "}
                                    {formatShortDate(card.date, TODAY)}
                                  </span>
                                )}
                                {card.priority && card.priority !== "None" && (
                                  <span
                                    className={`pw-priority-pill p-${String(card.priority).toLowerCase()}`}
                                  >
                                    {card.priority}
                                  </span>
                                )}
                                {subTotal > 0 && (
                                  <span className="pw-meta-subtle">
                                    {subDone}/{subTotal}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Inline Quick Add Card */}
                    <form
                      className="pw-kanban-add-card"
                      onSubmit={(e) => handleAddCard(col.id, e)}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <input
                        type="text"
                        value={cardDrafts[col.id] || ""}
                        onChange={(e) =>
                          setCardDrafts((prev) => ({
                            ...prev,
                            [col.id]: e.target.value,
                          }))
                        }
                        placeholder="Add task…"
                      />
                    </form>
                  </div>
                );
              })}

              {/* + Add Column */}
              <div className="pw-kanban-add-col">
                {addingColumn ? (
                  <form
                    className="pw-kanban-add-col-form"
                    onSubmit={handleAddColumn}
                  >
                    <input
                      type="text"
                      value={newColTitle}
                      autoFocus
                      placeholder="Column name…"
                      onChange={(e) => setNewColTitle(e.target.value)}
                    />
                    <div className="pw-kanban-add-col-actions">
                      <Button
                        type="submit"
                        size="sm"
                        kind="primary"
                        disabled={!newColTitle.trim()}
                      >
                        Add
                      </Button>
                      <IconButton
                        label="Cancel"
                        size="sm"
                        type="button"
                        onClick={() => {
                          setAddingColumn(false);
                          setNewColTitle("");
                        }}
                      >
                        <X size={14} />
                      </IconButton>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="pw-kanban-add-col-btn"
                    onClick={() => setAddingColumn(true)}
                  >
                    <Plus size={15} /> Add column
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Create Project Modal */}
      {createOpen && (
        <Modal title="New Kanban project" onClose={() => setCreateOpen(false)}>
          <form className="pw-form-stack" onSubmit={handleCreateProject}>
            <Field
              label="Project name"
              value={newTitle}
              autoFocus
              placeholder="e.g. Capstone Launch, Q3 Portfolio…"
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <Field
              label="Short description (optional)"
              value={newDesc}
              placeholder="What does done look like?"
              onChange={(e) => setNewDesc(e.target.value)}
            />
            <Field
              label="Target date (optional)"
              type="date"
              value={newTargetDate}
              onChange={(e) => setNewTargetDate(e.target.value)}
            />
            <div className="pw-color-picker-row">
              <span>Color</span>
              <div className="pw-color-swatches">
                {PROJECT_COLORS.map((hex) => {
                  const isActive =
                    String(newColor || "").toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      className={`pw-color-swatch ${isActive ? "active" : ""}`}
                      style={{ background: hex }}
                      aria-label={`Color ${hex}`}
                      aria-pressed={isActive}
                      onClick={() => setNewColor(hex)}
                    >
                      {isActive && <Check size={12} color="#FFFFFF" strokeWidth={2.75} />}
                    </button>
                  );
                })}
                <label className="pw-color-custom-wrap" title="Pick custom color">
                  <input
                    type="color"
                    className="pw-color-custom"
                    aria-label="Custom project color"
                    value={/^#[0-9a-fA-F]{6}$/.test(newColor) ? newColor : "#007AFF"}
                    onChange={(e) => setNewColor(e.target.value)}
                  />
                </label>
              </div>
            </div>
            <div className="pw-modal-actions">
              <Button type="button" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" kind="primary" disabled={!newTitle.trim()}>
                Create board
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Project Settings Modal */}
      {settingsOpen && activeProject && (
        <Modal
          title="Project settings"
          onClose={() => setSettingsOpen(false)}
        >
          <div className="pw-form-stack">
            <Field
              label="Title"
              value={activeProject.title}
              onChange={(e) =>
                update("projects", activeProject.id, { title: e.target.value })
              }
            />
            <Field
              label="Description"
              value={activeProject.description || ""}
              onChange={(e) =>
                update("projects", activeProject.id, {
                  description: e.target.value,
                })
              }
            />
            <Field
              label="Target date"
              type="date"
              value={activeProject.targetDate || ""}
              onChange={(e) =>
                update("projects", activeProject.id, {
                  targetDate: e.target.value,
                })
              }
            />
            <div className="pw-color-picker-row">
              <span>Accent color</span>
              <div className="pw-color-swatches">
                {PROJECT_COLORS.map((hex) => {
                  const isActive =
                    String(activeProject.color || "").toLowerCase() ===
                    hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      className={`pw-color-swatch ${isActive ? "active" : ""}`}
                      style={{ background: hex }}
                      aria-label={`Color ${hex}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        handleChangeProjectColor(activeProject.id, hex)
                      }
                    >
                      {isActive && <Check size={12} color="#FFFFFF" strokeWidth={2.75} />}
                    </button>
                  );
                })}
                <label className="pw-color-custom-wrap" title="Pick custom color">
                  <input
                    type="color"
                    className="pw-color-custom"
                    aria-label="Custom project color"
                    value={
                      /^#[0-9a-fA-F]{6}$/.test(activeProject.color || "")
                        ? activeProject.color
                        : "#007AFF"
                    }
                    onChange={(e) =>
                      handleChangeProjectColor(activeProject.id, e.target.value)
                    }
                  />
                </label>
              </div>
            </div>
            <Field label="Linked Library document">
              <select
                value={activeProject.linkedNoteId || ""}
                onChange={(e) =>
                  handleChangeProjectBrief(activeProject.id, e.target.value)
                }
              >
                <option value="">None</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="pw-modal-actions spread">
              <div className="pw-row-gap">
                <Button
                  size="sm"
                  icon={Archive}
                  onClick={() => {
                    update(
                      "projects",
                      activeProject.id,
                      { archived: !activeProject.archived },
                      activeProject.archived
                        ? "Project restored"
                        : "Project archived",
                    );
                    setSettingsOpen(false);
                  }}
                >
                  {activeProject.archived ? "Restore" : "Archive"}
                </Button>
                <Button
                  size="sm"
                  kind="danger"
                  icon={Trash2}
                  onClick={() => setConfirmDeleteProject(activeProject)}
                >
                  Delete
                </Button>
              </div>
              <Button kind="primary" onClick={() => setSettingsOpen(false)}>
                Done
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {confirmDeleteProject && (
        <Confirm
          title={`Delete “${confirmDeleteProject.title}”?`}
          text="This deletes the project board. Its tasks will be kept and moved to Personal."
          confirmLabel="Delete project"
          onConfirm={() => handleDeleteProject(confirmDeleteProject)}
          onCancel={() => setConfirmDeleteProject(null)}
        />
      )}
    </section>
  );
}
