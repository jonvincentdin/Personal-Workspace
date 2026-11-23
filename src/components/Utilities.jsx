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
  } = useStore();
  const [opfsVideos, setOpfsVideos] = useState(() =>
    Object.values(listOpfsVideos()),
  );
  const navigate = useNavigate();
  const location = useLocation();
  const [section, setSection] = useState(() =>
    new URLSearchParams(location.search).get("section") === "notifications"
      ? "Notifications & Vibration"
      : "Profile",
  );
  useEffect(() => {
    if (new URLSearchParams(location.search).get("section") === "notifications") {
      setTimeout(() => setSection("Notifications & Vibration"), 0);
    }
  }, [location.search]);
  const [reset, setReset] = useState(false);
  const [clear, setClear] = useState(false);
  const [sync, setSync] = useState(false);
  const [connect, setConnect] = useState(null);
  const [account, setAccount] = useState("");
  const [googleModal, setGoogleModal] = useState(false);
  const [googleForm, setGoogleForm] = useState({
    clientId: "",
    clientSecret: "",
    redirectUri: "http://localhost:3001/api/v1/integrations/google/callback",
  });
  const [aiModal, setAiModal] = useState(false);
  const [aiForm, setAiForm] = useState({
    mode: providers.aiMode || "cloud",
    provider: providers.aiCloudProvider || providers.aiProvider || "gemini",
    apiKey: "",
    model: providers.aiCloudModel || providers.aiModel || "gemini-3.5-flash",
    baseUrl: providers.aiBaseUrl || "",
    kosmosBaseUrl: providers.kosmosBaseUrl || "http://localhost:11434",
    kosmosModel: providers.kosmosModel || "kosmos",
    kosmosApiKey: "",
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
              <div className="pw-notice">
                External integrations use Google OAuth 2.0 (
                <code>GOOGLE_CLIENT_ID</code> / <code>GOOGLE_CLIENT_SECRET</code>
                ). Callback URI:{" "}
                <code>
                  {providers.googleRedirectUri ||
                    "http://localhost:3001/api/v1/integrations/google/callback"}
                </code>
              </div>
              <div className="pw-setting-row">
                <div>
                  <strong>Google OAuth 2.0 Credentials</strong>
                  <p>
                    {providers.googleOAuthConfigured
                      ? `Configured (${providers.googleClientIdPreview || "Ready"}) · Ready for Gmail & Google Drive OAuth`
                      : "Not configured yet · Paste your Google Cloud Client ID & Secret here or in .env"}
                  </p>
                </div>
                <Button kind="primary" onClick={() => setGoogleModal(true)}>
                  {providers.googleOAuthConfigured
                    ? "Update Google OAuth"
                    : "Configure Google OAuth"}
                </Button>
              </div>
              {[
                [
                  "drive",
                  "Google Drive",
                  "Selected-file access",
                  providers.googleOAuthConfigured,
                ],
                [
                  "notion",
                  "Notion",
                  "Import selected pages as local copies",
                  providers.notionOAuthConfigured,
                ],
                [
                  "gmail1",
                  "Gmail Account 1",
                  "Read-only inbox access",
                  providers.googleOAuthConfigured,
                ],
                [
                  "gmail2",
                  "Gmail Account 2",
                  "Read-only inbox access",
                  providers.googleOAuthConfigured,
                ],
                ...(settings.extraGmail || []).map((name, i) => [
                  "gmail" + (i + 3),
                  name,
                  "Read-only inbox access",
                  providers.googleOAuthConfigured,
                ]),
              ].map(([key, name, desc, isConfigured]) => (
                <div className="pw-connected-app" key={key}>
                  <div>
                    <h3>{name}</h3>
                    <p>{desc}</p>
                    <Badge tone={data.connections[key] ? "teal" : ""}>
                      {data.connections[key]
                        ? "Connected"
                        : isConfigured
                          ? "Not connected"
                          : "Setup required (OAuth not configured)"}
                    </Badge>
                  </div>
                  <Button
                    disabled={settings.offline}
                    onClick={async () => {
                      if (data.connections[key]) {
                        await api.disconnectIntegration(key).catch(() => {});
                        commit("Connection removed", (d) => ({
                          ...d,
                          connections: { ...d.connections, [key]: false },
                        }));
                      } else setConnect(key);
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
                  commit("Mailbox slot added", (d) => ({
                    ...d,
                    settings: {
                      ...d.settings,
                      extraGmail: [
                        ...(d.settings.extraGmail || []),
                        account.trim(),
                      ],
                    },
                    connections: {
                      ...d.connections,
                      ["gmail" + index]: false,
                    },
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
                    {providers.aiMode === "kosmos"
                      ? `Kosmos (Local AI) active · ${providers.kosmosModel || "kosmos"} at ${providers.kosmosBaseUrl || "http://localhost:11434"}`
                      : providers.cloudAiConfigured
                        ? `Cloud AI active · ${(providers.aiCloudProvider || providers.aiProvider || "gemini").toUpperCase()} (${providers.aiCloudModel || providers.aiModel || "gemini-3.5-flash"})`
                        : "Select Cloud AI or your local Kosmos AI to power both Max and Badi"}
                  </p>
                </div>
                <div className="pw-row-wrap">
                  <Button
                    kind={providers.aiMode !== "kosmos" ? "primary" : ""}
                    onClick={async () => {
                      const res = await api
                        .saveAiConfig({ mode: "cloud" })
                        .catch(() => null);
                      if (res?.data?.providers) setProviders(res.data.providers);
                      notify("Switched Max & Badi to Cloud AI API.");
                    }}
                  >
                    Use Cloud AI
                  </Button>
                  <Button
                    kind={providers.aiMode === "kosmos" ? "primary" : ""}
                    onClick={async () => {
                      const res = await api
                        .saveAiConfig({ mode: "kosmos" })
                        .catch(() => null);
                      if (res?.data?.providers) setProviders(res.data.providers);
                      notify("Switched Max & Badi to Kosmos (Local AI).");
                    }}
                  >
                    Use Kosmos (Local AI)
                  </Button>
                </div>
              </div>
              <div className="pw-setting-row">
                <div>
                  <strong>Cloud AI & Kosmos (Local AI) Configuration</strong>
                  <p>
                    Cloud:{" "}
                    {providers.cloudAiConfigured
                      ? `${providers.aiCloudProvider || "gemini"} (${providers.aiCloudModel || "gemini-3.5-flash"})`
                      : "Not configured"}{" "}
                    · Local Kosmos: <code>{providers.kosmosBaseUrl || "http://localhost:11434"}</code> (
                    <code>{providers.kosmosModel || "kosmos"}</code>)
                  </p>
                </div>
                <Button
                  onClick={() => {
                    setAiForm((prev) => ({
                      ...prev,
                      mode: providers.aiMode || prev.mode || "cloud",
                      provider:
                        providers.aiCloudProvider ||
                        (providers.aiProvider !== "kosmos"
                          ? providers.aiProvider
                          : "gemini") ||
                        "gemini",
                      model:
                        providers.aiCloudModel ||
                        (providers.aiModel !== "kosmos"
                          ? providers.aiModel
                          : "gemini-3.5-flash") ||
                        "gemini-3.5-flash",
                      baseUrl: providers.aiBaseUrl || prev.baseUrl || "",
                      kosmosBaseUrl:
                        providers.kosmosBaseUrl ||
                        prev.kosmosBaseUrl ||
                        "http://localhost:11434",
                      kosmosModel:
                        providers.kosmosModel || prev.kosmosModel || "kosmos",
                    }));
                    setAiModal(true);
                  }}
                >
                  Configure Cloud AI & Kosmos
                </Button>
              </div>
              <Toggle
                label="Quiet mode"
                checked={data.profile.quiet}
                onChange={(v) => profile("quiet", v)}
              />
              <div className="pw-notice">
                {providers.aiConfigured
                  ? `Shared AI API active (${providers.aiProvider} · ${providers.aiModel}) · Every proposed action still requires your review and confirmation before writing to Neon.`
                  : "Deterministic fallback active · Add your shared AI_API_KEY to enable live AI reasoning for both Max and Badi."}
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
      {googleModal && (
        <Modal
          title="Configure Google OAuth 2.0"
          onClose={() => setGoogleModal(false)}
          wide
        >
          <div className="pw-notice">
            In Google Cloud Console → <strong>APIs & Services → Credentials</strong>,
            create an <strong>OAuth 2.0 Client ID (Web application)</strong> and
            add this Authorized redirect URI:
            <br />
            <code>http://localhost:3001/api/v1/integrations/google/callback</code>
          </div>
          <form
            className="pw-form"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.saveGoogleConfig(googleForm);
                await fetchServerWorkspace();
                notify(
                  "Google OAuth credentials saved to server .env! You can now connect Gmail and Google Drive.",
                );
                setGoogleModal(false);
              } catch (err) {
                notify(err.message);
              }
            }}
          >
            <Field
              label="GOOGLE_CLIENT_ID"
              value={googleForm.clientId}
              onChange={(e) =>
                setGoogleForm({ ...googleForm, clientId: e.target.value })
              }
              placeholder="1234567890-abcdefg.apps.googleusercontent.com"
              required
            />
            <Field
              label="GOOGLE_CLIENT_SECRET"
              type="password"
              value={googleForm.clientSecret}
              onChange={(e) =>
                setGoogleForm({ ...googleForm, clientSecret: e.target.value })
              }
              placeholder="GOCSPX-..."
              required
            />
            <Field
              label="GOOGLE_REDIRECT_URI"
              value={googleForm.redirectUri}
              onChange={(e) =>
                setGoogleForm({ ...googleForm, redirectUri: e.target.value })
              }
              required
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setGoogleModal(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Save Google OAuth configuration
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {aiModal && (
        <Modal
          title="Configure Cloud AI & Kosmos (Local AI) for Max & Badi"
          onClose={() => setAiModal(false)}
          wide
        >
          <div className="pw-notice">
            Max and Badi can run on your <strong>Cloud AI API</strong> (Gemini,
            OpenAI, Groq, etc.) or your own local AI <strong>Kosmos</strong> (
            <code>KOSMOS_BASE_URL</code>, <code>KOSMOS_MODEL</code> in{" "}
            <code>.env</code>).
          </div>
          <form
            className="pw-form"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await api.saveAiConfig(aiForm);
                if (res?.data?.providers) setProviders(res.data.providers);
                notify(
                  aiForm.mode === "kosmos"
                    ? "Kosmos (Local AI) configuration saved and activated for Max & Badi!"
                    : "Cloud AI & Kosmos configuration saved for Max & Badi!",
                );
                setAiModal(false);
              } catch (err) {
                notify(err.message);
              }
            }}
          >
            <Select
              label="Active AI Engine (AI_MODE)"
              options={[
                { value: "cloud", label: "Cloud AI API (Gemini / OpenAI / Groq)" },
                { value: "kosmos", label: "Kosmos (Local AI)" },
              ]}
              value={aiForm.mode}
              onChange={(e) =>
                setAiForm({ ...aiForm, mode: e.target.value })
              }
            />
            <h3>Kosmos (Local AI)</h3>
            <Field
              label="KOSMOS_BASE_URL (Local Kosmos server URL)"
              value={aiForm.kosmosBaseUrl}
              onChange={(e) =>
                setAiForm({ ...aiForm, kosmosBaseUrl: e.target.value })
              }
              placeholder="http://localhost:11434"
              required
            />
            <Field
              label="KOSMOS_MODEL (Local model name)"
              value={aiForm.kosmosModel}
              onChange={(e) =>
                setAiForm({ ...aiForm, kosmosModel: e.target.value })
              }
              placeholder="kosmos"
              required
            />
            <Field
              label="KOSMOS_API_KEY (optional local auth token)"
              type="password"
              value={aiForm.kosmosApiKey}
              onChange={(e) =>
                setAiForm({ ...aiForm, kosmosApiKey: e.target.value })
              }
              placeholder="Leave blank if your local Kosmos server does not require a token"
            />
            <h3>Cloud AI API</h3>
            <Select
              label="Cloud AI Provider (AI_PROVIDER)"
              options={[
                { value: "gemini", label: "Google Gemini" },
                { value: "openai", label: "OpenAI" },
                { value: "groq", label: "Groq" },
                { value: "openrouter", label: "OpenRouter" },
                { value: "anthropic", label: "Anthropic Claude" },
              ]}
              value={aiForm.provider}
              onChange={(e) => {
                const nextProvider = e.target.value;
                const defaults = {
                  gemini: "gemini-3.5-flash",
                  openai: "gpt-4o-mini",
                  groq: "llama-3.3-70b-versatile",
                  openrouter: "google/gemini-3.5-flash",
                  anthropic: "claude-3-5-haiku-latest",
                };
                setAiForm({
                  ...aiForm,
                  provider: nextProvider,
                  model: defaults[nextProvider] || aiForm.model,
                });
              }}
            />
            <Field
              label="AI_API_KEY (Cloud API Key)"
              type="password"
              value={aiForm.apiKey}
              onChange={(e) =>
                setAiForm({ ...aiForm, apiKey: e.target.value })
              }
              placeholder={
                providers.cloudAiConfigured
                  ? "Already saved in .env (leave blank to keep existing key)"
                  : "Paste your shared API key (e.g. AIza..., sk-..., gsk_...)"
              }
            />
            <Field
              label="AI_MODEL (Cloud Model)"
              value={aiForm.model}
              onChange={(e) =>
                setAiForm({ ...aiForm, model: e.target.value })
              }
              placeholder="gemini-3.5-flash"
            />
            <Field
              label="AI_BASE_URL (optional custom cloud endpoint)"
              value={aiForm.baseUrl}
              onChange={(e) =>
                setAiForm({ ...aiForm, baseUrl: e.target.value })
              }
              placeholder="Leave blank for official provider endpoint"
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setAiModal(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Save Cloud AI & Kosmos settings
              </Button>
            </div>
          </form>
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
