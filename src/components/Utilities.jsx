import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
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
  Sparkles,
  LockKeyhole,
  Copy,
  Eye,
  EyeOff,
  Plus,
  LogOut,
  CheckSquare,
  Target,
  FileText,
  Layers,
  CornerDownLeft,
  Settings as SettingsIcon,
} from "lucide-react";
import { useStore } from "./Store";
import { initialData, navigation, route, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";
import {
  listOpfsVideos,
  removeOpfsVideo,
  formatFileSize,
} from "../lib/localMediaStore";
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
  download,
} from "./ui";
import { SPRING_SHEET } from "../lib/motion";

export function CommandSearch({ onClose, onToggleAi }) {
  const { data } = useStore();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const navigate = useNavigate();
  const inputRef = useRef(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = [
      ...(onToggleAi
        ? [
            {
              id: "action-ai",
              title: "Toggle Folio AI",
              detail: "Action · ⌘J",
              kind: "ai",
              action: onToggleAi,
            },
          ]
        : []),
      {
        id: "action-settings",
        title: "Open Settings",
        detail: "Preferences",
        kind: "settings",
        path: "/settings",
      },
      ...Object.entries(navigation).flatMap(([space, views]) =>
        views.map((view) => ({
          id: `view-${space}-${view}`,
          title: view === "App Drive" ? "Library" : view,
          detail: space === "workspace" ? "Library" : space,
          kind: "view",
          path: route(space, view),
        })),
      ),
      ...(data.tasks || [])
        .filter((t) => !t.archived)
        .map((t) => ({
          id: `task-${t.id}`,
          title: t.title,
          detail: "Task",
          kind: "task",
          path: "/plan/tasks",
        })),
      ...(data.goals || [])
        .filter((g) => !g.archived)
        .map((g) => ({
          id: `goal-${g.id}`,
          title: g.title,
          detail: "Goal",
          kind: "goal",
          path: `/goals/all-goals?goal=${g.id}`,
        })),
      ...(data.files || [])
        .filter((f) => !f.deleted)
        .map((f) => ({
          id: `file-${f.id}`,
          title: f.name,
          detail: (f.type || "file").toUpperCase(),
          kind: "file",
          path: "/workspace/editor/" + f.id,
        })),
    ];
    return all
      .filter((i) => !q || `${i.title} ${i.detail}`.toLowerCase().includes(q))
      .slice(0, 14);
  }, [data.tasks, data.goals, data.files, query, onToggleAi]);

  const activeIdx = Math.min(selectedIndex, Math.max(0, items.length - 1));

  function selectItem(item) {
    if (!item) return;
    onClose();
    if (item.action) item.action();
    else if (item.path) navigate(item.path);
  }

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) =>
          items.length ? (i - 1 + items.length) % items.length : 0,
        );
      } else if (e.key === "Enter" && items[activeIdx]) {
        e.preventDefault();
        selectItem(items[activeIdx]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function renderGlyph(kind) {
    if (kind === "task") return <CheckSquare size={14} />;
    if (kind === "goal") return <Target size={14} />;
    if (kind === "file") return <FileText size={14} />;
    if (kind === "ai") return <Sparkles size={14} />;
    if (kind === "settings") return <SettingsIcon size={14} />;
    return <Layers size={14} />;
  }

  return (
    <div
      className="pw-spotlight-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Spotlight search"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="pw-spotlight-dialog"
        initial={{ opacity: 0, y: -10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={SPRING_SHEET}
      >
        <div className="pw-spotlight-input-row">
          <Search size={17} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search views, tasks, goals, documents, or actions…"
            aria-label="Search workspace"
          />
          {query && (
            <IconButton label="Clear search" onClick={() => setQuery("")}>
              <X size={14} />
            </IconButton>
          )}
          <kbd className="pw-kbd">Esc</kbd>
        </div>

        <div className="pw-command-results" role="listbox">
          {items.length ? (
            items.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={i === activeIdx}
                className={`pw-spotlight-item ${i === activeIdx ? "active" : ""}`}
                onMouseEnter={() => setSelectedIndex(i)}
                onClick={() => selectItem(item)}
              >
                <span className="pw-spotlight-icon" aria-hidden="true">
                  {renderGlyph(item.kind)}
                </span>
                <span className="pw-spotlight-copy">
                  <strong>{item.title}</strong>
                  <small>{item.detail}</small>
                </span>
                {i === activeIdx && (
                  <CornerDownLeft size={13} className="pw-muted" />
                )}
              </button>
            ))
          ) : (
            <Empty title="No matches" text="Try a different keyword." />
          )}
        </div>

        <div className="pw-spotlight-footer">
          <span className="pw-spotlight-hints">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
          </span>
          <span>{items.length} results</span>
        </div>
      </motion.div>
    </div>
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
  const muted = data.settings?.mutedNotifications || {};
  const visibleActivity = (data.activity || []).filter((n) => {
    if (
      muted.neonSync &&
      (n.category === "Activity" ||
        /neon|saved on this device/i.test(n.detail || ""))
    )
      return false;
    if (muted.systemAlerts && n.category === "System") return false;
    if (muted.urgentReminders && n.category === "Reminders") return false;
    return true;
  });
  const rows = visibleActivity.filter(
    (n) =>
      filter === "All" ||
      (filter === "Unread" && !n.read) ||
      n.category === filter,
  );
  return (
    <motion.div
      ref={ref}
      className="pw-notification-dropdown"
      role="dialog"
      aria-label="Notifications"
      initial={{ opacity: 0, y: -6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING_SHEET}
    >
      <div className="pw-notification-head">
        <div>
          <h2>Notifications</h2>
          <small className="pw-muted">
            {muted.neonSync
              ? "Neon sync notices muted"
              : "Recent activity and reminders"}
          </small>
        </div>
        <div className="pw-row-wrap">
          <Button
            kind="text"
            size="sm"
            onClick={() => {
              onClose();
              navigate("/settings?section=notifications");
            }}
          >
            Mute
          </Button>
          {visibleActivity.length > 0 && (
            <Button
              kind="text"
              size="sm"
              onClick={() =>
                setData((d) => ({
                  ...d,
                  activity: (d.activity || []).map((n) => ({
                    ...n,
                    read: true,
                  })),
                }))
              }
            >
              Mark read
            </Button>
          )}
          <IconButton label="Close notifications" onClick={onClose}>
            <X size={15} />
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
                <Bell size={14} />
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
                    size="sm"
                    onClick={() => {
                      navigate(n.path);
                      onClose();
                    }}
                  >
                    Open item <ArrowRight size={12} />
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
                      activity: (d.activity || []).filter((x) => x.id !== n.id),
                    }),
                    null,
                    { undo: false },
                  )
                }
              >
                <X size={14} />
              </IconButton>
            </article>
          ))
        ) : (
          <Empty
            title="All caught up"
            text="Meaningful updates across your workspace will appear here."
          />
        )}
      </div>
    </motion.div>
  );
}

const sections = [
  ["Profile", UserRound],
  ["Appearance & Accessibility", Sun],
  ["Notifications", Bell],
  ["Offline & Sync", RefreshCw],
  ["Connected Apps", Link2],
  ["AI Assistant", Sparkles],
  ["Lifestyle Preferences", Heart],
  ["Security", Shield],
  ["Data & Storage", HardDrive],
];

export function Settings({ onLock }) {
  const {
    data,
    commit,
    notify,
    setData,
    setAssistant,
    serverConnected,
    networkOnline,
    syncState,
    lastSyncedAt,
    pendingSyncCount,
    pushToServer,
    providers,
    setProviders,
    fetchServerWorkspace,
    setAuthUser,
    setServerConnected,
    followCompanion,
    setFollowCompanion,
  } = useStore();
  const [opfsVideos, setOpfsVideos] = useState(() =>
    Object.values(listOpfsVideos()),
  );
  const navigate = useNavigate();
  const location = useLocation();
  const requestedSection = new URLSearchParams(location.search).get("section");
  const [section, setSection] = useState(() => {
    if (requestedSection === "notifications") return "Notifications";
    if (requestedSection === "connected-apps") return "Connected Apps";
    if (requestedSection === "ai") return "AI Assistant";
    return "Profile";
  });
  useEffect(() => {
    const target =
      requestedSection === "notifications"
        ? "Notifications"
        : requestedSection === "connected-apps"
          ? "Connected Apps"
          : requestedSection === "ai"
            ? "AI Assistant"
            : null;
    if (!target) return;
    const timer = setTimeout(() => setSection(target), 0);
    return () => clearTimeout(timer);
  }, [requestedSection]);

  const [reset, setReset] = useState(false);
  const [clear, setClear] = useState(false);
  const [sync, setSync] = useState(false);
  const [connect, setConnect] = useState(null);
  const [aiModal, setAiModal] = useState(false);
  const [aiConnectors, setAiConnectors] = useState([]);
  const [aiConnectorsLoading, setAiConnectorsLoading] = useState(false);
  const [aiConnectorsSaving, setAiConnectorsSaving] = useState(false);
  const [newConnector, setNewConnector] = useState({
    label: "",
    provider: "gemini",
    apiKey: "",
    model: "gemini-2.5-flash",
    baseUrl: "",
  });
  const [mcpModal, setMcpModal] = useState(false);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpSaving, setMcpSaving] = useState(false);
  const [mcpTokens, setMcpTokens] = useState([]);
  const [mcpActivity, setMcpActivity] = useState([]);
  const [mcpEndpointUrl, setMcpEndpointUrl] = useState("");
  const [mcpConfigTab, setMcpConfigTab] = useState("Remote HTTP");
  const [newMcpTokenName, setNewMcpTokenName] = useState("");
  const [newMcpScope, setNewMcpScope] = useState("read_write");
  const [createdMcpSecret, setCreatedMcpSecret] = useState("");

  const settings = data.settings || {};
  const userProfile = data.profile || {};
  const connections = data.connections || {};
  const profileName = userProfile.name || "Personal User";
  const profileInitials = profileName
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const setting = (key, value) =>
    commit(
      "Preference saved",
      (d) => ({ ...d, settings: { ...d.settings, [key]: value } }),
      null,
      { undo: false },
    );

  const profile = (key, value) =>
    commit(
      "Profile saved",
      (d) => ({ ...d, profile: { ...d.profile, [key]: value } }),
      null,
      { undo: false },
    );

  async function syncNow() {
    if (!settings.syncEnabled || settings.offline) return;
    if (!networkOnline) {
      notify(
        "You are currently offline. Changes will sync automatically once internet returns.",
      );
      return;
    }
    setSync(true);
    let ok;
    if (pendingSyncCount > 0) {
      ok = await pushToServer(data, true);
    } else {
      const session = await fetchServerWorkspace();
      ok = Boolean(session?.authenticated);
      if (ok && (data.files || []).some((f) => f.pending)) {
        ok = await pushToServer(data, true);
      }
    }
    setSync(false);
    if (ok) {
      notify("Workspace synced with Neon Postgres.");
    } else {
      notify(
        "Server sync unavailable right now. Local changes remain safely queued on this device.",
      );
    }
  }

  async function pullFromNeon() {
    if (settings.offline || !networkOnline) {
      notify("Turn off Offline mode and connect to internet to pull from Neon.");
      return;
    }
    setSync(true);
    const session = await fetchServerWorkspace();
    setSync(false);
    if (session?.authenticated) {
      notify("Pulled latest workspace data from Neon Postgres.");
    } else {
      notify("Could not reach Neon server right now.");
    }
  }

  function handleToggleOffline(nextOffline) {
    const updated = {
      ...data,
      settings: { ...settings, offline: nextOffline },
    };
    commit(
      nextOffline ? "Offline mode enabled" : "Offline mode turned off",
      (d) => ({
        ...d,
        settings: { ...d.settings, offline: nextOffline },
      }),
      null,
      { undo: false },
    );
    if (!nextOffline && settings.syncEnabled && settings.reconnect !== false) {
      setTimeout(async () => {
        if (pendingSyncCount > 0) {
          const ok = await pushToServer(updated, true);
          if (ok) notify("Reconnected and synced offline changes to Neon.");
        } else {
          await fetchServerWorkspace();
        }
      }, 50);
    }
  }

  async function changeAiMode(mode) {
    try {
      const { data: result } = await api.saveAiConfig({ mode });
      setProviders(result.providers);
      notify(mode === "cloud" ? "Cloud AI selected." : "Kosmos selected.");
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <>
      <PageTitle
        title="Settings"
        description="Preferences, sync, integrations, and security."
      >
        <Button onClick={() => navigate("/plan/today")}>
          Back to workspace
        </Button>
      </PageTitle>
      <div className="pw-settings-layout">
        <nav aria-label="Settings sections">
          {sections.map(([s, Glyph]) => (
            <button
              key={s}
              type="button"
              className={section === s ? "active" : ""}
              onClick={() => setSection(s)}
            >
              <Glyph size={15} />
              {s}
            </button>
          ))}
        </nav>
        <div
          className="pw-settings-pills"
          role="tablist"
          aria-label="Settings sections"
        >
          {sections.map(([s, Glyph]) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={section === s}
              className={section === s ? "active" : ""}
              onClick={() => setSection(s)}
            >
              <Glyph size={14} />
              <span>{s}</span>
            </button>
          ))}
        </div>
        <section className="pw-settings-content">
          <h2>{section}</h2>
          {section === "Profile" ? (
            <div className="pw-settings-group">
              <div className="pw-profile-heading">
                <div className="pw-avatar large">{profileInitials}</div>
                <div>
                  <h3>{profileName}</h3>
                  <p>
                    {serverConnected
                      ? "Signed in · Synced with Neon Postgres"
                      : "Personal profile · Local device session"}
                  </p>
                  {userProfile.badge && (
                    <Badge tone="teal">{userProfile.badge}</Badge>
                  )}
                </div>
              </div>
              <form
                className="pw-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.target);
                  commit("Profile saved", (d) => ({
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
                  defaultValue={profileName}
                  maxLength={70}
                  required
                />
                <Field label="Bio">
                  <textarea
                    name="bio"
                    defaultValue={userProfile.bio || ""}
                    rows="2"
                    maxLength={300}
                  />
                </Field>
                <Field
                  label="Email"
                  value={userProfile.email || "jonvincent.din@gmail.com"}
                  readOnly
                />
                <div>
                  <Button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.verifyEmail({
                          email:
                            userProfile.email || "jonvincent.din@gmail.com",
                        });
                        notify("Verification email sent.");
                      } catch (err) {
                        notify(err.message);
                      }
                    }}
                  >
                    Change email
                  </Button>
                </div>
                <div className="pw-form-grid">
                  <Select
                    label="Timezone"
                    name="timezone"
                    defaultValue={userProfile.timezone || "Asia/Manila"}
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
                    defaultValue={userProfile.dateFormat || "Month day, year"}
                    options={[
                      "Month day, year",
                      "Day month year",
                      "YYYY-MM-DD",
                    ]}
                  />
                  <Select
                    label="First day of week"
                    name="firstDay"
                    defaultValue={userProfile.firstDay || "Monday"}
                    options={["Monday", "Sunday"]}
                  />
                </div>
                <div className="pw-row-wrap">
                  <Button kind="primary" type="submit">
                    Save profile
                  </Button>
                  <Button
                    type="button"
                    icon={LogOut}
                    onClick={async () => {
                      await api.logout().catch(() => {});
                      setAuthUser(null);
                      setServerConnected(false);
                      onLock?.("pin-unlock");
                    }}
                  >
                    Sign out
                  </Button>
                </div>
              </form>
            </div>
          ) : section === "Appearance & Accessibility" ? (
            <>
              <div className="pw-settings-group">
                <p className="pw-muted" style={{ margin: 0 }}>
                  Choose an appearance that feels comfortable for the way you
                  work.
                </p>
                <div className="pw-theme-options">
                  {["light", "dark", "system"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={userProfile.theme === t ? "active" : ""}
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
                      <div className="pw-row-between" style={{ width: "100%" }}>
                        <strong>{t[0].toUpperCase() + t.slice(1)}</strong>
                        {userProfile.theme === t && <Check size={15} />}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pw-settings-group">
                <Toggle
                  label="Collapse sidebar on startup"
                  description="Start with the unified sidebar hidden for maximum canvas space."
                  checked={settings.collapseSidebarOnStart === true}
                  onChange={(v) => setting("collapseSidebarOnStart", v)}
                />
                <Toggle
                  label="Interaction sound effects"
                  description="Play subtle tactile chimes for clicks, PIN keys, and confirmations (off by default)."
                  checked={settings.soundEffects === true}
                  onChange={(v) => setting("soundEffects", v)}
                />
                <Toggle
                  label="Quiet mode"
                  description="Minimize proactive check-in banners and reminders."
                  checked={Boolean(userProfile.quiet)}
                  onChange={(v) => profile("quiet", v)}
                />
              </div>

              <p className="pw-muted" style={{ margin: 0, fontSize: 12.5 }}>
                System reduced-motion preferences are respected automatically.
                Visible keyboard focus rings are always enabled.
              </p>
            </>
          ) : section === "Offline & Sync" ? (
            <>
              <div className="pw-notice">
                {serverConnected
                  ? "Connected to Neon Postgres. Changes sync according to your preferences below."
                  : "Working locally on this device. Connect to enable Neon cloud synchronization."}
              </div>
              <div className="pw-settings-group">
                <Toggle
                  label="Enable cloud synchronization"
                  description="Manage background sync queue and schedule preferences."
                  checked={Boolean(settings.syncEnabled)}
                  onChange={(v) => setting("syncEnabled", v)}
                />
                <Select
                  label="Sync mode"
                  options={["Automatic", "Manual"]}
                  value={settings.mode || "Automatic"}
                  disabled={!settings.syncEnabled}
                  onChange={(e) => setting("mode", e.target.value)}
                />
                <Toggle
                  label="Sync repeatedly on a schedule"
                  checked={Boolean(settings.scheduled)}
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
                        e.target.value === "custom"
                          ? 20
                          : Number(e.target.value),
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
                    value={settings.interval || 10}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      if (value >= 1 && value <= 1440) setting("interval", value);
                    }}
                  />
                )}
                <Toggle
                  label="Sync after each action"
                  description="Saved changes only; navigation and typing are excluded."
                  checked={Boolean(settings.afterAction)}
                  onChange={(v) => setting("afterAction", v)}
                  disabled={!settings.syncEnabled || settings.mode === "Manual"}
                />
                <Toggle
                  label="Sync on reconnection"
                  checked={Boolean(settings.reconnect)}
                  onChange={(v) => setting("reconnect", v)}
                  disabled={!settings.syncEnabled || settings.mode === "Manual"}
                />
                <Toggle
                  label="Work offline"
                  description="Keep local editing and offline videos available; queue Neon changes until you reconnect."
                  checked={Boolean(settings.offline)}
                  onChange={handleToggleOffline}
                />
              </div>

              <div className="pw-settings-group">
                <div className="pw-setting-row">
                  <div>
                    <strong>Sync status</strong>
                    <p className="pw-tabular">
                      {!networkOnline ? "No internet detected · " : ""}
                      {pendingSyncCount || 0} pending local{" "}
                      {pendingSyncCount === 1 ? "change" : "changes"}
                      {lastSyncedAt
                        ? ` · Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
                        : ""}
                    </p>
                  </div>
                  <Badge
                    tone={
                      syncState === "synced" &&
                      networkOnline &&
                      !settings.offline
                        ? "teal"
                        : ""
                    }
                  >
                    {settings.offline || !networkOnline
                      ? "Offline"
                      : syncState === "syncing"
                        ? "Syncing…"
                        : !serverConnected
                          ? "Saved on device"
                          : pendingSyncCount > 0
                            ? "Sync pending"
                            : settings.mode === "Manual"
                              ? "Manual sync"
                              : "Saved to Neon"}
                  </Badge>
                </div>
                <div className="pw-row-wrap">
                  <Button
                    kind="primary"
                    disabled={
                      !settings.syncEnabled ||
                      settings.offline ||
                      !networkOnline ||
                      sync
                    }
                    onClick={syncNow}
                  >
                    {sync ? "Syncing…" : "Sync now"}
                  </Button>
                  <Button
                    disabled={settings.offline || !networkOnline || sync}
                    onClick={pullFromNeon}
                  >
                    Pull latest from Neon
                  </Button>
                  <Button onClick={() => setReset(true)}>
                    Reset sync defaults
                  </Button>
                </div>
              </div>
            </>
          ) : section === "Connected Apps" ? (
            <>
              <p className="pw-muted" style={{ margin: 0 }}>
                Manage your connected workspace integrations and mailboxes.
              </p>
              {new URLSearchParams(location.search).has("oauth_error") && (
                <div className="pw-error-banner" role="alert">
                  Google sign-in failed. Try connecting again.
                </div>
              )}
              {!data.driveAccounts?.length && (
                <div className="pw-error-banner" role="alert">
                  You are not connected to Google Drive.
                </div>
              )}
              <div className="pw-connected-app">
                <div>
                  <h3>Google Accounts (Drive &amp; Gmail)</h3>
                  <p>
                    {data.driveAccounts?.length > 0
                      ? `${data.driveAccounts.length} connected ${data.driveAccounts.length === 1 ? "account" : "accounts"} · Automatically synced across Google Drive and Inbox`
                      : "Connect one or more Google accounts here to access both Google Drive and Gmail Inbox."}
                  </p>
                </div>
                <div className="pw-row-wrap">
                  {providers?.googleOAuthConfigured && (
                    <Button
                      kind="primary"
                      icon={Plus}
                      disabled={!serverConnected || settings.offline}
                      onClick={async () => {
                        try {
                          const res = await api.connectIntegration("drive");
                          if (!res?.data?.authUrl) {
                            throw new Error(
                              "Google sign-in could not start. Try again.",
                            );
                          }
                          window.location.href = res.data.authUrl;
                        } catch (err) {
                          notify(err.message);
                        }
                      }}
                    >
                      {data.driveAccounts?.length
                        ? "Add Google account"
                        : "Connect Google account"}
                    </Button>
                  )}
                  {(data.driveAccounts?.length > 0 ||
                    providers?.googleOAuthConfigured) && (
                    <Button onClick={() => navigate("/workspace/google-drive")}>
                      Open Drive
                    </Button>
                  )}
                </div>
              </div>
              {(data.driveAccounts || []).map((acc, idx) => {
                const displayName =
                  acc.label && !acc.label.includes("@")
                    ? acc.label
                    : acc.email
                      ? acc.email.split("@")[0]
                      : `Google Account ${idx + 1}`;
                return (
                  <div
                    className="pw-connected-app"
                    key={acc.key || acc.email || idx}
                  >
                    <div>
                      <h3>{displayName}</h3>
                      <p>{acc.email || "Connected Google account"}</p>
                      <Badge tone="teal">Drive &amp; Gmail connected</Badge>
                    </div>
                    <Button
                      disabled={!serverConnected || settings.offline}
                      onClick={async () => {
                        try {
                          await api.disconnectIntegration(acc.key);
                          setData((current) => {
                            const driveAccounts = (
                              current.driveAccounts || []
                            ).filter((a) => a.key !== acc.key);
                            return {
                              ...current,
                              driveAccounts,
                              connections: {
                                ...current.connections,
                                [acc.key]: false,
                                drive: driveAccounts.length > 0,
                              },
                            };
                          });
                          notify(`Disconnected ${displayName}`);
                        } catch (err) {
                          notify(err.message);
                        }
                      }}
                    >
                      Disconnect
                    </Button>
                  </div>
                );
              })}
              <div className="pw-connected-app">
                <div>
                  <h3>Notion</h3>
                  <p>Import selected pages as local copies</p>
                  <Badge tone={connections.notion ? "teal" : ""}>
                    {connections.notion
                      ? "Connected"
                      : providers?.notionOAuthConfigured
                        ? "Not connected"
                        : "Unavailable"}
                  </Badge>
                </div>
                {(connections.notion || providers?.notionOAuthConfigured) && (
                  <Button
                    disabled={!serverConnected || settings.offline}
                    onClick={async () => {
                      try {
                        if (connections.notion) {
                          await api.disconnectIntegration("notion");
                          commit("Connection removed", (d) => ({
                            ...d,
                            connections: { ...d.connections, notion: false },
                          }));
                        } else {
                          setConnect("notion");
                        }
                      } catch (err) {
                        notify(err.message);
                      }
                    }}
                  >
                    {connections.notion ? "Disconnect" : "Connect"}
                  </Button>
                )}
                {connections.notion && (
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
            </>
          ) : section === "Notifications" ? (
            <>
              <div className="pw-settings-group">
                {[
                  {
                    key: "neonSync",
                    label: "Mute Neon database & save updates",
                    description:
                      "Hides routine save and sync entries from the notifications popover.",
                  },
                  {
                    key: "toasts",
                    label: "Mute bottom toast pop-ups",
                    description:
                      "Stops floating confirmation banners at the bottom of the screen after edits.",
                  },
                  {
                    key: "celebrations",
                    label: "Mute completion banners",
                    description:
                      "Stops top-right summary banners when you finish tasks, meals, or workouts.",
                  },
                  {
                    key: "urgentReminders",
                    label: "Mute urgent & overdue task reminders",
                    description:
                      "Mutes overdue and high-priority task reminder banners.",
                  },
                  {
                    key: "bmiReminders",
                    label: "Mute monthly BMI check-in reminders",
                    description:
                      "Mutes monthly height & weight measurement reminders.",
                  },
                  {
                    key: "trainingReminders",
                    label: "Mute training day workout nudges",
                    description:
                      "Mutes workout reminders on scheduled training days.",
                  },
                  {
                    key: "systemAlerts",
                    label: "Mute system & unread digest alerts",
                    description:
                      "Hides system notifications and unread digest banners.",
                  },
                ].map((item) => (
                  <Toggle
                    key={item.key}
                    label={item.label}
                    description={item.description}
                    checked={Boolean(settings.mutedNotifications?.[item.key])}
                    onChange={(v) =>
                      setting("mutedNotifications", {
                        ...(settings.mutedNotifications || {}),
                        [item.key]: v,
                      })
                    }
                  />
                ))}
              </div>

              <div className="pw-settings-group">
                <div className="pw-setting-row">
                  <div>
                    <strong>Clear notification history</strong>
                    <p>
                      Remove all existing activity and sync notices from your
                      notifications list.
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => {
                      setData((d) => ({ ...d, activity: [] }));
                      notify("Notification history cleared");
                    }}
                  >
                    Clear all ({(data.activity || []).length})
                  </Button>
                </div>
                <Select
                  label="Notification permission"
                  options={[
                    "Not requested",
                    "Pre-permission explanation",
                    "Allowed",
                    "Denied",
                  ]}
                  value={settings.permission || "Not requested"}
                  onChange={(e) => setting("permission", e.target.value)}
                />
                {String(settings.permission || "").includes("Denied") && (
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
                  checked={Boolean(settings.vibration)}
                  onChange={(v) => setting("vibration", v)}
                />
                <Field
                  label="Quiet hours"
                  value={settings.quietHours || ""}
                  onChange={(e) => setting("quietHours", e.target.value)}
                />
              </div>
            </>
          ) : section === "AI Assistant" ? (
            <>
              <div className="pw-ai-summary-card">
                <div className="pw-ai-summary-left">
                  <span className="pw-ai-summary-icon" aria-hidden="true">
                    <Sparkles size={18} />
                  </span>
                  <div>
                    <h3>Folio AI</h3>
                    <p>
                      Assists across Plan, Goals, Library, Lifestyle, Inbox,
                      and active documents.
                    </p>
                  </div>
                </div>
                <Button kind="primary" onClick={() => setAssistant("max")}>
                  Open Folio AI (⌘J)
                </Button>
              </div>

              <div className="pw-settings-group">
                <div className="pw-setting-row">
                  <div>
                    <strong>Active AI Engine</strong>
                    <p>
                      {providers?.aiManagedByHost
                        ? "Default engine managed by host. Switch between configured connectors in the AI Inspector."
                        : providers?.aiMode === "kosmos" &&
                            providers?.kosmosConfigured
                          ? `Kosmos (Local AI) active · ${providers.kosmosModel || "kosmos"} at ${providers.kosmosBaseUrl || "http://localhost:11434"}`
                          : providers?.cloudAiConfigured
                            ? `Cloud AI active · ${(providers.aiCloudProvider || providers.aiProvider || "gemini").toUpperCase()} (${providers.aiCloudModel || providers.aiModel || "gemini-2.5-flash"})`
                            : "Select Cloud AI or local Kosmos AI to power Folio AI"}
                    </p>
                  </div>
                  {!providers?.aiManagedByHost && (
                    <div className="pw-row-wrap">
                      <Button
                        kind={providers?.aiMode !== "kosmos" ? "primary" : ""}
                        disabled={!providers?.cloudAiConfigured}
                        onClick={() => changeAiMode("cloud")}
                      >
                        Cloud AI
                      </Button>
                      <Button
                        kind={providers?.aiMode === "kosmos" ? "primary" : ""}
                        disabled={!providers?.kosmosConfigured}
                        onClick={() => changeAiMode("kosmos")}
                      >
                        Kosmos (Local)
                      </Button>
                    </div>
                  )}
                </div>

                <div className="pw-setting-row">
                  <div>
                    <strong>AI API Connectors (Automatic Failover)</strong>
                    <p>
                      {providers?.aiConnectorsCount > 0
                        ? `${providers.aiConnectorsCount} active ${providers.aiConnectorsCount === 1 ? "connector" : "connectors"} · Calls #1 first and fails over automatically`
                        : "No AI connectors added yet. Add Gemini, Kosmos, or any compatible API."}
                    </p>
                  </div>
                  <Button
                    onClick={async () => {
                      setAiModal(true);
                      setAiConnectorsLoading(true);
                      try {
                        const res = await api.getAiConnectors();
                        setAiConnectors(res?.data?.connectors || []);
                        if (res?.data?.providers)
                          setProviders(res.data.providers);
                      } catch (err) {
                        notify(err.message);
                      } finally {
                        setAiConnectorsLoading(false);
                      }
                    }}
                  >
                    Manage Connectors
                  </Button>
                </div>

                <div className="pw-setting-row">
                  <div>
                    <strong>Folio MCP Server (External AI Clients)</strong>
                    <p>
                      Connect Antigravity, Claude Desktop, Cursor, or Make.com
                      directly to Folio (Plan, Goals, Library documents &amp;
                      Lifestyle — Private Vault excluded).
                    </p>
                  </div>
                  <Button
                    onClick={async () => {
                      setMcpModal(true);
                      setCreatedMcpSecret("");
                      setMcpLoading(true);
                      try {
                        const res = await api.getMcpTokens();
                        setMcpTokens(res?.data?.tokens || []);
                        setMcpActivity(res?.data?.recentActivity || []);
                        setMcpEndpointUrl(
                          res?.data?.endpointUrl ||
                            `${window.location.origin}/api/v1/mcp`,
                        );
                      } catch (err) {
                        notify(err.message);
                      } finally {
                        setMcpLoading(false);
                      }
                    }}
                  >
                    Manage MCP
                  </Button>
                </div>

                <Toggle
                  label="Auto-follow AI actions"
                  description="Automatically navigate to the page Folio AI is updating."
                  checked={Boolean(followCompanion)}
                  onChange={(v) => {
                    setFollowCompanion(v);
                    notify(
                      v ? "Auto-follow enabled" : "Auto-follow paused",
                    );
                  }}
                />
                <Toggle
                  label="Quiet mode"
                  description="Suppress proactive reminder banners."
                  checked={Boolean(userProfile.quiet)}
                  onChange={(v) => profile("quiet", v)}
                />
              </div>

              <div className="pw-notice">
                {providers?.cloudAiConfigured || providers?.kosmosConfigured
                  ? "AI is configured. Every proposed workspace change requires your confirmation before saving."
                  : "Built-in local helper mode is active until an AI connector or provider is configured."}
              </div>
            </>
          ) : section === "Lifestyle Preferences" ? (
            <div className="pw-settings-group">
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
                value={settings.measurementDay || 19}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (n >= 1 && n <= 28) setting("measurementDay", n);
                }}
              />
              <p className="pw-muted" style={{ margin: 0, fontSize: 12.5 }}>
                Streaks follow planned training dates. Rest days preserve the
                current streak.
              </p>
              <div>
                <Button onClick={() => navigate("/lifestyle/streaks")}>
                  Review training schedule
                </Button>
              </div>
            </div>
          ) : section === "Security" ? (
            <>
              <div className="pw-notice">
                Protect your active workspace session with a server-verified
                six-digit PIN and automatic lock timer.
              </div>
              <div className="pw-settings-group">
                <div className="pw-setting-row">
                  <div>
                    <strong>App PIN</strong>
                    <p>
                      Six-digit lock code stored in Neon Postgres. Verify your
                      registered Gmail to receive a PIN reset link.
                    </p>
                  </div>
                  <Button onClick={() => onLock?.("recovery")}>
                    Reset PIN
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
                <div className="pw-row-wrap">
                  <Button
                    icon={LockKeyhole}
                    onClick={async () => {
                      await api.lockPin().catch(() => {});
                      onLock?.("pin-unlock");
                    }}
                  >
                    Lock session
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="pw-settings-group">
                <div className="pw-setting-row">
                  <div>
                    <strong>Workspace records</strong>
                    <p className="pw-tabular">
                      {(data.tasks || []).length} tasks ·{" "}
                      {(data.goals || []).length} goals ·{" "}
                      {(data.files || []).length} documents
                    </p>
                  </div>
                  <Button
                    icon={Download}
                    onClick={() =>
                      download(
                        "personal-workspace-data.json",
                        JSON.stringify(
                          {
                            ...data,
                            files: (data.files || [])
                              .filter((f) => !f.temporary)
                              .map((f) => ({ ...f, url: undefined })),
                            meals: (data.meals || []).map((m) => ({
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
                    Export JSON
                  </Button>
                </div>

                <div className="pw-setting-row">
                  <div>
                    <strong>Offline saved videos (this device)</strong>
                    <p className="pw-tabular">
                      {opfsVideos.length
                        ? `${opfsVideos.length} ${opfsVideos.length === 1 ? "video" : "videos"} saved locally · ${formatFileSize(opfsVideos.reduce((s, v) => s + Number(v.size || 0), 0))} on device · 0 KB in Neon`
                        : "No videos downloaded for offline playback on this device yet."}
                    </p>
                  </div>
                  <Button
                    onClick={() =>
                      setOpfsVideos(Object.values(listOpfsVideos()))
                    }
                  >
                    Refresh
                  </Button>
                </div>

                {opfsVideos.length > 0 && (
                  <div className="pw-offline-movie-list">
                    {opfsVideos.map((v) => (
                      <div key={v.id} className="pw-setting-row">
                        <div>
                          <strong>{v.name || "Saved video"}</strong>
                          <p>
                            {formatFileSize(v.size)} · Saved offline on this
                            device
                          </p>
                        </div>
                        <Button
                          onClick={async () => {
                            await removeOpfsVideo(v.id);
                            setOpfsVideos(Object.values(listOpfsVideos()));
                            notify(
                              "Removed offline copy from this device (cloud copy kept).",
                            );
                          }}
                        >
                          Remove local copy
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pw-row-wrap">
                <Button onClick={() => navigate("/workspace/trash")}>
                  Manage document trash
                </Button>
                <Button kind="danger" onClick={() => setClear(true)}>
                  Reset workspace data
                </Button>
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
          text="This clears all tasks, goals, files, workouts, and meals in your workspace."
          danger
          onClose={() => setClear(false)}
          onConfirm={async () => {
            if (serverConnected) {
              try {
                const res = await api.resetWorkspace();
                if (res?.data) setData(res.data);
              } catch {
                setData(structuredClone(initialData));
              }
            } else {
              setData(structuredClone(initialData));
            }
            notify("Workspace data reset");
            navigate("/plan/today");
          }}
        />
      )}

      {connect && (
        <Modal title="Connect integration" onClose={() => setConnect(null)}>
          <div className="pw-notice">
            External provider OAuth boundary: Selected files for Google Drive /
            Notion; read-only messages for Gmail.
          </div>
          <p>
            Server OAuth configuration is checked before initiating provider
            authorization.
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
              onClick={async () => {
                try {
                  const res = await api.connectIntegration(connect);
                  if (res?.data?.authUrl) {
                    window.location.href = res.data.authUrl;
                    return;
                  }
                  commit("Integration connected", (d) => ({
                    ...d,
                    connections: { ...d.connections, [connect]: true },
                  }));
                } catch (err) {
                  notify(err.message);
                }
                setConnect(null);
              }}
            >
              Continue to OAuth
            </Button>
          </div>
        </Modal>
      )}

      {aiModal && (
        <Modal
          title="AI API Connectors (Automatic Failover)"
          onClose={() => setAiModal(false)}
          wide
        >
          <div className="pw-form">
            <p className="pw-muted">
              Add as many AI APIs as you want (Gemini, Kosmos, Groq, OpenRouter,
              OpenAI, Anthropic, or custom). When the AI Assistant runs, it
              tries connector #1 first and automatically fails over to the next
              enabled connector until one succeeds. Keys are stored encrypted in
              your workspace database.
            </p>

            {aiConnectorsLoading ? (
              <p className="pw-muted">Loading connectors…</p>
            ) : aiConnectors.length === 0 ? (
              <div className="pw-notice">
                No AI connectors added yet. Add your first Gemini or Kosmos API
                below.
              </div>
            ) : (
              <div className="pw-modal-stack" style={{ marginBottom: 12 }}>
                {aiConnectors.map((conn, idx) => (
                  <div
                    key={conn.id}
                    className="pw-setting-row"
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      padding: "10px 12px",
                    }}
                  >
                    <div>
                      <strong>
                        #{idx + 1} · {conn.label}
                      </strong>
                      <p style={{ margin: "2px 0 0" }}>
                        {conn.provider.toUpperCase()} · {conn.model}
                        {conn.baseUrl ? ` · ${conn.baseUrl}` : ""}
                        {conn.hasApiKey || conn.apiKey ? " · Key saved ✓" : ""}
                      </p>
                    </div>
                    <div className="pw-row-wrap" style={{ gap: 6 }}>
                      <Button
                        type="button"
                        size="sm"
                        kind={conn.enabled ? "selected" : ""}
                        onClick={() =>
                          setAiConnectors((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, enabled: !c.enabled } : c,
                            ),
                          )
                        }
                      >
                        {conn.enabled ? "On" : "Off"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={idx === 0}
                        onClick={() =>
                          setAiConnectors((prev) => {
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [
                              next[idx],
                              next[idx - 1],
                            ];
                            return next;
                          })
                        }
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={idx === aiConnectors.length - 1}
                        onClick={() =>
                          setAiConnectors((prev) => {
                            const next = [...prev];
                            [next[idx + 1], next[idx]] = [
                              next[idx],
                              next[idx + 1],
                            ];
                            return next;
                          })
                        }
                      >
                        ↓
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        kind="danger"
                        onClick={() =>
                          setAiConnectors((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <hr
              style={{
                border: "none",
                borderTop: "1px solid var(--border)",
                margin: "12px 0",
              }}
            />
            <strong style={{ display: "block", marginBottom: 8 }}>
              Add a new AI connector
            </strong>
            <div className="pw-form-grid">
              <Field
                label="Connector name"
                value={newConnector.label}
                onChange={(e) =>
                  setNewConnector({ ...newConnector, label: e.target.value })
                }
                placeholder="e.g. Gemini Primary or Kosmos Local"
              />
              <Select
                label="Provider"
                options={[
                  { value: "gemini", label: "Google Gemini" },
                  { value: "kosmos", label: "Kosmos API" },
                  { value: "groq", label: "Groq" },
                  { value: "openrouter", label: "OpenRouter" },
                  { value: "openai", label: "OpenAI" },
                  { value: "anthropic", label: "Anthropic" },
                  { value: "custom", label: "Custom OpenAI-compatible" },
                ]}
                value={newConnector.provider}
                onChange={(e) => {
                  const p = e.target.value;
                  const defaults = {
                    gemini: "gemini-2.5-flash",
                    kosmos: "kosmos",
                    groq: "llama-3.3-70b-versatile",
                    openrouter: "google/gemini-2.5-flash",
                    openai: "gpt-4o-mini",
                    anthropic: "claude-3-5-haiku-latest",
                    custom: "gpt-4o-mini",
                  };
                  setNewConnector({
                    ...newConnector,
                    provider: p,
                    model: defaults[p] || newConnector.model,
                    baseUrl: p === "kosmos" ? "http://localhost:11434" : "",
                  });
                }}
              />
            </div>
            <div className="pw-form-grid">
              <Field
                label="API Key"
                type="password"
                value={newConnector.apiKey}
                onChange={(e) =>
                  setNewConnector({ ...newConnector, apiKey: e.target.value })
                }
                placeholder={
                  newConnector.provider === "kosmos"
                    ? "Optional token for Kosmos API"
                    : "Paste your API key"
                }
              />
              <Field
                label="Model"
                value={newConnector.model}
                onChange={(e) =>
                  setNewConnector({ ...newConnector, model: e.target.value })
                }
                placeholder="gemini-2.5-flash"
              />
            </div>
            <Field
              label="Base URL (required for Kosmos / Custom, optional for Gemini)"
              value={newConnector.baseUrl}
              onChange={(e) =>
                setNewConnector({ ...newConnector, baseUrl: e.target.value })
              }
              placeholder={
                newConnector.provider === "kosmos"
                  ? "http://localhost:11434 or https://your-kosmos-api.example.com"
                  : "Leave blank for official provider endpoint"
              }
            />
            <div className="pw-row-wrap" style={{ marginTop: 8 }}>
              <Button
                type="button"
                onClick={() => {
                  if (
                    newConnector.provider !== "kosmos" &&
                    !newConnector.apiKey.trim()
                  ) {
                    notify("Enter an API key for this provider.");
                    return;
                  }
                  const label =
                    newConnector.label.trim() ||
                    `${newConnector.provider.toUpperCase()} #${aiConnectors.length + 1}`;
                  setAiConnectors((prev) => [
                    ...prev,
                    {
                      id: `conn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                      label,
                      provider: newConnector.provider,
                      apiKey: newConnector.apiKey.trim(),
                      hasApiKey: Boolean(newConnector.apiKey.trim()),
                      model:
                        newConnector.model.trim() ||
                        (newConnector.provider === "kosmos"
                          ? "kosmos"
                          : "gemini-2.5-flash"),
                      baseUrl: newConnector.baseUrl.trim(),
                      enabled: true,
                    },
                  ]);
                  setNewConnector({
                    label: "",
                    provider: "gemini",
                    apiKey: "",
                    model: "gemini-2.5-flash",
                    baseUrl: "",
                  });
                }}
              >
                + Add to Failover List
              </Button>
            </div>

            <div className="pw-form-actions" style={{ marginTop: 14 }}>
              <Button type="button" onClick={() => setAiModal(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                kind="primary"
                disabled={aiConnectorsSaving}
                onClick={async () => {
                  setAiConnectorsSaving(true);
                  try {
                    const res = await api.saveAiConnectors(aiConnectors);
                    if (res?.data?.providers) setProviders(res.data.providers);
                    notify(
                      `Saved ${aiConnectors.filter((c) => c.enabled).length} active AI connector(s).`,
                    );
                    setAiModal(false);
                  } catch (err) {
                    notify(err.message);
                  } finally {
                    setAiConnectorsSaving(false);
                  }
                }}
              >
                {aiConnectorsSaving ? "Saving…" : "Save Connectors"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {mcpModal && (
        <Modal
          title="Folio MCP Server"
          onClose={() => {
            setMcpModal(false);
            setCreatedMcpSecret("");
          }}
          wide
        >
          <div className="pw-form pw-mcp-modal">
            <p className="pw-muted" style={{ marginTop: 0 }}>
              Connect external AI agents to Folio via Streamable HTTP (
              <code>{mcpEndpointUrl || "/api/v1/mcp"}</code>) or local{" "}
              <code>stdio</code>. Exposes 22 tools across Tasks, Kanban
              Projects, Goals, Library Documents (`.note`, `.docx`, `.xlsx`,
              `.md`, `.csv`, `.json`), and Lifestyle.{" "}
              <strong>Private Vault is permanently excluded.</strong>
            </p>

            {/* Create new token */}
            <form
              className="pw-mcp-create-row"
              onSubmit={async (e) => {
                e.preventDefault();
                const cleanName = newMcpTokenName.trim();
                if (!cleanName || mcpSaving) return;
                setMcpSaving(true);
                try {
                  const res = await api.createMcpToken({
                    name: cleanName,
                    scope: newMcpScope,
                  });
                  if (res?.data?.token) {
                    setCreatedMcpSecret(res.data.token);
                  }
                  if (res?.data?.record) {
                    setMcpTokens((prev) => [res.data.record, ...prev]);
                  }
                  setNewMcpTokenName("");
                  notify("MCP token created — copy it now");
                } catch (err) {
                  notify(err.message);
                } finally {
                  setMcpSaving(false);
                }
              }}
            >
              <Field
                label="New token label"
                placeholder="e.g. Antigravity, Claude Desktop, Cursor"
                value={newMcpTokenName}
                onChange={(e) => setNewMcpTokenName(e.target.value)}
                maxLength={64}
              />
              <Select
                label="Permission scope"
                value={newMcpScope}
                onChange={(e) => setNewMcpScope(e.target.value)}
                options={[
                  { value: "read_write", label: "Read & Write" },
                  { value: "read", label: "Read-Only" },
                ]}
              />
              <Button
                type="submit"
                kind="primary"
                icon={Plus}
                disabled={mcpSaving || !newMcpTokenName.trim()}
              >
                {mcpSaving ? "Generating…" : "Generate Token"}
              </Button>
            </form>

            {/* One-time reveal banner */}
            {createdMcpSecret && (
              <div className="pw-mcp-secret-banner">
                <div className="pw-row-between">
                  <strong>Copy your new MCP token (shown once)</strong>
                  <Button
                    size="sm"
                    kind="primary"
                    icon={Copy}
                    onClick={() => {
                      navigator.clipboard?.writeText(createdMcpSecret);
                      notify("MCP token copied to clipboard");
                    }}
                  >
                    Copy Token
                  </Button>
                </div>
                <code className="pw-mcp-secret-code">{createdMcpSecret}</code>
              </div>
            )}

            {/* Ready-to-paste client config */}
            <div className="pw-mcp-config-box">
              <div className="pw-row-between">
                <Segments
                  items={["Remote HTTP", "Local stdio"]}
                  value={mcpConfigTab}
                  onChange={setMcpConfigTab}
                />
                <Button
                  size="sm"
                  icon={Copy}
                  onClick={() => {
                    const effectiveUrl =
                      mcpEndpointUrl ||
                      `${window.location.origin}/api/v1/mcp`;
                    const tokenValue =
                      createdMcpSecret || "<YOUR_FOLIO_MCP_TOKEN>";
                    const snippet =
                      mcpConfigTab === "Remote HTTP"
                        ? JSON.stringify(
                            {
                              mcpServers: {
                                folio: {
                                  serverUrl: effectiveUrl,
                                  headers: {
                                    Authorization: `Bearer ${tokenValue}`,
                                  },
                                },
                              },
                            },
                            null,
                            2,
                          )
                        : JSON.stringify(
                            {
                              mcpServers: {
                                folio: {
                                  command: "node",
                                  args: ["mcp/folio-mcp.js"],
                                  env: {
                                    FOLIO_MCP_URL: effectiveUrl,
                                    FOLIO_MCP_TOKEN: tokenValue,
                                  },
                                },
                              },
                            },
                            null,
                            2,
                          );
                    navigator.clipboard?.writeText(snippet);
                    notify("MCP client config copied");
                  }}
                >
                  Copy JSON
                </Button>
              </div>
              <pre className="pw-mcp-code-block">
                {mcpConfigTab === "Remote HTTP"
                  ? JSON.stringify(
                      {
                        mcpServers: {
                          folio: {
                            serverUrl:
                              mcpEndpointUrl ||
                              (typeof window !== "undefined"
                                ? `${window.location.origin}/api/v1/mcp`
                                : "/api/v1/mcp"),
                            headers: {
                              Authorization: `Bearer ${createdMcpSecret || "<YOUR_FOLIO_MCP_TOKEN>"}`,
                            },
                          },
                        },
                      },
                      null,
                      2,
                    )
                  : JSON.stringify(
                      {
                        mcpServers: {
                          folio: {
                            command: "node",
                            args: ["mcp/folio-mcp.js"],
                            env: {
                              FOLIO_MCP_URL:
                                mcpEndpointUrl ||
                                (typeof window !== "undefined"
                                  ? `${window.location.origin}/api/v1/mcp`
                                  : "/api/v1/mcp"),
                              FOLIO_MCP_TOKEN:
                                createdMcpSecret || "<YOUR_FOLIO_MCP_TOKEN>",
                            },
                          },
                        },
                      },
                      null,
                      2,
                    )}
              </pre>
            </div>

            {/* Active tokens list */}
            <div className="pw-mcp-section">
              <div className="pw-row-between">
                <h3>Active Tokens</h3>
                <span className="pw-muted pw-tabular">
                  {mcpTokens.length} active
                </span>
              </div>
              {mcpLoading ? (
                <p className="pw-muted">Loading MCP tokens…</p>
              ) : mcpTokens.length === 0 ? (
                <p className="pw-muted">
                  No active MCP tokens yet. Generate one above to connect an
                  external AI.
                </p>
              ) : (
                <div className="pw-list-surface">
                  {mcpTokens.map((tok) => (
                    <div key={tok.id} className="pw-mcp-token-row">
                      <div className="pw-mcp-token-meta">
                        <strong>{tok.name}</strong>
                        <span className="pw-muted pw-tabular">
                          <code>{tok.tokenPrefix}</code> ·{" "}
                          {tok.lastUsedAt
                            ? `Last used ${new Date(tok.lastUsedAt).toLocaleDateString()}`
                            : "Never used"}
                        </span>
                      </div>
                      <Badge tone={tok.scope === "read" ? "" : "teal"}>
                        {tok.scope === "read" ? "Read-Only" : "Read & Write"}
                      </Badge>
                      <Button
                        size="sm"
                        kind="danger"
                        onClick={async () => {
                          try {
                            await api.revokeMcpToken(tok.id);
                            setMcpTokens((prev) =>
                              prev.filter((x) => x.id !== tok.id),
                            );
                            notify(`Revoked token "${tok.name}"`);
                          } catch (err) {
                            notify(err.message);
                          }
                        }}
                      >
                        Revoke
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent MCP activity audit */}
            {mcpActivity.length > 0 && (
              <div className="pw-mcp-section">
                <h3>Recent External AI Activity</h3>
                <div className="pw-list-surface">
                  {mcpActivity.slice(0, 6).map((ev) => (
                    <div key={ev.id} className="pw-mcp-audit-row">
                      <div>
                        <strong>{ev.title}</strong>
                        {ev.detail && (
                          <span className="pw-muted"> · {ev.detail}</span>
                        )}
                      </div>
                      <span className="pw-muted pw-tabular">
                        {ev.metadata?.tokenName || "MCP"} ·{" "}
                        {new Date(ev.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pw-form-actions">
              <Button
                type="button"
                onClick={() => {
                  setMcpModal(false);
                  setCreatedMcpSecret("");
                }}
              >
                Done
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export function PrivateVault({ onClose }) {
  const { data, serverConnected } = useStore();
  const [step, setStep] = useState("pin");
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [reveal, setReveal] = useState(null);
  const [items, setItems] = useState([]);
  const [edit, setEdit] = useState(null);
  const [creating, setCreating] = useState(false);
  const [newItem, setNewItem] = useState({
    service: "",
    url: "",
    username: "",
    password: "",
  });
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState("");

  function copy(value) {
    navigator.clipboard
      ?.writeText(value)
      .then(() => setCopied("Copied to clipboard."))
      .catch(() =>
        setCopied("Clipboard unavailable. Select the text to copy manually."),
      );
  }

  async function handleUnlock(e) {
    e.preventDefault();
    setError("");
    if (data.settings?.offline || !serverConnected) {
      setError(
        "Private collection requires an active authenticated server connection and AES-256-GCM encryption.",
      );
      return;
    }
    try {
      await api.unlockVault({ pin, password });
      const res = await api.getVaultItems();
      setItems(res.data || []);
      setPin("");
      setPassword("");
      setStep("open");
    } catch (err) {
      setError(err.message || "Vault verification failed.");
    }
  }

  return (
    <Modal title="Private Vault" onClose={onClose}>
      <div className="pw-notice">
        Protected workspace collection. Requires server-verified six-digit PIN,
        account passphrase re-verification, and AES-256-GCM encryption.
      </div>
      {step !== "open" ? (
        <form className="pw-form" onSubmit={handleUnlock}>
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
          <Field
            label="Account passphrase (two-step verification)"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            placeholder="Re-enter your account passphrase"
          />
          {error && (
            <p className="pw-error" role="alert">
              {error}
            </p>
          )}
          <Button
            kind="primary"
            type="submit"
            disabled={data.settings?.offline || !serverConnected}
          >
            Verify &amp; unlock vault
          </Button>
          {(!serverConnected || data.settings?.offline) && (
            <p className="pw-muted">
              Sign in with an active server connection and configure a 6-digit
              PIN in Security settings to use the Private Vault.
            </p>
          )}
        </form>
      ) : (
        <>
          <div className="pw-row-between">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="Search private collection…"
            />
            <Button
              kind="primary"
              icon={Plus}
              onClick={() => setCreating(!creating)}
            >
              Add entry
            </Button>
          </div>
          {creating && (
            <form
              className="pw-form"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await api.createVaultItem(newItem);
                  setItems([res.data, ...items]);
                  setNewItem({
                    service: "",
                    url: "",
                    username: "",
                    password: "",
                  });
                  setCreating(false);
                } catch (err) {
                  setError(err.message);
                }
              }}
            >
              <Field
                label="Service"
                value={newItem.service}
                onChange={(e) =>
                  setNewItem({ ...newItem, service: e.target.value })
                }
                required
              />
              <Field
                label="Service URL (optional)"
                value={newItem.url}
                onChange={(e) =>
                  setNewItem({ ...newItem, url: e.target.value })
                }
              />
              <Field
                label="Username"
                value={newItem.username}
                onChange={(e) =>
                  setNewItem({ ...newItem, username: e.target.value })
                }
                required
              />
              <Field
                label="Password / Secret"
                type="password"
                value={newItem.password}
                onChange={(e) =>
                  setNewItem({ ...newItem, password: e.target.value })
                }
                required
              />
              <div className="pw-form-actions">
                <Button type="button" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
                <Button kind="primary" type="submit">
                  Encrypt &amp; save
                </Button>
              </div>
            </form>
          )}
          {items.filter((i) =>
            i.service.toLowerCase().includes(query.toLowerCase()),
          ).length ? (
            items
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
                      <Copy size={15} />
                    </IconButton>
                  </div>
                  <div className="pw-row-between">
                    <code>{reveal === i.id ? i.password : "••••••••••••"}</code>
                    <div className="pw-row-wrap">
                      <IconButton
                        label="Reveal value"
                        onClick={() => {
                          setReveal(reveal === i.id ? null : i.id);
                          setTimeout(() => setReveal(null), 10000);
                        }}
                      >
                        {reveal === i.id ? (
                          <EyeOff size={15} />
                        ) : (
                          <Eye size={15} />
                        )}
                      </IconButton>
                      <IconButton
                        label="Copy value"
                        onClick={() => copy(i.password)}
                      >
                        <Copy size={15} />
                      </IconButton>
                    </div>
                  </div>
                  <div className="pw-row-wrap">
                    <Button size="sm" onClick={() => setEdit({ ...i })}>
                      Edit entry
                    </Button>
                    <Button
                      size="sm"
                      onClick={async () => {
                        await api.deleteVaultItem(i.id);
                        setItems(items.filter((x) => x.id !== i.id));
                      }}
                    >
                      Remove entry
                    </Button>
                  </div>
                </div>
              ))
          ) : (
            <Empty
              title="Vault is empty"
              text="Add an encrypted entry when needed."
            />
          )}
          {edit && (
            <form
              className="pw-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await api.updateVaultItem(edit.id, edit);
                setItems(
                  items.map((i) => (i.id === edit.id ? res.data : i)),
                );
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
              <Field
                label="Password"
                type="password"
                value={edit.password}
                onChange={(e) => setEdit({ ...edit, password: e.target.value })}
              />
              <Button kind="primary" type="submit">
                Save entry
              </Button>
            </form>
          )}
          {copied && <p role="status">{copied}</p>}
          <Button
            icon={LockKeyhole}
            onClick={async () => {
              await api.lockVault().catch(() => {});
              setStep("pin");
              setReveal(null);
              setItems([]);
            }}
          >
            Lock collection
          </Button>
        </>
      )}
    </Modal>
  );
}
