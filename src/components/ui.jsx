import { useEffect, useId, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  X,
  Plus,
  ArrowRight,
  Check,
  Search,
  FileText,
  CalendarDays,
  ListTodo,
  Folder,
  Target,
  Heart,
  Mail,
  Layers,
  Sun,
  History,
  Flag,
  Trophy,
  NotebookPen,
  Clock3,
  Files,
  HardDrive,
  Cloud,
  Trash2,
  Dumbbell,
  Utensils,
  Ruler,
  Flame,
  Inbox,
  Paperclip,
  Circle,
  ChevronDown,
  Sparkles,
} from "lucide-react";
import { SPRING_SNAPPY } from "../lib/motion";

const icons = {
  Plan: CalendarDays,
  Goals: Target,
  Workspace: Folder,
  Library: Folder,
  Lifestyle: Heart,
  Inbox: Mail,
  Today: Sun,
  Calendar: CalendarDays,
  Tasks: ListTodo,
  Projects: Layers,
  History,
  "All Goals": Target,
  "Bucket List": Flag,
  "In Progress": Clock3,
  Milestones: Target,
  Completed: Check,
  Achievements: Trophy,
  "All Documents": Files,
  "Notes Library": NotebookPen,
  "Recent Documents": Clock3,
  "Open Documents": Files,
  "App Drive": HardDrive,
  "Google Drive": Cloud,
  Trash: Trash2,
  Overview: Heart,
  Workouts: Dumbbell,
  "Workout Presets": Layers,
  Nutrition: Utensils,
  Measurements: Ruler,
  Streaks: Flame,
  "All Inboxes": Inbox,
  "Gmail Account 1": Mail,
  "Gmail Account 2": Mail,
  Unread: Circle,
  Attachments: Paperclip,
  Assistant: Sparkles,
};

export function Icon({ name, ...props }) {
  const I = icons[name] || FileText;
  return <I size={17} strokeWidth={1.75} {...props} />;
}

export function Button({
  children,
  kind = "",
  className = "",
  icon: Glyph,
  type = "button",
  ...props
}) {
  return (
    <button
      type={type}
      className={`pw-btn ${kind} ${className}`.trim()}
      {...props}
    >
      {Glyph && <Glyph size={15} strokeWidth={1.8} />}
      <span>{children}</span>
    </button>
  );
}

export function IconButton({
  label,
  children,
  className = "",
  type = "button",
  ...props
}) {
  return (
    <button
      type={type}
      className={`pw-icon-btn ${className}`.trim()}
      aria-label={label}
      title={label}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = "" }) {
  return <span className={`pw-badge ${tone}`.trim()}>{children}</span>;
}

export function Field({ label, children, hint, ...props }) {
  return (
    <label className="pw-field">
      <span>{label}</span>
      {children || <input {...props} />}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Select({ label, options, ...props }) {
  return (
    <Field label={label}>
      <select aria-label={label} {...props}>
        {options.map((o) => (
          <option
            key={typeof o === "string" ? o : o.value}
            value={typeof o === "string" ? o : o.value}
          >
            {typeof o === "string" ? o : o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Segments({ items, options, value, onChange }) {
  const groupId = useId();
  const list = items || options || [];
  return (
    <div className="pw-segments" role="group" aria-label="View options">
      {list.map((entry) => {
        const itemVal = typeof entry === "string" ? entry : entry.value;
        const itemLabel = typeof entry === "string" ? entry : entry.label;
        const active = value === itemVal;
        return (
          <button
            key={itemVal}
            type="button"
            className={active ? "active" : ""}
            onClick={() => onChange(itemVal)}
            aria-pressed={active}
          >
            {active && (
              <motion.span
                layoutId={`pw-seg-${groupId}`}
                className="pw-segment-pill"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
            <span>{itemLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PageTitle({ title, description, children }) {
  return (
    <header className="pw-page-title">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="pw-actions">{children}</div>
    </header>
  );
}

export function SearchField({ value, onChange, placeholder = "Search…" }) {
  return (
    <label className="pw-search">
      <Search size={15} strokeWidth={1.8} />
      <input
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

export function Empty({
  title = "Nothing here yet",
  text = "Items you add will appear here.",
  icon: CustomIcon,
  helperAction,
  children,
}) {
  const Glyph = CustomIcon || Circle;
  return (
    <div className="pw-empty">
      <div className="pw-empty-icon" aria-hidden="true">
        <Glyph size={18} strokeWidth={1.7} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {(children || helperAction) && (
        <div className="pw-empty-actions">
          {children}
          {helperAction && (
            <Button
              type="button"
              kind={children ? "" : "primary"}
              onClick={helperAction.onClick}
            >
              {helperAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function InlineBanner({
  title,
  text,
  actions = [],
  dismissKey,
  quiet = false,
}) {
  const [dismissed, setDismissed] = useState(() => {
    if (!dismissKey) return false;
    try {
      return sessionStorage.getItem(`pw-helper-hide-${dismissKey}`) === "1";
    } catch {
      return false;
    }
  });
  if (quiet || dismissed) return null;
  return (
    <aside className="pw-inline-banner" aria-label={title || "Suggestion"}>
      <div className="pw-inline-banner-body">
        {title && <strong>{title}</strong>}
        {text && <p>{text}</p>}
        {actions.length > 0 && (
          <div className="pw-inline-banner-actions">
            {actions.map((action, idx) => (
              <Button
                key={action.label}
                type="button"
                kind={action.kind || (idx === 0 ? "primary" : "ghost")}
                className="sm"
                icon={action.icon}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      {dismissKey && (
        <IconButton
          label="Dismiss"
          onClick={() => {
            setDismissed(true);
            try {
              sessionStorage.setItem(`pw-helper-hide-${dismissKey}`, "1");
            } catch {
              // Ignore storage failures
            }
          }}
        >
          <X size={15} />
        </IconButton>
      )}
    </aside>
  );
}

/**
 * Legacy alias for HelperCard — renders calm mascot-free InlineBanner.
 */
export function HelperCard({ title, text, actions, dismissKey, quiet }) {
  return (
    <InlineBanner
      title={title}
      text={text}
      actions={actions}
      dismissKey={dismissKey}
      quiet={quiet}
    />
  );
}

export function Toolbar({ children, className = "", ...props }) {
  return (
    <div className={`pw-toolbar ${className}`.trim()} {...props}>
      {children}
    </div>
  );
}

export function InspectorSection({ title, children, className = "" }) {
  return (
    <section className={`pw-inspector-section ${className}`.trim()}>
      {title && <h4 className="pw-inspector-section-title">{title}</h4>}
      {children}
    </section>
  );
}

export function ContextPill({ label, icon: Glyph, className = "" }) {
  return (
    <span className={`pw-context-pill ${className}`.trim()}>
      {Glyph ? (
        <Glyph size={13} strokeWidth={1.8} />
      ) : (
        <span className="pw-context-pill-dot" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

export function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    const close = (e) => {
      e.preventDefault();
      closeRef.current();
    };
    dialog.addEventListener("cancel", close);
    return () => {
      dialog.removeEventListener("cancel", close);
      dialog.close();
      previous?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`pw-modal ${wide ? "wide" : ""}`}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="pw-modal-head">
        <h2>{title}</h2>
        <IconButton label="Close dialog" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>
      <div className="pw-modal-body">{children}</div>
    </dialog>
  );
}

export function Confirm({ title, text, onConfirm, onClose, danger = false }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="pw-form-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          kind={danger ? "danger" : "primary"}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          Confirm
        </Button>
      </div>
    </Modal>
  );
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}) {
  return (
    <label className={`pw-toggle-row ${disabled ? "disabled" : ""}`}>
      <div>
        <strong>{label}</strong>
        {description && <p>{description}</p>}
      </div>
      <input
        type="checkbox"
        role="switch"
        checked={!!checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
      />
    </label>
  );
}

export const Switch = Toggle;

export function Progress({ value, label }) {
  return (
    <div className="pw-progress-wrap">
      {label && (
        <div className="pw-row-between">
          <span>{label}</span>
          <span className="pw-tabular">{Math.round(value)}%</span>
        </div>
      )}
      <progress max="100" value={value} aria-label={label || "Progress"} />
    </div>
  );
}

/**
 * Mascot artwork is retired per DESIGN.md.
 * Kept as a safe no-op export until all legacy call sites are cleaned up in Phases 2–4.
 */
export function Mascot() {
  return null;
}

export function Disclosure({ title, children, open = false }) {
  return (
    <details className="pw-disclosure" open={open || undefined}>
      <summary>
        {title}
        <ChevronDown size={15} />
      </summary>
      <div>{children}</div>
    </details>
  );
}

export function InlineAdd({ placeholder, onAdd }) {
  const [value, setValue] = useState("");
  const add = () => {
    if (value.trim()) {
      onAdd(value.trim());
      setValue("");
    }
  };
  return (
    <div className="pw-inline-add">
      <Plus size={16} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
      />
      <IconButton label="Add" type="button" onClick={add}>
        <ArrowRight size={16} />
      </IconButton>
    </div>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function download(name, content, mime = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
