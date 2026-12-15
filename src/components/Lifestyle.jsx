import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  Plus,
  Play,
  Pause,
  Check,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Clock3,
  Copy,
  Trash2,
  Ruler,
  Flame,
  Utensils,
  Sparkles,
  Heart,
} from "lucide-react";
import { useStore } from "./Store";
import { TODAY, uid } from "../data/fixtures";
import {
  Button,
  IconButton,
  Badge,
  Field,
  Select,
  PageTitle,
  Modal,
  Progress,
  Segments,
  Empty,
  InlineBanner,
  Toolbar,
  Disclosure,
} from "./ui";
import { computeBmi } from "../lib/companionMoments";
import { FADE_FAST } from "../lib/motion";

function calculateStreak(sessions = [], trainingDays = [], today = TODAY) {
  if (!sessions.length) return { current: 0, best: 0 };
  const dates = new Set(sessions.map((s) => s.date));
  let count = 0,
    best = 0,
    current = 0;
  const sortedDates = [...dates].sort();
  const start = new Date(sortedDates[0] + "T12:00");
  const end = new Date(today + "T12:00");
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const day = d.toLocaleDateString("en-US", { weekday: "short" });
    if (trainingDays.includes(day)) {
      if (dates.has(iso)) count++;
      else if (iso !== today) count = 0;
    }
    best = Math.max(best, count);
    current = count;
  }
  return { current, best };
}

function PresetForm({ preset, onClose }) {
  const { add, update } = useStore();
  const [form, setForm] = useState(
    preset
      ? structuredClone(preset)
      : {
          title: "",
          equipment: "No equipment",
          duration: 20,
          exercises: [{ name: "", sets: 3, reps: 10, rest: 30 }],
        },
  );
  const exercises = form.exercises || [];
  return (
    <Modal
      title={preset?.id ? "Edit workout preset" : "Build your own rhythm"}
      onClose={onClose}
      wide
    >
      <form
        className="pw-form"
        onSubmit={(e) => {
          e.preventDefault();
          const record = {
            ...form,
            exercises: exercises.filter((x) => x.name.trim()),
          };
          if (!record.exercises.length) return;
          if (preset?.id)
            update(
              "presets",
              preset.id,
              record,
              "Preset updated · completed sessions unchanged",
            );
          else add("presets", record, "Workout preset created");
          onClose();
        }}
      >
        <Field
          label="Preset name"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          required
        />
        <div className="pw-form-grid">
          <Field
            label="Equipment"
            value={form.equipment}
            onChange={(e) => setForm({ ...form, equipment: e.target.value })}
          />
          <Field
            label="Estimated minutes"
            type="number"
            min="1"
            max="300"
            value={form.duration}
            onChange={(e) =>
              setForm({ ...form, duration: Number(e.target.value) })
            }
          />
        </div>
        <h3>Exercises</h3>
        {exercises.map((ex, i) => (
          <div className="pw-exercise-form" key={i}>
            <div className="pw-row-between">
              <span className="pw-tabular">Exercise {i + 1}</span>
              <div className="pw-row-wrap">
                <IconButton
                  type="button"
                  label="Move exercise up"
                  disabled={!i}
                  onClick={() => {
                    const arr = [...exercises];
                    [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
                    setForm({ ...form, exercises: arr });
                  }}
                >
                  <ChevronLeft size={16} />
                </IconButton>
                <IconButton
                  type="button"
                  label="Remove exercise"
                  onClick={() =>
                    setForm({
                      ...form,
                      exercises: exercises.filter((_, j) => i !== j),
                    })
                  }
                >
                  <Trash2 size={15} />
                </IconButton>
              </div>
            </div>
            <Field
              label="Exercise name"
              value={ex.name}
              required
              onChange={(e) =>
                setForm({
                  ...form,
                  exercises: exercises.map((x, j) =>
                    j === i ? { ...x, name: e.target.value } : x,
                  ),
                })
              }
            />
            <div className="pw-three-fields">
              {[
                ["sets", "Sets"],
                ["reps", "Reps / seconds"],
                ["rest", "Rest (seconds)"],
              ].map(([key, label]) => (
                <Field
                  key={key}
                  label={label}
                  type="number"
                  min={key === "rest" ? 0 : 1}
                  max="600"
                  value={ex[key]}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      exercises: exercises.map((x, j) =>
                        i === j ? { ...x, [key]: Number(e.target.value) } : x,
                      ),
                    })
                  }
                />
              ))}
            </div>
          </div>
        ))}
        <Button
          type="button"
          icon={Plus}
          onClick={() =>
            setForm({
              ...form,
              exercises: [
                ...exercises,
                { name: "", sets: 3, reps: 10, rest: 30 },
              ],
            })
          }
        >
          Add exercise
        </Button>
        <div className="pw-form-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary">Save preset</Button>
        </div>
      </form>
    </Modal>
  );
}

export function ActiveWorkout() {
  const { activeWorkout, setActiveWorkout, add, notify } = useStore();
  const [now, setNow] = useState(() => Date.now());
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!activeWorkout) return null;
  const w = activeWorkout;
  const exercises = w.preset?.exercises || [];
  const setsMap = w.sets || {};
  const total = exercises.reduce((sum, e) => sum + Number(e.sets), 0);
  const logged = Object.keys(setsMap).length;
  const elapsed = Math.max(
    0,
    Math.floor(((w.pausedAt || now) - w.startedAt - (w.pausedMs || 0)) / 1000),
  );
  const rest = Math.max(0, Math.ceil(((w.restUntil || 0) - now) / 1000));
  const update = (changes) => setActiveWorkout((v) => ({ ...v, ...changes }));
  return (
    <motion.section
      className="pw-active-workout"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={FADE_FAST}
    >
      <div className="pw-row-between">
        <Badge tone="teal">{w.pausedAt ? "Paused" : "Active session"}</Badge>
        <span className="pw-workout-timer pw-tabular">
          {String(Math.floor(elapsed / 60)).padStart(2, "0")}:
          {String(elapsed % 60).padStart(2, "0")}
        </span>
      </div>
      <h2>{w.preset?.title}</h2>
      <p>Take your time. Every little bit counts.</p>
      <Progress
        value={total ? (logged / total) * 100 : 0}
        label={`${logged} of ${total} sets logged`}
      />
      {rest > 0 && (
        <div className="pw-rest-timer pw-tabular">
          <Clock3 size={18} />
          <strong>{rest}s rest</strong>
          <Button kind="text" onClick={() => update({ restUntil: 0 })}>
            Skip rest
          </Button>
        </div>
      )}
      {exercises.map((ex, i) => (
        <section className="pw-workout-exercise" key={i}>
          <div>
            <h3>{ex.name}</h3>
            <p className="pw-tabular">
              {ex.sets} sets × {ex.reps} reps / seconds · {ex.rest}s rest
            </p>
          </div>
          <div className="pw-set-buttons">
            {Array.from({ length: Number(ex.sets) }, (_, j) => {
              const id = `${i}-${j}`;
              const done = Boolean(setsMap[id]);
              return (
                <button
                  disabled={!!w.pausedAt}
                  key={j}
                  className={`${done ? "done " : ""}pw-tabular`.trim()}
                  aria-label={`${done ? "Unlog" : "Log"} ${ex.name} set ${j + 1}`}
                  onClick={() => {
                    const next = { ...setsMap };
                    if (next[id]) delete next[id];
                    else next[id] = true;
                    update({
                      sets: next,
                      restUntil: Date.now() + ex.rest * 1000,
                    });
                  }}
                >
                  {done ? <Check size={17} /> : j + 1}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <div className="pw-row-wrap">
        <Button
          icon={w.pausedAt ? Play : Pause}
          onClick={() =>
            w.pausedAt
              ? update({
                  pausedMs: (w.pausedMs || 0) + (Date.now() - w.pausedAt),
                  pausedAt: null,
                })
              : update({ pausedAt: Date.now() })
          }
        >
          {w.pausedAt ? "Resume" : "Pause"}
        </Button>
        <Button
          kind="primary"
          disabled={!logged}
          onClick={() => setConfirm(true)}
        >
          Finish workout
        </Button>
        <Button
          kind="text"
          onClick={() => {
            if (!logged) {
              setActiveWorkout(null);
              notify("Workout canceled");
            } else setConfirm(true);
          }}
        >
          End session
        </Button>
      </div>
      {confirm && (
        <Modal
          title="A little stronger than before."
          onClose={() => setConfirm(false)}
        >
          <p className="pw-tabular">
            You logged {logged} of {total} sets in {Math.floor(elapsed / 60)}{" "}
            minutes. Save this session to your workout history?
          </p>
          <div className="pw-bottom-note">
            Streaks count at most one qualifying completion per scheduled
            training date. Planned rest days are preserved.
          </div>
          <div className="pw-form-actions">
            <Button onClick={() => setConfirm(false)}>Keep going</Button>
            <Button
              onClick={() => {
                setActiveWorkout(null);
                setConfirm(false);
                notify("Session discarded");
              }}
            >
              Discard
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                add(
                  "sessions",
                  {
                    presetId: w.preset?.id,
                    title: w.preset?.title,
                    date: TODAY,
                    minutes: Math.max(1, Math.round(elapsed / 6) / 10),
                    sets: logged,
                    presetSnapshot: structuredClone(w.preset),
                  },
                  "Workout saved · streak and achievements updated",
                  "/lifestyle/streaks",
                );
                setActiveWorkout(null);
                setConfirm(false);
              }}
            >
              Save session
            </Button>
          </div>
        </Modal>
      )}
    </motion.section>
  );
}

function Workouts({ presetsOnly = false }) {
  const { data, activeWorkout, setActiveWorkout, add, update } = useStore();
  const [edit, setEdit] = useState(null);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState("Planned");
  const navigate = useNavigate();
  const presets = data?.presets || [];
  const sessions = data?.sessions || [];
  const activePresets = presets.filter((p) => !p.archived);
  return (
    <>
      <PageTitle
        title={presetsOnly ? "Workout Presets" : "Workouts"}
        description={
          presetsOnly
            ? "Your familiar routines, ready when you are."
            : "A little movement goes a long way."
        }
      >
        <Button kind="primary" icon={Plus} onClick={() => setCreating(true)}>
          New preset
        </Button>
      </PageTitle>
      {activeWorkout && !presetsOnly && <ActiveWorkout />}
      {!presetsOnly && (
        <Segments
          items={["Planned", "Completed"]}
          value={tab}
          onChange={setTab}
        />
      )}
      {presetsOnly || tab === "Planned" ? (
        activePresets.length ? (
          <div className="pw-workout-list">
            {activePresets.map((p) => {
              const exercises = p.exercises || [];
              return (
                <motion.section
                  className="pw-workout-preset"
                  key={p.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={FADE_FAST}
                >
                  <div className="pw-workout-preset-main">
                    <div className="pw-workout-line-icon">
                      <Dumbbell size={26} />
                    </div>
                    <div>
                      <h2>{p.title}</h2>
                      <p className="pw-tabular">
                        {p.duration} min · {exercises.length} exercises ·{" "}
                        {p.equipment}
                      </p>
                      <div className="pw-preset-exercises">
                        {exercises.map((e, idx) => (
                          <span key={`${e.name}-${idx}`}>{e.name}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="pw-row-wrap">
                    <Button
                      kind="primary"
                      icon={Play}
                      disabled={!!activeWorkout}
                      onClick={() => {
                        setActiveWorkout({
                          preset: structuredClone(p),
                          startedAt: Date.now(),
                          pausedMs: 0,
                          sets: {},
                        });
                        if (presetsOnly) navigate("/lifestyle/workouts");
                      }}
                    >
                      Start workout
                    </Button>
                    <Button onClick={() => setEdit(p)}>Edit</Button>
                    <IconButton
                      label={`Duplicate ${p.title}`}
                      onClick={() =>
                        add(
                          "presets",
                          { ...p, id: uid(), title: p.title + " copy" },
                          "Workout preset duplicated",
                        )
                      }
                    >
                      <Copy size={17} />
                    </IconButton>
                    <IconButton
                      label={`Archive ${p.title}`}
                      onClick={() =>
                        update(
                          "presets",
                          p.id,
                          { archived: true },
                          "Preset archived · session history preserved",
                        )
                      }
                    >
                      <Trash2 size={17} />
                    </IconButton>
                  </div>
                </motion.section>
              );
            })}
          </div>
        ) : (
          <Empty
            icon={Dumbbell}
            title="No workout presets yet."
            text="Create a workout preset to start tracking your sessions."
          >
            <Button
              kind="primary"
              icon={Plus}
              onClick={() => setCreating(true)}
            >
              Create preset
            </Button>
          </Empty>
        )
      ) : sessions.length ? (
        <motion.div
          className="pw-list-surface"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={FADE_FAST}
        >
          {sessions.map((s) => (
            <div className="pw-setting-row" key={s.id}>
              <div>
                <strong>{s.title}</strong>
                <p className="pw-tabular">
                  {s.date} · {s.minutes} minutes
                  {s.sets ? ` · ${s.sets} sets` : ""}
                </p>
              </div>
              <Badge tone="teal">Completed</Badge>
            </div>
          ))}
        </motion.div>
      ) : (
        <Empty
          icon={Dumbbell}
          title="No completed workouts yet."
          text="Start a workout preset to log your first session."
        />
      )}
      {(edit || creating) && (
        <PresetForm
          preset={edit}
          onClose={() => {
            setEdit(null);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}

function MealForm({ meal, date, onClose }) {
  const { add, update } = useStore();
  const [form, setForm] = useState(
    meal || {
      date,
      meal: "Breakfast",
      name: "",
      portion: "1 serving",
      calories: "",
      protein: "",
      notes: "",
    },
  );
  const set = (k, v) => setForm({ ...form, [k]: v });
  return (
    <Modal
      title={meal ? "Edit meal" : "A little nourishment"}
      onClose={onClose}
    >
      <form
        className="pw-form"
        onSubmit={(e) => {
          e.preventDefault();
          const item = {
            ...form,
            calories: Number(form.calories),
            protein: Number(form.protein),
          };
          if (meal)
            update(
              "meals",
              meal.id,
              item,
              "Meal updated",
              "/lifestyle/nutrition",
            );
          else add("meals", item, "Meal saved", "/lifestyle/nutrition");
          onClose();
        }}
      >
        <Select
          label="Meal"
          options={["Breakfast", "Lunch", "Dinner", "Snack"]}
          value={form.meal}
          onChange={(e) => set("meal", e.target.value)}
        />
        <Field
          label="Food name"
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          required
        />
        <div className="pw-form-grid">
          <Field
            label="Date"
            type="date"
            value={form.date}
            required
            onChange={(e) => set("date", e.target.value)}
          />
          <Field
            label="Portion"
            value={form.portion}
            onChange={(e) => set("portion", e.target.value)}
            required
          />
          <Field
            label="Calories (manually entered)"
            type="number"
            min="0"
            max="20000"
            value={form.calories}
            onChange={(e) => set("calories", e.target.value)}
            required
          />
          <Field
            label="Protein (g, optional)"
            type="number"
            min="0"
            max="1000"
            value={form.protein}
            onChange={(e) => set("protein", e.target.value)}
          />
        </div>
        <Field label="Notes">
          <textarea
            rows="2"
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </Field>
        <Field label="Meal photo (optional)">
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f || f.size > 4 * 1024 * 1024) return;
              const reader = new FileReader();
              reader.onload = () => set("photo", reader.result);
              reader.readAsDataURL(f);
            }}
          />
        </Field>
        {form.photo && (
          <div className="pw-photo-preview">
            <img src={form.photo} alt={form.name || "Meal photo"} />
            <Button type="button" onClick={() => set("photo", undefined)}>
              Remove photo
            </Button>
          </div>
        )}
        <p className="pw-muted">
          Photos are for your diary. Calories are not inferred from images.
        </p>
        <div className="pw-form-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary">Save meal</Button>
        </div>
      </form>
    </Modal>
  );
}

function Nutrition() {
  const { data, commit, serverConnected, setAssistant } = useStore();
  const [date, setDate] = useState(TODAY);
  const [edit, setEdit] = useState(null);
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState(2000);
  const [showTargetEdit, setShowTargetEdit] = useState(false);
  const [openGroups, setOpenGroups] = useState({});
  const meals = data?.meals || [];
  const profile = data?.profile || {};
  const settings = data?.settings || {};
  const rows = meals.filter((m) => m.date === date);
  const total = rows.reduce((n, m) => n + Number(m.calories), 0);
  const totalProtein = rows.reduce((n, m) => n + Number(m.protein || 0), 0);
  const shift = (n) => {
    const d = new Date(date + "T12:00");
    d.setDate(d.getDate() + n);
    setDate(d.toISOString().slice(0, 10));
  };
  return (
    <>
      <PageTitle
        title="Nutrition"
        description="A simple record of what nourishes your day."
      >
        <Button kind="primary" icon={Plus} onClick={() => setCreating(true)}>
          Add meal
        </Button>
      </PageTitle>
      <InlineBanner
        dismissKey="lifestyle-nutrition"
        quiet={profile.quiet}
        title={
          rows.length > 0
            ? `Daily intake — ${total.toLocaleString()} kcal logged so far.`
            : "Quick meal logging"
        }
        text="Describe what you ate or attach a food photo and Folio AI will fill in the meal details."
        actions={[
          {
            label: "Log with Folio AI",
            icon: Sparkles,
            onClick: () => setAssistant("badi"),
          },
          {
            label: "Add manually",
            kind: "text",
            onClick: () => setCreating(true),
          },
        ]}
      />
      <Toolbar>
        <div className="pw-row-wrap">
          <IconButton label="Previous day" onClick={() => shift(-1)}>
            <ChevronLeft size={18} />
          </IconButton>
          <input
            aria-label="Diary date"
            className="pw-tabular"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <IconButton label="Next day" onClick={() => shift(1)}>
            <ChevronRight size={18} />
          </IconButton>
          <Button onClick={() => setDate(TODAY)}>Today</Button>
        </div>
        <Badge>
          {settings.offline
            ? "Offline diary · on this device"
            : serverConnected
              ? "Synced with Neon"
              : "Saved on this device"}
        </Badge>
      </Toolbar>
      <motion.div
        className="pw-nutrition-summary"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FADE_FAST}
      >
        <div>
          <span>YOUR DAY SO FAR</span>
          <strong className="pw-tabular">
            {total.toLocaleString()} <small>kcal</small>
          </strong>
          <p className="pw-tabular">
            {totalProtein} g protein · {rows.length}{" "}
            {rows.length === 1 ? "entry" : "entries"}
          </p>
        </div>
        <div>
          <Progress
            value={Math.min((total / target) * 100, 100)}
            label={`Daily reference (${target} kcal)`}
          />
          <Button
            type="button"
            kind="text"
            onClick={() => setShowTargetEdit((v) => !v)}
          >
            {showTargetEdit ? "Done adjusting" : "Adjust daily target"}
          </Button>
          {showTargetEdit && (
            <Field
              label="Personal reference (kcal)"
              type="number"
              value={target}
              min="1"
              max="20000"
              onChange={(e) => setTarget(Math.max(1, Number(e.target.value)))}
            />
          )}
        </div>
      </motion.div>
      <div className="pw-meal-groups">
        {["Breakfast", "Lunch", "Dinner", "Snack"].map((group) => {
          const groupRows = rows.filter((m) => m.meal === group);
          const groupKcal = groupRows.reduce(
            (n, m) => n + Number(m.calories),
            0,
          );
          const expanded = groupRows.length > 0 || Boolean(openGroups[group]);
          return (
            <section
              key={group}
              className={expanded ? "expanded" : "compact"}
            >
              <button
                type="button"
                className="pw-meal-group-head"
                onClick={() =>
                  setOpenGroups((prev) => ({
                    ...prev,
                    [group]: !expanded,
                  }))
                }
              >
                <h2>{group}</h2>
                <span className="pw-muted pw-tabular">
                  {groupRows.length > 0
                    ? `${groupRows.length} · ${groupKcal} kcal`
                    : "Tap to add"}
                </span>
              </button>
              {expanded && (
                <>
                  {groupRows.map((m) => (
                    <div className="pw-meal-row" key={m.id}>
                      {m.photo ? (
                        <img src={m.photo} alt={m.name} />
                      ) : (
                        <Utensils size={20} />
                      )}
                      <button onClick={() => setEdit(m)}>
                        <strong>{m.name}</strong>
                        <p className="pw-tabular">
                          {m.portion} · {m.protein || 0} g protein
                        </p>
                      </button>
                      <strong className="pw-tabular">{m.calories} kcal</strong>
                      <IconButton
                        label={`Delete ${m.name}`}
                        onClick={() =>
                          commit(
                            "Meal removed · Undo available",
                            (d) => ({
                              ...d,
                              meals: (d.meals || []).filter(
                                (x) => x.id !== m.id,
                              ),
                            }),
                            "/lifestyle/nutrition",
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </IconButton>
                    </div>
                  ))}
                  {!groupRows.length && (
                    <button
                      className="pw-empty-meal"
                      onClick={() => setCreating(true)}
                    >
                      <Plus size={16} /> Add {group.toLowerCase()} to your diary
                    </button>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>
      {(edit || creating) && (
        <MealForm
          meal={edit}
          date={date}
          onClose={() => {
            setEdit(null);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}

function Measurements() {
  const { data, add, commit, setAssistant } = useStore();
  const [units, setUnits] = useState("Metric");
  const [creating, setCreating] = useState(false);
  const [unchanged, setUnchanged] = useState(false);
  const [form, setForm] = useState({ date: TODAY, weight: "", height: "" });
  const measurements = data?.measurements || [];
  const settings = data?.settings || {};
  const measurementDay = settings.measurementDay ?? 19;
  const latest = [...measurements].sort((a, b) =>
    b.date.localeCompare(a.date),
  )[0];
  const latestBmi = latest
    ? computeBmi(latest.weight, latest.height)
    : null;

  function save() {
    const weight =
      units === "Metric" ? Number(form.weight) : Number(form.weight) / 2.20462;
    const height =
      units === "Metric" ? Number(form.height) : Number(form.height) * 2.54;
    add(
      "measurements",
      {
        date: form.date,
        weight: Math.round(weight * 100) / 100,
        height: Math.round(height * 100) / 100,
      },
      "Height and weight recorded",
      "/lifestyle/measurements",
    );
    setCreating(false);
    setUnchanged(false);
  }

  return (
    <>
      <PageTitle
        title="Measurements"
        description="A simple check-in, at your own pace."
      >
        <Button
          kind="primary"
          icon={Plus}
          onClick={() => {
            setForm({
              date: TODAY,
              weight: latest
                ? units === "Metric"
                  ? latest.weight
                  : (latest.weight * 2.20462).toFixed(1)
                : "",
              height: latest
                ? units === "Metric"
                  ? latest.height
                  : (latest.height / 2.54).toFixed(1)
                : "",
            });
            setCreating(true);
          }}
        >
          Add check-in
        </Button>
      </PageTitle>
      <Toolbar>
        <Segments
          items={["Metric", "Imperial"]}
          value={units}
          onChange={setUnits}
        />
        <span className="pw-muted">Monthly review · Height and weight</span>
      </Toolbar>
      {latest ? (
        <>
          <motion.div
            className="pw-measurement-current pw-measurement-bmi-grid"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={FADE_FAST}
          >
            <section className="pw-bmi-card">
              <span>Current BMI</span>
              <strong className="pw-tabular">{latestBmi?.bmi ?? "—"}</strong>
              <p className="pw-tabular">
                {latestBmi?.label || "Recorded " + latest.date}
              </p>
            </section>
            <section>
              <span>Latest weight</span>
              <strong className="pw-tabular">
                {units === "Metric"
                  ? latest.weight
                  : (latest.weight * 2.20462).toFixed(1)}{" "}
                <small>{units === "Metric" ? "kg" : "lb"}</small>
              </strong>
              <p className="pw-tabular">Recorded {latest.date}</p>
            </section>
            <section>
              <span>Latest height</span>
              <strong className="pw-tabular">
                {units === "Metric"
                  ? latest.height
                  : (latest.height / 2.54).toFixed(1)}{" "}
                <small>{units === "Metric" ? "cm" : "in"}</small>
              </strong>
              <p>No change is a valid check-in.</p>
            </section>
          </motion.div>
          <Disclosure
            title={`View weight trend & history (${measurements.length} check-ins)`}
          >
            <div className="pw-measurement-chart">
              <h2>A little perspective</h2>
              <div
                className="pw-measurement-bars"
                role="img"
                aria-label="Weight history, in kilograms"
              >
                {measurements.map((m) => (
                  <div key={m.id}>
                    <span className="pw-tabular">{m.weight} kg</span>
                    <div
                      style={{
                        height: `${Math.max(
                          10,
                          (m.weight /
                            Math.max(
                              ...measurements.map((v) => v.weight),
                              1,
                            )) *
                            120,
                        )}px`,
                      }}
                    />
                    <small className="pw-tabular">{m.date.slice(5)}</small>
                  </div>
                ))}
              </div>
              <p className="pw-muted">
                Weight in kg · Baseline 0 kg. Heights are recorded in the
                history below.
              </p>
            </div>
            <div className="pw-list-surface">
              {[...measurements]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((m) => (
                  <div className="pw-setting-row" key={m.id}>
                    <strong className="pw-tabular">{m.date}</strong>
                    <span className="pw-tabular">
                      {units === "Metric"
                        ? `${m.weight} kg · ${m.height} cm`
                        : `${(m.weight * 2.20462).toFixed(1)} lb · ${(m.height / 2.54).toFixed(1)} in`}
                    </span>
                  </div>
                ))}
            </div>
          </Disclosure>
        </>
      ) : (
        <Empty
          icon={Ruler}
          title="No measurements recorded yet."
          text="Add your first height and weight check-in whenever you’re ready, or log one with Folio AI."
          helperAction={{
            label: "Log with Folio AI",
            onClick: () => setAssistant("badi"),
          }}
        />
      )}
      <div className="pw-reminder-setting">
        <Ruler size={20} />
        <div>
          <strong>Your monthly reminder</strong>
          <p>
            Review both height and weight. Visible in Calendar and
            Notifications.
          </p>
        </div>
        <select
          aria-label="Monthly measurement reminder day"
          className="pw-tabular"
          value={measurementDay}
          onChange={(e) =>
            commit(
              "Measurement reminder updated",
              (d) => ({
                ...d,
                settings: {
                  ...(d.settings || {}),
                  measurementDay: Number(e.target.value),
                },
              }),
              "/plan/calendar",
            )
          }
        >
          {Array.from({ length: 28 }, (_, i) => (
            <option key={i} value={i + 1}>
              Day {i + 1}
            </option>
          ))}
        </select>
      </div>
      {creating && (
        <Modal
          title={unchanged ? "Keep the same values?" : "A moment to check in"}
          onClose={() => {
            setCreating(false);
            setUnchanged(false);
          }}
        >
          {unchanged ? (
            <>
              <p>
                Both values are unchanged. That’s a valid check-in. Would you
                like to record them for this date?
              </p>
              <div className="pw-form-actions">
                <Button onClick={() => setUnchanged(false)}>Edit values</Button>
                <Button kind="primary" onClick={save}>
                  Confirm unchanged
                </Button>
              </div>
            </>
          ) : (
            <form
              className="pw-form"
              onSubmit={(e) => {
                e.preventDefault();
                const w =
                  units === "Metric"
                    ? Number(form.weight)
                    : Number(form.weight) / 2.20462;
                const h =
                  units === "Metric"
                    ? Number(form.height)
                    : Number(form.height) * 2.54;
                if (
                  latest &&
                  Math.abs(w - latest.weight) < 0.1 &&
                  Math.abs(h - latest.height) < 0.1
                )
                  setUnchanged(true);
                else save();
              }}
            >
              <Field
                label="Date"
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
              />
              <Field
                label={`Weight (${units === "Metric" ? "kg" : "lb"})`}
                type="number"
                min="1"
                max="1400"
                step="0.1"
                value={form.weight}
                onChange={(e) => setForm({ ...form, weight: e.target.value })}
                required
              />
              <Field
                label={`Height (${units === "Metric" ? "cm" : "in"})`}
                type="number"
                min="1"
                max="300"
                step="0.1"
                value={form.height}
                onChange={(e) => setForm({ ...form, height: e.target.value })}
                required
              />
              <Button kind="primary">Save check-in</Button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}

function Streaks() {
  const { data, commit } = useStore();
  const sessions = data?.sessions || [];
  const trainingDays = data?.settings?.trainingDays || [];
  const { current, best } = calculateStreak(sessions, trainingDays);
  const [preview, setPreview] = useState(null);
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <>
      <PageTitle
        title="Streaks"
        description="Consistency includes taking a rest."
      />
      <motion.div
        className="pw-streak-intro"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FADE_FAST}
      >
        <div className="pw-streak-emblem" aria-hidden="true">
          <Flame size={26} />
        </div>
        <div>
          <h2 className="pw-tabular">
            {current
              ? `${current} training days, one at a time.`
              : "A fresh start is always welcome."}
          </h2>
          <p className="pw-tabular">
            Best streak: {best} training days. Planned rest days preserve your
            streak without adding to it.
          </p>
        </div>
      </motion.div>
      <h2>This week</h2>
      <div className="pw-week-activity">
        {days.map((day, i) => {
          const d = new Date(TODAY + "T12:00");
          d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i);
          const date = d.toISOString().slice(0, 10);
          const done = sessions.some((s) => s.date === date);
          const training = trainingDays.includes(day);
          return (
            <div key={day} className={done ? "done" : !training ? "rest" : ""}>
              <span>{day}</span>
              <strong className="pw-tabular">
                {done ? <Check size={22} /> : !training ? "Rest" : d.getDate()}
              </strong>
              <small>
                {done ? "Completed" : training ? "Training" : "Planned rest"}
              </small>
            </div>
          );
        })}
      </div>
      <Disclosure
        title={`Customize training rhythm & view history (${sessions.length} sessions)`}
      >
        <section className="pw-list-surface pw-streak-settings">
          <h2>Your rhythm</h2>
          <p>
            At most one qualifying completion per scheduled date counts. Missing
            a training day resets the current streak; rest days preserve it.
          </p>
          <div className="pw-day-choices">
            {days.map((day) => (
              <button
                aria-pressed={trainingDays.includes(day)}
                key={day}
                onClick={() =>
                  setPreview(
                    trainingDays.includes(day)
                      ? trainingDays.filter((d) => d !== day)
                      : [...trainingDays, day],
                  )
                }
              >
                {day}
              </button>
            ))}
          </div>
          <h3>Session history</h3>
          {sessions.length ? (
            [...sessions].reverse().map((s) => (
              <div className="pw-setting-row" key={s.id}>
                <div>
                  <strong>{s.title}</strong>
                  <p className="pw-tabular">
                    {s.date} · {s.minutes} min
                  </p>
                </div>
                <Badge>
                  {trainingDays.includes(
                    new Date(s.date + "T12:00").toLocaleDateString("en-US", {
                      weekday: "short",
                    }),
                  )
                    ? "Training day"
                    : "Extra workout"}
                </Badge>
              </div>
            ))
          ) : (
            <p className="pw-muted">No workout sessions logged yet.</p>
          )}
        </section>
      </Disclosure>
      {preview && (
        <Modal
          title="Update your training rhythm"
          onClose={() => setPreview(null)}
        >
          <p>
            Future training days: {preview.join(", ") || "None"}. Historical
            logs stay unchanged.
          </p>
          <p>
            Your displayed streak is recalculated from your session dates and
            selected training schedule.
          </p>
          <div className="pw-form-actions">
            <Button onClick={() => setPreview(null)}>Cancel</Button>
            <Button
              kind="primary"
              onClick={() => {
                commit(
                  "Training schedule updated",
                  (d) => ({
                    ...d,
                    settings: { ...(d.settings || {}), trainingDays: preview },
                  }),
                  "/lifestyle/streaks",
                );
                setPreview(null);
              }}
            >
              Apply schedule
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Overview() {
  const { data, setAssistant, setActiveWorkout, activeWorkout } = useStore();
  const navigate = useNavigate();
  const meals = data?.meals || [];
  const presets = data?.presets || [];
  const sessions = data?.sessions || [];
  const measurements = data?.measurements || [];
  const trainingDays = data?.settings?.trainingDays || [];
  const total = meals
    .filter((m) => m.date === TODAY)
    .reduce((n, m) => n + Number(m.calories), 0);
  const firstPreset = presets.find((p) => !p.archived);
  const { current } = calculateStreak(sessions, trainingDays);
  const latestMeasure = [...measurements].sort((a, b) =>
    b.date.localeCompare(a.date),
  )[0];
  const latestBmi = latestMeasure
    ? computeBmi(latestMeasure.weight, latestMeasure.height)
    : null;
  return (
    <>
      <PageTitle
        title="Lifestyle"
        description="Small ways to feel a little more like yourself."
      >
        <Badge tone="teal">
          <Heart size={12} strokeWidth={2} />
          Daily rhythm
        </Badge>
      </PageTitle>
      <motion.div
        className="pw-lifestyle-welcome"
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={FADE_FAST}
      >
        <div>
          <h2>A little care goes a long way.</h2>
          <p>
            Make space for movement, nourishment and the occasional well-earned
            pause.
          </p>
          <Button
            kind="primary"
            icon={Sparkles}
            onClick={() => setAssistant("badi")}
          >
            Check in with Folio AI
          </Button>
        </div>
        <div className="pw-lifestyle-stats" aria-label="Lifestyle summary">
          <div>
            <strong className="pw-tabular">{total.toLocaleString()}</strong>
            <span>Today kcal</span>
          </div>
          <div>
            <strong className="pw-tabular">{current}d</strong>
            <span>Active streak</span>
          </div>
          <div>
            <strong className="pw-tabular">
              {latestBmi ? latestBmi.bmi : "—"}
            </strong>
            <span>Latest BMI</span>
          </div>
        </div>
      </motion.div>
      <div className="pw-lifestyle-next">
        <section>
          <span className="pw-section-label">YOUR NEXT WORKOUT</span>
          <h2>
            {activeWorkout
              ? "Your session is ready to resume."
              : firstPreset
                ? firstPreset.title
                : "Create your first workout preset"}
          </h2>
          <p className="pw-tabular">
            {firstPreset
              ? `${firstPreset.duration} min · ${firstPreset.equipment} · At your pace`
              : "Build a custom home or gym preset to get started."}
          </p>
          <Button
            icon={Play}
            onClick={() => {
              if (activeWorkout) {
                navigate("/lifestyle/workouts");
              } else if (firstPreset) {
                setActiveWorkout({
                  preset: structuredClone(firstPreset),
                  startedAt: Date.now(),
                  pausedMs: 0,
                  sets: {},
                });
                navigate("/lifestyle/workouts");
              } else {
                navigate("/lifestyle/workout-presets");
              }
            }}
          >
            {activeWorkout
              ? "Resume session"
              : firstPreset
                ? "Start workout"
                : "Open workout presets"}
          </Button>
        </section>
        <section>
          <span className="pw-section-label">TODAY’S DIARY</span>
          <h2 className="pw-tabular">
            {total.toLocaleString()} <small>kcal recorded</small>
          </h2>
          <p>A simple record of your meals, without the guesswork.</p>
          <Button onClick={() => navigate("/lifestyle/nutrition")}>
            Open meal diary <ArrowRight size={15} />
          </Button>
        </section>
      </div>
      <div className="pw-list-surface">
        <button
          className="pw-checkin-link"
          onClick={() => navigate("/lifestyle/measurements")}
        >
          <Ruler size={21} />
          <div>
            <strong>A monthly moment to check in.</strong>
            <p>Review your height and weight, even if nothing has changed.</p>
          </div>
          <ArrowRight size={19} />
        </button>
        <button
          className="pw-checkin-link"
          onClick={() => navigate("/lifestyle/streaks")}
        >
          <Flame size={21} />
          <div>
            <strong>A rhythm that works for you.</strong>
            <p className="pw-tabular">
              {sessions.length} sessions logged · Planned rest days count as
              rest.
            </p>
          </div>
          <ArrowRight size={19} />
        </button>
      </div>
    </>
  );
}

export default function Lifestyle() {
  const { view } = useParams();
  return view === "workouts" ? (
    <Workouts />
  ) : view === "workout-presets" ? (
    <Workouts presetsOnly />
  ) : view === "nutrition" ? (
    <Nutrition />
  ) : view === "measurements" ? (
    <Measurements />
  ) : view === "streaks" ? (
    <Streaks />
  ) : (
    <Overview />
  );
}
