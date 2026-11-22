import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  Check,
  X,
  Search,
  ArrowRight,
  Download,
  RefreshCw,
  Link2,
  UserRound,
  Shield,
  Sun,
  Heart,
  HardDrive,
  MessageSquare,
  LockKeyhole,
  Copy,
  Eye,
  EyeOff,
  Plus,
} from "lucide-react";
import { useStore } from "./Store";
import { initialData, navigation, route, uid } from "../data/fixtures";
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
  Confirm,
  Toggle,
  Mascot,
  download,
} from "./ui";

export function CommandSearch({ onClose }) {
  const { data } = useStore();
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const items = [
    ...Object.entries(navigation).flatMap(([space, views]) =>
      views.map((view) => ({
        title: view,
        detail: space,
        path: route(space, view),
      })),
    ),
    ...data.tasks
      .filter((t) => !t.archived)
      .map((t) => ({ title: t.title, detail: "Task", path: "/plan/tasks" })),
    ...data.goals
      .filter((g) => !g.archived)
      .map((g) => ({
        title: g.title,
        detail: "Goal",
        path: "/goals/bucket-list",
      })),
    ...data.files
      .filter((f) => !f.deleted)
      .map((f) => ({
        title: f.name,
        detail: f.type.toUpperCase(),
        path: "/workspace/editor/" + f.id,
      })),
  ]
    .filter((i) =>
      (i.title + " " + i.detail).toLowerCase().includes(query.toLowerCase()),
    )
    .slice(0, 16);
  return (
    <Modal title="A little shortcut" onClose={onClose} wide>
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="Find a view, task, goal or document…"
      />
      <div className="pw-command-results">
        {items.length ? (
          items.map((item, i) => (
            <button
              key={i}
              onClick={() => {
                navigate(item.path);
                onClose();
              }}
            >
              <Search size={16} />
              <div>
                <strong>{item.title}</strong>
                <small>{item.detail}</small>
              </div>
              <ArrowRight size={16} />
            </button>
          ))
        ) : (
          <Empty title="Nothing found." text="Try a different word." />
        )}
      </div>
    </Modal>
  );
}
export function Notifications({ onClose }) {
  const { data, commit, setData } = useStore();
  const [filter, setFilter] = useState("All");
  const navigate = useNavigate();
  const ref = useRef(null);
  useEffect(() => {
    const handlePointer = (e) => {
      if (
        ref.current &&
        !ref.current.contains(e.target) &&
        !e.target.closest?.(".pw-notification-anchor")
      ) {
        onClose();
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", handlePointer);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      window.removeEventListener("keydown", handleKey);
    };
  }, [onClose]);
  const rows = data.activity.filter(
    (n) =>
      filter === "All" ||
      (filter === "Unread" && !n.read) ||
      n.category === filter,
  );
  return (
    <div
      ref={ref}
      className="pw-notification-dropdown"
      role="dialog"
      aria-label="Your activity"
    >
      <div className="pw-notification-head">
        <div>
          <h2>Your activity</h2>
          <small className="pw-muted">
            Recent workspace updates and reminders
          </small>
        </div>
        <div className="pw-row-wrap">
          <Button
            kind="text"
            onClick={() =>
              setData((d) => ({
                ...d,
                activity: d.activity.map((n) => ({ ...n, read: true })),
              }))
            }
          >
            Mark all read
          </Button>
          <IconButton label="Close notifications" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </div>
      </div>
      <div className="pw-notification-filters">
        <Segments
          items={["All", "Unread", "Reminders", "Activity", "System"]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      <div className="pw-notification-list">
        {rows.length ? (
          rows.map((n) => (
            <article className={n.read ? "read" : ""} key={n.id}>
              <span className="pw-notification-mark">
                <Bell size={16} />
              </span>
              <div>
                <strong>{n.title}</strong>
                <p>{n.detail}</p>
                <small>
                  {n.time} · {n.category}
                </small>
                {n.path && (
                  <Button
                    kind="text"
                    onClick={() => {
                      navigate(n.path);
                      onClose();
                    }}
                  >
                    Open item <ArrowRight size={13} />
                  </Button>
                )}
              </div>
              <IconButton
                label="Dismiss activity"
                onClick={() =>
                  commit(
                    "Activity dismissed",
                    (d) => ({
                      ...d,
                      activity: d.activity.filter((x) => x.id !== n.id),
                    }),
                    null,
                    { undo: false },
                  )
                }
              >
                <X size={15} />
              </IconButton>
            </article>
          ))
        ) : (
          <Empty
            title="You’re all caught up."
            text="Meaningful changes in your workspace will appear here."
          />
        )}
      </div>
    </div>
  );
}
const sections = [
  ["Profile", UserRound],
  ["Appearance & Accessibility", Sun],
  ["Notifications & Vibration", Bell],
  ["Offline & Sync", RefreshCw],
  ["Connected Apps", Link2],
  ["Companions & AI", MessageSquare],
  ["Lifestyle Preferences", Heart],
  ["Security", Shield],
  ["Data & Storage", HardDrive],
];
export function Settings({ onLock, onReplay }) {
  const { data, commit, notify, setData, setAssistant } = useStore();
  const navigate = useNavigate();
  const [section, setSection] = useState("Profile");
  const [reset, setReset] = useState(false);
  const [clear, setClear] = useState(false);
  const [sync, setSync] = useState(false);
  const [connect, setConnect] = useState(null);
  const [account, setAccount] = useState("");
  const settings = data.settings;
  const setting = (key, value) =>
    commit(
      "Preference saved on this device",
      (d) => ({ ...d, settings: { ...d.settings, [key]: value } }),
      null,
      { undo: false },
    );
  const profile = (key, value) =>
    commit(
      "Profile saved on this device",
      (d) => ({ ...d, profile: { ...d.profile, [key]: value } }),
      null,
      { undo: false },
    );
  const pending = data.activity.filter((a) => a.category === "Activity").length;
  function syncNow() {
    if (!settings.syncEnabled || settings.offline) return;
    setSync(true);
    setTimeout(() => {
      setSync(false);
      notify("Workspace sync complete.");
      commit(
        "Workspace sync finished",
        (d) => ({
          ...d,
          files: d.files.map((f) => ({ ...f, pending: false })),
        }),
        null,
        { undo: false },
      );
    }, 700);
  }
  return (
    <>
      <PageTitle
        title="Settings"
        description="Make a little space feel like yours."
      >
        <Button onClick={() => navigate("/plan/calendar")}>
          Back to workspace
        </Button>
      </PageTitle>
      <div className="pw-settings-layout">
        <nav aria-label="Settings sections">
          {sections.map(([s, I]) => (
            <button
              key={s}
              className={section === s ? "active" : ""}
              onClick={() => setSection(s)}
            >
              <I size={17} />
              {s}
            </button>
          ))}
        </nav>
        <select
          className="pw-settings-mobile"
          aria-label="Settings section"
          value={section}
          onChange={(e) => setSection(e.target.value)}
        >
          {sections.map(([s]) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <section className="pw-settings-content">
          <h2>{section}</h2>
          {section === "Profile" ? (
            <>
              <div className="pw-profile-heading">
                <div className="pw-avatar large">
                  {data.profile.name
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")}
                </div>
                <div>
                  <h3>{data.profile.name}</h3>
                  <p>Personal profile · Saved on this device</p>
                  {data.profile.badge && (
                    <Badge tone="teal">{data.profile.badge}</Badge>
                  )}
                </div>
              </div>
              <form
                className="pw-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.target);
                  commit("Profile saved on this device", (d) => ({
                    ...d,
                    profile: {
                      ...d.profile,
                      name: f.get("name").trim() || d.profile.name,
                      bio: f.get("bio"),
                      timezone: f.get("timezone"),
                      dateFormat: f.get("dateFormat"),
                      firstDay: f.get("firstDay"),
                    },
                  }));
                }}
              >
                <Field
                  label="Display name"
                  name="name"
                  defaultValue={data.profile.name}
                  maxLength={70}
                  required
                />
                <Field label="Bio">
                  <textarea
                    name="bio"
                    defaultValue={data.profile.bio}
                    rows="2"
                    maxLength={300}
                  />
                </Field>
                <Field label="Email" value="jon@example.com" readOnly />
                <Button
                  type="button"
                  onClick={() =>
                    notify(
                      "Email verification link sent to your address.",
                    )
                  }
                >
                  Change email
                </Button>
                <div className="pw-form-grid">
                  <Select
                    label="Timezone"
                    name="timezone"
                    defaultValue={data.profile.timezone}
                    options={[
                      "Asia/Manila",
                      "Asia/Singapore",
                      "UTC",
                      "Europe/London",
                    ]}
                  />
                  <Select
                    label="Date format"
                    name="dateFormat"
                    defaultValue={data.profile.dateFormat || "Month day, year"}
                    options={[
                      "Month day, year",
                      "Day month year",
                      "YYYY-MM-DD",
                    ]}
                  />
                  <Select
                    label="First day of week"
                    name="firstDay"
                    defaultValue={data.profile.firstDay || "Monday"}
                    options={["Monday", "Sunday"]}
                  />
                </div>
                <Button kind="primary" type="submit">
                  Save profile
                </Button>
              </form>
            </>
          ) : section === "Appearance & Accessibility" ? (
            <>
              <p>Choose a comfortable space for the way you work.</p>
              <div className="pw-theme-options">
                {["light", "dark", "system"].map((t) => (
                  <button
                    key={t}
                    className={data.profile.theme === t ? "active" : ""}
                    onClick={() => profile("theme", t)}
                  >
                    <div className={`pw-theme-preview ${t}`}>
                      <span />
                      <div>
                        <i />
                        <i />
                        <i />
                      </div>
                    </div>
                    <strong>{t[0].toUpperCase() + t.slice(1)}</strong>
                    {data.profile.theme === t && <Check size={16} />}
                  </button>
                ))}
              </div>
              <Toggle
                label="Quiet companion mode"
                description="Keep companion portraits still and minimize interruptions."
                checked={data.profile.quiet}
                onChange={(v) => profile("quiet", v)}
              />
              <p className="pw-muted">
                System reduced-motion preferences are respected automatically.
                Visible keyboard focus is always enabled.
              </p>
            </>
          ) : section === "Offline & Sync" ? (
            <>
              <div className="pw-notice">
                Your workspace saves automatically on this device and keeps
                offline changes ready to sync.
              </div>
              <Toggle
                label="Enable cloud synchronization"
                description="Manage background sync queue and schedule preferences."
                checked={settings.syncEnabled}
                onChange={(v) => setting("syncEnabled", v)}
              />
              <Select
                label="Sync mode"
                options={["Automatic", "Manual"]}
                value={settings.mode}
                disabled={!settings.syncEnabled}
                onChange={(e) => setting("mode", e.target.value)}
              />
              <Toggle
                label="Sync repeatedly on a schedule"
                checked={settings.scheduled}
                onChange={(v) => setting("scheduled", v)}
                disabled={!settings.syncEnabled || settings.mode === "Manual"}
              />
              <Field
                label="Scheduled interval (minutes)"
                hint="How often background sync checks for new workspace changes."
              >
                <select
                  disabled={
                    !settings.syncEnabled ||
                    settings.mode === "Manual" ||
                    !settings.scheduled
                  }
                  value={
                    [5, 10, 15, 30, 60].includes(settings.interval)
                      ? settings.interval
                      : "custom"
                  }
                  onChange={(e) =>
                    setting(
                      "interval",
                      e.target.value === "custom" ? 20 : Number(e.target.value),
                    )
                  }
                >
                  {[5, 10, 15, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      Every {n} minutes
                    </option>
                  ))}
                  <option value="custom">Custom interval</option>
                </select>
              </Field>
              {![5, 10, 15, 30, 60].includes(settings.interval) && (
                <Field
                  label="Custom minutes"
                  type="number"
                  min="1"
                  max="1440"
                  value={settings.interval}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    if (value >= 1 && value <= 1440) setting("interval", value);
                  }}
                />
              )}
              <Toggle
                label="Sync after each action"
                description="Saved changes only; navigation and typing are excluded."
                checked={settings.afterAction}
                onChange={(v) => setting("afterAction", v)}
                disabled={!settings.syncEnabled || settings.mode === "Manual"}
              />
              <Toggle
                label="Sync on reconnection"
                checked={settings.reconnect}
                onChange={(v) => setting("reconnect", v)}
                disabled={!settings.syncEnabled || settings.mode === "Manual"}
              />
              {!settings.syncEnabled ? (
                <p>Sync disabled. Device changes are retained.</p>
              ) : settings.mode === "Manual" ||
                (!settings.scheduled && !settings.afterAction) ? (
                <p>
                  Changes sync only when you select Sync now.
                </p>
              ) : (
                <p>
                  Automatic sync ·{" "}
                  {settings.scheduled
                    ? `Every ${settings.interval} minutes`
                    : ""}
                  {settings.afterAction ? " · After saved changes" : ""}
                </p>
              )}
              <Toggle
                label="Work offline"
                description="Keep local editing available; pause provider connections."
                checked={settings.offline}
                onChange={(v) => setting("offline", v)}
              />
              <div className="pw-setting-row">
                <div>
                  <strong>Device changes</strong>
                  <p>
                    {pending} local activity entries · Saved on this device
                  </p>
                </div>
                <Badge>
                  {settings.offline
                    ? "Offline"
                    : settings.mode === "Manual"
                      ? "Manual sync"
                      : "Synced"}
                </Badge>
              </div>
              <div className="pw-row-wrap">
                <Button
                  kind="primary"
                  disabled={!settings.syncEnabled || settings.offline || sync}
                  onClick={syncNow}
                >
                  {sync ? "Syncing…" : "Sync now"}
                </Button>
                <Button onClick={() => setReset(true)}>
                  Reset sync defaults
                </Button>
              </div>
            </>
          ) : section === "Connected Apps" ? (
            <>
              <p>
                Manage your connected workspace integrations and mailboxes.
              </p>
              {[
                ["drive", "Google Drive", "Selected-file access"],
                ["notion", "Notion", "Import selected pages as local copies"],
                ["gmail1", "Gmail Account 1", "Read-only inbox access"],
                ["gmail2", "Gmail Account 2", "Read-only inbox access"],
                ...(settings.extraGmail || []).map((name, i) => [
                  "gmail" + (i + 3),
                  name,
                  "Read-only inbox access",
                ]),
              ].map(([key, name, desc]) => (
                <div className="pw-connected-app" key={key}>
                  <div>
                    <h3>{name}</h3>
                    <p>{desc}</p>
                    <Badge>
                      {data.connections[key]
                        ? "Connected"
                        : "Not connected"}
                    </Badge>
                  </div>
                  <Button
                    disabled={settings.offline}
                    onClick={() => {
                      if (data.connections[key])
                        commit("Connection removed", (d) => ({
                          ...d,
                          connections: { ...d.connections, [key]: false },
                        }));
                      else setConnect(key);
                    }}
                  >
                    {data.connections[key] ? "Disconnect" : "Connect"}
                  </Button>
                  {key === "notion" && data.connections.notion && (
                    <Button
                      onClick={() => {
                        const f = {
                          id: uid(),
                          name: "Imported Notion page",
                          type: "note",
                          folder: "Personal",
                          source: "Notion import",
                          content:
                            "<h1>A little collection of ideas</h1><p>Imported from Notion into your personal workspace.</p>",
                          modified: "2026-11-19",
                        };
                        commit(
                          "Notion page imported",
                          (d) => ({ ...d, files: [...d.files, f] }),
                          "/workspace/editor/" + f.id,
                        );
                        navigate("/workspace/editor/" + f.id);
                      }}
                    >
                      Import page
                    </Button>
                  )}
                </div>
              ))}
              <form
                className="pw-inline-add"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!account.trim()) return;
                  const index = (settings.extraGmail || []).length + 3;
                  commit("Additional mailbox connected", (d) => ({
                    ...d,
                    settings: {
                      ...d.settings,
                      extraGmail: [
                        ...(d.settings.extraGmail || []),
                        account.trim(),
                      ],
                    },
                    connections: { ...d.connections, ["gmail" + index]: true },
                  }));
                  setAccount("");
                }}
              >
                <Plus size={17} />
                <input
                  aria-label="Additional account label"
                  placeholder="Add a mailbox label"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  required
                  maxLength={50}
                />
                <Button type="submit">Add account</Button>
              </form>
            </>
          ) : section === "Notifications & Vibration" ? (
            <>
              <p>
                Configure how reminders and gentle alerts appear while you work.
              </p>
              <Select
                label="Notification permission"
                options={[
                  "Not requested",
                  "Pre-permission explanation",
                  "Allowed",
                  "Denied",
                ]}
                value={settings.permission}
                onChange={(e) => setting("permission", e.target.value)}
              />
              {settings.permission.includes("Denied") && (
                <div className="pw-notice">
                  Browser notifications are disabled. In-app activity and
                  reminder views remain available.
                </div>
              )}
              <Select
                label="Important task threshold"
                options={["High and Urgent", "Urgent only", "All priorities"]}
                value={settings.threshold || "High and Urgent"}
                onChange={(e) => setting("threshold", e.target.value)}
              />
              <Toggle
                label="Gentle vibration"
                checked={settings.vibration}
                onChange={(v) => setting("vibration", v)}
              />
              <Field
                label="Quiet hours"
                value={settings.quietHours}
                onChange={(e) => setting("quietHours", e.target.value)}
              />
            </>
          ) : section === "Companions & AI" ? (
            <>
              <div className="pw-companion-settings">
                {["max", "badi"].map((dog) => (
                  <div key={dog}>
                    <Mascot
                      path={`${dog}/views/${dog}_view_front_01.png`}
                      alt={`Original ${dog}`}
                    />
                    <h3>{dog === "max" ? "Max" : "Badi"}</h3>
                    <p>
                      {dog === "max"
                        ? "Plans, goals, documents and ideas."
                        : "Movement and everyday wellbeing."}
                    </p>
                    <Button onClick={() => setAssistant(dog)}>
                      Ask {dog === "max" ? "Max" : "Badi"}
                    </Button>
                  </div>
                ))}
              </div>
              <Toggle
                label="Quiet mode"
                checked={data.profile.quiet}
                onChange={(v) => profile("quiet", v)}
              />
              <div className="pw-notice">
                On-device companions only. Every suggested change requires your
                confirmation.
              </div>
              <Field label="Companion display name">
                <input
                  defaultValue={data.profile.companionName || "Max & Badi"}
                  onBlur={(e) => profile("companionName", e.target.value)}
                  maxLength={40}
                />
              </Field>
            </>
          ) : section === "Lifestyle Preferences" ? (
            <>
              <p>Your personal rhythm, without pressure.</p>
              <Select
                label="Nutrition display units"
                options={["kcal", "kJ"]}
                value={settings.nutritionUnit || "kcal"}
                onChange={(e) => setting("nutritionUnit", e.target.value)}
              />
              <Select
                label="Measurement units"
                options={["Metric", "Imperial"]}
                value={settings.measurementUnits || "Metric"}
                onChange={(e) => setting("measurementUnits", e.target.value)}
              />
              <Field
                label="Monthly check-in day"
                type="number"
                min="1"
                max="28"
                value={settings.measurementDay}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (n >= 1 && n <= 28) setting("measurementDay", n);
                }}
              />
              <p>
                Streaks follow planned training dates. Rest days preserve the
                current streak.
              </p>
              <Button onClick={() => navigate("/lifestyle/streaks")}>
                Review training schedule
              </Button>
            </>
          ) : section === "Security" ? (
            <>
              <div className="pw-notice">
                Protect your active workspace session with a quick six-digit
                PIN and automatic lock timer.
              </div>
              <div className="pw-setting-row">
                <div>
                  <strong>App PIN</strong>
                  <p>Six-digit lock code for your active workspace.</p>
                </div>
                <Button onClick={() => onLock("pin-setup")}>
                  Set / change PIN
                </Button>
              </div>
              <Select
                label="Auto-lock timer"
                options={[
                  "Off",
                  "After 1 minute",
                  "After 5 minutes",
                  "After 15 minutes",
                ]}
                value={settings.autoLock || "Off"}
                onChange={(e) => setting("autoLock", e.target.value)}
              />
              <Button icon={LockKeyhole} onClick={() => onLock("pin-unlock")}>
                Lock session
              </Button>
              <Button onClick={onReplay}>Replay splash & welcome</Button>
              <p className="pw-muted">
                Refreshing resets the session PIN while keeping your saved
                workspace data on this device.
              </p>
            </>
          ) : (
            <>
              <p>
                Manage the workspace data stored in this browser.
              </p>
              <div className="pw-setting-row">
                <div>
                  <strong>Local records</strong>
                  <p>
                    {data.tasks.length} tasks · {data.goals.length} goals ·{" "}
                    {data.files.length} documents
                  </p>
                </div>
                <Button
                  icon={Download}
                  onClick={() =>
                    download(
                      "personal-workspace-local-data.json",
                      JSON.stringify(
                        {
                          ...data,
                          files: data.files
                            .filter((f) => !f.temporary)
                            .map((f) => ({ ...f, url: undefined })),
                          meals: data.meals.map((m) => ({
                            ...m,
                            photo: undefined,
                          })),
                        },
                        null,
                        2,
                      ),
                      "application/json",
                    )
                  }
                >
                  Export local data
                </Button>
              </div>
              <Button onClick={() => navigate("/workspace/trash")}>
                Manage document trash
              </Button>
              <Button kind="danger" onClick={() => setClear(true)}>
                Reset workspace data
              </Button>
              <div className="pw-notice">
                Imported files and meal photos are stored locally with your
                workspace.
              </div>
            </>
          )}
        </section>
      </div>
      {reset && (
        <Confirm
          title="Restore sync defaults?"
          text="Automatic mode · every 10 minutes · after saved actions · on reconnection. Device changes are retained."
          onClose={() => setReset(false)}
          onConfirm={() =>
            commit("Sync defaults restored", (d) => ({
              ...d,
              settings: {
                ...d.settings,
                syncEnabled: true,
                mode: "Automatic",
                scheduled: true,
                interval: 10,
                afterAction: true,
                reconnect: true,
              },
            }))
          }
        />
      )}
      {clear && (
        <Confirm
          title="Reset workspace data?"
          text="This restores the default tasks, files and preferences in this browser. No external account or device file is affected."
          danger
          onClose={() => setClear(false)}
          onConfirm={() => {
            setData(structuredClone(initialData));
            notify("Workspace data restored to defaults");
            navigate("/plan/calendar");
          }}
        />
      )}
      {connect && (
        <Modal title="Connect integration" onClose={() => setConnect(null)}>
          <div className="pw-notice">
            Grant access for selected files or read-only inbox messages.
          </div>
          <p>
            Scope: selected files for Drive and Notion; read-only messages for
            Gmail.
          </p>
          <div className="pw-form-actions">
            <Button
              onClick={() => {
                setConnect(null);
                notify("Connection canceled.");
              }}
            >
              Cancel
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                commit("Integration connected", (d) => ({
                  ...d,
                  connections: { ...d.connections, [connect]: true },
                }));
                setConnect(null);
              }}
            >
              Allow access
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function PrivateVault({ onClose }) {
  const { data } = useStore();
  const [step, setStep] = useState("pin");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [reveal, setReveal] = useState(null);
  const [items, setItems] = useState([
    {
      id: "v1",
      service: "Example Studio",
      username: "jon@example.com",
      password: "studio-vault-key-2026",
      url: "https://example.com",
    },
  ]);
  const [edit, setEdit] = useState(null);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState("");
  function copy(value) {
    navigator.clipboard
      ?.writeText(value)
      .then(() =>
        setCopied("Copied to clipboard."),
      )
      .catch(() =>
        setCopied(
          "Clipboard unavailable. Select the text to copy manually.",
        ),
      );
  }
  return (
    <Modal
      title="Private collection"
      onClose={onClose}
    >
      <div className="pw-notice">
        Protected workspace collection. Requires PIN and two-step verification
        to view.
      </div>
      {step === "pin" ? (
        <form
          className="pw-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (pin.length === 6) {
              setPin("");
              setStep("verify");
            } else setError("Enter your six-digit PIN.");
          }}
        >
          <Field
            label="Session PIN (six digits)"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            required
          />
          <p className="pw-error" role="alert">
            {error}
          </p>
          <Button kind="primary">Continue</Button>
        </form>
      ) : step === "verify" ? (
        <>
          <h3>Two-step verification</h3>
          <p>Confirm your identity to unlock your private collection.</p>
          {data.settings.offline ? (
            <p className="pw-error">
              Unavailable while offline. Verification requires an active
              connection.
            </p>
          ) : (
            <Button kind="primary" onClick={() => setStep("open")}>
              Verify & unlock
            </Button>
          )}
          <Button
            onClick={() => setError("Verification code resent.")}
          >
            Resend code
          </Button>
          <p role="status">{error}</p>
        </>
      ) : (
        <>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search private collection…"
          />
          {items
            .filter((i) =>
              i.service.toLowerCase().includes(query.toLowerCase()),
            )
            .map((i) => (
              <div className="pw-vault-item" key={i.id}>
                <h3>{i.service}</h3>
                <p>{i.url}</p>
                <div className="pw-row-between">
                  <span>{i.username}</span>
                  <IconButton
                    label="Copy username"
                    onClick={() => copy(i.username)}
                  >
                    <Copy size={16} />
                  </IconButton>
                </div>
                <div className="pw-row-between">
                  <code>{reveal === i.id ? i.password : "••••••••••••"}</code>
                  <IconButton
                    label="Reveal value"
                    onClick={() => {
                      setReveal(reveal === i.id ? null : i.id);
                      setTimeout(() => setReveal(null), 10000);
                    }}
                  >
                    {reveal === i.id ? <EyeOff size={16} /> : <Eye size={16} />}
                  </IconButton>
                  <IconButton
                    label="Copy value"
                    onClick={() => copy(i.password)}
                  >
                    <Copy size={16} />
                  </IconButton>
                </div>
                <div className="pw-row-wrap">
                  <Button onClick={() => setEdit({ ...i })}>Edit entry</Button>
                  <Button
                    onClick={() => setItems(items.filter((x) => x.id !== i.id))}
                  >
                    Remove entry
                  </Button>
                </div>
              </div>
            ))}
          {edit && (
            <form
              className="pw-form"
              onSubmit={(e) => {
                e.preventDefault();
                setItems(items.map((i) => (i.id === edit.id ? edit : i)));
                setEdit(null);
              }}
            >
              <Field
                label="Service"
                value={edit.service}
                onChange={(e) => setEdit({ ...edit, service: e.target.value })}
              />
              <Field
                label="Username"
                value={edit.username}
                onChange={(e) => setEdit({ ...edit, username: e.target.value })}
              />
              <Button kind="primary">Save entry</Button>
            </form>
          )}
          <p role="status">{copied}</p>
          <Button
            icon={LockKeyhole}
            onClick={() => {
              setStep("pin");
              setReveal(null);
            }}
          >
            Lock collection
          </Button>
        </>
      )}
    </Modal>
  );
}
