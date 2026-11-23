import { useState } from "react";
import { useParams } from "react-router-dom";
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
} from "lucide-react";
import { useStore } from "./Store";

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
  Mascot,
  download,
} from "./ui";

function GoalForm({ goal, onClose }) {
  const { add, update, data } = useStore();
  const [form, setForm] = useState(
    goal
      ? structuredClone(goal)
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
  const set = (key, value) => setForm({ ...form, [key]: value });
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
              ...data.projects.map((p) => ({ value: p.id, label: p.title })),
            ]}
            value={form.project || ""}
            onChange={(e) => set("project", e.target.value)}
          />
        </div>
        <h3>Milestones</h3>
        {form.milestones.map((m, i) => (
          <div className="pw-row-between" key={i}>
            <label className="pw-checkbox">
              <input
                type="checkbox"
                checked={m.done}
                onChange={(e) =>
                  set(
                    "milestones",
                    form.milestones.map((x, j) =>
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
                  form.milestones.filter((_, j) => j !== i),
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
            set("milestones", [...form.milestones, { title, done: false }])
          }
        />
        <Field label="Cover image (optional)">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files[0];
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
  const progress = goal.milestones.length
    ? (goal.milestones.filter((m) => m.done).length / goal.milestones.length) *
      100
    : 0;
  return (
    <article className={`pw-goal-card ${goal.category.toLowerCase()}`}>
      <div
        className="pw-goal-cover"
        style={
          goal.cover ? { backgroundImage: `url(${goal.cover})` } : undefined
        }
      >
        <span>
          {goal.category === "Travel"
            ? "Someday, Japan."
            : goal.category === "Wellbeing"
              ? "One step further."
              : goal.category === "Creative"
                ? "Made by you."
                : "A chapter of your own."}
        </span>
        <IconButton
          label={goal.favorite ? "Remove favorite" : "Favorite goal"}
          onClick={() =>
            update(
              "goals",
              goal.id,
              { favorite: !goal.favorite },
              goal.favorite ? "Favorite removed" : "Goal favorited",
            )
          }
        >
          <Star size={18} fill={goal.favorite ? "currentColor" : "none"} />
        </IconButton>
      </div>
      <div className="pw-goal-body">
        <div className="pw-row-between">
          <span className="pw-goal-category">{goal.category}</span>
          <Badge tone={goal.status === "Completed" ? "teal" : ""}>
            {goal.status}
          </Badge>
        </div>
        <button className="pw-goal-heading" onClick={() => onOpen(goal)}>
          <h2>{goal.title}</h2>
          <ArrowUpRight size={19} />
        </button>
        <Progress
          value={progress}
          label={`${goal.milestones.filter((m) => m.done).length} of ${goal.milestones.length} milestones`}
        />
        {showDetails && (
          <div className="pw-abstract-detail">
            {goal.description && <p>{goal.description}</p>}
            <span className="pw-muted">
              {goal.date
                ? `Target: ${new Date(goal.date + "T12:00").toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}`
                : "No date. No rush."}
            </span>
          </div>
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
    </article>
  );
}
function Achievements() {
  const { data, commit, notify } = useStore();
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("All");
  const trophies = [
    {
      title: "First Dream Realized",
      icon: MapPin,
      condition: "Complete one bucket-list goal.",
      value: data.goals.filter((g) => g.status === "Completed").length,
      target: 1,
      tier: "Bronze",
      source: "/goals/completed",
    },
    {
      title: "Big Task Complete",
      icon: Flag,
      condition: "Complete a task marked as a major milestone.",
      value: data.tasks.filter((t) => t.major && t.status === "Completed")
        .length,
      target: 1,
      tier: "Bronze",
      source: "/plan/history",
    },
    {
      title: "Project Finisher",
      icon: Trophy,
      condition: "Complete every required step in a project.",
      value: data.projects.filter((p) => p.steps.every((s) => s.done)).length,
      target: 1,
      tier: "Silver",
      source: "/plan/projects",
    },
    {
      title: "A Strong Start",
      icon: Dumbbell,
      condition: "Finish your first workout.",
      value: data.sessions.length,
      target: 1,
      tier: "Bronze",
      source: "/lifestyle/streaks",
    },
    {
      title: "Workout Consistency",
      icon: Dumbbell,
      condition: "Log workouts on seven distinct training dates.",
      value: new Set(data.sessions.map((s) => s.date)).size,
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
      <div className="pw-achievement-intro">
        <Mascot
          path="duo/duo_celebration_01.png"
          alt="Original Max and Badi celebrating"
        />
        <div>
          <h2>Progress worth remembering.</h2>
          <p>
            You’ve earned {earned} of {trophies.length} achievements. Every one
            has a story.
          </p>
          <Segments
            items={["All", "Earned", "Locked"]}
            value={filter}
            onChange={setFilter}
          />
        </div>
      </div>
      <div className="pw-trophy-grid">
        {trophies
          .filter(
            (t) =>
              filter === "All" ||
              (filter === "Earned" ? t.value >= t.target : t.value < t.target),
          )
          .map((t) => (
            <button
              className={`pw-trophy ${t.value < t.target ? "locked" : ""}`}
              key={t.title}
              onClick={() => setSelected(t)}
            >
              <div className={`pw-trophy-art ${t.tier.toLowerCase()}`}>
                <t.icon size={48} strokeWidth={1.1} />
                <span>{t.tier}</span>
              </div>
              <h3>{t.title}</h3>
              <p>{t.condition}</p>
              <Badge tone={t.value >= t.target ? "teal" : ""}>
                {t.value >= t.target
                  ? "Earned"
                  : `${Math.min(t.value, t.target)} / ${t.target}`}
              </Badge>
            </button>
          ))}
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
              onClick={() => {
                window.location.hash = selected.source;
                setSelected(null);
              }}
            >
              View source
            </Button>
            <Button
              disabled={selected.value < selected.target}
              onClick={() => {
                commit("Profile badge selected", (d) => ({
                  ...d,
                  profile: { ...d.profile, badge: selected.title },
                }));
                setSelected(null);
              }}
            >
              Display on profile
            </Button>
            <Button
              icon={Download}
              onClick={() => {
                download(
                  "achievement.txt",
                  `${selected.title}\n${selected.tier}\n${selected.condition}\n${selected.value >= selected.target ? "Earned" : "In progress"} · Personal Workspace`,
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
  let rows = data.goals.filter(
    (g) =>
      !!g.archived === archived &&
      g.title.toLowerCase().includes(search.toLowerCase()),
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
        <Button kind="primary" icon={Plus} onClick={() => setCreating(true)}>
          New goal
        </Button>
      </PageTitle>
      <div className="pw-toolbar">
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
      </div>
      <div className="pw-row-between pw-goals-meta">
        <span className="pw-muted">
          {rows.length} {rows.length === 1 ? "goal" : "goals"} · Room for what
          matters
        </span>
        <Button kind="text" onClick={() => setArchived(!archived)}>
          {archived ? "Show active goals" : "View archived"}
        </Button>
      </div>
      {view === "milestones" ? (
        <div className="pw-milestone-list">
          {rows.map((g) => (
            <section key={g.id}>
              <div className="pw-row-between">
                <h2>{g.title}</h2>
                <Button kind="text" onClick={() => setEditing(g)}>
                  View goal <ArrowUpRight size={15} />
                </Button>
              </div>
              {g.milestones.map((m, i) => (
                <label className="pw-milestone-row" key={i}>
                  <input
                    type="checkbox"
                    checked={m.done}
                    onChange={(e) =>
                      update(
                        "goals",
                        g.id,
                        {
                          milestones: g.milestones.map((x, j) =>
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
            </section>
          ))}
        </div>
      ) : rows.length ? (
        <div className="pw-goal-grid">
          {rows.map((g) => (
            <GoalCard goal={g} onOpen={setEditing} key={g.id} />
          ))}
        </div>
      ) : (
        <Empty
          mascot="max/costumes/max_costume_bucket-list_01.png"
          mascotAlt="Max explorer ready to plan a goal"
          title="There’s room for a new dream."
          text="Add a goal with or without a date, or let Max break a big dream into simple steps."
          helperAction={{
            label: "Plan a goal with Max",
            onClick: () => setAssistant("max"),
          }}
        >
          <Button kind="primary" icon={Plus} onClick={() => setCreating(true)}>
            New goal
          </Button>
        </Empty>
      )}
      {view === "completed" &&
        rows.map((g) => (
          <div className="pw-memory" key={g.id}>
            <BookOpen size={18} />
            <p>
              <strong>{g.title}</strong>
              <br />
              {g.memory || "Add a memory to this goal."}
            </p>
            <Button kind="text" onClick={() => setEditing(g)}>
              Keep a memory
            </Button>
          </div>
        ))}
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
