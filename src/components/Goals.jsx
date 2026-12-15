import { useState } from "react";
import { useParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  Plus,
  ArrowUpRight,
  Star,
  MapPin,
  Trophy,
  Flag,
  Dumbbell,
  BookOpen,
  Download,
  Archive,
  RotateCcw,
  Target,
} from "lucide-react";
import { useStore } from "./Store";
import { FADE_FAST } from "../lib/motion";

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
  Toolbar,
  download,
} from "./ui";

function GoalForm({ goal, onClose }) {
  const { add, update, data } = useStore();
  const projects = data?.projects || [];
  const [form, setForm] = useState(() =>
    goal
      ? {
          ...structuredClone(goal),
          title: goal.title || "",
          description: goal.description || "",
          category: goal.category || "Personal",
          date: goal.date || "",
          status: goal.status || "Planned",
          milestones: Array.isArray(goal.milestones)
            ? structuredClone(goal.milestones)
            : [],
          favorite: Boolean(goal.favorite),
          memory: goal.memory || "",
        }
      : {
          title: "",
          description: "",
          category: "Personal",
          date: "",
          status: "Planned",
          milestones: [],
          favorite: false,
          memory: "",
        },
  );
  const milestones = form.milestones || [];
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <Modal
      title={
        goal ? "A little closer to your goal" : "Something to look forward to"
      }
      onClose={onClose}
      wide
    >
      <form
        className="pw-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (goal)
            update(
              "goals",
              goal.id,
              form,
              form.status === "Completed"
                ? "Goal completed · achievement updated"
                : "Goal updated on this device",
              "/goals/bucket-list",
            );
          else
            add(
              "goals",
              form,
              "Goal created on this device",
              "/goals/bucket-list",
            );
          onClose();
        }}
      >
        <Field
          label="Goal title"
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
          required
          maxLength={140}
        />
        <Field label="What would this mean to you?">
          <textarea
            rows="3"
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>
        <div className="pw-form-grid">
          <Select
            label="Category"
            options={["Travel", "Wellbeing", "Creative", "Personal"]}
            value={form.category}
            onChange={(e) => set("category", e.target.value)}
          />
          <Field
            label="Date (optional)"
            type="date"
            className="pw-tabular"
            value={form.date}
            onChange={(e) => set("date", e.target.value)}
            hint="No date is fine. Undated goals stay off Calendar."
          />
          <Select
            label="Status"
            options={["Planned", "In progress", "Completed"]}
            value={form.status}
            onChange={(e) => set("status", e.target.value)}
          />
          <Select
            label="Linked project"
            options={[
              { value: "", label: "No project" },
              ...projects.map((p) => ({ value: p.id, label: p.title })),
            ]}
            value={form.project || ""}
            onChange={(e) => set("project", e.target.value)}
          />
        </div>
        <h3>Milestones</h3>
        {milestones.map((m, i) => (
          <div className="pw-row-between" key={i}>
            <label className="pw-checkbox">
              <input
                type="checkbox"
                checked={Boolean(m.done)}
                onChange={(e) =>
                  set(
                    "milestones",
                    milestones.map((x, j) =>
                      j === i ? { ...x, done: e.target.checked } : x,
                    ),
                  )
                }
              />
              {m.title}
            </label>
            <Button
              type="button"
              kind="text"
              onClick={() =>
                set(
                  "milestones",
                  milestones.filter((_, j) => j !== i),
                )
              }
            >
              Remove
            </Button>
          </div>
        ))}
        <InlineAdd
          placeholder="Add a milestone"
          onAdd={(title) =>
            set("milestones", [...milestones, { title, done: false }])
          }
        />
        <Field label="Cover image (optional)">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                const reader = new FileReader();
                reader.onload = () => set("cover", reader.result);
                reader.readAsDataURL(f);
              }
            }}
          />
        </Field>
        {form.cover && (
          <img
            className="pw-cover-preview"
            src={form.cover}
            alt="Your selected goal cover"
          />
        )}
        {form.status === "Completed" && (
          <Field label="A memory to keep">
            <textarea
              value={form.memory}
              onChange={(e) => set("memory", e.target.value)}
              rows="3"
              placeholder="What do you want to remember?"
            />
          </Field>
        )}
        <div className="pw-form-actions">
          {goal && (
            <Button
              type="button"
              icon={goal.archived ? RotateCcw : Archive}
              onClick={() => {
                update(
                  "goals",
                  goal.id,
                  { archived: !goal.archived },
                  goal.archived ? "Goal restored" : "Goal archived",
                );
                onClose();
              }}
            >
              {goal.archived ? "Restore" : "Archive"}
            </Button>
          )}
          <Button onClick={onClose} type="button">
            Cancel
          </Button>
          <Button kind="primary" type="submit">
            {goal ? "Save changes" : "Add goal"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function GoalCard({ goal, onOpen }) {
  const { update } = useStore();
  const [showDetails, setShowDetails] = useState(false);
  const milestones = goal?.milestones || [];
  const category = goal?.category || "Personal";
  const doneCount = milestones.filter((m) => m.done).length;
  const progress = milestones.length
    ? (doneCount / milestones.length) * 100
    : 0;

  return (
    <motion.article
      className={`pw-goal-card ${category.toLowerCase()}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={FADE_FAST}
    >
      <div
        className="pw-goal-cover"
        style={
          goal?.cover ? { backgroundImage: `url(${goal.cover})` } : undefined
        }
      >
        <span>
          {category === "Travel"
            ? "Someday, Japan."
            : category === "Wellbeing"
              ? "One step further."
              : category === "Creative"
                ? "Made by you."
                : "A chapter of your own."}
        </span>
        <IconButton
          type="button"
          label={goal?.favorite ? "Remove favorite" : "Favorite goal"}
          onClick={() =>
            update(
              "goals",
              goal.id,
              { favorite: !goal.favorite },
              goal.favorite ? "Favorite removed" : "Goal favorited",
            )
          }
        >
          <Star size={18} fill={goal?.favorite ? "currentColor" : "none"} />
        </IconButton>
      </div>
      <div className="pw-goal-body">
        <div className="pw-row-between">
          <span className="pw-goal-category">{category}</span>
          <Badge tone={goal?.status === "Completed" ? "teal" : ""}>
            {goal?.status || "Planned"}
          </Badge>
        </div>
        <button
          type="button"
          className="pw-goal-heading"
          onClick={() => onOpen(goal)}
        >
          <h2>{goal?.title}</h2>
          <ArrowUpRight size={19} />
        </button>
        <Progress
          value={progress}
          label={`${doneCount} of ${milestones.length} milestones`}
        />
        {showDetails && (
          <motion.div
            className="pw-abstract-detail"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={FADE_FAST}
          >
            {goal?.description && <p>{goal.description}</p>}
            <span className="pw-muted pw-tabular">
              {goal?.date
                ? `Target: ${new Date(goal.date + "T12:00").toLocaleDateString(
                    "en-US",
                    {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    },
                  )}`
                : "No date. No rush."}
            </span>
          </motion.div>
        )}
        <div className="pw-row-between pw-goal-foot">
          <Button
            type="button"
            kind="text"
            onClick={() => setShowDetails((v) => !v)}
          >
            {showDetails ? "Hide details" : "Show details"}
          </Button>
          <Button type="button" kind="text" onClick={() => onOpen(goal)}>
            Edit
          </Button>
        </div>
      </div>
    </motion.article>
  );
}

function Achievements() {
  const { data, commit, notify } = useStore();
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("All");
  const goals = data?.goals || [];
  const tasks = data?.tasks || [];
  const projects = data?.projects || [];
  const sessions = data?.sessions || [];

  const trophies = [
    {
      title: "First Dream Realized",
      icon: MapPin,
      condition: "Complete one bucket-list goal.",
      value: goals.filter((g) => g.status === "Completed").length,
      target: 1,
      tier: "Bronze",
      source: "/goals/completed",
    },
    {
      title: "Big Task Complete",
      icon: Flag,
      condition: "Complete a task marked as a major milestone.",
      value: tasks.filter((t) => t.major && t.status === "Completed").length,
      target: 1,
      tier: "Bronze",
      source: "/plan/history",
    },
    {
      title: "Project Finisher",
      icon: Trophy,
      condition: "Complete every required step in a project.",
      value: projects.filter((p) => (p.steps || []).every((s) => s.done))
        .length,
      target: 1,
      tier: "Silver",
      source: "/plan/projects",
    },
    {
      title: "A Strong Start",
      icon: Dumbbell,
      condition: "Finish your first workout.",
      value: sessions.length,
      target: 1,
      tier: "Bronze",
      source: "/lifestyle/streaks",
    },
    {
      title: "Workout Consistency",
      icon: Dumbbell,
      condition: "Log workouts on seven distinct training dates.",
      value: new Set(sessions.map((s) => s.date)).size,
      target: 7,
      tier: "Silver",
      source: "/lifestyle/streaks",
    },
  ];
  const earned = trophies.filter((t) => t.value >= t.target).length;

  return (
    <>
      <PageTitle
        title="Achievements"
        description="Little reminders of how far you’ve come."
      />
      <motion.div
        className="pw-achievement-intro"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FADE_FAST}
      >
        <div className="pw-achievement-emblem" aria-hidden="true">
          <Trophy size={26} />
        </div>
        <div>
          <h2>Progress worth remembering.</h2>
          <p className="pw-tabular">
            You’ve earned {earned} of {trophies.length} achievements. Every one
            has a story.
          </p>
          <Segments
            items={["All", "Earned", "Locked"]}
            value={filter}
            onChange={setFilter}
          />
        </div>
      </motion.div>
      <div className="pw-trophy-grid">
        {trophies
          .filter(
            (t) =>
              filter === "All" ||
              (filter === "Earned" ? t.value >= t.target : t.value < t.target),
          )
          .map((t) => {
            const isEarned = t.value >= t.target;
            return (
              <motion.button
                type="button"
                className={`pw-trophy ${isEarned ? "" : "locked"}`.trim()}
                key={t.title}
                onClick={() => setSelected(t)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={FADE_FAST}
              >
                <div className={`pw-trophy-art ${t.tier.toLowerCase()}`}>
                  <t.icon size={48} strokeWidth={1.1} />
                  <span>{t.tier}</span>
                </div>
                <h3>{t.title}</h3>
                <p>{t.condition}</p>
                <Badge tone={isEarned ? "teal" : ""}>
                  <span className="pw-tabular">
                    {isEarned
                      ? "Earned"
                      : `${Math.min(t.value, t.target)} / ${t.target}`}
                  </span>
                </Badge>
              </motion.button>
            );
          })}
      </div>
      {selected && (
        <Modal title={selected.title} onClose={() => setSelected(null)}>
          <div className="pw-trophy-detail">
            <selected.icon size={60} />
            <Badge>{selected.tier}</Badge>
            <p>{selected.condition}</p>
            <Progress
              value={Math.min(100, (selected.value / selected.target) * 100)}
              label="Unlock progress"
            />
            <p>
              {selected.value >= selected.target
                ? "Earned in your local workspace."
                : "Keep taking small steps. This will be here when you’re ready."}
            </p>
            <Button
              type="button"
              onClick={() => {
                window.location.hash = selected.source;
                setSelected(null);
              }}
            >
              View source
            </Button>
            <Button
              type="button"
              disabled={selected.value < selected.target}
              onClick={() => {
                commit("Profile badge selected", (d) => ({
                  ...d,
                  profile: { ...(d?.profile || {}), badge: selected.title },
                }));
                setSelected(null);
              }}
            >
              Display on profile
            </Button>
            <Button
              type="button"
              icon={Download}
              onClick={() => {
                download(
                  "achievement.txt",
                  `${selected.title}\n${selected.tier}\n${selected.condition}\n${selected.value >= selected.target ? "Earned" : "In progress"} · Folio`,
                );
                notify("Achievement record downloaded");
              }}
            >
              Download record
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

export default function Goals() {
  const { view } = useParams();
  const { data, update, setAssistant } = useStore();
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [archived, setArchived] = useState(false);

  const goals = data?.goals || [];
  let rows = goals.filter(
    (g) =>
      Boolean(g.archived) === archived &&
      (g.title || "").toLowerCase().includes(search.toLowerCase()),
  );
  if (view === "in-progress")
    rows = rows.filter((g) => g.status === "In progress");
  if (view === "completed") rows = rows.filter((g) => g.status === "Completed");
  if (filter === "Unscheduled") rows = rows.filter((g) => !g.date);
  if (filter === "Planned") rows = rows.filter((g) => g.date);
  if (filter === "Favorites") rows = rows.filter((g) => g.favorite);

  if (view === "achievements") return <Achievements />;

  const title =
    view === "in-progress"
      ? "In Progress"
      : view === "milestones"
        ? "Milestones"
        : view === "completed"
          ? "Completed"
          : "Bucket List";

  return (
    <>
      <PageTitle
        title={title}
        description={
          view === "milestones"
            ? "Big dreams become smaller, doable steps."
            : view === "completed"
              ? "Good things you made happen."
              : "A home for the things you’d love to do."
        }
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
      <Toolbar>
        <Segments
          items={["All", "Unscheduled", "Planned", "Favorites"]}
          value={filter}
          onChange={setFilter}
        />
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Find a goal…"
        />
      </Toolbar>
      <div className="pw-row-between pw-goals-meta">
        <span className="pw-muted pw-tabular">
          {rows.length} {rows.length === 1 ? "goal" : "goals"} · Room for what
          matters
        </span>
        <Button
          type="button"
          kind="text"
          onClick={() => setArchived((prev) => !prev)}
        >
          {archived ? "Show active goals" : "View archived"}
        </Button>
      </div>
      {view === "milestones" && rows.length > 0 ? (
        <div className="pw-milestone-list">
          {rows.map((g) => {
            const milestones = g.milestones || [];
            return (
              <motion.section
                key={g.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={FADE_FAST}
              >
                <div className="pw-row-between">
                  <h2>{g.title}</h2>
                  <Button
                    type="button"
                    kind="text"
                    onClick={() => setEditing(g)}
                  >
                    View goal <ArrowUpRight size={15} />
                  </Button>
                </div>
                {milestones.map((m, i) => (
                  <label className="pw-milestone-row" key={i}>
                    <input
                      type="checkbox"
                      checked={Boolean(m.done)}
                      onChange={(e) =>
                        update(
                          "goals",
                          g.id,
                          {
                            milestones: milestones.map((x, j) =>
                              j === i ? { ...x, done: e.target.checked } : x,
                            ),
                          },
                          "Milestone updated",
                          "/goals/milestones",
                        )
                      }
                    />
                    <span className={m.done ? "struck" : ""}>{m.title}</span>
                    <Badge>{m.done ? "Done" : "To do"}</Badge>
                  </label>
                ))}
              </motion.section>
            );
          })}
        </div>
      ) : rows.length > 0 ? (
        <div className="pw-goal-grid">
          {rows.map((g) => (
            <GoalCard goal={g} onOpen={setEditing} key={g.id} />
          ))}
        </div>
      ) : (
        <Empty
          icon={Target}
          title="There’s room for a new dream."
          text="Add a goal with or without a date, or ask Folio AI to break a big dream into simple steps."
          helperAction={{
            label: "Plan a goal with Folio AI",
            onClick: () => setAssistant("max"),
          }}
        >
          <Button
            type="button"
            kind="primary"
            icon={Plus}
            onClick={() => setCreating(true)}
          >
            New goal
          </Button>
        </Empty>
      )}
      {view === "completed" && rows.length > 0 && (
        <>
          <div className="pw-section-label">
            <span>Memories</span>
          </div>
          <div className="pw-list-surface">
            {rows.map((g) => (
              <div className="pw-memory" key={g.id}>
                <BookOpen size={18} />
                <p>
                  <strong>{g.title}</strong>
                  <br />
                  {g.memory || "Add a memory to this goal."}
                </p>
                <Button type="button" kind="text" onClick={() => setEditing(g)}>
                  Keep a memory
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
      {(editing || creating) && (
        <GoalForm
          goal={editing}
          onClose={() => {
            setEditing(null);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}
