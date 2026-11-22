import { useEffect, useRef, useState } from "react";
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
  Repeat2,
  Workflow,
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
} from "lucide-react";

const icons = {
  Plan: CalendarDays,
  Goals: Target,
  Workspace: Folder,
  Lifestyle: Heart,
  Inbox: Mail,
  Calendar: CalendarDays,
  Tasks: ListTodo,
  Projects: Layers,
  Routines: Repeat2,
  Automations: Workflow,
  History,
  "Bucket List": Flag,
  "In Progress": Clock3,
  Milestones: Target,
  Completed: Check,
  Achievements: Trophy,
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
};
export function Icon({ name, ...props }) {
  const I = icons[name] || FileText;
  return <I size={18} strokeWidth={1.7} {...props} />;
}
export function Button({
  children,
  kind = "",
  className = "",
  icon: Glyph,
  ...props
}) {
  return (
    <button className={`pw-btn ${kind} ${className}`} {...props}>
      {Glyph && <Glyph size={16} />}
      <span>{children}</span>
    </button>
  );
}
export function IconButton({ label, children, ...props }) {
  return (
    <button className="pw-icon-btn" aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}
export function Badge({ children, tone = "" }) {
  return <span className={`pw-badge ${tone}`}>{children}</span>;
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
export function Segments({ items, value, onChange }) {
  return (
    <div className="pw-segments" role="group" aria-label="View options">
      {items.map((item) => (
        <button
          key={item}
          className={value === item ? "active" : ""}
          onClick={() => onChange(item)}
          aria-pressed={value === item}
        >
          {item}
        </button>
      ))}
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
      <Search size={17} />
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
  title = "A little breathing room",
  text = "Nothing here just yet.",
  children,
}) {
  return (
    <div className="pw-empty">
      <Circle size={28} />
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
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
          <X size={20} />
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
export function Progress({ value, label }) {
  return (
    <div className="pw-progress-wrap">
      {label && (
        <div className="pw-row-between">
          <span>{label}</span>
          <span>{Math.round(value)}%</span>
        </div>
      )}
      <progress max="100" value={value} aria-label={label || "Progress"} />
    </div>
  );
}
export function Mascot({ path, alt, className = "", reducedPath }) {
  const [failed, setFailed] = useState(false);
  const urls = import.meta.glob("../assets/**/*.{png,webp,gif}", {
    eager: true,
    query: "?url",
    import: "default",
  });
  const src = urls[`../assets/${path}`];
  return reducedPath && src && !failed ? (
    <picture>
      <source
        media="(prefers-reduced-motion: reduce)"
        srcSet={urls[`../assets/${reducedPath}`]}
      />
      <img
        src={src}
        alt={alt}
        className={`pw-mascot ${className}`}
        onError={() => setFailed(true)}
      />
    </picture>
  ) : failed || !src ? (
    <span className="pw-missing">Missing original asset: {path}</span>
  ) : (
    <img
      src={src}
      alt={alt}
      className={`pw-mascot ${className}`}
      onError={() => setFailed(true)}
    />
  );
}
export function Disclosure({ title, children, open = false }) {
  return (
    <details className="pw-disclosure" open={open || undefined}>
      <summary>
        {title}
        <ChevronDown size={16} />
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
      <Plus size={18} />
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
        <ArrowRight size={18} />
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
