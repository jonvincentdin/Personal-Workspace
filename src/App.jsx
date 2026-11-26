import { Component, useEffect, useRef, useState } from "react";
import {
  HashRouter,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Search,
  Bell,
  Settings as SettingsIcon,
  ChevronLeft,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  X,
  ArrowUpRight,
  Check,
  AlertCircle,
  WifiOff,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  Sparkles,
  Menu,
  CheckSquare,
  Target,
  FileText,
  Utensils,
  Download,
} from "lucide-react";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans/700.css";
import { StoreProvider, useStore } from "./components/Store";
import Startup, { Brand } from "./components/Startup";
import Plan, { TaskDialog } from "./components/Plan";
import Goals from "./components/Goals";
import Workspace, { NewDocument } from "./components/Workspace";
import Editors from "./components/Editors";
import Lifestyle from "./components/Lifestyle";
import Inbox from "./components/Inbox";
import Assistant from "./components/Assistant";
import CompanionMoments from "./components/CompanionMoments";
import {
  buildDailySnapshotMoment,
  buildPendingReminders,
} from "./lib/companionMoments";
import {
  CommandSearch,
  Notifications,
  Settings,
  PrivateVault,
} from "./components/Utilities";
import { emails, navigation, route, slug } from "./data/fixtures";
import { Button, Icon, IconButton, Mascot, Modal, Progress } from "./components/ui";
import { playTap } from "./lib/soundEffects";
import "./styles.css";

class ErrorBoundary extends Component {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <div className="pw-recovery">
        <AlertCircle size={30} />
        <h1>Let’s take a small pause.</h1>
        <p>
          This view ran into a problem. Your saved workspace data is still in
          this browser.
        </p>
        <button onClick={() => window.location.reload()}>
          Reload workspace
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

const SESSION_KEY = "pw_pin_session_expires_at";
const SESSION_DURATION_MS = 15 * 60 * 1000;

function hasValidPinSession() {
  try {
    const expiresAt = Number(localStorage.getItem(SESSION_KEY) || 0);
    return Number.isFinite(expiresAt) && expiresAt > Date.now();
  } catch {
    return false;
  }
}

function startPinSession() {
  try {
    localStorage.setItem(SESSION_KEY, String(Date.now() + SESSION_DURATION_MS));
  } catch {
    // Ignore storage errors
  }
}

function clearPinSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

function getPinResetTokenFromUrl() {
  const searchParams = new URLSearchParams(window.location.search);
  const fromSearch = searchParams.get("pin_reset_token");
  if (fromSearch) return fromSearch;
  const hash = window.location.hash || "";
  const qIndex = hash.indexOf("?");
  if (qIndex !== -1) {
    const hashParams = new URLSearchParams(hash.slice(qIndex + 1));
    const fromHash = hashParams.get("pin_reset_token") || hashParams.get("token");
    if (fromHash) return fromHash;
  }
  return "";
}

function Application() {
  const {
    data,
    setData,
    assistant,
    setAssistant,
    companionActivity,
    setCompanionActivity,
    followCompanion,
    setFollowCompanion,
    toast,
    setToast,
    companionMoment,
    setCompanionMoment,
    undo,
    drafts,
    saveError,
    serverConnected,
    syncState,
    pinConfigured,
    fetchServerWorkspace,
    backgroundDownloads,
    cancelBackgroundDownload,
    dismissBackgroundDownload,
  } = useStore();
  const [reminderQueue, setReminderQueue] = useState([]);
  const startupPrompted = useRef(false);
  const [resetToken, setResetToken] = useState(getPinResetTokenFromUrl);
  const [stage, setStage] = useState(() => {
    if (getPinResetTokenFromUrl()) return "pin-reset";
    if (hasValidPinSession()) return "app";
    clearPinSession();
    return "splash";
  });
  const resumedSession = useRef(stage === "app");
  const pin = useRef(null);
  const [primaryCollapsed, setPrimaryCollapsed] = useState(
    () => data.settings?.collapseSidebarOnStart !== false,
  );
  const [contextCollapsed, setContextCollapsed] = useState(false);
  const [search, setSearch] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [more, setMore] = useState(false);
  const [quick, setQuick] = useState(false);
  const [task, setTask] = useState(false);
  const [newDoc, setNewDoc] = useState(false);
  const [vault, setVault] = useState(false);
  const [systemDark, setSystemDark] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const logoClicks = useRef(0);
  const logoTimer = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const space = location.pathname.split("/")[1];
  const active = Object.keys(navigation).includes(space) ? space : "plan";
  const viewEntries =
    active === "inbox"
      ? [
          { label: "All Inboxes", to: route("inbox", "All Inboxes"), slugKey: "all-inboxes", icon: "All Inboxes" },
          ...(data.driveAccounts || []).map((acc, idx) => {
            const displayName =
              acc.label && !acc.label.includes("@")
                ? acc.label
                : acc.email
                  ? acc.email.split("@")[0]
                  : `Google Account ${idx + 1}`;
            const initials = displayName
              .split(/\s+/)
              .filter(Boolean)
              .map((w) => w[0])
              .slice(0, 2)
              .join("")
              .toUpperCase() || "G";
            return {
              label: displayName,
              to: `/inbox/account-${encodeURIComponent(acc.key)}`,
              slugKey: `account-${acc.key}`,
              icon: "All Inboxes",
              avatar: {
                initials,
                picture: acc.picture || "",
                index: idx + 1,
              },
            };
          }),
          { label: "Unread", to: route("inbox", "Unread"), slugKey: "unread", icon: "Unread" },
          { label: "Attachments", to: route("inbox", "Attachments"), slugKey: "attachments", icon: "Attachments" },
        ]
      : navigation[active].map((v) => ({
          label: v,
          to: route(active, v),
          slugKey: slug(v),
          icon: v,
        }));
  const currentViewSeg = decodeURIComponent(location.pathname.split("/")[2] || "");
  const activeView =
    viewEntries.find((v) => v.slugKey === currentViewSeg)?.label ||
    (space === "settings"
      ? "Settings"
      : location.pathname.includes("/editor/") || location.pathname.includes("/fullscreen/")
        ? "Document editor"
        : viewEntries[0]?.label || "");
  const theme =
    data.profile.theme === "system"
      ? systemDark
        ? "dark"
        : "light"
      : data.profile.theme;
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const change = () => setSystemDark(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    document.title = "Personal Workspace";
  }, []);
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "dark" ? "#121620" : "#FAF9F6");
    }
  }, [theme]);
  useEffect(() => {
    const syncResetTokenFromUrl = () => {
      const token = getPinResetTokenFromUrl();
      if (token) {
        setResetToken(token);
        setStage("pin-reset");
      }
    };
    window.addEventListener("popstate", syncResetTokenFromUrl);
    window.addEventListener("hashchange", syncResetTokenFromUrl);
    return () => {
      window.removeEventListener("popstate", syncResetTokenFromUrl);
      window.removeEventListener("hashchange", syncResetTokenFromUrl);
    };
  }, []);
  useEffect(() => {
    const keys = (e) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        stage === "app"
      ) {
        e.preventDefault();
        setSearch((v) => !v);
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key === "." &&
        stage === "app"
      ) {
        e.preventDefault();
        setAssistant(null);
        setVault(true);
      }
      if (e.key === "Escape") setAssistant(null);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [stage, setAssistant]);
  useEffect(() => {
    if (!Object.keys(drafts).length) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafts]);
  useEffect(() => {
    if (resumedSession.current) {
      resumedSession.current = false;
      fetchServerWorkspace();
    }
  }, [fetchServerWorkspace]);
  useEffect(() => {
    window.__pwSoundEnabled = data.settings?.soundEffects !== false;
  }, [data.settings?.soundEffects]);
  function logo() {
    logoClicks.current++;
    clearTimeout(logoTimer.current);
    if (logoClicks.current >= 5) {
      logoClicks.current = 0;
      setAssistant(null);
      setVault(true);
    } else logoTimer.current = setTimeout(() => (logoClicks.current = 0), 1800);
  }
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "dark" ? "#0f1320" : "#f5f7fc");
    }
  }, [theme]);

  function enter() {
    if (resetToken) {
      setResetToken("");
      const cleanUrl = `${window.location.pathname}#/plan/calendar`;
      window.history.replaceState({}, "", cleanUrl);
    }
    startPinSession();
    setPrimaryCollapsed(data.settings?.collapseSidebarOnStart !== false);
    setContextCollapsed(false);
    setStage("app");
    navigate("/plan/calendar");
    fetchServerWorkspace();
  }
  function lock(which) {
    clearPinSession();
    setAssistant(null);
    setVault(false);
    setSearch(false);
    setNotifications(false);
    setStage(
      which === "pin-unlock" && !pin.current && !pinConfigured
        ? "pin-setup"
        : which,
    );
  }
  const primary = Object.keys(navigation);
  const assistantDog = active === "lifestyle" ? "badi" : "max";
  const unreadEmails = emails.filter((e) => e.unread).length;
  const pendingReminders = buildPendingReminders(data);
  const activeMoment = companionMoment || reminderQueue[0] || null;

  useEffect(() => {
    if (stage !== "app" || startupPrompted.current || data.profile.quiet) return;
    startupPrompted.current = true;
    const queue = buildPendingReminders(data);
    if (queue.length > 0) {
      const id = setTimeout(() => setReminderQueue(queue), 750);
      return () => clearTimeout(id);
    }
  }, [stage, data]);

  function openCheckInOverlay() {
    const queue = buildPendingReminders(data);
    if (queue.length > 0) {
      setCompanionMoment(null);
      setReminderQueue(queue);
    } else {
      setReminderQueue([]);
      setCompanionMoment(buildDailySnapshotMoment(data));
    }
  }

  function closeMoment() {
    if (companionMoment) setCompanionMoment(null);
    else setReminderQueue([]);
  }

  function nextMoment() {
    if (companionMoment) setCompanionMoment(null);
    else setReminderQueue((q) => q.slice(1));
  }

  const saveStatusLabel = data.settings.offline
    ? "Offline"
    : serverConnected
      ? syncState === "synced"
        ? "Saved to Neon"
        : "Sync pending"
      : "Device only";

  const isFullscreenEditor = location.pathname.includes("/workspace/fullscreen/");
  const isEditorRoute = location.pathname.includes("/editor/") || isFullscreenEditor;

  return (
    <div className="pw-root" data-theme={theme}>
      {stage === "app" ? (
        <div
          className={`pw-app ${primaryCollapsed ? "primary-collapsed" : ""} ${contextCollapsed ? "context-collapsed" : ""} ${assistant ? "assistant-open" : ""} ${isEditorRoute ? "editor-route" : ""} ${isFullscreenEditor ? "fullscreen-route" : ""}`}
          data-space={space === "settings" ? "settings" : active}
        >
          <aside className="pw-primary">
            <div className="pw-primary-brand">
              <Brand onClick={logo} />
            </div>
            <div className="pw-primary-scope">
              <span className="pw-personal-dot" /> My personal space
            </div>
            <nav aria-label="Primary workspaces">
              {primary.map((s) => (
                <NavLink
                  key={s}
                  className={
                    active === s && space !== "settings" ? "active" : ""
                  }
                  to={route(s)}
                >
                  <Icon name={s[0].toUpperCase() + s.slice(1)} />
                  <span>{s[0].toUpperCase() + s.slice(1)}</span>
                  {s === "inbox" && unreadEmails > 0 && (
                    <small>{unreadEmails}</small>
                  )}
                </NavLink>
              ))}
            </nav>
            <div className="pw-primary-bottom">
              <div className="pw-device-note">
                <span className="pw-status-dot" />
                <span>
                  {serverConnected && !data.settings.offline
                    ? "Saved to Neon"
                    : "Saved on this device"}
                  <small>
                    {serverConnected && !data.settings.offline
                      ? "Neon Postgres synced"
                      : "Local workspace"}
                  </small>
                </span>
              </div>
              <button
                className={space === "settings" ? "active" : ""}
                onClick={() => navigate("/settings")}
              >
                <SettingsIcon size={18} />
                <span>Settings</span>
              </button>
              <button onClick={() => setPrimaryCollapsed(!primaryCollapsed)}>
                {primaryCollapsed ? (
                  <PanelLeftOpen size={18} />
                ) : (
                  <PanelLeftClose size={18} />
                )}
                <span>Collapse sidebar</span>
              </button>
              <button
                className="pw-profile"
                onClick={() => {
                  navigate("/settings");
                }}
              >
                <div className="pw-avatar">
                  {(data.profile.name || "JD")
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")}
                </div>
                <span>
                  <strong>
                    {(data.profile.name || "Jon").split(" ")[0]}’s workspace
                  </strong>
                  <small>Just for you</small>
                </span>
                <ChevronRight size={15} />
              </button>
            </div>
          </aside>
          <aside className="pw-context">
            <header>
              <div>
                <strong>{active[0].toUpperCase() + active.slice(1)}</strong>
                <p>
                  {active === "plan"
                    ? "A day with a little direction."
                    : active === "goals"
                      ? "Something to look forward to."
                      : active === "workspace"
                        ? "A home for your ideas."
                        : active === "lifestyle"
                          ? "A little everyday care."
                          : "A quiet place to catch up."}
                </p>
              </div>
              <IconButton
                label="Collapse contextual navigation"
                onClick={() => setContextCollapsed(true)}
              >
                <ChevronLeft size={16} />
              </IconButton>
            </header>
            <nav aria-label={`${active} views`}>
              {viewEntries.map((v) => (
                <NavLink key={v.to} to={v.to}>
                  {v.avatar ? (
                    <span
                      className={`pw-subtab-avatar account-${v.avatar.index}`}
                      aria-hidden="true"
                    >
                      {v.avatar.picture ? (
                        <img src={v.avatar.picture} alt="" referrerPolicy="no-referrer" />
                      ) : (
                        v.avatar.initials
                      )}
                    </span>
                  ) : (
                    <Icon name={v.icon} />
                  )}
                  <span>{v.label}</span>
                  {v.label === "Tasks" && (
                    <small>
                      {
                        data.tasks.filter(
                          (t) =>
                            !t.archived &&
                            !["Completed", "Skipped"].includes(t.status),
                        ).length
                      }
                    </small>
                  )}
                  {v.label === "Open Documents" && Object.keys(drafts).length > 0 && (
                    <span className="pw-dirty-dot" />
                  )}
                </NavLink>
              ))}
            </nav>
            <div className="pw-context-footer">
              <div className="pw-small-calendar-icon">
                <Icon name={active[0].toUpperCase() + active.slice(1)} />
              </div>
              <strong>
                {active === "plan"
                  ? "One thing at a time."
                  : active === "goals"
                    ? "Keep a little wonder."
                    : "Make a little room."}
              </strong>
              <p>
                {active === "plan"
                  ? "A plan is a guide, not a race. You’re doing just fine."
                  : "Small things have a way of adding up."}
              </p>
            </div>
          </aside>
          <div
            className={`pw-work-area ${companionActivity ? `spectating phase-${companionActivity.phase}` : ""}`}
          >
            <header className="pw-global-header">
              <div className="pw-breadcrumb">
                {contextCollapsed && (
                  <IconButton
                    label="Expand contextual navigation"
                    onClick={() => setContextCollapsed(false)}
                  >
                    <PanelLeftOpen size={18} />
                  </IconButton>
                )}
                <span>
                  {space === "settings"
                    ? "Personal Workspace"
                    : active[0].toUpperCase() + active.slice(1)}
                </span>
                <ChevronRight size={13} />
                <strong>{activeView}</strong>
              </div>
              <button
                className="pw-global-search"
                onClick={() => setSearch(true)}
              >
                <Search size={16} />
                <span>Search anything</span>
                <kbd>⌘ K</kbd>
              </button>
              <div className="pw-global-utilities">
                <span
                  className={`pw-save-state ${data.settings.offline ? "offline" : ""}`}
                >
                  {data.settings.offline ? (
                    <WifiOff size={14} />
                  ) : (
                    <span className="pw-status-dot" />
                  )}
                  <span>{saveStatusLabel}</span>
                </span>
                <button
                  type="button"
                  className={`pw-pulse-pill ${pendingReminders.length > 0 ? "has-alerts" : ""}`}
                  aria-label="Open Max and Badi check-ins and stats"
                  onClick={openCheckInOverlay}
                >
                  <Sparkles size={15} />
                  <span>
                    {pendingReminders.length > 0
                      ? `${pendingReminders.length} check-in${pendingReminders.length === 1 ? "" : "s"}`
                      : "Pulse"}
                  </span>
                </button>
                <IconButton
                  label="Quick add"
                  className="pw-header-add"
                  onClick={() => {
                    playTap();
                    setQuick(true);
                  }}
                >
                  <Plus size={19} />
                </IconButton>
                <IconButton
                  label="Search workspace"
                  className="pw-mobile-search"
                  onClick={() => setSearch(true)}
                >
                  <Search size={19} />
                </IconButton>
                <div className="pw-notification-anchor">
                  <IconButton
                    label="Notifications"
                    aria-expanded={notifications}
                    aria-haspopup="dialog"
                    onClick={() => setNotifications((v) => !v)}
                  >
                    <Bell size={19} />
                    {(data.activity || []).some((n) => {
                      if (n.read) return false;
                      const m = data.settings?.mutedNotifications || {};
                      if (
                        m.neonSync &&
                        (n.category === "Activity" ||
                          /neon|saved on this device/i.test(n.detail || ""))
                      )
                        return false;
                      if (m.systemAlerts && n.category === "System") return false;
                      if (m.urgentReminders && n.category === "Reminders")
                        return false;
                      return true;
                    }) && <span className="pw-bell-dot" />}
                  </IconButton>
                  {notifications && (
                    <Notifications onClose={() => setNotifications(false)} />
                  )}
                </div>
                <IconButton
                  label="Open menu and settings"
                  className="pw-mobile-menu-btn"
                  onClick={() => setMore(true)}
                >
                  <Menu size={20} />
                  {unreadEmails > 0 && <span className="pw-bell-dot" />}
                </IconButton>
                <button
                  className="pw-avatar small"
                  aria-label="Open profile settings"
                  onClick={() => navigate("/settings")}
                >
                  {(data.profile.name || "JD")
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")}
                </button>
              </div>
            </header>
            {space !== "settings" && !location.pathname.includes("/editor/") && (
              <nav
                className="pw-mobile-context"
                aria-label={`${active} section views`}
              >
                <div className="pw-mobile-pills">
                  {viewEntries.map((v) => (
                    <NavLink
                      key={v.to}
                      to={v.to}
                      className={activeView === v.label ? "active" : ""}
                    >
                      {v.avatar && (
                        <span
                          className={`pw-subtab-avatar account-${v.avatar.index}`}
                          aria-hidden="true"
                        >
                          {v.avatar.picture ? (
                            <img src={v.avatar.picture} alt="" referrerPolicy="no-referrer" />
                          ) : (
                            v.avatar.initials
                          )}
                        </span>
                      )}
                      <span>{v.label}</span>
                      {v.label === "Tasks" &&
                        data.tasks.filter(
                          (t) =>
                            !t.archived &&
                            !["Completed", "Skipped"].includes(t.status),
                        ).length > 0 && (
                          <small>
                            {
                              data.tasks.filter(
                                (t) =>
                                  !t.archived &&
                                  !["Completed", "Skipped"].includes(t.status),
                              ).length
                            }
                          </small>
                        )}
                      {v.label === "Open Documents" &&
                        Object.keys(drafts).length > 0 && (
                          <span className="pw-dirty-dot" />
                        )}
                    </NavLink>
                  ))}
                </div>
              </nav>
            )}
            <div className="pw-body-and-assistant">
              <main className="pw-main" id="pw-main">
                <a className="pw-skip" href="#pw-content">
                  Skip to content
                </a>
                {companionActivity && (
                  <div
                    className={`pw-spectator-hud phase-${companionActivity.phase}`}
                    role="status"
                    aria-live="polite"
                  >
                    <span className="pw-spectator-live-dot" />
                    <Mascot
                      path={companionActivity.mascotPath}
                      alt={companionActivity.dog === "badi" ? "Badi" : "Max"}
                      className="pw-spectator-avatar"
                    />
                    <span className="pw-spectator-text">
                      <strong>
                        {companionActivity.dog === "badi" ? "Badi" : "Max"}
                      </strong>
                      {" · "}
                      {companionActivity.actionLabel}
                    </span>
                    <div className="pw-spectator-actions">
                      {companionActivity.targetPath &&
                        location.pathname !== companionActivity.targetPath && (
                          <button
                            type="button"
                            className="pw-spectator-btn primary"
                            onClick={() =>
                              navigate(companionActivity.targetPath)
                            }
                          >
                            View
                            <ArrowUpRight size={12} />
                          </button>
                        )}
                      <button
                        type="button"
                        className="pw-spectator-btn"
                        title={
                          followCompanion
                            ? "Auto-follow is ON"
                            : "Auto-follow is OFF"
                        }
                        onClick={() => setFollowCompanion((v) => !v)}
                      >
                        {followCompanion ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>
                      <button
                        type="button"
                        className="pw-spectator-btn"
                        aria-label="Dismiss status"
                        onClick={() => setCompanionActivity(null)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                )}
                {saveError && (
                  <div className="pw-error-banner">
                    Browser storage is full or unavailable. Changes remain in
                    memory for this session.
                  </div>
                )}
                {data.settings.offline && (
                  <div className="pw-offline-banner">
                    <WifiOff size={15} /> Offline mode · Local editing stays
                    available.
                  </div>
                )}
                <div id="pw-content" className="pw-content">
                  <Routes>
                    <Route path="/plan/:view" element={<Plan />} />
                    <Route path="/goals/:view" element={<Goals />} />
                    <Route
                      path="/workspace/all-documents"
                      element={<Navigate to="/workspace/app-drive" replace />}
                    />
                    <Route
                      path="/workspace/notes-library"
                      element={<Navigate to="/workspace/app-drive" replace />}
                    />
                    <Route
                      path="/workspace/recent-documents"
                      element={<Navigate to="/workspace/app-drive" replace />}
                    />
                    <Route
                      path="/workspace/open-documents"
                      element={<Navigate to="/workspace/app-drive" replace />}
                    />
                    <Route path="/workspace/editor/:id" element={<Editors />} />
                    <Route path="/workspace/fullscreen/:id" element={<Editors fullscreen />} />
                    <Route path="/workspace/:view" element={<Workspace />} />
                    <Route path="/lifestyle/:view" element={<Lifestyle />} />
                    <Route path="/inbox/:view" element={<Inbox />} />
                    <Route
                      path="/settings"
                      element={
                        <Settings
                          onLock={lock}
                          onReplay={() => setStage("splash")}
                        />
                      }
                    />
                    <Route
                      path="*"
                      element={<Navigate to="/plan/calendar" replace />}
                    />
                  </Routes>
                </div>
              </main>
              <Assistant />
            </div>
          </div>
          {!assistant && !isEditorRoute && (
            <button
              type="button"
              className={`pw-companion-launcher ${pendingReminders.length > 0 ? "has-alerts" : ""}`}
              aria-label={`Ask ${assistantDog === "max" ? "Max" : "Badi"}`}
              title={
                data.profile.quiet
                  ? `Ask ${assistantDog === "max" ? "Max" : "Badi"} (Quiet mode)`
                  : assistantDog === "badi"
                    ? "Ask Badi — Workouts & meals"
                    : "Ask Max — Tasks, notes & plans"
              }
              onClick={() => setAssistant(assistantDog)}
            >
              <Mascot
                path={`${assistantDog}/launchers/${assistantDog}_launcher_${data.profile.quiet || data.settings.offline ? "quiet" : "ready"}_01.png`}
                alt={assistantDog === "max" ? "Max" : "Badi"}
              />
              {pendingReminders.length > 0 && (
                <em className="pw-helper-badge">{pendingReminders.length}</em>
              )}
            </button>
          )}
          <nav className="pw-bottom-nav" aria-label="Mobile workspaces">
            {primary.slice(0, 2).map((s) => (
              <NavLink
                key={s}
                className={active === s && space !== "settings" ? "active" : ""}
                to={route(s)}
              >
                <Icon name={s[0].toUpperCase() + s.slice(1)} />
                <span>{s[0].toUpperCase() + s.slice(1)}</span>
              </NavLink>
            ))}
            <button
              type="button"
              className={`pw-bottom-helper ${assistant ? "active" : ""} ${pendingReminders.length > 0 ? "has-alerts" : ""}`}
              aria-label={`Open ${assistantDog === "badi" ? "Badi" : "Max"} helper`}
              onClick={() => setAssistant(assistant ? null : assistantDog)}
            >
              <span className="pw-bottom-helper-avatar">
                <Mascot
                  path={`${assistantDog}/launchers/${assistantDog}_launcher_${data.profile.quiet || data.settings.offline ? "quiet" : "ready"}_01.png`}
                  alt=""
                />
                {pendingReminders.length > 0 && (
                  <em className="pw-helper-badge">{pendingReminders.length}</em>
                )}
              </span>
              <span>{assistantDog === "badi" ? "Badi" : "Max"}</span>
            </button>
            {primary.slice(2, 4).map((s) => (
              <NavLink
                key={s}
                className={active === s && space !== "settings" ? "active" : ""}
                to={route(s)}
              >
                <Icon name={s[0].toUpperCase() + s.slice(1)} />
                <span>{s[0].toUpperCase() + s.slice(1)}</span>
              </NavLink>
            ))}
          </nav>
          {(backgroundDownloads || []).length > 0 && (
            <div className="pw-background-downloads-dock" role="status" aria-live="polite">
              {backgroundDownloads.map((task) => (
                <div key={task.id} className="pw-bg-download-card">
                  <div className="pw-bg-download-header">
                    <span className="pw-bg-download-title">
                      <Download size={14} />
                      <span>
                        {task.status === "downloading"
                          ? `Downloading offline: ${task.name}`
                          : task.status === "completed"
                            ? `Ready offline: ${task.name}`
                            : `Download failed: ${task.name}`}
                      </span>
                    </span>
                    <span className="pw-bg-download-pct">{task.progress}%</span>
                    <IconButton
                      label={task.status === "downloading" ? "Cancel download" : "Dismiss"}
                      onClick={() =>
                        task.status === "downloading"
                          ? cancelBackgroundDownload(task.id)
                          : dismissBackgroundDownload(task.id)
                      }
                    >
                      <X size={13} />
                    </IconButton>
                  </div>
                  {task.status === "downloading" && (
                    <div className="pw-bg-download-meta">
                      {task.currentName && task.type === "folder" ? (
                        <small>{task.currentName} ({task.current}/{task.total})</small>
                      ) : null}
                      <Progress value={task.progress} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {toast && (
            <div className="pw-toast" role="status">
              <Check size={18} />
              <span>{toast.message}</span>
              {toast.undo && <button onClick={undo}>Undo</button>}
              <IconButton
                label="Dismiss notification"
                onClick={() => setToast(null)}
              >
                <X size={15} />
              </IconButton>
            </div>
          )}
          {search && <CommandSearch onClose={() => setSearch(false)} />}
          {vault && <PrivateVault onClose={() => setVault(false)} />}
          {more && (
            <Modal title="Workspace menu" onClose={() => setMore(false)}>
              <div className="pw-more-menu">
                {[
                  {
                    label: "Inbox",
                    sub:
                      unreadEmails > 0
                        ? `${unreadEmails} unread messages`
                        : "Read-only mail & attachments",
                    icon: Mail,
                    fn: () => navigate("/inbox/all-inboxes"),
                  },
                  {
                    label: "Search everything",
                    sub: "Jump to any task, note, goal, or screen",
                    icon: Search,
                    fn: () => setSearch(true),
                  },
                  {
                    label: "Settings & appearance",
                    sub: "Theme, Neon sync, connected apps & PIN",
                    icon: SettingsIcon,
                    fn: () => navigate("/settings"),
                  },
                  {
                    label: "Private Vault",
                    sub: "PIN + passphrase encrypted personal entries",
                    icon: LockKeyhole,
                    fn: () => setVault(true),
                  },
                  {
                    label: "Lock session",
                    sub: "Return to the PIN lock screen",
                    icon: EyeOff,
                    fn: null,
                  },
                ].map(({ label, sub, icon: Glyph, fn }) => (
                  <button
                    key={label}
                    className="pw-more-item"
                    onClick={() => {
                      setMore(false);
                      if (fn) fn();
                      else lock("pin-unlock");
                    }}
                  >
                    <span className="pw-more-icon">
                      <Glyph size={18} />
                    </span>
                    <span className="pw-more-copy">
                      <strong>{label}</strong>
                      <small>{sub}</small>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </div>
            </Modal>
          )}
          {quick && (
            <Modal
              title={`Add to ${active[0].toUpperCase() + active.slice(1)}`}
              onClose={() => setQuick(false)}
            >
              <div className="pw-quick-add">
                <p className="pw-quick-sub">
                  Actions available in {active[0].toUpperCase() + active.slice(1)}.
                </p>
                <div className="pw-quick-grid">
                  {(active === "workspace"
                    ? [
                        [
                          "New document",
                          "Note, DOCX, XLSX, MD, or JSON",
                          FileText,
                          "tone-workspace",
                          () => setNewDoc(true),
                        ],
                        [
                          "New folder",
                          "Organize your App Drive",
                          Plus,
                          "tone-workspace",
                          () =>
                            window.dispatchEvent(
                              new CustomEvent("pw:workspace-action", { detail: "new-folder" }),
                            ),
                        ],
                        [
                          "Import files",
                          "Images, documents, PDFs & media",
                          Download,
                          "tone-workspace",
                          () =>
                            window.dispatchEvent(
                              new CustomEvent("pw:workspace-action", { detail: "import-files" }),
                            ),
                        ],
                        [
                          "Link cloud video",
                          "Stream from Google Drive or URL",
                          ArrowUpRight,
                          "tone-workspace",
                          () =>
                            window.dispatchEvent(
                              new CustomEvent("pw:workspace-action", { detail: "cloud-video" }),
                            ),
                        ],
                      ]
                    : active === "plan"
                      ? [
                          [
                            "New task",
                            "Add to your schedule",
                            CheckSquare,
                            "tone-plan",
                            () => setTask(true),
                          ],
                          [
                            "New project",
                            "Build a step-by-step chain",
                            Target,
                            "tone-plan",
                            () => navigate("/plan/projects"),
                          ],
                          [
                            "New routine",
                            "Create a repeatable habit",
                            Sparkles,
                            "tone-plan",
                            () => navigate("/plan/routines"),
                          ],
                        ]
                      : active === "goals"
                        ? [
                            [
                              "New goal",
                              "Add to your bucket list",
                              Target,
                              "tone-goals",
                              () => navigate("/goals/bucket-list"),
                            ],
                          ]
                        : active === "lifestyle"
                          ? [
                              [
                                "Log meal",
                                "Track calories & protein",
                                Utensils,
                                "tone-lifestyle",
                                () => navigate("/lifestyle/nutrition"),
                              ],
                              [
                                "Start workout",
                                "Open your workout presets",
                                Sparkles,
                                "tone-lifestyle",
                                () => navigate("/lifestyle/workouts"),
                              ],
                              [
                                "Log measurement",
                                "Update weight & BMI",
                                Check,
                                "tone-lifestyle",
                                () => navigate("/lifestyle/measurements"),
                              ],
                            ]
                          : [
                              [
                                "Task",
                                "Add to your schedule",
                                CheckSquare,
                                "tone-plan",
                                () => setTask(true),
                              ],
                              [
                                "Document",
                                "Note, doc, or sheet",
                                FileText,
                                "tone-workspace",
                                () => setNewDoc(true),
                              ],
                            ]
                  ).map(([label, sub, Glyph, tone, fn]) => (
                    <button
                      key={label}
                      type="button"
                      className={`pw-quick-card ${tone}`}
                      onClick={() => {
                        setQuick(false);
                        fn();
                      }}
                    >
                      <span className="pw-quick-icon">
                        <Glyph size={20} />
                      </span>
                      <span className="pw-quick-copy">
                        <strong>{label}</strong>
                        <small>{sub}</small>
                      </span>
                      <span className="pw-quick-arrow" aria-hidden="true">
                        <ArrowUpRight size={16} />
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="pw-quick-helper"
                  onClick={() => {
                    setQuick(false);
                    setAssistant(assistantDog);
                  }}
                >
                  <Mascot
                    path={`${assistantDog}/launchers/${assistantDog}_launcher_ready_01.png`}
                    alt={assistantDog === "badi" ? "Badi" : "Max"}
                    className="pw-quick-helper-art"
                  />
                  <span className="pw-quick-copy">
                    <strong>Ask {assistantDog === "badi" ? "Badi" : "Max"} instead</strong>
                    <small>
                      {assistantDog === "badi"
                        ? "Log meals, BMI, or start a workout by chatting"
                        : "Add one or multiple tasks in a single message"}
                    </small>
                  </span>
                  <ChevronRight size={18} />
                </button>
              </div>
            </Modal>
          )}
          {task && <TaskDialog onClose={() => setTask(false)} />}
          {newDoc && <NewDocument onClose={() => setNewDoc(false)} />}
          <CompanionMoments
            moment={activeMoment}
            queueCount={companionMoment ? 1 : reminderQueue.length}
            onClose={closeMoment}
            onNext={nextMoment}
            onOpenAssistant={(dog) => setAssistant(dog)}
            onMarkAllRead={() =>
              setData((d) => ({
                ...d,
                activity: (d.activity || []).map((n) => ({ ...n, read: true })),
              }))
            }
          />
        </div>
      ) : stage === "expired" ? (
        <div className="pw-session-expired">
          <Brand onClick={() => setStage("welcome")} />
          <h1>A little pause.</h1>
          <p>
            Your session has locked due to inactivity. Your workspace records
            remain safely stored.
          </p>
          <Button
            kind="primary"
            onClick={() =>
              setStage(
                pin.current || pinConfigured ? "pin-unlock" : "pin-setup",
              )
            }
          >
            Return through PIN
          </Button>
          <Button onClick={() => setStage("welcome")}>Switch user</Button>
        </div>
      ) : (
        <Startup
          key={`${stage}-${resetToken || "default"}`}
          initial={stage}
          resetToken={resetToken}
          onClearResetToken={() => {
            setResetToken("");
            window.history.replaceState({}, "", window.location.pathname);
          }}
          onEnter={enter}
          pinRef={pin}
        />
      )}
    </div>
  );
}

export default function PersonalWorkspace() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <StoreProvider>
          <Application />
        </StoreProvider>
      </HashRouter>
    </ErrorBoundary>
  );
}
