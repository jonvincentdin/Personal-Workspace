import { Check, Plus, Trash2 } from "lucide-react";
import { TODAY } from "../../data/fixtures";
import { Button, IconButton, Badge, Field, Select, Icon } from "../ui";
import { getProposalHeading, getProposalIconName } from "./assistantContext";

export default function AssistantProposalCard({
  proposal,
  setProposal,
  data,
  confirming,
  isConfirmDisabled,
  onConfirm,
  onCancel,
}) {
  if (!proposal) return null;

  const tasks = data?.tasks || [];
  const presets = data?.presets || [];
  const folders = data?.folders || [];

  return (
    <div className="pw-action-proposal" role="region" aria-label="Review proposed action">
      <div className="pw-proposal-head">
        <span className="pw-proposal-icon" aria-hidden="true">
          <Icon name={getProposalIconName(proposal.type)} size={15} />
        </span>
        <div className="pw-proposal-head-copy">
          <Badge tone="brand">Review action</Badge>
          <h3 className="pw-proposal-title">{getProposalHeading(proposal)}</h3>
        </div>
      </div>

      {proposal.type === "task" && (
        <>
          <Field
            label="Title"
            value={proposal.title || ""}
            onChange={(e) => setProposal({ ...proposal, title: e.target.value })}
          />
          <div className="pw-form-grid">
            <Field
              label="Start date"
              type="date"
              value={proposal.date || ""}
              onChange={(e) => setProposal({ ...proposal, date: e.target.value })}
            />
            <Field
              label="Time"
              type="time"
              value={proposal.time || ""}
              onChange={(e) => setProposal({ ...proposal, time: e.target.value })}
            />
            <Field
              label="Minutes"
              type="number"
              min="1"
              max="1440"
              value={proposal.duration || 45}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  duration: Number(e.target.value),
                })
              }
            />
            <Select
              label="Repeat"
              options={["Never", "Weekdays", "Daily", "Weekly"]}
              value={proposal.repeat || "Never"}
              onChange={(e) =>
                setProposal({ ...proposal, repeat: e.target.value })
              }
            />
          </div>
          <div className="pw-form-grid">
            <Select
              label="Priority"
              options={["None", "Low", "Medium", "High", "Urgent"]}
              value={proposal.priority || "Medium"}
              onChange={(e) =>
                setProposal({ ...proposal, priority: e.target.value })
              }
            />
            <Select
              label="Reminder"
              options={["None", "10 minutes before", "30 minutes before"]}
              value={proposal.reminder || "10 minutes before"}
              onChange={(e) =>
                setProposal({ ...proposal, reminder: e.target.value })
              }
            />
          </div>
        </>
      )}

      {proposal.type === "tasks_batch" && (
        <div className="pw-batch-list">
          {(proposal.items || []).map((item, idx) => (
            <div key={idx} className="pw-batch-card">
              <div className="pw-batch-row">
                <span className="pw-batch-num">{idx + 1}</span>
                <input
                  aria-label={`Task ${idx + 1} title`}
                  placeholder="Task title"
                  value={item.title}
                  onChange={(e) => {
                    const nextItems = [...proposal.items];
                    nextItems[idx] = { ...item, title: e.target.value };
                    setProposal({ ...proposal, items: nextItems });
                  }}
                />
                <IconButton
                  label="Remove task from batch"
                  onClick={() =>
                    setProposal({
                      ...proposal,
                      items: proposal.items.filter((_, j) => j !== idx),
                    })
                  }
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
              <div className="pw-batch-meta">
                <input
                  type="date"
                  aria-label={`Task ${idx + 1} date`}
                  value={item.date || ""}
                  onChange={(e) => {
                    const nextItems = [...proposal.items];
                    nextItems[idx] = { ...item, date: e.target.value };
                    setProposal({ ...proposal, items: nextItems });
                  }}
                />
                <input
                  type="time"
                  aria-label={`Task ${idx + 1} time`}
                  value={item.time || ""}
                  onChange={(e) => {
                    const nextItems = [...proposal.items];
                    nextItems[idx] = { ...item, time: e.target.value };
                    setProposal({ ...proposal, items: nextItems });
                  }}
                />
                <select
                  aria-label={`Task ${idx + 1} priority`}
                  value={item.priority || "Medium"}
                  onChange={(e) => {
                    const nextItems = [...proposal.items];
                    nextItems[idx] = { ...item, priority: e.target.value };
                    setProposal({ ...proposal, items: nextItems });
                  }}
                >
                  {["None", "Low", "Medium", "High", "Urgent"].map((pr) => (
                    <option key={pr}>{pr}</option>
                  ))}
                </select>
              </div>
            </div>
          ))}
          <Button
            type="button"
            className="sm"
            icon={Plus}
            onClick={() =>
              setProposal({
                ...proposal,
                items: [
                  ...(proposal.items || []),
                  {
                    title: "",
                    date: TODAY,
                    time: "19:00",
                    duration: 45,
                    priority: "Medium",
                    project: "Personal",
                  },
                ],
              })
            }
          >
            Add another task
          </Button>
        </div>
      )}

      {(proposal.type === "task" ||
        proposal.type === "tasks_batch" ||
        proposal.type === "task_update") &&
        proposal._sourceImages?.length > 0 && (
          <div className="pw-notice">
            <strong>Attach message files as task references?</strong>
            <p>
              Save {proposal._sourceImages.length}{" "}
              {proposal._sourceImages.length === 1 ? "image" : "images"} to{" "}
              <code>conversation_assets</code>
              {proposal._sourceDocs?.length
                ? ` and link ${proposal._sourceDocs.length} attached ${proposal._sourceDocs.length === 1 ? "file" : "files"}`
                : ""}{" "}
              as reference attachments on this task.
            </p>
            <div className="pw-row-wrap" style={{ marginTop: 8 }}>
              <Button
                type="button"
                className="sm"
                kind={proposal.attachSourceRefs !== false ? "primary" : ""}
                onClick={() =>
                  setProposal({ ...proposal, attachSourceRefs: true })
                }
              >
                Yes
              </Button>
              <Button
                type="button"
                className="sm"
                kind={proposal.attachSourceRefs === false ? "primary" : ""}
                onClick={() =>
                  setProposal({ ...proposal, attachSourceRefs: false })
                }
              >
                No
              </Button>
            </div>
          </div>
        )}

      {proposal.type === "task_complete" && (
        <Select
          label="Task to mark completed"
          options={
            tasks.filter((t) => !t.archived && t.status !== "Completed").length
              ? tasks
                  .filter((t) => !t.archived && t.status !== "Completed")
                  .map((t) => ({ value: t.id, label: t.title }))
              : [{ value: proposal.taskId || "", label: proposal.title }]
          }
          value={proposal.taskId || ""}
          onChange={(e) => {
            const chosen = tasks.find((t) => t.id === e.target.value);
            setProposal({
              ...proposal,
              taskId: e.target.value,
              title: chosen?.title || proposal.title,
            });
          }}
        />
      )}

      {proposal.type === "task_update" && (
        <>
          <Select
            label="Task to edit"
            options={
              tasks.filter((t) => !t.archived).length
                ? tasks
                    .filter((t) => !t.archived)
                    .map((t) => ({ value: t.id, label: t.title }))
                : [
                    {
                      value: proposal.taskId || "",
                      label: proposal.originalTitle || proposal.title,
                    },
                  ]
            }
            value={proposal.taskId || ""}
            onChange={(e) => {
              const chosen = tasks.find((t) => t.id === e.target.value);
              setProposal({
                ...proposal,
                taskId: e.target.value,
                originalTitle: chosen?.title || proposal.originalTitle,
                title: chosen?.title || proposal.title,
                date: chosen?.date || proposal.date,
                time: chosen?.time || proposal.time,
                duration: chosen?.duration || proposal.duration || 45,
                repeat: chosen?.repeat || proposal.repeat || "Never",
                priority: chosen?.priority || proposal.priority || "Medium",
                reminder: chosen?.reminder || proposal.reminder || "None",
                status: chosen?.status || proposal.status || "To do",
                notes: chosen?.notes || proposal.notes || "",
              });
            }}
          />
          <Field
            label="Title"
            value={proposal.title || ""}
            onChange={(e) =>
              setProposal({ ...proposal, title: e.target.value })
            }
          />
          <div className="pw-form-grid">
            <Field
              label="Date"
              type="date"
              value={proposal.date || ""}
              onChange={(e) =>
                setProposal({ ...proposal, date: e.target.value })
              }
            />
            <Field
              label="Time"
              type="time"
              value={proposal.time || ""}
              onChange={(e) =>
                setProposal({ ...proposal, time: e.target.value })
              }
            />
            <Field
              label="Minutes"
              type="number"
              min="1"
              max="1440"
              value={proposal.duration || 45}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  duration: Number(e.target.value) || 30,
                })
              }
            />
            <Select
              label="Repeat"
              options={["Never", "Daily", "Weekdays", "Weekly", "Monthly"]}
              value={proposal.repeat || "Never"}
              onChange={(e) =>
                setProposal({ ...proposal, repeat: e.target.value })
              }
            />
            <Select
              label="Priority"
              options={["None", "Low", "Medium", "High", "Urgent"]}
              value={proposal.priority || "Medium"}
              onChange={(e) =>
                setProposal({ ...proposal, priority: e.target.value })
              }
            />
            <Select
              label="Reminder"
              options={[
                "None",
                "At scheduled start",
                "10 minutes before",
                "30 minutes before",
                "1 day before",
              ]}
              value={proposal.reminder || "None"}
              onChange={(e) =>
                setProposal({ ...proposal, reminder: e.target.value })
              }
            />
            <Select
              label="Status"
              options={["To do", "In progress", "Blocked", "Completed", "Skipped"]}
              value={proposal.status || "To do"}
              onChange={(e) =>
                setProposal({ ...proposal, status: e.target.value })
              }
            />
          </div>
          <Field
            label="Notes"
            value={proposal.notes || ""}
            onChange={(e) =>
              setProposal({ ...proposal, notes: e.target.value })
            }
          />
          <div className="pw-batch-list">
            <strong style={{ fontSize: 12 }}>
              Steps ({(proposal.checklist || []).length})
            </strong>
            {(proposal.checklist || []).map((step, idx) => {
              const stepTitle =
                typeof step === "string" ? step : step.title || "";
              return (
                <div className="pw-batch-row" key={idx}>
                  <input
                    aria-label={`Step ${idx + 1}`}
                    value={stepTitle}
                    onChange={(e) => {
                      const next = [...(proposal.checklist || [])];
                      next[idx] = {
                        title: e.target.value,
                        done: typeof step === "object" ? Boolean(step.done) : false,
                      };
                      setProposal({ ...proposal, checklist: next });
                    }}
                  />
                  <IconButton
                    type="button"
                    label={`Remove step ${idx + 1}`}
                    onClick={() =>
                      setProposal({
                        ...proposal,
                        checklist: (proposal.checklist || []).filter(
                          (_, j) => j !== idx,
                        ),
                      })
                    }
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              );
            })}
            <Button
              type="button"
              kind="text"
              className="sm"
              icon={Plus}
              onClick={() =>
                setProposal({
                  ...proposal,
                  checklist: [
                    ...(proposal.checklist || []),
                    { title: "New step", done: false },
                  ],
                })
              }
            >
              Add step
            </Button>
          </div>
        </>
      )}

      {proposal.type === "task_delete" &&
        (() => {
          const targetTask = tasks.find((t) => t.id === proposal.taskId);
          return (
            <>
              <Select
                label="Task to delete"
                options={
                  tasks.filter((t) => !t.archived).length
                    ? tasks
                        .filter((t) => !t.archived)
                        .map((t) => ({ value: t.id, label: t.title }))
                    : [{ value: proposal.taskId || "", label: proposal.title }]
                }
                value={proposal.taskId || ""}
                onChange={(e) => {
                  const chosen = tasks.find((t) => t.id === e.target.value);
                  setProposal({
                    ...proposal,
                    taskId: e.target.value,
                    title: chosen?.title || proposal.title,
                  });
                }}
              />
              {targetTask && (
                <div className="pw-notice">
                  <strong>{targetTask.title}</strong>
                  <p>
                    {targetTask.date || "Unscheduled"}
                    {targetTask.time ? ` · ${targetTask.time}` : ""}
                    {targetTask.priority
                      ? ` · ${targetTask.priority} priority`
                      : ""}
                    {targetTask.status ? ` · ${targetTask.status}` : ""}
                  </p>
                </div>
              )}
            </>
          );
        })()}

      {proposal.type === "goal" && (
        <>
          <Field
            label="Title"
            value={proposal.title || ""}
            onChange={(e) => setProposal({ ...proposal, title: e.target.value })}
          />
          <div className="pw-form-grid">
            <Select
              label="Category"
              options={["Personal", "Travel", "Learning", "Health", "Creative"]}
              value={proposal.category || "Personal"}
              onChange={(e) =>
                setProposal({ ...proposal, category: e.target.value })
              }
            />
            <Field
              label="Target date (optional)"
              type="date"
              value={proposal.date || ""}
              onChange={(e) => setProposal({ ...proposal, date: e.target.value })}
            />
          </div>
          <Field label="Milestones (one per line)">
            <textarea
              rows="4"
              value={(proposal.milestones || []).join("\n")}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  milestones: e.target.value.split("\n"),
                })
              }
            />
          </Field>
          <p className="pw-proposal-footnote">
            Also creates one unscheduled, linked first-step task.
          </p>
        </>
      )}

      {proposal.type === "project" && (
        <>
          <Field
            label="Project title"
            value={proposal.title || ""}
            onChange={(e) => setProposal({ ...proposal, title: e.target.value })}
          />
          <Field
            label="Description"
            value={proposal.description || ""}
            onChange={(e) =>
              setProposal({ ...proposal, description: e.target.value })
            }
          />
          <Field label="Ordered steps (one per line)">
            <textarea
              rows="4"
              value={(proposal.steps || []).join("\n")}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  steps: e.target.value.split("\n"),
                })
              }
            />
          </Field>
        </>
      )}

      {proposal.type === "routine" && (
        <>
          <Field
            label="Routine title"
            value={proposal.title || ""}
            onChange={(e) => setProposal({ ...proposal, title: e.target.value })}
          />
          <Select
            label="Repeat"
            options={["Daily", "Weekdays", "Weekly"]}
            value={proposal.repeat || "Daily"}
            onChange={(e) =>
              setProposal({ ...proposal, repeat: e.target.value })
            }
          />
          <Field label="Steps (one per line)">
            <textarea
              rows="4"
              value={(proposal.steps || [])
                .map((s) => (typeof s === "string" ? s : s.title))
                .join("\n")}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  steps: e.target.value.split("\n").map((line) => ({
                    title: line,
                    minutes: 10,
                  })),
                })
              }
            />
          </Field>
        </>
      )}

      {proposal.type === "document" && (
        <>
          <Field
            label="Document title"
            value={proposal.name || ""}
            onChange={(e) => setProposal({ ...proposal, name: e.target.value })}
          />
          <div className="pw-form-grid">
            <Select
              label="Format"
              options={[
                { value: "note", label: "Personal Note (.note)" },
                { value: "md", label: "Markdown (.md)" },
                { value: "docx", label: "Word Document (.docx)" },
                { value: "txt", label: "Plain Text (.txt)" },
                { value: "csv", label: "CSV Table (.csv)" },
                { value: "json", label: "JSON (.json)" },
              ]}
              value={proposal.docType || "note"}
              onChange={(e) =>
                setProposal({ ...proposal, docType: e.target.value })
              }
            />
            <Select
              label="Folder"
              options={
                folders.length ? folders : ["Personal", "Projects", "Travel"]
              }
              value={proposal.folder || "Personal"}
              onChange={(e) =>
                setProposal({ ...proposal, folder: e.target.value })
              }
            />
          </div>
          <Field label="Draft content">
            <textarea
              rows="5"
              value={proposal.content || ""}
              onChange={(e) =>
                setProposal({ ...proposal, content: e.target.value })
              }
            />
          </Field>
        </>
      )}

      {proposal.type === "meal" && (
        <>
          <Field
            label="Food / Meal"
            value={proposal.food || ""}
            onChange={(e) => setProposal({ ...proposal, food: e.target.value })}
          />
          <div className="pw-form-grid">
            <Select
              label="Meal type"
              options={["Breakfast", "Lunch", "Dinner", "Snack"]}
              value={proposal.mealType || "Lunch"}
              onChange={(e) =>
                setProposal({ ...proposal, mealType: e.target.value })
              }
            />
            <Field
              label="Date"
              type="date"
              value={proposal.date || TODAY}
              onChange={(e) => setProposal({ ...proposal, date: e.target.value })}
            />
            <Field
              label="Calories (kcal)"
              type="number"
              min="0"
              value={proposal.calories ?? 0}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  calories: Number(e.target.value),
                })
              }
            />
            <Field
              label="Protein (g)"
              type="number"
              min="0"
              value={proposal.protein ?? 0}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  protein: Number(e.target.value),
                })
              }
            />
          </div>
          <Field
            label="Portion"
            value={proposal.portion || "1 serving"}
            onChange={(e) =>
              setProposal({ ...proposal, portion: e.target.value })
            }
          />
        </>
      )}

      {proposal.type === "measurement" && (
        <div className="pw-form-grid">
          <Field
            label="Weight (kg)"
            type="number"
            step="0.1"
            value={proposal.weight ?? 70}
            onChange={(e) =>
              setProposal({ ...proposal, weight: Number(e.target.value) })
            }
          />
          <Field
            label="Height (cm)"
            type="number"
            step="0.1"
            value={proposal.height ?? 170}
            onChange={(e) =>
              setProposal({ ...proposal, height: Number(e.target.value) })
            }
          />
          <Field
            label="Date"
            type="date"
            value={proposal.date || TODAY}
            onChange={(e) => setProposal({ ...proposal, date: e.target.value })}
          />
        </div>
      )}

      {proposal.type === "workout_preset" && (
        <>
          <Field
            label="Preset title"
            value={proposal.title || ""}
            onChange={(e) => setProposal({ ...proposal, title: e.target.value })}
          />
          <div className="pw-form-grid">
            <Select
              label="Equipment"
              options={["No equipment", "Dumbbells", "Full gym"]}
              value={proposal.equipment || "No equipment"}
              onChange={(e) =>
                setProposal({ ...proposal, equipment: e.target.value })
              }
            />
            <Field
              label="Minutes"
              type="number"
              min="5"
              max="180"
              value={proposal.duration || 25}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  duration: Number(e.target.value),
                })
              }
            />
          </div>
          <Field label="Exercises (Name - Sets x Reps, one per line)">
            <textarea
              rows="4"
              value={(proposal.exercises || [])
                .map(
                  (ex) => `${ex.name} - ${ex.sets || 3}x${ex.reps || "12"}`,
                )
                .join("\n")}
              onChange={(e) =>
                setProposal({
                  ...proposal,
                  exercises: e.target.value
                    .split("\n")
                    .filter(Boolean)
                    .map((line) => {
                      const [exName, sr] = line.split("-").map((s) => s.trim());
                      const match = /(\d+)\s*x\s*(.+)/i.exec(sr || "");
                      return {
                        name: exName || "Exercise",
                        sets: match ? Number(match[1]) : 3,
                        reps: match ? match[2].trim() : "12",
                        rest: 45,
                      };
                    }),
                })
              }
            />
          </Field>
        </>
      )}

      {proposal.type === "workout" && (
        <Select
          label="Saved preset"
          options={
            presets.filter((p) => !p.archived).length
              ? presets
                  .filter((p) => !p.archived)
                  .map((p) => ({
                    value: p.id,
                    label: `${p.title} · ${p.duration} min`,
                  }))
              : [{ value: "", label: "No presets yet (open presets)" }]
          }
          value={proposal.presetId || ""}
          onChange={(e) =>
            setProposal({ ...proposal, presetId: e.target.value })
          }
        />
      )}

      <p className="pw-proposal-footnote">
        Changes are saved to your workspace only after confirmation.
      </p>

      <div className="pw-proposal-actions">
        <Button type="button" className="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          kind="primary"
          className="sm"
          icon={Check}
          disabled={isConfirmDisabled}
          onClick={onConfirm}
        >
          {confirming ? "Saving…" : "Confirm action"}
        </Button>
      </div>
    </div>
  );
}
