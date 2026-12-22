import { Component, useEffect, useMemo, useRef, useState } from "react";
import {
  HashRouter,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Search,
  Bell,
  Settings as SettingsIcon,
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
  Activity,
} from "lucide-react";
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import { StoreProvider, useStore } from "./components/Store";
import Startup, { Brand } from "./components/Startup";
import Plan, { TaskDialog } from "./components/Plan";
import { isPersonalTask } from "./components/plan/planHelpers";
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
import { Button, Icon, IconButton, Modal, Progress } from "./components/ui";
import { playTap, setSoundEnabled } from "./lib/soundEffects";
import {
  FADE_FAST,
  NativeMotionRoot,
  PAGE_TRANSITION,
  SPRING_SHEET,
} from "./lib/motion";
import "./styles/index.css";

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

function buildSpaceEntries(spaceKey, driveAccounts) {
  if (spaceKey === "inbox") {
    return [
      {
        label: "All Inboxes",
        to: route("inbox", "All Inboxes"),
        slugKey: "all-inboxes",
        icon: "All Inboxes",
      },
      ...(driveAccounts || []).map((acc, idx) => {
        const displayName =
          acc.label && !acc.label.includes("@")
            ? acc.label
            : acc.email
              ? acc.email.split("@")[0]
              : `Google Account ${idx + 1}`;
        const initials =
          displayName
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
      {
        label: "Unread",
        to: route("inbox", "Unread"),
        slugKey: "unread",
        icon: "Unread",
      },
      {
        label: "Attachments",
        to: route("inbox", "Attachments"),
        slugKey: "attachments",
        icon: "Attachments",
      },
    ];
  }
  return (navigation[spaceKey] || []).map((v) => ({
    label: spaceKey === "workspace" && v === "App Drive" ? "Library" : v,
    to: route(spaceKey, v),
    slugKey: slug(v),
    icon: v,
  }));
}

function Application() {
  const {
    data,
    setData,
    assistant,
    setAssistant,
    bringDocumentsToAssistant,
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

  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => data.settings?.collapseSidebarOnStart === true,
  );
  const [search, setSearch] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [more, setMore] = useState(false);
  const [mobileSubtabsOpen, setMobileSubtabsOpen] = useState(false);
  const subtabTouchStartX = useRef(null);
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
  const activeSpaceLabel =
    active === "workspace" ? "Library" : active[0].toUpperCase() + active.slice(1);
  const primary = Object.keys(navigation);
  const assistantContextKey = active === "lifestyle" ? "badi" : "max";
  const isFullscreenEditor = location.pathname.includes("/workspace/fullscreen/");
  const isEditorRoute =
    location.pathname.includes("/editor/") || isFullscreenEditor;
  const editorMatch = location.pathname.match(
    /^\/workspace\/(?:editor|fullscreen)\/([^/?#]+)/,
  );
  const editorFileId = editorMatch ? editorMatch[1] : null;

  const [expandedSpaces, setExpandedSpaces] = useState({});

  const spaceEntriesMap = useMemo(() => {
    const entries = {};
    for (const s of Object.keys(navigation)) {
      entries[s] = buildSpaceEntries(s, data.driveAccounts);
    }
    return entries;
  }, [data.driveAccounts]);

  const viewEntries = spaceEntriesMap[active] || [];
  const currentViewSeg = decodeURIComponent(
    location.pathname.split("/")[2] || "",
  );
  const activeView =
    viewEntries.find((v) => v.slugKey === currentViewSeg)?.label ||
    (space === "settings"
      ? "Settings"
      : location.pathname.includes("/editor/") ||
          location.pathname.includes("/fullscreen/")
        ? "Document editor"
        : viewEntries[0]?.label || "");

  const theme =
    data.profile.theme === "system"
      ? systemDark
        ? "dark"
        : "light"
      : data.profile.theme;

  useEffect(() => {
    setSoundEnabled(data.settings?.soundEffects === true);
  }, [data.settings?.soundEffects]);

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const change = () => setSystemDark(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    document.title = "Folio";
  }, []);

  // Keep PIN session alive while the user is actively using the app; expire only after 15 min of inactivity.
  useEffect(() => {
    if (stage !== "app") return undefined;
    startPinSession();
    let lastTouched = Date.now();
    const touchSession = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastTouched < 30_000) return;
      lastTouched = now;
      startPinSession();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart", "focus"];
    for (const ev of events) {
      window.addEventListener(ev, touchSession, { passive: true });
    }
    document.addEventListener("visibilitychange", touchSession);
    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, touchSession);
      }
      document.removeEventListener("visibilitychange", touchSession);
    };
  }, [stage]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "dark" ? "#111215" : "#F7F7F9");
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
      if (stage !== "app") return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((v) => !v);
        return;
      }
      if (mod && e.key.toLowerCase() === "j") {
        e.preventDefault();
        if (assistant) {
          setAssistant(null);
          window.dispatchEvent(
            new CustomEvent("pw:editor-inspector-sync", { detail: { action: "close-ai" } }),
          );
        } else {
          if (isEditorRoute && editorFileId) {
            bringDocumentsToAssistant([editorFileId], assistantContextKey);
          } else {
            setAssistant(assistantContextKey);
          }
          window.dispatchEvent(
            new CustomEvent("pw:editor-inspector-sync", { detail: { action: "open-ai" } }),
          );
        }
        return;
      }
      if (mod && e.key === "\\") {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
        return;
      }
      if (mod && e.shiftKey && e.key === ".") {
        e.preventDefault();
        setAssistant(null);
        setVault(true);
        return;
      }
      if (e.key === "Escape") {
        setAssistant(null);
        setMobileSubtabsOpen(false);
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [
    stage,
    assistant,
    setAssistant,
    bringDocumentsToAssistant,
    assistantContextKey,
    isEditorRoute,
    editorFileId,
  ]);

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

  function logo() {
    logoClicks.current++;
    clearTimeout(logoTimer.current);
    if (logoClicks.current >= 5) {
      logoClicks.current = 0;
      setAssistant(null);
      setVault(true);
    } else {
      logoTimer.current = setTimeout(() => (logoClicks.current = 0), 1800);
    }
  }

  function enter() {
    if (resetToken) {
      setResetToken("");
      const cleanUrl = `${window.location.pathname}#/plan/today`;
      window.history.replaceState({}, "", cleanUrl);
    }
    startPinSession();
    setSidebarCollapsed(data.settings?.collapseSidebarOnStart === true);
    setStage("app");
    navigate("/plan/today");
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

  const unreadEmails = emails.filter((e) => e.unread).length;
  const openTasksCount = (data.tasks || []).filter(
    (t) =>
      !t.archived &&
      !["Completed", "Skipped"].includes(t.status) &&
      isPersonalTask(t, data.projects || []),
  ).length;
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
        ? "Synced"
        : "Syncing"
      : "Local";

  const hasUnreadNotifications = (data.activity || []).some((n) => {
    if (n.read) return false;
    const m = data.settings?.mutedNotifications || {};
    if (
      m.neonSync &&
      (n.category === "Activity" ||
        /neon|saved on this device/i.test(n.detail || ""))
    )
      return false;
    if (m.systemAlerts && n.category === "System") return false;
    if (m.urgentReminders && n.category === "Reminders") return false;
    return true;
  });

  function toggleFolioAi() {
    if (assistant) {
      setAssistant(null);
      window.dispatchEvent(
        new CustomEvent("pw:editor-inspector-sync", { detail: { action: "close-ai" } }),
      );
      return;
    }
    if (isEditorRoute && editorFileId) {
      bringDocumentsToAssistant([editorFileId], assistantContextKey);
    } else {
      setAssistant(assistantContextKey);
    }
    window.dispatchEvent(
      new CustomEvent("pw:editor-inspector-sync", { detail: { action: "open-ai" } }),
    );
  }

  const userInitials = (data.profile.name || "PS")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="pw-root" data-theme={theme}>
      {stage === "app" ? (
        <div
          className={`pw-app ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${assistant ? "assistant-open" : ""} ${isEditorRoute ? "editor-route" : ""} ${isFullscreenEditor ? "fullscreen-route" : ""}`}
          data-space={space === "settings" ? "settings" : active}
        >
          {/* Single Unified Translucent macOS Sidebar */}
          <aside className="pw-sidebar" aria-label="Workspace navigation">
            <div className="pw-sidebar-top">
              <Brand onClick={logo} />
              <IconButton
                label="Collapse sidebar (⌘\)"
                onClick={() => setSidebarCollapsed(true)}
              >
                <PanelLeftClose size={16} />
              </IconButton>
            </div>

            <button
              type="button"
              className="pw-sidebar-search"
              onClick={() => setSearch(true)}
            >
              <Search size={14} />
              <span>Search…</span>
              <kbd>⌘K</kbd>
            </button>

            <nav className="pw-sidebar-nav" aria-label="Primary workspaces">
              {primary.map((s) => {
                const isExpanded = expandedSpaces[s] ?? s === active;
                const isSpaceActive = active === s && space !== "settings";
                const entries = spaceEntriesMap[s] || [];
                const title =
                  s === "workspace" ? "Library" : s[0].toUpperCase() + s.slice(1);
                return (
                  <div className="pw-nav-group" key={s}>
                    <div className="pw-nav-group-head">
                      <NavLink
                        to={route(s)}
                        className={`pw-nav-group-link ${isSpaceActive ? "active" : ""}`}
                        onClick={() =>
                          setExpandedSpaces((prev) => ({ ...prev, [s]: true }))
                        }
                      >
                        <Icon name={title} size={15} />
                        <span>{title}</span>
                        {s === "inbox" && unreadEmails > 0 && (
                          <small className="pw-nav-count">{unreadEmails}</small>
                        )}
                      </NavLink>
                      <button
                        type="button"
                        className={`pw-nav-chevron ${isExpanded ? "expanded" : ""}`}
                        aria-label={`${isExpanded ? "Collapse" : "Expand"} ${title}`}
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedSpaces((prev) => ({
                            ...prev,
                            [s]: !(prev[s] ?? s === active),
                          }))
                        }
                      >
                        <ChevronRight size={13} />
                      </button>
                    </div>
                    {isExpanded && (
                      <div className="pw-nav-children" role="group" aria-label={`${title} views`}>
                        {entries.map((v) => (
                          <NavLink
                            key={v.to}
                            to={v.to}
                            className={({ isActive }) =>
                              `pw-nav-sublink ${isActive ? "active" : ""}`
                            }
                          >
                            {v.avatar ? (
                              <span
                                className={`pw-subtab-avatar account-${v.avatar.index}`}
                                aria-hidden="true"
                              >
                                {v.avatar.picture ? (
                                  <img
                                    src={v.avatar.picture}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  v.avatar.initials
                                )}
                              </span>
                            ) : (
                              <Icon name={v.icon} size={14} />
                            )}
                            <span>{v.label}</span>
                            {v.label === "Tasks" && openTasksCount > 0 && (
                              <small className="pw-nav-count">{openTasksCount}</small>
                            )}
                            {v.label === "Open Documents" &&
                              Object.keys(drafts).length > 0 && (
                                <span className="pw-dirty-dot" />
                              )}
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            <div className="pw-sidebar-footer">
              <div className="pw-sidebar-status">
                <span
                  className={`pw-status-dot ${
                    data.settings.offline
                      ? "offline"
                      : serverConnected && syncState !== "synced"
                        ? "pending"
                        : ""
                  }`}
                />
                <span>
                  {data.settings.offline
                    ? "Offline mode"
                    : serverConnected
                      ? syncState === "synced"
                        ? "Synced with Neon"
                        : "Sync pending…"
                      : "Saved on this device"}
                </span>
              </div>
              <div className="pw-sidebar-footer-actions">
                <button
                  type="button"
                  className={`pw-sidebar-footer-btn ${space === "settings" ? "active" : ""}`}
                  onClick={() => navigate("/settings")}
                >
                  <SettingsIcon size={15} />
                  <span>Settings</span>
                </button>
                <IconButton
                  label="Lock session"
                  onClick={() => lock("pin-unlock")}
                >
                  <LockKeyhole size={15} />
                </IconButton>
              </div>
            </div>
          </aside>

          {/* Main Work Area */}
          <div
            className={`pw-work-area ${companionActivity ? `spectating phase-${companionActivity.phase}` : ""}`}
          >
            <header className="pw-global-header">
              <div className="pw-toolbar-left">
                {sidebarCollapsed && (
                  <IconButton
                    label="Show sidebar (⌘\)"
                    className="pw-sidebar-toggle-desktop"
                    onClick={() => setSidebarCollapsed(false)}
                  >
                    <PanelLeftOpen size={17} />
                  </IconButton>
                )}
                <div className="pw-breadcrumb">
                  {isEditorRoute ? (
                    <button
                      type="button"
                      className="pw-breadcrumb-link"
                      onClick={() => navigate("/workspace/app-drive")}
                    >
                      Library
                    </button>
                  ) : (
                    <span>
                      {space === "settings"
                        ? "Folio"
                        : active === "workspace"
                          ? "Library"
                          : active[0].toUpperCase() + active.slice(1)}
                    </span>
                  )}
                  <ChevronRight size={13} />
                  <strong>{activeView}</strong>
                </div>
              </div>

              <div className="pw-global-utilities">
                <button
                  type="button"
                  className={`pw-sync-pill ${data.settings.offline ? "offline" : ""}`}
                  onClick={() => navigate("/settings")}
                  title="Sync status & settings"
                >
                  {data.settings.offline ? (
                    <WifiOff size={13} />
                  ) : (
                    <span
                      className={`pw-status-dot ${
                        serverConnected && syncState !== "synced" ? "pending" : ""
                      }`}
                    />
                  )}
                  <span>{saveStatusLabel}</span>
                </button>

                <button
                  type="button"
                  className={`pw-pulse-pill ${pendingReminders.length > 0 ? "has-alerts" : ""}`}
                  aria-label="Open daily check-ins and stats"
                  onClick={openCheckInOverlay}
                >
                  <Activity size={14} />
                  <span>
                    {pendingReminders.length > 0
                      ? `${pendingReminders.length} due`
                      : "Today"}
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
                  <Plus size={18} />
                </IconButton>

                <IconButton
                  label="Search workspace (⌘K)"
                  className="pw-mobile-search"
                  onClick={() => setSearch(true)}
                >
                  <Search size={17} />
                </IconButton>

                <div className="pw-notification-anchor">
                  <IconButton
                    label="Notifications"
                    aria-expanded={notifications}
                    aria-haspopup="dialog"
                    onClick={() => setNotifications((v) => !v)}
                  >
                    <Bell size={17} />
                    {hasUnreadNotifications && <span className="pw-bell-dot" />}
                  </IconButton>
                  {notifications && (
                    <Notifications onClose={() => setNotifications(false)} />
                  )}
                </div>

                {!isEditorRoute && (
                  <button
                    type="button"
                    className={`pw-ai-toggle ${assistant ? "active" : ""}`}
                    aria-label="Toggle Folio AI (⌘J)"
                    aria-pressed={Boolean(assistant)}
                    onClick={toggleFolioAi}
                  >
                    <Sparkles size={14} />
                    <span>Folio AI</span>
                    <kbd className="pw-kbd">⌘J</kbd>
                  </button>
                )}

                <IconButton
                  label="Open menu and settings"
                  className="pw-mobile-menu-btn"
                  onClick={() => setMore(true)}
                >
                  <Menu size={18} />
                  {unreadEmails > 0 && <span className="pw-bell-dot" />}
                </IconButton>

                <button
                  type="button"
                  className="pw-avatar small"
                  aria-label="Open profile settings"
                  onClick={() => navigate("/settings")}
                >
                  {userInitials}
                </button>
              </div>
            </header>

            {/* Mobile-Only Floating Middle-Left Edge Notch & Liquid Glass Subtabs Capsule */}
            {space !== "settings" && !isEditorRoute && viewEntries.length > 0 && (
              <>
                {!mobileSubtabsOpen && (
                  <div className="pw-subtab-edge-anchor">
                    <button
                      type="button"
                      className="pw-subtab-edge-handle"
                      aria-label={`Open ${activeSpaceLabel} subtabs`}
                      aria-expanded={false}
                      onClick={() => {
                        playTap();
                        setMobileSubtabsOpen(true);
                      }}
                      onTouchStart={(e) => {
                        subtabTouchStartX.current =
                          e.touches?.[0]?.clientX ?? null;
                      }}
                      onTouchMove={(e) => {
                        if (subtabTouchStartX.current == null) return;
                        const x =
                          e.touches?.[0]?.clientX ?? subtabTouchStartX.current;
                        if (x - subtabTouchStartX.current > 20) {
                          subtabTouchStartX.current = null;
                          playTap();
                          setMobileSubtabsOpen(true);
                        }
                      }}
                      onTouchEnd={() => {
                        subtabTouchStartX.current = null;
                      }}
                    >
                      <span className="pw-subtab-edge-bar" aria-hidden="true" />
                    </button>
                  </div>
                )}

                <AnimatePresence>
                  {mobileSubtabsOpen && (
                    <div className="pw-subtab-popup-layer">
                      <motion.div
                        key="pw-subtab-backdrop"
                        className="pw-subtab-popup-backdrop"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={FADE_FAST}
                        onClick={() => setMobileSubtabsOpen(false)}
                        aria-hidden="true"
                      />
                      <motion.nav
                        key="pw-subtab-popup"
                        className="pw-subtab-popup"
                        aria-label={`${activeSpaceLabel} subtabs`}
                        initial={{ opacity: 0, x: -16, scale: 0.9 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -12, scale: 0.92 }}
                        transition={SPRING_SHEET}
                        onTouchStart={(e) => {
                          subtabTouchStartX.current =
                            e.touches?.[0]?.clientX ?? null;
                        }}
                        onTouchMove={(e) => {
                          if (subtabTouchStartX.current == null) return;
                          const x =
                            e.touches?.[0]?.clientX ?? subtabTouchStartX.current;
                          if (subtabTouchStartX.current - x > 26) {
                            subtabTouchStartX.current = null;
                            setMobileSubtabsOpen(false);
                          }
                        }}
                        onTouchEnd={() => {
                          subtabTouchStartX.current = null;
                        }}
                      >
                        <div className="pw-subtab-popup-list">
                          {viewEntries.map((v) => (
                            <NavLink
                              key={v.to}
                              to={v.to}
                              className={activeView === v.label ? "active" : ""}
                              onClick={() => {
                                playTap();
                                setMobileSubtabsOpen(false);
                              }}
                            >
                              {v.avatar ? (
                                <span
                                  className={`pw-subtab-avatar account-${v.avatar.index}`}
                                  aria-hidden="true"
                                >
                                  {v.avatar.picture ? (
                                    <img
                                      src={v.avatar.picture}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    v.avatar.initials
                                  )}
                                </span>
                              ) : (
                                <Icon name={v.label} size={15} />
                              )}
                              <span className="pw-subtab-popup-label">
                                {v.label}
                              </span>
                              {v.label === "Tasks" && openTasksCount > 0 && (
                                <small className="pw-subtab-popup-count pw-tabular">
                                  {openTasksCount}
                                </small>
                              )}
                              {v.label === "Open Documents" &&
                                Object.keys(drafts).length > 0 && (
                                  <span className="pw-dirty-dot" />
                                )}
                            </NavLink>
                          ))}
                        </div>
                      </motion.nav>
                    </div>
                  )}
                </AnimatePresence>
              </>
            )}

            <div className="pw-body-and-assistant">
              <main className="pw-main" id="pw-main">
                <a className="pw-skip" href="#pw-content">
                  Skip to content
                </a>

                {/* Minimal Native Live-Activity Pill (zero mascot imagery) */}
                {companionActivity && (
                  <div
                    className={`pw-spectator-hud phase-${companionActivity.phase}`}
                    role="status"
                    aria-live="polite"
                  >
                    <span className="pw-spectator-live-dot" />
                    <span className="pw-spectator-icon" aria-hidden="true">
                      <Sparkles size={14} />
                    </span>
                    <span className="pw-spectator-text">
                      <strong>Folio AI</strong>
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
                  <motion.div
                    key={location.pathname}
                    initial={PAGE_TRANSITION.initial}
                    animate={PAGE_TRANSITION.animate}
                    transition={PAGE_TRANSITION.transition}
                  >
                    <Routes location={location}>
                        <Route
                          path="/plan/calendar"
                          element={<Navigate to="/plan/today" replace />}
                        />
                        <Route
                          path="/plan/routines"
                          element={<Navigate to="/plan/tasks" replace />}
                        />
                        <Route
                          path="/plan/automations"
                          element={<Navigate to="/plan/tasks" replace />}
                        />
                        <Route
                          path="/plan/history"
                          element={<Navigate to="/plan/tasks?view=completed" replace />}
                        />
                        <Route path="/plan/:view" element={<Plan />} />
                        <Route
                          path="/goals/bucket-list"
                          element={<Navigate to="/goals/all-goals" replace />}
                        />
                        <Route
                          path="/goals/in-progress"
                          element={
                            <Navigate
                              to="/goals/all-goals?stage=in-progress"
                              replace
                            />
                          }
                        />
                        <Route
                          path="/goals/milestones"
                          element={
                            <Navigate
                              to="/goals/all-goals?view=roadmap"
                              replace
                            />
                          }
                        />
                        <Route
                          path="/goals/completed"
                          element={
                            <Navigate
                              to="/goals/all-goals?stage=achieved"
                              replace
                            />
                          }
                        />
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
                        <Route
                          path="/workspace/fullscreen/:id"
                          element={<Editors fullscreen />}
                        />
                        <Route path="/workspace/:view" element={<Workspace />} />
                        <Route path="/lifestyle/:view" element={<Lifestyle />} />
                        <Route path="/inbox/:view" element={<Inbox />} />
                        <Route
                          path="/settings"
                          element={<Settings onLock={lock} />}
                        />
                        <Route
                          path="*"
                          element={<Navigate to="/plan/today" replace />}
                        />
                      </Routes>
                    </motion.div>
                </div>
              </main>
              <Assistant />
            </div>
          </div>

          {/* Mobile Bottom Navigation (Super Tabs — Kept As-Is) */}
          <nav className="pw-bottom-nav" aria-label="Mobile workspaces">
            {primary.slice(0, 2).map((s) => (
              <NavLink
                key={s}
                className={active === s && space !== "settings" ? "active" : ""}
                to={route(s)}
                onClick={() => setMobileSubtabsOpen(false)}
              >
                <Icon name={s[0].toUpperCase() + s.slice(1)} size={18} />
                <span>{s[0].toUpperCase() + s.slice(1)}</span>
              </NavLink>
            ))}
            <button
              type="button"
              className={assistant ? "active" : ""}
              aria-label="Toggle Folio AI"
              onClick={() => {
                setMobileSubtabsOpen(false);
                toggleFolioAi();
              }}
            >
              <Sparkles size={18} />
              {pendingReminders.length > 0 && (
                <em className="pw-bottom-ai-badge">{pendingReminders.length}</em>
              )}
              <span>Folio AI</span>
            </button>
            {primary.slice(2, 4).map((s) => {
              const mobileLabel =
                s === "workspace" ? "Library" : s[0].toUpperCase() + s.slice(1);
              return (
                <NavLink
                  key={s}
                  className={active === s && space !== "settings" ? "active" : ""}
                  to={route(s)}
                  onClick={() => setMobileSubtabsOpen(false)}
                >
                  <Icon name={mobileLabel} size={18} />
                  <span>{mobileLabel}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Background Downloads Dock */}
          {(backgroundDownloads || []).length > 0 && (
            <div
              className="pw-background-downloads-dock"
              role="status"
              aria-live="polite"
            >
              {backgroundDownloads.map((taskItem) => (
                <div key={taskItem.id} className="pw-bg-download-card">
                  <div className="pw-bg-download-header">
                    <span className="pw-bg-download-title">
                      <Download size={14} />
                      <span>
                        {taskItem.status === "downloading"
                          ? `Downloading offline: ${taskItem.name}`
                          : taskItem.status === "completed"
                            ? `Ready offline: ${taskItem.name}`
                            : `Download failed: ${taskItem.name}`}
                      </span>
                    </span>
                    <span className="pw-bg-download-pct">
                      {taskItem.progress}%
                    </span>
                    <IconButton
                      label={
                        taskItem.status === "downloading"
                          ? "Cancel download"
                          : "Dismiss"
                      }
                      onClick={() =>
                        taskItem.status === "downloading"
                          ? cancelBackgroundDownload(taskItem.id)
                          : dismissBackgroundDownload(taskItem.id)
                      }
                    >
                      <X size={13} />
                    </IconButton>
                  </div>
                  {taskItem.status === "downloading" && (
                    <div className="pw-bg-download-meta">
                      {taskItem.currentName && taskItem.type === "folder" ? (
                        <small>
                          {taskItem.currentName} ({taskItem.current}/
                          {taskItem.total})
                        </small>
                      ) : null}
                      <Progress value={taskItem.progress} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Toast */}
          {toast && (
            <div className="pw-toast" role="status">
              <Check size={16} />
              <span>{toast.message}</span>
              {toast.undo && (
                <button type="button" onClick={undo}>
                  Undo
                </button>
              )}
              <IconButton
                label="Dismiss notification"
                onClick={() => setToast(null)}
              >
                <X size={14} />
              </IconButton>
            </div>
          )}

          {search && (
            <CommandSearch
              onClose={() => setSearch(false)}
              onToggleAi={toggleFolioAi}
            />
          )}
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
                    label: "Folio AI",
                    sub: "Ask or propose actions for this page (⌘J)",
                    icon: Sparkles,
                    fn: () => {
                      if (!assistant) toggleFolioAi();
                    },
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
                    type="button"
                    className="pw-more-item"
                    onClick={() => {
                      setMore(false);
                      if (fn) fn();
                      else lock("pin-unlock");
                    }}
                  >
                    <span className="pw-more-icon">
                      <Glyph size={17} />
                    </span>
                    <span className="pw-more-copy">
                      <strong>{label}</strong>
                      <small>{sub}</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            </Modal>
          )}

          {quick && (
            <Modal
              title={`Add to ${activeSpaceLabel}`}
              onClose={() => setQuick(false)}
            >
              <div className="pw-quick-add">
                <p className="pw-quick-sub">
                  Quick actions in {activeSpaceLabel}.
                </p>
                <div className="pw-quick-grid">
                  {(active === "workspace"
                    ? [
                        [
                          "New document",
                          "Note, DOCX, XLSX, MD, or JSON",
                          FileText,
                          () => setNewDoc(true),
                        ],
                        [
                          "New folder",
                          "Organize your Library",
                          Plus,
                          () =>
                            window.dispatchEvent(
                              new CustomEvent("pw:workspace-action", {
                                detail: "new-folder",
                              }),
                            ),
                        ],
                        [
                          "Import files",
                          "Images, documents, PDFs & media",
                          Download,
                          () =>
                            window.dispatchEvent(
                              new CustomEvent("pw:workspace-action", {
                                detail: "import-files",
                              }),
                            ),
                        ],
                        [
                          "Link cloud video",
                          "Stream from Google Drive or URL",
                          ArrowUpRight,
                          () =>
                            window.dispatchEvent(
                              new CustomEvent("pw:workspace-action", {
                                detail: "cloud-video",
                              }),
                            ),
                        ],
                      ]
                    : active === "plan"
                      ? [
                          [
                            "New task",
                            "Add to your schedule",
                            CheckSquare,
                            () => setTask(true),
                          ],
                          [
                            "New project",
                            "Start a Kanban project board",
                            Target,
                            () => navigate("/plan/projects"),
                          ],
                        ]
                      : active === "goals"
                        ? [
                            [
                              "New goal",
                              "Add an aspiration with milestones",
                              Target,
                              () => navigate("/goals/all-goals"),
                            ],
                          ]
                        : active === "lifestyle"
                          ? [
                              [
                                "Log meal",
                                "Track calories & protein",
                                Utensils,
                                () => navigate("/lifestyle/nutrition"),
                              ],
                              [
                                "Start workout",
                                "Open your workout presets",
                                Activity,
                                () => navigate("/lifestyle/workouts"),
                              ],
                              [
                                "Log measurement",
                                "Update weight & BMI",
                                Check,
                                () => navigate("/lifestyle/measurements"),
                              ],
                            ]
                          : [
                              [
                                "Task",
                                "Add to your schedule",
                                CheckSquare,
                                () => setTask(true),
                              ],
                              [
                                "Document",
                                "Note, doc, or sheet",
                                FileText,
                                () => setNewDoc(true),
                              ],
                            ]
                  ).map(([label, sub, Glyph, fn]) => (
                    <button
                      key={label}
                      type="button"
                      className="pw-quick-card"
                      onClick={() => {
                        setQuick(false);
                        fn();
                      }}
                    >
                      <span className="pw-quick-icon">
                        <Glyph size={18} />
                      </span>
                      <span className="pw-quick-copy">
                        <strong>{label}</strong>
                        <small>{sub}</small>
                      </span>
                      <span className="pw-quick-arrow" aria-hidden="true">
                        <ArrowUpRight size={15} />
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="pw-quick-ai-row"
                  onClick={() => {
                    setQuick(false);
                    setAssistant(assistantContextKey);
                  }}
                >
                  <span className="pw-quick-ai-icon" aria-hidden="true">
                    <Sparkles size={17} />
                  </span>
                  <span className="pw-quick-copy">
                    <strong>Ask Folio AI instead</strong>
                    <small>
                      Draft tasks, notes, meals, or updates for this page in one
                      message
                    </small>
                  </span>
                  <kbd className="pw-kbd">⌘J</kbd>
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
            onOpenAssistant={(dog) => setAssistant(dog || assistantContextKey)}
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
          <Brand onClick={() => setStage("pin-unlock")} />
          <h1>Session locked</h1>
          <p>
            Your session locked due to inactivity. Your workspace records remain
            safely stored.
          </p>
          <Button
            kind="primary"
            onClick={() =>
              setStage(
                pin.current || pinConfigured ? "pin-unlock" : "pin-setup",
              )
            }
          >
            Unlock with PIN
          </Button>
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
      <NativeMotionRoot>
        <HashRouter>
          <StoreProvider>
            <Application />
          </StoreProvider>
        </HashRouter>
      </NativeMotionRoot>
    </ErrorBoundary>
  );
}
