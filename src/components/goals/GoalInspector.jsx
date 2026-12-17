import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  FolderKanban,
  GripVertical,
  ImagePlus,
  Link2,
  ListPlus,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { useStore } from "../Store";
import { Badge, Button, IconButton, Progress } from "../ui";
import { uid } from "../../data/fixtures";
import { playDelete, playSuccess, playTap } from "../../lib/soundEffects";
import { FADE_FAST, SPRING_SHEET } from "../../lib/motion";
import { useUnifiedDrag } from "../../lib/drag";
import {
  DEFAULT_PROJECT_COLUMNS,
  createTaskRecord,
} from "../plan/planHelpers";
import {
  GOAL_CATEGORIES,
  STAGE_OPTIONS,
  getCategoryMeta,
  getGoalProgress,
  reorderMilestones,
} from "./goalsHelpers";

export default function GoalInspector({ goalId, onClose }) {
  const { data, commit, update, notify } = useStore();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const goals = data?.goals || [];
  const projects = (data?.projects || []).filter((p) => !p.archived);
  const tasks = data?.tasks || [];
  const goal = goals.find((g) => g.id === goalId) || null;

  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneDue, setMilestoneDue] = useState("");
  const [customCategoryDraft, setCustomCategoryDraft] = useState("");
  const [showCustomCategory, setShowCustomCategory] = useState(false);

  const milestoneDrag = useUnifiedDrag({ type: "goal-milestone" });

  useEffect(() => {
    if (!goal) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goal, onClose]);

  if (!goal) return null;

  const progress = getGoalProgress(goal, projects, tasks);
  const {
    milestones,
    linkedProject,
    projectProgress,
    pct,
    allMilestonesComplete,
  } = progress;
  const catMeta = getCategoryMeta(goal.category);
  const isCustomCategory = !GOAL_CATEGORIES.some(
    (c) => c.name.toLowerCase() === String(goal.category || "").toLowerCase(),
  );

  const patchGoal = (patch, message) => {
    update(
      "goals",
      goal.id,
      patch,
      message || "Goal updated",
      "/goals/all-goals",
    );
  };

  const handleToggleMilestone = (msId) => {
    const target = milestones.find((m) => m.id === msId);
    const nextDone = !target?.done;
    if (nextDone) playSuccess();
    else playTap();
    const nextMilestones = milestones.map((m) =>
      m.id === msId ? { ...m, done: nextDone } : m,
    );
    patchGoal({ milestones: nextMilestones }, "Milestone updated");
  };

  const handleAddMilestone = (e) => {
    e.preventDefault();
    const title = milestoneTitle.trim();
    if (!title) return;
    playTap();
    const nextMilestones = [
      ...milestones,
      {
        id: uid(),
        title,
        done: false,
        dueDate: milestoneDue || "",
        linkedTaskId: "",
      },
    ];
    patchGoal({ milestones: nextMilestones }, "Milestone added");
    setMilestoneTitle("");
    setMilestoneDue("");
  };

  const handleRemoveMilestone = (msId) => {
    playDelete();
    const nextMilestones = milestones.filter((m) => m.id !== msId);
    patchGoal({ milestones: nextMilestones }, "Milestone removed");
  };

  const handleUpdateMilestoneDate = (msId, dueDate) => {
    const nextMilestones = milestones.map((m) =>
      m.id === msId ? { ...m, dueDate } : m,
    );
    patchGoal({ milestones: nextMilestones }, "Milestone date updated");
  };

  const handleSendMilestoneToTasks = (ms) => {
    if (ms.linkedTaskId) {
      navigate("/plan/tasks");
      onClose?.();
      return;
    }
    const newTask = createTaskRecord(
      {
        title: ms.title,
        notes: `Milestone from goal: ${goal.title}`,
        date: ms.dueDate || goal.date || "",
        projectId: linkedProject ? linkedProject.id : null,
        project: linkedProject ? linkedProject.title : goal.category || "Personal",
        goalId: goal.id,
      },
      projects,
    );

    const nextMilestones = milestones.map((m) =>
      m.id === ms.id ? { ...m, linkedTaskId: newTask.id } : m,
    );

    playSuccess();
    commit(
      "Milestone sent to Plan · Tasks",
      (d) => ({
        ...d,
        tasks: [...(d.tasks || []), newTask],
        goals: (d.goals || []).map((g) =>
          g.id === goal.id ? { ...g, milestones: nextMilestones } : g,
        ),
      }),
      "/plan/tasks",
    );
  };

  const handlePromoteToProject = () => {
    if (linkedProject) {
      navigate("/plan/projects");
      onClose?.();
      return;
    }
    const newProjectId = uid();
    const newProject = {
      id: newProjectId,
      title: goal.title || "Untitled Project",
      description: goal.description || `Project board promoted from goal "${goal.title}".`,
      color: catMeta.accent,
      status: "active",
      columns: DEFAULT_PROJECT_COLUMNS.map((c) => ({ ...c })),
      targetDate: goal.date || "",
      linkedNoteId: "",
      steps: [],
    };

    const existingOpenMilestones = milestones.filter((m) => !m.done);
    const createdTasks = [];
    const updatedMilestones = milestones.map((m, idx) => {
      if (m.done || m.linkedTaskId) return m;
      const taskRecord = createTaskRecord(
        {
          title: m.title,
          notes: `From goal: ${goal.title}`,
          date: m.dueDate || goal.date || "",
          projectId: newProjectId,
          project: newProject.title,
          columnId: "todo",
          sortOrder: idx,
          goalId: goal.id,
        },
        [...projects, newProject],
      );
      createdTasks.push(taskRecord);
      return { ...m, linkedTaskId: taskRecord.id };
    });

    // If there were no open milestones, add one starter task so the board feels alive
    if (existingOpenMilestones.length === 0) {
      createdTasks.push(
        createTaskRecord(
          {
            title: `Plan first step for ${goal.title}`,
            date: goal.date || "",
            projectId: newProjectId,
            project: newProject.title,
            columnId: "todo",
            sortOrder: 0,
            goalId: goal.id,
          },
          [...projects, newProject],
        ),
      );
    }

    playSuccess();
    commit(
      `Promoted "${goal.title}" to a Plan project`,
      (d) => ({
        ...d,
        projects: [...(d.projects || []), newProject],
        tasks: [...(d.tasks || []), ...createdTasks],
        goals: (d.goals || []).map((g) =>
          g.id === goal.id
            ? {
                ...g,
                project: newProjectId,
                status: g.status === "Planned" ? "In progress" : g.status,
                milestones: updatedMilestones,
              }
            : g,
        ),
      }),
      "/plan/projects",
    );
  };

  const handleCoverUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      notify("Please choose a cover image smaller than 4 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        patchGoal({ cover: reader.result }, "Cover photo updated");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleDeleteGoal = () => {
    playDelete();
    commit(
      "Goal deleted",
      (d) => ({
        ...d,
        goals: (d.goals || []).filter((g) => g.id !== goal.id),
      }),
      "/goals/all-goals",
    );
    onClose?.();
  };

  return (
    <AnimatePresence>
      <div className="pw-task-inspector-layer" role="dialog" aria-label={`Inspect goal ${goal.title}`}>
        <motion.div
          className="pw-task-inspector-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={FADE_FAST}
          onClick={onClose}
        />
        <motion.aside
          className="pw-task-inspector pw-goal-inspector"
          initial={{ x: 420, opacity: 0.6 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 420, opacity: 0 }}
          transition={SPRING_SHEET}
        >
          {/* Inspector Header */}
          <div className="pw-task-inspector-head">
            <div className="pw-goal-stage-pills" role="group" aria-label="Goal stage">
              {STAGE_OPTIONS.map((stage) => {
                const active =
                  String(goal.status || "Planned").toLowerCase() ===
                  stage.value.toLowerCase();
                return (
                  <button
                    key={stage.value}
                    type="button"
                    className={`pw-chip-btn ${active ? "active" : ""}`}
                    onClick={() => {
                      if (stage.value === "Completed") playSuccess();
                      else playTap();
                      patchGoal(
                        {
                          status: stage.value,
                          completedAt:
                            stage.value === "Completed"
                              ? goal.completedAt || new Date().toISOString()
                              : null,
                        },
                        stage.value === "Completed"
                          ? "Goal achieved · achievements updated"
                          : `Moved to ${stage.label}`,
                      );
                    }}
                  >
                    {stage.label}
                  </button>
                );
              })}
            </div>
            <div className="pw-task-inspector-head-actions">
              <IconButton
                size="sm"
                label={goal.favorite ? "Remove favorite" : "Favorite goal"}
                aria-pressed={Boolean(goal.favorite)}
                className={goal.favorite ? "active" : ""}
                onClick={() => {
                  playTap();
                  patchGoal(
                    { favorite: !goal.favorite },
                    goal.favorite ? "Removed from favorites" : "Goal favorited",
                  );
                }}
              >
                <Star size={15} fill={goal.favorite ? "currentColor" : "none"} />
              </IconButton>
              <IconButton
                size="sm"
                label={goal.archived ? "Restore goal" : "Archive goal"}
                onClick={() => {
                  playTap();
                  patchGoal(
                    { archived: !goal.archived },
                    goal.archived ? "Goal restored" : "Goal archived",
                  );
                  onClose?.();
                }}
              >
                {goal.archived ? <RotateCcw size={15} /> : <Archive size={15} />}
              </IconButton>
              <IconButton
                size="sm"
                label="Delete goal"
                onClick={handleDeleteGoal}
              >
                <Trash2 size={15} />
              </IconButton>
              <IconButton size="sm" label="Close inspector" onClick={onClose}>
                <X size={16} />
              </IconButton>
            </div>
          </div>

          <div className="pw-task-inspector-body">
            {/* Cover / Accent Strip */}
            <div
              className={`pw-goal-inspector-cover ${goal.cover ? "has-image" : ""}`}
              style={
                goal.cover
                  ? { backgroundImage: `url(${goal.cover})` }
                  : {
                      background: `linear-gradient(135deg, ${catMeta.soft}, transparent 75%)`,
                      borderColor: catMeta.soft,
                    }
              }
            >
              <span
                className="pw-goal-cat-dot"
                style={{ backgroundColor: catMeta.accent }}
              />
              <span className="pw-goal-inspector-cat-label">{catMeta.name}</span>
              <div className="pw-goal-inspector-cover-actions">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={handleCoverUpload}
                />
                <button
                  type="button"
                  className="pw-goal-cover-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus size={13} />
                  {goal.cover ? "Change cover" : "Add cover"}
                </button>
                {goal.cover && (
                  <button
                    type="button"
                    className="pw-goal-cover-btn"
                    onClick={() => patchGoal({ cover: "" }, "Cover removed")}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {/* Editable Title & Why */}
            <input
              type="text"
              className={`pw-task-inspector-title ${goal.status === "Completed" ? "done" : ""}`}
              value={goal.title || ""}
              maxLength={140}
              placeholder="Goal title"
              onChange={(e) => patchGoal({ title: e.target.value })}
            />
            <textarea
              className="pw-task-inspector-notes"
              rows={2}
              value={goal.description || ""}
              placeholder="Why does this goal matter to you?"
              onChange={(e) => patchGoal({ description: e.target.value })}
            />

            {/* Progress Summary */}
            <div className="pw-goal-inspector-progress">
              <Progress
                value={pct}
                label={
                  progress.source === "project" && projectProgress
                    ? `Linked project · ${projectProgress.done}/${projectProgress.total} tasks`
                    : `${progress.milestoneDone} of ${progress.milestoneTotal} milestones`
                }
              />
            </div>

            {/* Gentle Completion Prompt when all milestones are checked off */}
            {allMilestonesComplete && goal.status !== "Completed" && (
              <div className="pw-goal-complete-prompt">
                <Sparkles size={15} />
                <div>
                  <strong>All milestones checked off.</strong>
                  <span> Ready to mark this goal achieved and save a memory?</span>
                </div>
                <Button
                  size="sm"
                  kind="primary"
                  icon={CheckCircle2}
                  onClick={() => {
                    playSuccess();
                    patchGoal(
                      {
                        status: "Completed",
                        completedAt: new Date().toISOString(),
                      },
                      "Goal achieved · achievements updated",
                    );
                  }}
                >
                  Mark achieved
                </Button>
              </div>
            )}

            {/* Category & Target Date */}
            <div className="pw-task-inspector-section">
              <div className="pw-goal-inspector-meta-grid">
                <label className="pw-goal-meta-field">
                  <span>Category</span>
                  <select
                    value={showCustomCategory ? "__custom__" : isCustomCategory ? "__custom__" : goal.category || "Personal"}
                    onChange={(e) => {
                      if (e.target.value === "__custom__") {
                        setShowCustomCategory(true);
                        setCustomCategoryDraft(isCustomCategory ? goal.category : "");
                      } else {
                        setShowCustomCategory(false);
                        patchGoal({ category: e.target.value }, "Category updated");
                      }
                    }}
                  >
                    {GOAL_CATEGORIES.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                    <option value="__custom__">
                      {isCustomCategory ? `Custom (${goal.category})` : "Custom category…"}
                    </option>
                  </select>
                </label>
                <label className="pw-goal-meta-field">
                  <span>
                    <CalendarDays size={12} /> Target date
                  </span>
                  <input
                    type="date"
                    className="pw-tabular"
                    value={goal.date || ""}
                    onChange={(e) =>
                      patchGoal({ date: e.target.value }, "Target date updated")
                    }
                  />
                </label>
              </div>
              {(showCustomCategory || isCustomCategory) && (
                <div className="pw-goal-custom-cat-row">
                  <input
                    type="text"
                    placeholder="Type custom category (e.g. Music, Family)…"
                    maxLength={28}
                    value={showCustomCategory ? customCategoryDraft : goal.category || ""}
                    onChange={(e) => {
                      if (showCustomCategory) setCustomCategoryDraft(e.target.value);
                      else patchGoal({ category: e.target.value });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && showCustomCategory && customCategoryDraft.trim()) {
                        e.preventDefault();
                        patchGoal({ category: customCategoryDraft.trim() }, "Category updated");
                        setShowCustomCategory(false);
                      }
                    }}
                  />
                  {showCustomCategory && (
                    <Button
                      size="sm"
                      kind="primary"
                      onClick={() => {
                        if (!customCategoryDraft.trim()) return;
                        patchGoal({ category: customCategoryDraft.trim() }, "Category updated");
                        setShowCustomCategory(false);
                      }}
                    >
                      Apply
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Interactive Milestones */}
            <div className="pw-task-inspector-section">
              <div className="pw-goal-section-head">
                <h3>Milestones</h3>
                <span className="pw-muted pw-tabular">
                  {progress.milestoneDone}/{progress.milestoneTotal}
                </span>
              </div>

              {milestones.length > 0 ? (
                <div className="pw-goal-milestones-editor">
                  {milestones.map((m) => (
                    <div
                      key={m.id}
                      className={`pw-goal-ms-item ${m.done ? "done" : ""}`}
                      {...milestoneDrag.getDragProps(m.id, { title: m.title })}
                      {...milestoneDrag.getDropProps(m.id, {
                        mode: "edge",
                        onDrop: ({ sourceId, edge }) => {
                          if (!sourceId || sourceId === m.id) return;
                          const reordered = reorderMilestones(
                            milestones,
                            sourceId,
                            m.id,
                            edge,
                          );
                          playTap();
                          patchGoal({ milestones: reordered }, "Milestones reordered");
                        },
                      })}
                    >
                      <span className="pw-goal-ms-grip" aria-hidden="true">
                        <GripVertical size={13} />
                      </span>
                      <button
                        type="button"
                        className={`pw-check-circle ${m.done ? "checked" : ""}`}
                        aria-label={m.done ? `Mark "${m.title}" incomplete` : `Complete "${m.title}"`}
                        onClick={() => handleToggleMilestone(m.id)}
                      >
                        {m.done && <Check size={11} strokeWidth={3} />}
                      </button>
                      <div className="pw-goal-ms-content">
                        <span className={m.done ? "struck" : ""}>{m.title}</span>
                        <div className="pw-goal-ms-sub">
                          <input
                            type="date"
                            aria-label={`Due date for ${m.title}`}
                            className="pw-goal-ms-date pw-tabular"
                            value={m.dueDate || ""}
                            onChange={(e) =>
                              handleUpdateMilestoneDate(m.id, e.target.value)
                            }
                          />
                          <button
                            type="button"
                            className={`pw-goal-ms-task-btn ${m.linkedTaskId ? "linked" : ""}`}
                            title={
                              m.linkedTaskId
                                ? "Already in Plan · Tasks (click to open)"
                                : "Send this milestone to Plan · Tasks"
                            }
                            onClick={() => handleSendMilestoneToTasks(m)}
                          >
                            {m.linkedTaskId ? (
                              <>
                                <Check size={11} /> In Tasks
                              </>
                            ) : (
                              <>
                                <ListPlus size={11} /> Send to Tasks
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <IconButton
                        size="sm"
                        label={`Remove milestone ${m.title}`}
                        onClick={() => handleRemoveMilestone(m.id)}
                      >
                        <X size={13} />
                      </IconButton>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="pw-muted pw-goal-ms-empty">
                  Break this goal into small, concrete milestones.
                </p>
              )}

              <form className="pw-goal-ms-add" onSubmit={handleAddMilestone}>
                <input
                  type="text"
                  placeholder="Add a milestone…"
                  value={milestoneTitle}
                  onChange={(e) => setMilestoneTitle(e.target.value)}
                />
                <input
                  type="date"
                  aria-label="New milestone target date"
                  className="pw-tabular"
                  value={milestoneDue}
                  onChange={(e) => setMilestoneDue(e.target.value)}
                />
                <Button
                  size="sm"
                  kind="primary"
                  type="submit"
                  icon={Plus}
                  disabled={!milestoneTitle.trim()}
                >
                  Add
                </Button>
              </form>
            </div>

            {/* Live Project Bridge */}
            <div className="pw-task-inspector-section">
              <div className="pw-goal-section-head">
                <h3>
                  <FolderKanban size={14} /> Plan Project Bridge
                </h3>
              </div>

              {linkedProject ? (
                <div className="pw-goal-bridge-card">
                  <div className="pw-goal-bridge-top">
                    <span
                      className="pw-goal-cat-dot"
                      style={{ backgroundColor: linkedProject.color || "#007AFF" }}
                    />
                    <strong>{linkedProject.title}</strong>
                    <Badge tone={projectProgress?.pct === 100 ? "teal" : ""}>
                      <span className="pw-tabular">
                        {projectProgress?.done ?? 0}/{projectProgress?.total ?? 0} tasks
                      </span>
                    </Badge>
                  </div>
                  <Progress
                    value={projectProgress?.pct ?? 0}
                    label="Live project board progress"
                  />
                  <div className="pw-goal-bridge-actions">
                    <Button
                      size="sm"
                      kind="primary"
                      icon={ArrowUpRight}
                      onClick={() => {
                        navigate("/plan/projects");
                        onClose?.();
                      }}
                    >
                      Open Kanban Board
                    </Button>
                    <Button
                      size="sm"
                      kind="text"
                      icon={Unlink}
                      onClick={() => patchGoal({ project: "" }, "Project unlinked")}
                    >
                      Unlink
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="pw-goal-bridge-empty">
                  <p className="pw-muted">
                    Turn this goal into an active Kanban board in Plan, or connect an existing project.
                  </p>
                  <div className="pw-goal-bridge-controls">
                    <Button
                      size="sm"
                      kind="primary"
                      icon={FolderKanban}
                      onClick={handlePromoteToProject}
                    >
                      Promote to Project
                    </Button>
                    {projects.length > 0 && (
                      <label className="pw-goal-bridge-select">
                        <Link2 size={13} />
                        <select
                          aria-label="Connect existing project"
                          value=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            patchGoal(
                              { project: e.target.value },
                              "Linked to Plan project",
                            );
                          }}
                        >
                          <option value="">Link existing…</option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Memory & Reflection */}
            <div className="pw-task-inspector-section">
              <div className="pw-goal-section-head">
                <h3>
                  <BookOpen size={14} /> Memory & Reflection
                </h3>
                {goal.status === "Completed" && (
                  <Badge tone="teal">Shown in Achievements</Badge>
                )}
              </div>
              <textarea
                className="pw-task-inspector-notes pw-goal-memory-input"
                rows={3}
                value={goal.memory || ""}
                placeholder={
                  goal.status === "Completed"
                    ? "What do you want to remember about achieving this goal?"
                    : "Capture a note or reflection as you work toward this goal…"
                }
                onChange={(e) => patchGoal({ memory: e.target.value })}
              />
            </div>
          </div>
        </motion.aside>
      </div>
    </AnimatePresence>
  );
}
