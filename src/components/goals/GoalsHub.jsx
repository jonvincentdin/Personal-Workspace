import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  Archive,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  FolderKanban,
  Map as MapIcon,
  Plus,
  Star,
  Target,
} from "lucide-react";
import { useStore } from "../Store";
import {
  Badge,
  Button,
  Empty,
  Field,
  IconButton,
  InlineAdd,
  Modal,
  PageTitle,
  Progress,
  SearchField,
  Segments,
  Select,
} from "../ui";
import { TODAY, uid } from "../../data/fixtures";
import { playSuccess, playTap } from "../../lib/soundEffects";
import { FADE_FAST } from "../../lib/motion";
import {
  GOAL_CATEGORIES,
  STAGE_OPTIONS,
  buildRoadmapGroups,
  formatGoalDate,
  getCategoryMeta,
  getGoalProgress,
  getStageLabel,
  normalizeMilestones,
} from "./goalsHelpers";
import GoalInspector from "./GoalInspector";

function NewGoalModal({ onClose, onCreated }) {
  const { add, data } = useStore();
  const projects = (data?.projects || []).filter((p) => !p.archived);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Personal");
  const [customCategory, setCustomCategory] = useState("");
  const [status, setStatus] = useState("Planned");
  const [date, setDate] = useState("");
  const [project, setProject] = useState("");
  const [milestones, setMilestones] = useState([]);
  const [cover, setCover] = useState("");

  const resolvedCategory =
    category === "__custom__"
      ? customCategory.trim() || "Personal"
      : category;

  return (
    <Modal title="New goal" onClose={onClose} wide>
      <form
        className="pw-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const newGoal = {
            id: uid(),
            title: title.trim(),
            description: description.trim(),
            category: resolvedCategory,
            date,
            status,
            project,
            milestones,
            favorite: false,
            memory: "",
            cover,
            archived: false,
            completedAt:
              status === "Completed" ? new Date().toISOString() : null,
          };
          playSuccess();
          add("goals", newGoal, "Goal created", "/goals/all-goals");
          onCreated?.(newGoal.id);
          onClose();
        }}
      >
        <Field
          label="Goal title"
          placeholder="e.g. Run a half marathon, Visit Kyoto, Launch side project"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={140}
        />
        <Field label="Why does this matter?">
          <textarea
            rows={2}
            placeholder="Optional context or motivation…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <div className="pw-form-grid">
          <Select
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            options={[
              ...GOAL_CATEGORIES.map((c) => ({ value: c.name, label: c.name })),
              { value: "__custom__", label: "Custom category…" },
            ]}
          />
          <Select
            label="Stage"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={STAGE_OPTIONS.map((s) => ({
              value: s.value,
              label: s.label,
            }))}
          />
          <Field
            label="Target date (optional)"
            type="date"
            className="pw-tabular"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <Select
            label="Link to Plan project"
            value={project}
            onChange={(e) => setProject(e.target.value)}
            options={[
              { value: "", label: "None (link or promote later)" },
              ...projects.map((p) => ({ value: p.id, label: p.title })),
            ]}
          />
        </div>
        {category === "__custom__" && (
          <Field
            label="Custom category name"
            placeholder="e.g. Music, Family, Reading"
            value={customCategory}
            onChange={(e) => setCustomCategory(e.target.value)}
            maxLength={28}
          />
        )}

        <div className="pw-goal-modal-ms">
          <h3>Milestones (optional)</h3>
          {milestones.map((m) => (
            <div className="pw-row-between" key={m.id}>
              <span>{m.title}</span>
              <Button
                type="button"
                kind="text"
                onClick={() =>
                  setMilestones((prev) => prev.filter((x) => x.id !== m.id))
                }
              >
                Remove
              </Button>
            </div>
          ))}
          <InlineAdd
            placeholder="Add a milestone step…"
            onAdd={(msTitle) =>
              setMilestones((prev) => [
                ...prev,
                {
                  id: uid(),
                  title: msTitle,
                  done: false,
                  dueDate: "",
                  linkedTaskId: "",
                },
              ])
            }
          />
        </div>

        <Field label="Cover image (optional)">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === "string") setCover(reader.result);
              };
              reader.readAsDataURL(f);
            }}
          />
        </Field>
        {cover && (
          <img
            className="pw-cover-preview"
            src={cover}
            alt="Selected goal cover preview"
          />
        )}

        <div className="pw-form-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary" type="submit" disabled={!title.trim()}>
            Create goal
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function GoalCard({ goal, projects, tasks, onSelect, onToggleNextMilestone, onToggleFavorite }) {
  const navigate = useNavigate();
  const cat = getCategoryMeta(goal.category);
  const progress = getGoalProgress(goal, projects, tasks);
  const {
    milestoneDone,
    milestoneTotal,
    nextMilestone,
    linkedProject,
    projectProgress,
    pct,
  } = progress;

  return (
    <motion.article
      className={`pw-goal-card ${goal.status === "Completed" ? "achieved" : ""}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={FADE_FAST}
      onClick={() => onSelect(goal.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(goal.id);
        }
      }}
    >
      {goal.cover ? (
        <div
          className="pw-goal-card-media"
          style={{ backgroundImage: `url(${goal.cover})` }}
        />
      ) : (
        <div
          className="pw-goal-card-accent"
          style={{ backgroundColor: cat.accent }}
        />
      )}

      <div className="pw-goal-card-body">
        <div className="pw-goal-card-top">
          <span className="pw-goal-cat-pill" style={{ background: cat.soft }}>
            <span
              className="pw-goal-cat-dot"
              style={{ backgroundColor: cat.accent }}
            />
            {cat.name}
          </span>
          <div className="pw-goal-card-top-right">
            <Badge tone={goal.status === "Completed" ? "teal" : ""}>
              {getStageLabel(goal.status)}
            </Badge>
            <IconButton
              size="sm"
              label={goal.favorite ? "Remove favorite" : "Favorite goal"}
              aria-pressed={Boolean(goal.favorite)}
              className={goal.favorite ? "active" : ""}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(goal);
              }}
            >
              <Star size={14} fill={goal.favorite ? "currentColor" : "none"} />
            </IconButton>
          </div>
        </div>

        <h2 className="pw-goal-card-title">{goal.title}</h2>
        {goal.description && (
          <p className="pw-goal-card-desc">{goal.description}</p>
        )}

        <div className="pw-goal-card-progress">
          <Progress
            value={pct}
            label={
              progress.source === "project" && projectProgress
                ? `Project · ${projectProgress.done}/${projectProgress.total} tasks`
                : milestoneTotal > 0
                  ? `${milestoneDone} of ${milestoneTotal} milestones`
                  : goal.status === "Completed"
                    ? "Achieved"
                    : "No milestones yet"
            }
          />
        </div>

        {nextMilestone && goal.status !== "Completed" && (
          <div
            className="pw-goal-next-step"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="pw-check-circle"
              aria-label={`Complete next milestone: ${nextMilestone.title}`}
              onClick={() => onToggleNextMilestone(goal, nextMilestone.id)}
            />
            <span className="pw-goal-next-label">
              <small>Next</small>
              {nextMilestone.title}
            </span>
          </div>
        )}

        {goal.status === "Completed" && goal.memory && (
          <div className="pw-goal-memory-snippet">
            <BookOpen size={13} />
            <span>{goal.memory}</span>
          </div>
        )}

        <div className="pw-goal-card-foot">
          <span className="pw-muted pw-tabular pw-goal-date-chip">
            <CalendarDays size={12} />
            {goal.date ? formatGoalDate(goal.date) : "Undated"}
          </span>

          {linkedProject ? (
            <button
              type="button"
              className="pw-goal-bridge-pill"
              onClick={(e) => {
                e.stopPropagation();
                navigate("/plan/projects");
              }}
              title={`Open linked project "${linkedProject.title}"`}
            >
              <FolderKanban size={12} />
              <span>{linkedProject.title}</span>
              <span className="pw-tabular">
                {projectProgress?.done ?? 0}/{projectProgress?.total ?? 0}
              </span>
            </button>
          ) : (
            <span className="pw-goal-open-hint">
              Inspect <ArrowUpRight size={13} />
            </span>
          )}
        </div>
      </div>
    </motion.article>
  );
}

export default function GoalsHub({
  initialStage = "All",
  initialView = "Gallery",
  initialGoalId = null,
}) {
  const { data, update, setAssistant } = useStore();
  const [stage, setStage] = useState(initialStage);
  const [viewMode, setViewMode] = useState(initialView);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [selectedGoalId, setSelectedGoalId] = useState(initialGoalId);
  const [creating, setCreating] = useState(false);

  const goals = useMemo(() => data?.goals || [], [data?.goals]);
  const projects = useMemo(
    () => (data?.projects || []).filter((p) => !p.archived),
    [data?.projects],
  );
  const tasks = useMemo(() => data?.tasks || [], [data?.tasks]);

  const activeGoals = useMemo(
    () => goals.filter((g) => !g.archived),
    [goals],
  );

  const stats = useMemo(() => {
    const inProgress = activeGoals.filter(
      (g) => g.status === "In progress",
    ).length;
    const achieved = activeGoals.filter(
      (g) => g.status === "Completed",
    ).length;
    const openCount = activeGoals.length - achieved;
    const milestonesDone = activeGoals.reduce(
      (sum, g) =>
        sum +
        normalizeMilestones(g.milestones).filter((m) => m.done).length,
      0,
    );
    return { openCount, inProgress, milestonesDone, achieved };
  }, [activeGoals]);

  const usedCategories = useMemo(() => {
    const names = new Set();
    for (const g of goals) {
      if (Boolean(g.archived) !== showArchived) continue;
      if (g.category) names.add(g.category);
    }
    return ["All", ...Array.from(names)];
  }, [goals, showArchived]);

  const filteredGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals
      .filter((g) => Boolean(g.archived) === showArchived)
      .filter((g) => {
        if (stage === "Someday") return (g.status || "Planned") === "Planned";
        if (stage === "In Progress") return g.status === "In progress";
        if (stage === "Achieved") return g.status === "Completed";
        if (stage === "Favorites") return Boolean(g.favorite);
        return true;
      })
      .filter(
        (g) =>
          categoryFilter === "All" ||
          String(g.category || "Personal").toLowerCase() ===
            categoryFilter.toLowerCase(),
      )
      .filter((g) => {
        if (!q) return true;
        const hay = `${g.title || ""} ${g.description || ""} ${g.category || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (Boolean(b.favorite) !== Boolean(a.favorite)) {
          return Number(Boolean(b.favorite)) - Number(Boolean(a.favorite));
        }
        const order = { "In progress": 0, Planned: 1, Completed: 2 };
        const oa = order[a.status] ?? 1;
        const ob = order[b.status] ?? 1;
        if (oa !== ob) return oa - ob;
        if (a.date && b.date) return a.date.localeCompare(b.date);
        if (a.date) return -1;
        if (b.date) return 1;
        return String(a.title || "").localeCompare(String(b.title || ""));
      });
  }, [goals, showArchived, stage, categoryFilter, search]);

  const roadmapGroups = useMemo(
    () => buildRoadmapGroups(filteredGoals, TODAY),
    [filteredGoals],
  );

  const handleToggleMilestoneInline = (goal, milestoneId) => {
    const normalized = normalizeMilestones(goal.milestones);
    const target = normalized.find((m) => m.id === milestoneId);
    const nextDone = !target?.done;
    if (nextDone) playSuccess();
    else playTap();
    update(
      "goals",
      goal.id,
      {
        milestones: normalized.map((m) =>
          m.id === milestoneId ? { ...m, done: nextDone } : m,
        ),
      },
      nextDone ? "Milestone completed" : "Milestone reopened",
      "/goals/all-goals",
    );
  };

  const handleToggleFavorite = (goal) => {
    playTap();
    update(
      "goals",
      goal.id,
      { favorite: !goal.favorite },
      goal.favorite ? "Removed from favorites" : "Goal favorited",
    );
  };

  return (
    <div className="pw-goals-page">
      <PageTitle
        title="All Goals"
        description="Long-term aspirations, concrete milestones, and live links to Plan."
      >
        <Button
          type="button"
          kind="primary"
          icon={Plus}
          onClick={() => setCreating(true)}
        >
          New goal
        </Button>
      </PageTitle>

      {/* Compact KPI Strip */}
      <div className="pw-goals-kpis">
        <button
          type="button"
          className={`pw-goals-kpi ${stage === "All" && !showArchived ? "active" : ""}`}
          onClick={() => {
            setShowArchived(false);
            setStage("All");
          }}
        >
          <span className="pw-goals-kpi-num pw-tabular">{stats.openCount}</span>
          <span className="pw-goals-kpi-label">Active</span>
        </button>
        <button
          type="button"
          className={`pw-goals-kpi ${stage === "In Progress" && !showArchived ? "active" : ""}`}
          onClick={() => {
            setShowArchived(false);
            setStage("In Progress");
          }}
        >
          <span className="pw-goals-kpi-num pw-tabular">{stats.inProgress}</span>
          <span className="pw-goals-kpi-label">In Progress</span>
        </button>
        <button
          type="button"
          className={`pw-goals-kpi ${viewMode === "Roadmap" ? "active" : ""}`}
          onClick={() => {
            setShowArchived(false);
            setViewMode("Roadmap");
          }}
        >
          <span className="pw-goals-kpi-num pw-tabular">
            {stats.milestonesDone}
          </span>
          <span className="pw-goals-kpi-label">Milestones Done</span>
        </button>
        <button
          type="button"
          className={`pw-goals-kpi ${stage === "Achieved" && !showArchived ? "active" : ""}`}
          onClick={() => {
            setShowArchived(false);
            setStage("Achieved");
          }}
        >
          <span className="pw-goals-kpi-num pw-tabular">{stats.achieved}</span>
          <span className="pw-goals-kpi-label">Achieved</span>
        </button>
      </div>

      {/* Unified Filter & View Toolbar */}
      <div className="pw-goals-toolbar">
        <div className="pw-goals-toolbar-left">
          <Segments
            items={["All", "Someday", "In Progress", "Achieved", "Favorites"]}
            value={stage}
            onChange={(val) => {
              setShowArchived(false);
              setStage(val);
            }}
          />
        </div>
        <div className="pw-goals-toolbar-right">
          <Segments
            options={[
              { value: "Gallery", label: "Gallery" },
              { value: "List", label: "List" },
              { value: "Roadmap", label: "Roadmap" },
            ]}
            value={viewMode}
            onChange={setViewMode}
          />
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Find a goal…"
          />
          <Button
            type="button"
            size="sm"
            kind={showArchived ? "primary" : "default"}
            icon={Archive}
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? "Archived" : "Archive"}
          </Button>
        </div>
      </div>

      {/* Category Chips Row */}
      {usedCategories.length > 2 && (
        <div className="pw-goals-cat-strip" role="group" aria-label="Filter by category">
          {usedCategories.map((catName) => {
            const active = categoryFilter === catName;
            const meta = catName === "All" ? null : getCategoryMeta(catName);
            return (
              <button
                key={catName}
                type="button"
                className={`pw-chip-btn ${active ? "active" : ""}`}
                onClick={() => setCategoryFilter(catName)}
              >
                {meta && (
                  <span
                    className="pw-goal-cat-dot"
                    style={{ backgroundColor: meta.accent }}
                  />
                )}
                {catName}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content Area */}
      {filteredGoals.length === 0 ? (
        <Empty
          icon={Target}
          title={
            showArchived
              ? "No archived goals."
              : search || categoryFilter !== "All" || stage !== "All"
                ? "No matching goals."
                : "There’s room for a new dream."
          }
          text={
            showArchived
              ? "Goals you archive will stay tucked away here."
              : "Add a goal with milestones and a target date—or ask Folio AI to break a big ambition into concrete steps."
          }
          helperAction={
            !showArchived
              ? {
                  label: "Plan a goal with Folio AI",
                  onClick: () => setAssistant("max"),
                }
              : undefined
          }
        >
          {!showArchived && (
            <Button
              type="button"
              kind="primary"
              icon={Plus}
              onClick={() => setCreating(true)}
            >
              New goal
            </Button>
          )}
        </Empty>
      ) : viewMode === "Roadmap" ? (
        roadmapGroups.length > 0 ? (
          <div className="pw-roadmap-list">
            {roadmapGroups.map((group) => (
              <section className="pw-roadmap-group" key={group.key}>
                <div className="pw-roadmap-group-head">
                  <h3>{group.label}</h3>
                  <span className="pw-muted pw-tabular">
                    {group.items.length}
                  </span>
                </div>
                <div className="pw-list-surface">
                  {group.items.map((item) => {
                    const cat = getCategoryMeta(item.goal.category);
                    return (
                      <div
                        key={item.id}
                        className="pw-roadmap-row"
                        onClick={() => setSelectedGoalId(item.goal.id)}
                      >
                        {item.kind === "milestone" ? (
                          <button
                            type="button"
                            className="pw-check-circle"
                            aria-label={`Complete milestone ${item.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleMilestoneInline(
                                item.goal,
                                item.milestone.id,
                              );
                            }}
                          />
                        ) : (
                          <span
                            className="pw-goal-cat-dot"
                            style={{ backgroundColor: cat.accent }}
                          />
                        )}
                        <div className="pw-roadmap-row-main">
                          <span className="pw-roadmap-row-title">
                            {item.title}
                          </span>
                          <span className="pw-roadmap-row-goal">
                            <span
                              className="pw-goal-cat-dot"
                              style={{ backgroundColor: cat.accent }}
                            />
                            {item.goal.title}
                          </span>
                        </div>
                        <span
                          className={`pw-roadmap-row-date pw-tabular ${
                            group.key === "overdue" ? "overdue" : ""
                          }`}
                        >
                          {item.date ? formatGoalDate(item.date) : "Undated"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <Empty
            icon={MapIcon}
            title="Roadmap is clear."
            text="All open milestones in this view are completed—switch to Gallery or add new milestones in any goal."
          />
        )
      ) : viewMode === "List" ? (
        <div className="pw-list-surface pw-goals-list">
          {filteredGoals.map((goal) => {
            const cat = getCategoryMeta(goal.category);
            const prog = getGoalProgress(goal, projects, tasks);
            return (
              <div
                key={goal.id}
                className="pw-goals-list-row"
                onClick={() => setSelectedGoalId(goal.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedGoalId(goal.id);
                  }
                }}
              >
                <span
                  className="pw-goal-cat-dot"
                  style={{ backgroundColor: cat.accent }}
                />
                <div className="pw-goals-list-main">
                  <strong>{goal.title}</strong>
                  <span className="pw-muted">
                    {cat.name}
                    {prog.linkedProject ? ` · ${prog.linkedProject.title}` : ""}
                  </span>
                </div>
                <div className="pw-goals-list-progress">
                  <div className="pw-goals-mini-bar">
                    <span style={{ width: `${prog.pct}%`, background: cat.accent }} />
                  </div>
                  <span className="pw-tabular pw-muted">{prog.pct}%</span>
                </div>
                <Badge tone={goal.status === "Completed" ? "teal" : ""}>
                  {getStageLabel(goal.status)}
                </Badge>
                <span className="pw-goals-list-date pw-tabular pw-muted">
                  {goal.date ? formatGoalDate(goal.date) : "Undated"}
                </span>
                <IconButton
                  size="sm"
                  label={goal.favorite ? "Remove favorite" : "Favorite goal"}
                  aria-pressed={Boolean(goal.favorite)}
                  className={goal.favorite ? "active" : ""}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleFavorite(goal);
                  }}
                >
                  <Star size={14} fill={goal.favorite ? "currentColor" : "none"} />
                </IconButton>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="pw-goal-grid">
          {filteredGoals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              projects={projects}
              tasks={tasks}
              onSelect={setSelectedGoalId}
              onToggleNextMilestone={handleToggleMilestoneInline}
              onToggleFavorite={handleToggleFavorite}
            />
          ))}
        </div>
      )}

      {creating && (
        <NewGoalModal
          onClose={() => setCreating(false)}
          onCreated={(id) => setSelectedGoalId(id)}
        />
      )}

      {selectedGoalId && (
        <GoalInspector
          goalId={selectedGoalId}
          onClose={() => setSelectedGoalId(null)}
        />
      )}
    </div>
  );
}
