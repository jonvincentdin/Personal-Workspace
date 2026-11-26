import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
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
  LogOut,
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
  const muted = data.settings?.mutedNotifications || {};
  const visibleActivity = (data.activity || []).filter((n) => {
    if (
      muted.neonSync &&
      (n.category === "Activity" || /neon|saved on this device/i.test(n.detail || ""))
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
    <div
      ref={ref}
      className="pw-notification-dropdown"
      role="dialog"
      aria-label="Your activity"
    >
      <div className="pw-notification-head">
        <div>
          <h2>Notifications</h2>
          <small className="pw-muted">
            {muted.neonSync
              ? "Neon save updates are muted"
              : "Recent workspace updates and reminders"}
          </small>
        </div>
        <div className="pw-row-wrap">
          <Button
            kind="text"
            onClick={() => {
              onClose();
              navigate("/settings?section=notifications");
            }}
          >
            Mute settings
          </Button>
          {visibleActivity.length > 0 && (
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
          )}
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
    if (requestedSection === "notifications") return "Notifications & Vibration";
    if (requestedSection === "connected-apps") return "Connected Apps";
    return "Profile";
  });
  useEffect(() => {
    const target = requestedSection === "notifications"
      ? "Notifications & Vibration"
      : requestedSection === "connected-apps"
        ? "Connected Apps"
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
  const settings = data.settings;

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
      notify("You are currently offline. Changes will sync automatically once internet returns.");
      return;
    }
    setSync(true);
    let ok;
    if (pendingSyncCount > 0) {
      ok = await pushToServer(data, true);
    } else {
      const session = await fetchServerWorkspace();
      ok = Boolean(session?.authenticated);
      if (ok && data.files.some((f) => f.pending)) {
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
      settings: { ...data.settings, offline: nextOffline },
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
        <div
          className="pw-settings-pills"
          role="tablist"
          aria-label="Settings sections"
        >
          {sections.map(([s, I]) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={section === s}
              className={section === s ? "active" : ""}
              onClick={() => setSection(s)}
            >
              <I size={15} />
              <span>{s}</span>
            </button>
          ))}
        </div>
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
                  <p>
                    {serverConnected
                      ? `Signed in · Synced with Neon Postgres`
                      : "Personal profile · Local device session"}
                  </p>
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
                <Field
                  label="Email"
                  value={data.profile.email || "jonvincent.din@gmail.com"}
                  readOnly
                />
                <Button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.verifyEmail({
                        email: data.profile.email || "jonvincent.din@gmail.com",
                      });
                      notify("Verification email sent.");
                    } catch (err) {
                      notify(err.message);
                    }
                  }}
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
                      onLock("welcome");
                    }}
                  >
                    Sign out
                  </Button>
                </div>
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
                label="Collapse sidebar on startup"
                description="Start the workspace with the main sidebar collapsed so only the section subtabs remain open."
                checked={settings.collapseSidebarOnStart !== false}
                onChange={(v) => setting("collapseSidebarOnStart", v)}
              />
              <Toggle
                label="Quiet companion mode"
                description="Keep companion portraits still and minimize interruptions."
                checked={data.profile.quiet}
                onChange={(v) => profile("quiet", v)}
              />
              <Toggle
                label="Interaction sound effects"
                description="Play subtle tactile chimes for clicks, PIN keys, and confirmations."
                checked={settings.soundEffects !== false}
                onChange={(v) => setting("soundEffects", v)}
              />
              <p className="pw-muted">
                System reduced-motion preferences are respected automatically.
                Visible keyboard focus is always enabled.
              </p>
            </>
          ) : section === "Offline & Sync" ? (
            <>
              <div className="pw-notice">
                {serverConnected
                  ? "Connected to Neon Postgres. Changes sync according to your mode below."
                  : "Working locally on this device. Sign in to enable Neon cloud synchronization."}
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
              <Toggle
                label="Work offline"
                description="Keep local editing and offline videos available; queue Neon changes until you reconnect."
                checked={settings.offline}
                onChange={handleToggleOffline}
              />
              <div className="pw-setting-row">
                <div>
                  <strong>Sync status</strong>
                  <p>
                    {!networkOnline
                      ? "No internet detected · "
                      : ""}
                    {pendingSyncCount} pending local{" "}
                    {pendingSyncCount === 1 ? "change" : "changes"}
                    {lastSyncedAt
                      ? ` · Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
                      : ""}
                  </p>
                </div>
                <Badge tone={syncState === "synced" && networkOnline && !settings.offline ? "teal" : ""}>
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
                  disabled={!settings.syncEnabled || settings.offline || !networkOnline || sync}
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
            </>
          ) : section === "Connected Apps" ? (
            <>
              <p>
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
                  {providers.googleOAuthConfigured && (
                    <Button
                      kind="primary"
                      icon={Plus}
                      disabled={!serverConnected || settings.offline}
                      onClick={async () => {
                        try {
                          const res = await api.connectIntegration("drive");
                          if (!res?.data?.authUrl) {
                            throw new Error("Google sign-in could not start. Try again.");
                          }
                          window.location.href = res.data.authUrl;
                        } catch (err) {
                          notify(err.message);
                        }
                      }}
                    >
                      {data.driveAccounts?.length ? "Add Google account" : "Connect Google account"}
                    </Button>
                  )}
                  {(data.driveAccounts?.length > 0 || providers.googleOAuthConfigured) && (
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
                  <div className="pw-connected-app" key={acc.key || acc.email || idx}>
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
                            const driveAccounts = (current.driveAccounts || []).filter(
                              (a) => a.key !== acc.key,
                            );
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
                  <Badge tone={data.connections.notion ? "teal" : ""}>
                    {data.connections.notion
                      ? "Connected"
                      : providers.notionOAuthConfigured
                        ? "Not connected"
                        : "Unavailable"}
                  </Badge>
                </div>
                {(data.connections.notion || providers.notionOAuthConfigured) && (
                  <Button
                    disabled={!serverConnected || settings.offline}
                    onClick={async () => {
                      try {
                        if (data.connections.notion) {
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
                    {data.connections.notion ? "Disconnect" : "Connect"}
                  </Button>
                )}
                {data.connections.notion && (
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
          ) : section === "Notifications & Vibration" ? (
            <>
              <p>
                Choose which notifications, database sync updates, and companion
                alerts you want to mute.
              </p>
              <h3>Mute notification types</h3>
              {[
                {
                  key: "neonSync",
                  label: "Mute Neon database & save updates",
                  description:
                    "Hides “Saved to Neon database” and routine activity entries from your notifications bell.",
                },
                {
                  key: "toasts",
                  label: "Mute bottom toast pop-ups",
                  description:
                    "Stops floating confirmation banners at the bottom of the screen after edits.",
                },
                {
                  key: "celebrations",
                  label: "Mute celebration overlays",
                  description:
                    "Stops Max & Badi from popping up celebration cards when you finish tasks, meals, or workouts.",
                },
                {
                  key: "urgentReminders",
                  label: "Mute urgent & overdue task reminders",
                  description:
                    "Mutes Max’s overdue and high-priority task check-in overlays.",
                },
                {
                  key: "bmiReminders",
                  label: "Mute monthly BMI check-in reminders",
                  description:
                    "Mutes Badi’s monthly height & weight reminder overlay.",
                },
                {
                  key: "trainingReminders",
                  label: "Mute training day workout nudges",
                  description:
                    "Mutes Badi’s workout reminder on scheduled training days.",
                },
                {
                  key: "systemAlerts",
                  label: "Mute system & unread digest alerts",
                  description:
                    "Hides system notifications and “New updates” digest overlays.",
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
              <div className="pw-setting-row">
                <div>
                  <strong>Clear notification history</strong>
                  <p>
                    Remove all existing activity and Neon sync notices from your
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
              <div className="pw-setting-row">
                <div>
                  <strong>Active AI Engine (Max & Badi)</strong>
                  <p>
                    {providers.aiManagedByHost
                      ? "Set the default engine in Vercel. You can switch between configured engines in the helper."
                      : providers.aiMode === "kosmos" && providers.kosmosConfigured
                      ? `Kosmos (Local AI) active · ${providers.kosmosModel || "kosmos"} at ${providers.kosmosBaseUrl || "http://localhost:11434"}`
                      : providers.cloudAiConfigured
                        ? `Cloud AI active · ${(providers.aiCloudProvider || providers.aiProvider || "gemini").toUpperCase()} (${providers.aiCloudModel || providers.aiModel || "gemini-3.5-flash"})`
                        : "Select Cloud AI or your local Kosmos AI to power both Max and Badi"}
                  </p>
                </div>
                {!providers.aiManagedByHost && <div className="pw-row-wrap">
                  <Button
                    kind={providers.aiMode !== "kosmos" ? "primary" : ""}
                    disabled={!providers.cloudAiConfigured}
                    onClick={() => changeAiMode("cloud")}
                  >
                    Use Cloud AI
                  </Button>
                  <Button
                    kind={providers.aiMode === "kosmos" ? "primary" : ""}
                    disabled={!providers.kosmosConfigured}
                    onClick={() => changeAiMode("kosmos")}
                  >
                    Use Kosmos (Local AI)
                  </Button>
                </div>}
              </div>
              <div className="pw-setting-row">
                <div>
                  <strong>AI API Connectors (Automatic Failover)</strong>
                  <p>
                    {providers.aiConnectorsCount > 0
                      ? `${providers.aiConnectorsCount} active ${providers.aiConnectorsCount === 1 ? "connector" : "connectors"} · Calls #1 first and redirects to the next until success`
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
                      if (res?.data?.providers) setProviders(res.data.providers);
                    } catch (err) {
                      notify(err.message);
                    } finally {
                      setAiConnectorsLoading(false);
                    }
                  }}
                >
                  Manage AI Connectors
                </Button>
              </div>
              <Toggle
                label="Follow companion automatically"
                description="Automatically navigate to the page Max or Badi is working on (on by default)."
                checked={followCompanion}
                onChange={(v) => {
                  setFollowCompanion(v);
                  notify(
                    v
                      ? "Follow companion enabled"
                      : "Follow companion paused",
                  );
                }}
              />
              <Toggle
                label="Quiet mode"
                checked={data.profile.quiet}
                onChange={(v) => profile("quiet", v)}
              />
              <div className="pw-notice">
                {providers.cloudAiConfigured || providers.kosmosConfigured
                  ? "AI is configured. Review and confirm each proposed workspace change before saving."
                  : "The built-in helper is available until this server has a configured AI provider."}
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
                Protect your active workspace session with a server-verified
                six-digit PIN and automatic lock timer.
              </div>
              <div className="pw-setting-row">
                <div>
                  <strong>App PIN</strong>
                  <p>
                    Six-digit lock code stored in Neon Postgres. Verify your
                    registered Gmail to receive a PIN reset link.
                  </p>
                </div>
                <div className="pw-row-wrap">
                  <Button onClick={() => onLock("recovery")}>
                    Reset PIN
                  </Button>
                </div>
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
              <Button
                icon={LockKeyhole}
                onClick={async () => {
                  await api.lockPin().catch(() => {});
                  onLock("pin-unlock");
                }}
              >
                Lock session
              </Button>
              <Button onClick={onReplay}>Replay splash & welcome</Button>
            </>
          ) : (
            <>
              <p>Manage your workspace records and exports.</p>
              <div className="pw-setting-row">
                <div>
                  <strong>Workspace records</strong>
                  <p>
                    {data.tasks.length} tasks · {data.goals.length} goals ·{" "}
                    {data.files.length} documents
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
                  Export workspace data
                </Button>
              </div>
              <div className="pw-setting-row">
                <div>
                  <strong>Offline saved movies (this device)</strong>
                  <p>
                    {opfsVideos.length
                      ? `${opfsVideos.length} ${opfsVideos.length === 1 ? "movie" : "movies"} saved locally · ${formatFileSize(opfsVideos.reduce((s, v) => s + Number(v.size || 0), 0))} on device · 0 KB in Neon`
                      : "No movies downloaded for offline playback on this device yet."}
                  </p>
                </div>
                <Button
                  onClick={() => setOpfsVideos(Object.values(listOpfsVideos()))}
                >
                  Refresh
                </Button>
              </div>
              {opfsVideos.length > 0 && (
                <div className="pw-offline-movie-list">
                  {opfsVideos.map((v) => (
                    <div key={v.id} className="pw-setting-row">
                      <div>
                        <strong>{v.name || "Saved movie"}</strong>
                        <p>
                          {formatFileSize(v.size)} · Saved offline on this device
                        </p>
                      </div>
                      <Button
                        onClick={async () => {
                          await removeOpfsVideo(v.id);
                          setOpfsVideos(Object.values(listOpfsVideos()));
                          notify("Removed offline copy from this device (cloud copy kept).");
                        }}
                      >
                        Remove local copy
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <Button onClick={() => navigate("/workspace/trash")}>
                Manage document trash
              </Button>
              <Button kind="danger" onClick={() => setClear(true)}>
                Reset workspace data
              </Button>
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
            navigate("/plan/calendar");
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
              OpenAI, Anthropic, or custom). When Max or Badi calls AI, it tries
              connector #1 first and automatically redirects to the next enabled
              connector until one succeeds. Keys are stored encrypted in your
              workspace database (no .env required).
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
                      borderRadius: 12,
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
                        disabled={idx === 0}
                        onClick={() =>
                          setAiConnectors((prev) => {
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          })
                        }
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        disabled={idx === aiConnectors.length - 1}
                        onClick={() =>
                          setAiConnectors((prev) => {
                            const next = [...prev];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            return next;
                          })
                        }
                      >
                        ↓
                      </Button>
                      <Button
                        type="button"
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

            <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "12px 0" }} />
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
    if (data.settings.offline || !serverConnected) {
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
    <Modal title="Private collection" onClose={onClose}>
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
            disabled={data.settings.offline || !serverConnected}
          >
            Verify & unlock vault
          </Button>
          {(!serverConnected || data.settings.offline) && (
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
                  Encrypt & save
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
                      {reveal === i.id ? (
                        <EyeOff size={16} />
                      ) : (
                        <Eye size={16} />
                      )}
                    </IconButton>
                    <IconButton
                      label="Copy value"
                      onClick={() => copy(i.password)}
                    >
                      <Copy size={16} />
                    </IconButton>
                  </div>
                  <div className="pw-row-wrap">
                    <Button onClick={() => setEdit({ ...i })}>
                      Edit entry
                    </Button>
                    <Button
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
              title="Vault is empty."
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
          <p role="status">{copied}</p>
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
