import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { initialData, TODAY, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";
import { computeBmi, computeWorkoutStreak } from "../lib/companionMoments";
import {
  subscribeToDownloads,
  downloadFileInBackground,
  downloadFolderInBackground,
  cancelDownload,
  dismissDownload,
} from "../lib/backgroundDownloads";

const Store = createContext(null);
const KEY = "personal-workspace-v2-clean";
const MUTE_KEY = "pw-muted-notifications";
const PENDING_KEY = "pw-pending-sync-count";
const LAST_SYNC_KEY = "pw-last-synced-at";

function loadMutedPrefs() {
  try {
    const raw = localStorage.getItem(MUTE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadPendingCount() {
  try {
    const n = Number(localStorage.getItem(PENDING_KEY) || 0);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function loadLastSyncedAt() {
  try {
    return localStorage.getItem(LAST_SYNC_KEY) || null;
  } catch {
    return null;
  }
}

function mergeLocalAndServerWorkspace(localWs, serverWs) {
  const mergeById = (localArr = [], serverArr = []) => {
    const byId = new Map();
    for (const item of serverArr || []) {
      if (item?.id) byId.set(item.id, item);
    }
    for (const item of localArr || []) {
      if (item?.id) {
        byId.set(item.id, {
          ...(byId.get(item.id) || {}),
          ...item,
          pending: false,
        });
      }
    }
    return Array.from(byId.values());
  };
  const folders = Array.from(
    new Set([
      "Personal",
      "Projects",
      "Travel",
      ...(serverWs?.folders || []),
      ...(localWs?.folders || []),
    ]),
  );
  return {
    ...structuredClone(initialData),
    ...serverWs,
    tasks: mergeById(localWs?.tasks, serverWs?.tasks),
    goals: mergeById(localWs?.goals, serverWs?.goals),
    projects: mergeById(localWs?.projects, serverWs?.projects),
    routines: mergeById(localWs?.routines, serverWs?.routines),
    instances: mergeById(localWs?.instances, serverWs?.instances),
    automations: mergeById(localWs?.automations, serverWs?.automations),
    runs: mergeById(localWs?.runs, serverWs?.runs),
    files: mergeById(localWs?.files, serverWs?.files),
    folders,
    presets: mergeById(localWs?.presets, serverWs?.presets),
    sessions: mergeById(localWs?.sessions, serverWs?.sessions),
    meals: mergeById(localWs?.meals, serverWs?.meals),
    measurements: mergeById(localWs?.measurements, serverWs?.measurements),
    profile: { ...(serverWs?.profile || {}), ...(localWs?.profile || {}) },
    settings: {
      ...initialData.settings,
      ...(serverWs?.settings || {}),
      ...(localWs?.settings || {}),
      offline: false,
    },
  };
}

function libraryEntries(workspace) {
  return {
    folders: workspace.folders || [],
    files: (workspace.files || []).map(({ id }) => id),
  };
}

function load() {
  try {
    // Purge legacy v1 sample data key if present
    localStorage.removeItem("personal-workspace-v1");
    const saved = JSON.parse(localStorage.getItem(KEY));
    const base = saved
      ? { ...structuredClone(initialData), ...saved }
      : structuredClone(initialData);
    const savedMutes = loadMutedPrefs();
    base.settings = {
      ...initialData.settings,
      ...(base.settings || {}),
      mutedNotifications: {
        ...initialData.settings.mutedNotifications,
        ...(base.settings?.mutedNotifications || {}),
        ...(savedMutes || {}),
      },
    };
    return base;
  } catch {
    return structuredClone(initialData);
  }
}

export function StoreProvider({ children }) {
  const [data, setData] = useState(load);
  const [toast, setToast] = useState(null);
  const [companionMoment, setCompanionMoment] = useState(null);
  const [assistant, setAssistant] = useState(null);
  const [assistantDocs, setAssistantDocs] = useState([]);
  const [companionActivity, setCompanionActivity] = useState(null);
  const [backgroundDownloads, setBackgroundDownloads] = useState([]);

  useEffect(() => {
    return subscribeToDownloads(setBackgroundDownloads);
  }, []);

  const bringDocumentsToAssistant = useCallback((docIds, dog = "max") => {
    const incoming = Array.isArray(docIds) ? docIds : [docIds];
    const clean = incoming.filter(Boolean);
    if (clean.length) {
      setAssistantDocs((prev) => Array.from(new Set([...prev, ...clean])));
    }
    setAssistant(dog);
  }, []);

  const removeAssistantDoc = useCallback((docId) => {
    setAssistantDocs((prev) => prev.filter((id) => id !== docId));
  }, []);
  const [followCompanion, setFollowCompanionState] = useState(
    () => localStorage.getItem("pw-follow-companion") !== "false",
  );
  const setFollowCompanion = useCallback((val) => {
    setFollowCompanionState((prev) => {
      const next = typeof val === "function" ? val(prev) : Boolean(val);
      localStorage.setItem("pw-follow-companion", String(next));
      return next;
    });
  }, []);
  const [activeWorkout, setActiveWorkout] = useState(null);
  const [openDocs, setOpenDocs] = useState([]);
  const [drafts, setDrafts] = useState(() => {
    try {
      const saved = localStorage.getItem("pw-unsaved-drafts-v1");
      const parsed = saved ? JSON.parse(saved) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      if (Object.keys(drafts).length === 0) {
        localStorage.removeItem("pw-unsaved-drafts-v1");
      } else {
        localStorage.setItem("pw-unsaved-drafts-v1", JSON.stringify(drafts));
      }
    } catch {
      // ignore quota errors
    }
  }, [drafts]);
  const [saveError, setSaveError] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [pinConfigured, setPinConfigured] = useState(() =>
    Boolean(localStorage.getItem("pw-pin-hash")),
  );
  const [pinVerified, setPinVerified] = useState(false);
  const [serverConnected, setServerConnected] = useState(false);
  const [networkOnline, setNetworkOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [syncState, setSyncState] = useState(() =>
    loadPendingCount() > 0 ? "pending" : "idle",
  ); // idle | syncing | synced | pending | offline | error
  const [lastSyncedAt, setLastSyncedAt] = useState(loadLastSyncedAt);
  const [pendingSyncCount, setPendingSyncCount] = useState(loadPendingCount);
  const [providers, setProviders] = useState({
    googleOAuthConfigured: false,
    notionOAuthConfigured: false,
    smtpConfigured: false,
    ollamaConfigured: false,
  });

  const previous = useRef(null);
  const dataRef = useRef(data);
  const knownLibraryRef = useRef(null);
  const hydratedFromServerRef = useRef(false);
  const userMutatedRef = useRef(false);
  const pendingSyncRef = useRef(pendingSyncCount);
  const syncInFlightRef = useRef(false);
  const queuedSyncRef = useRef(null);
  const mutationSeqRef = useRef(0);
  const pinVerifiedRef = useRef(false);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  useEffect(() => {
    pinVerifiedRef.current = pinVerified;
  }, [pinVerified]);
  useEffect(() => {
    pendingSyncRef.current = pendingSyncCount;
    try {
      localStorage.setItem(PENDING_KEY, String(pendingSyncCount));
    } catch {
      // ignore
    }
  }, [pendingSyncCount]);
  useEffect(() => {
    if (!lastSyncedAt) return;
    try {
      localStorage.setItem(LAST_SYNC_KEY, lastSyncedAt);
    } catch {
      // ignore
    }
  }, [lastSyncedAt]);

  const notify = useCallback((message, undo = false) => {
    const muted = dataRef.current?.settings?.mutedNotifications || {};
    if (muted.toasts) return;
    setToast({ message, undo, id: uid() });
  }, []);

  const fetchServerWorkspace = useCallback(async () => {
    try {
      let sessionRes = await api.getSession();
      let s = sessionRes.data;
      if (!s?.authenticated) {
        const ownerRes = await api.ensureOwnerSession();
        s = ownerRes.data;
      }
      if (s?.providers) setProviders(s.providers);
      if (s?.authenticated) {
        setAuthUser(s.user);
        let hasServerPin = Boolean(s.pinConfigured);
        const savedLocalPin = localStorage.getItem("pw-pin-code");
        // If user set their permanent PIN while server was offline, sync it once to Neon instead of wiping it
        if (!hasServerPin && savedLocalPin && /^\d{6}$/.test(savedLocalPin)) {
          try {
            await api.setupPin(savedLocalPin);
            hasServerPin = true;
          } catch {
            // Keep local permanent PIN intact
          }
        }
        const effectivePinConfigured =
          hasServerPin || Boolean(localStorage.getItem("pw-pin-hash"));
        setPinConfigured(effectivePinConfigured);
        if (hasServerPin) {
          localStorage.setItem("pw-pin-hash", "configured");
        }
        const isPinVerified = Boolean(s.pinVerified);
        setPinVerified(isPinVerified);
        pinVerifiedRef.current = isPinVerified;
        setServerConnected(true);
        // Unblock the splash screen as soon as session & PIN status are known.
        setAuthReady(true);

        // Do not fetch /workspace while PIN-locked — a 423 response would falsely mark the server offline.
        if (effectivePinConfigured && !isPinVerified) {
          return s;
        }

        const seqAtStart = mutationSeqRef.current;
        const wsRes = await api.getWorkspace();
        if (
          wsRes?.data &&
          mutationSeqRef.current === seqAtStart &&
          !syncInFlightRef.current
        ) {
          knownLibraryRef.current = libraryEntries(wsRes.data);
          const savedMutes = loadMutedPrefs();
          const hasLocalPending = pendingSyncRef.current > 0;
          const localOfflineFlag = Boolean(dataRef.current?.settings?.offline);
          const mergeWorkspace = (prev) => {
            const base = hasLocalPending
              ? mergeLocalAndServerWorkspace(prev, wsRes.data)
              : {
                  ...structuredClone(initialData),
                  ...prev,
                  ...wsRes.data,
                };
            base.settings = {
              ...initialData.settings,
              ...(base.settings || {}),
              offline: localOfflineFlag ? true : Boolean(base.settings?.offline),
              mutedNotifications: {
                ...initialData.settings.mutedNotifications,
                ...(prev?.settings?.mutedNotifications || {}),
                ...(savedMutes || {}),
              },
            };
            return base;
          };
          const nextMerged = mergeWorkspace(dataRef.current);
          setData(nextMerged);
          dataRef.current = nextMerged;
          hydratedFromServerRef.current = true;

          // If user queued offline edits before reconnecting, flush them to Neon right away
          if (
            hasLocalPending &&
            !nextMerged.settings?.offline &&
            nextMerged.settings?.syncEnabled
          ) {
            try {
              const syncRes = await api.syncWorkspace(nextMerged, {
                allowEmptyOverwrite: false,
                knownLibrary: knownLibraryRef.current,
              });
              if (syncRes?.data) {
                knownLibraryRef.current = libraryEntries(syncRes.data);
                const syncedAt = syncRes.meta?.syncedAt || new Date().toISOString();
                setSyncState("synced");
                setLastSyncedAt(syncedAt);
                setPendingSyncCount(0);
              }
            } catch {
              setSyncState("pending");
            }
          } else {
            setSyncState(nextMerged.settings?.offline ? "offline" : "synced");
            setLastSyncedAt(wsRes.meta?.syncedAt || new Date().toISOString());
            if (!hasLocalPending) setPendingSyncCount(0);
          }
        }
      } else {
        setAuthUser(null);
        setServerConnected(false);
      }
      setAuthReady(true);
      return s;
    } catch {
      setServerConnected(false);
      setAuthReady(true);
      return null;
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      fetchServerWorkspace();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchServerWorkspace]);

  const runSinglePush = useCallback(async (snapshot, force = false) => {
    const current = snapshot || dataRef.current;
    if (!current.settings?.syncEnabled) {
      setSyncState("pending");
      return false;
    }
    if (current.settings?.offline) {
      setSyncState("offline");
      return false;
    }
    if (current.settings?.mode === "Manual" && !force) {
      setSyncState("pending");
      return false;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setNetworkOnline(false);
      setSyncState("offline");
      return false;
    }
    // Never push an unhydrated local state automatically; on explicit manual force-sync,
    // reconnect session & merge with Neon first so zero cloud data is ever wiped.
    let payloadToPush = {
      ...current,
      files: (current.files || []).map((f) => ({ ...f, pending: false })),
    };
    const seqAtStart = mutationSeqRef.current;
    try {
      setSyncState("syncing");
      if (!hydratedFromServerRef.current) {
        if (!force) {
          setSyncState("pending");
          return false;
        }
        let sessionRes = await api.getSession();
        let s = sessionRes.data;
        if (!s?.authenticated) {
          const ownerRes = await api.ensureOwnerSession();
          s = ownerRes.data;
        }
        if (!s?.authenticated) {
          setServerConnected(false);
          setSyncState("pending");
          return false;
        }
        setAuthUser(s.user);
        setServerConnected(true);
        const wsRes = await api.getWorkspace();
        if (wsRes?.data) {
          knownLibraryRef.current = libraryEntries(wsRes.data);
          payloadToPush =
            pendingSyncRef.current > 0
              ? mergeLocalAndServerWorkspace(payloadToPush, wsRes.data)
              : { ...structuredClone(initialData), ...wsRes.data };
          hydratedFromServerRef.current = true;
        }
      }
      const res = await api.syncWorkspace(payloadToPush, {
        allowEmptyOverwrite:
          hydratedFromServerRef.current && userMutatedRef.current,
        knownLibrary: knownLibraryRef.current,
      });
      if (res?.data) {
        knownLibraryRef.current = libraryEntries(res.data);
        if (mutationSeqRef.current === seqAtStart) {
          const savedMutes = loadMutedPrefs();
          const syncedData = {
            ...structuredClone(initialData),
            ...res.data,
            files: (res.data.files || []).map((f) => {
              const localMatch = (current.files || []).find((lf) => lf.id === f.id);
              return localMatch?.url ? { ...f, url: localMatch.url } : f;
            }),
            settings: {
              ...initialData.settings,
              ...(res.data.settings || {}),
              mutedNotifications: {
                ...initialData.settings.mutedNotifications,
                ...(current.settings?.mutedNotifications || {}),
                ...(savedMutes || {}),
              },
            },
          };
          setData(syncedData);
          dataRef.current = syncedData;
        }
        setServerConnected(true);
        setSyncState("synced");
        setLastSyncedAt(res.meta?.syncedAt || new Date().toISOString());
        setPendingSyncCount(0);
        return true;
      }
    } catch {
      setSyncState("pending");
    }
    return false;
  }, []);

  const pushToServer = useCallback(
    async (snapshot, force = false) => {
      if (syncInFlightRef.current) {
        return new Promise((resolve) => {
          const prev = queuedSyncRef.current;
          queuedSyncRef.current = {
            snapshot: snapshot || dataRef.current,
            force: Boolean(force || prev?.force),
            resolvers: [...(prev?.resolvers || []), resolve],
          };
        });
      }
      syncInFlightRef.current = true;
      let ok;
      try {
        ok = await runSinglePush(snapshot, force);
        while (queuedSyncRef.current) {
          const nextJob = queuedSyncRef.current;
          queuedSyncRef.current = null;
          const nextOk = await runSinglePush(nextJob.snapshot, nextJob.force);
          for (const resolve of nextJob.resolvers) resolve(nextOk);
        }
      } finally {
        syncInFlightRef.current = false;
      }
      return Boolean(ok);
    },
    [runSinglePush],
  );

  // Keep shared Neon database in sync across browser tabs, standalone app windows, and online/offline transitions
  useEffect(() => {
    const handleOffline = () => {
      setNetworkOnline(false);
      setSyncState("offline");
    };
    const refreshSharedDb = (isReconnect = false) => {
      if (document.visibilityState === "hidden") return;
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setNetworkOnline(online);
      if (!online) {
        setSyncState("offline");
        return;
      }
      const curSettings = dataRef.current?.settings;
      if (curSettings?.offline) return;
      if (isReconnect && curSettings?.reconnect === false) return;
      if (pendingSyncRef.current > 0) {
        pushToServer(dataRef.current, true);
        return;
      }
      fetchServerWorkspace();
    };
    const onOnline = () => refreshSharedDb(true);
    const onFocus = () => refreshSharedDb(false);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [fetchServerWorkspace, pushToServer]);

  // Scheduled background sync + lightweight 30s cross-device refresh while tab is visible
  useEffect(() => {
    const s = data.settings;
    if (!s?.syncEnabled || s?.offline || s?.mode !== "Automatic") {
      return;
    }
    const intervalMs = s?.scheduled
      ? Math.min(30_000, Math.max(1, Number(s.interval || 10)) * 60_000)
      : 30_000;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (syncInFlightRef.current) return;
      if (pinConfigured && !pinVerifiedRef.current) return;
      if (pendingSyncRef.current > 0) {
        pushToServer(dataRef.current, true);
      } else {
        fetchServerWorkspace();
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [
    data.settings,
    pinConfigured,
    pushToServer,
    fetchServerWorkspace,
  ]);

  useEffect(() => {
    try {
      const serializable = {
        ...data,
        files: data.files.map((f) => ({ ...f, url: undefined })),
        meals: data.meals.map((m) => ({ ...m, photo: undefined })),
        profile: { ...data.profile, avatar: undefined },
      };
      localStorage.setItem(KEY, JSON.stringify(serializable));
      if (data.settings?.mutedNotifications) {
        localStorage.setItem(
          MUTE_KEY,
          JSON.stringify(data.settings.mutedNotifications),
        );
      }
    } catch {
      setTimeout(() => setSaveError(true), 0);
    }
  }, [data]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(id);
  }, [toast]);

  function mergeDriveImport({ files, folders }) {
    const current = dataRef.current;
    const merged = new Map(current.files.map((file) => [file.id, file]));
    for (const file of files) merged.set(file.id, file);
    const next = {
      ...current,
      files: [...merged.values()],
      folders: [...new Set([...(current.folders || []), ...folders])],
    };
    const known = knownLibraryRef.current || { folders: [], files: [] };
    knownLibraryRef.current = {
      folders: [...new Set([...known.folders, ...folders])],
      files: [...new Set([...known.files, ...files.map(({ id }) => id)])],
    };
    dataRef.current = next;
    setData(next);
  }

  function commit(title, transform, path, options = {}) {
    const before = dataRef.current;
    mutationSeqRef.current += 1;
    if (hydratedFromServerRef.current && options.undo !== false) {
      userMutatedRef.current = true;
    }
    if (options.undo !== false) previous.current = before;
    const changed = transform(before);
    const isSyncable =
      serverConnected &&
      changed.settings?.syncEnabled &&
      !changed.settings?.offline &&
      changed.settings?.mode === "Automatic" &&
      changed.settings?.afterAction;

    const muted = changed.settings?.mutedNotifications || {};
    const skipActivity = Boolean(muted.neonSync);
    const event = {
      id: uid(),
      title,
      detail: isSyncable
        ? "Saved to Neon database"
        : changed.settings?.offline
          ? "Offline draft · queued on device"
          : "Saved on this device",
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
      category: "Activity",
      path,
      read: false,
    };
    const next = {
      ...changed,
      activity: skipActivity
        ? changed.activity || []
        : [event, ...(changed.activity || [])].slice(0, 100),
    };
    dataRef.current = next;
    setData(next);
    if (!muted.toasts && !options.silent) {
      notify(title, options.undo !== false);
    }

    if (isSyncable) {
      return pushToServer(next, Boolean(options.forceSync));
    }
    setPendingSyncCount((n) => n + 1);
    setSyncState(changed.settings?.offline ? "offline" : "pending");
    return Promise.resolve(false);
  }

  function undo() {
    if (previous.current) {
      const restored = previous.current;
      setData(restored);
      dataRef.current = restored;
      previous.current = null;
      notify("Change undone");
      if (
        serverConnected &&
        restored.settings?.syncEnabled &&
        !restored.settings?.offline &&
        restored.settings?.mode === "Automatic"
      ) {
        pushToServer(restored, false);
      }
    }
  }

  function triggerCelebrationForMutation(key, actionType, itemOrChanges, nextData) {
    if (
      nextData.profile?.quiet ||
      nextData.settings?.mutedNotifications?.celebrations
    )
      return;
    if (key === "tasks" && actionType === "update" && itemOrChanges?.status === "Completed") {
      const allTasks = (nextData.tasks || []).filter((t) => !t.archived);
      const doneToday = allTasks.filter(
        (t) =>
          t.status === "Completed" &&
          (t.completedAt?.slice(0, 10) === TODAY || t.date === TODAY),
      ).length;
      const leftToday = allTasks.filter(
        (t) =>
          !["Completed", "Skipped"].includes(t.status) &&
          t.date &&
          t.date <= TODAY,
      ).length;
      const totalDone = allTasks.filter((t) => t.status === "Completed").length;
      const totalDay = doneToday + leftToday;
      const pct = totalDay > 0 ? Math.round((doneToday / totalDay) * 100) : 100;
      const allClear = leftToday === 0;
      setCompanionMoment({
        id: `task-done-${uid()}`,
        kind: "celebration",
        tone: allClear ? "gold" : "cobalt",
        eyebrow: allClear ? "Daily list cleared" : "Task completed",
        title: allClear ? "All clear today" : "Task completed",
        message: allClear
          ? "Every task scheduled for today is complete."
          : "Progress synced to your workspace.",
        progress: pct,
        progressLabel:
          totalDay > 0
            ? `${doneToday} of ${totalDay} tasks completed today`
            : `${totalDone} tasks completed total`,
        stats: [
          { label: "Done today", value: String(doneToday) },
          { label: "Left today", value: String(leftToday) },
          { label: "All-time done", value: String(totalDone) },
        ],
        primaryAction: { label: "Awesome!", closeOnly: true },
        secondaryAction: { label: "View History", path: "/plan/history" },
      });
      return;
    }

    if (key === "goals" && actionType === "update" && itemOrChanges?.status === "Completed") {
      const completedGoals = (nextData.goals || []).filter(
        (g) => g.status === "Completed" && !g.archived,
      ).length;
      const activeGoals = (nextData.goals || []).filter(
        (g) => g.status !== "Completed" && !g.archived,
      ).length;
      setCompanionMoment({
        id: `goal-done-${uid()}`,
        kind: "celebration",
        tone: "gold",
        dog: "duo",
        mascot: "max/costumes/max_costume_achievements_01.png",
        eyebrow: "Goal achieved",
        title: "CONGRATULATIONS!",
        message: "You turned a bucket-list dream into a real milestone. Don’t forget to save a memory!",
        stats: [
          { label: "Goals achieved", value: String(completedGoals) },
          { label: "Still dreaming", value: String(activeGoals) },
        ],
        primaryAction: { label: "Celebrate!", closeOnly: true },
        secondaryAction: { label: "View Achievements", path: "/goals/achievements" },
      });
      return;
    }

    if (key === "sessions" && actionType === "add") {
      const streak = computeWorkoutStreak(
        nextData.sessions,
        nextData.settings?.trainingDays || [],
      );
      setCompanionMoment({
        id: `workout-done-${uid()}`,
        kind: "celebration",
        tone: "emerald",
        eyebrow: "Workout finished",
        title: "Workout logged",
        message: `“${itemOrChanges.title || "Session"}” has been added to your training streak.`,
        stats: [
          { label: "Minutes", value: `${itemOrChanges.minutes || 0}m` },
          { label: "Streak", value: `${streak}d` },
          { label: "Total sessions", value: String((nextData.sessions || []).length) },
        ],
        primaryAction: { label: "Let’s go!", closeOnly: true },
        secondaryAction: { label: "Log a Meal", path: "/lifestyle/nutrition" },
      });
      return;
    }

    if (key === "measurements" && actionType === "add") {
      const bmi = computeBmi(itemOrChanges.weight, itemOrChanges.height);
      setCompanionMoment({
        id: `bmi-updated-${uid()}`,
        kind: "celebration",
        tone: "teal",
        dog: "badi",
        mascot: "badi/poses/badi_pose_active_01.png",
        eyebrow: "Body check-in saved",
        title: "BMI UPDATED!",
        message: bmi
          ? `Your BMI is ${bmi.bmi} (${bmi.label}). Checking in regularly helps you see calm long-term trends.`
          : "Your height and weight check-in has been recorded.",
        stats: [
          { label: "BMI", value: bmi ? String(bmi.bmi) : "—" },
          { label: "Weight", value: `${itemOrChanges.weight} kg` },
          { label: "Height", value: `${itemOrChanges.height} cm` },
        ],
        primaryAction: { label: "Great!", closeOnly: true },
      });
      return;
    }

    if (key === "meals" && actionType === "add") {
      const todayMeals = (nextData.meals || []).filter((m) => m.date === TODAY);
      const todayKcal = todayMeals.reduce((n, m) => n + Number(m.calories || 0), 0);
      const todayProtein = todayMeals.reduce((n, m) => n + Number(m.protein || 0), 0);
      setCompanionMoment({
        id: `meal-added-${uid()}`,
        kind: "created",
        tone: "coral",
        dog: "badi",
        mascot: "badi/costumes/badi_costume_nutrition_01.png",
        eyebrow: "Nutrition diary updated",
        title: "MEAL LOGGED!",
        message: `Added “${itemOrChanges.food || "Meal"}” to your daily diary. Keep nourishing your day!`,
        stats: [
          { label: "Today kcal", value: String(todayKcal) },
          { label: "Protein", value: `${todayProtein}g` },
          { label: "Meals today", value: String(todayMeals.length) },
        ],
        primaryAction: { label: "Nice!", closeOnly: true },
      });
      return;
    }

    if (actionType === "add" && ["goals", "projects", "routines", "presets"].includes(key)) {
      const map = {
        goals: {
          title: "NEW GOAL ADDED!",
          eyebrow: "Bucket list",
          mascot: "max/costumes/max_costume_bucket-list_01.png",
          dog: "max",
          tone: "violet",
          statLabel: "Total goals",
        },
        projects: {
          title: "PROJECT READY!",
          eyebrow: "Step-by-step chain",
          mascot: "max/costumes/max_costume_calendar_01.png",
          dog: "max",
          tone: "cobalt",
          statLabel: "Projects",
        },
        routines: {
          title: "ROUTINE SAVED!",
          eyebrow: "Daily rhythm",
          mascot: "max/costumes/max_costume_tasks_01.png",
          dog: "max",
          tone: "cobalt",
          statLabel: "Routines",
        },
        presets: {
          title: "PRESET READY!",
          eyebrow: "Workout builder",
          mascot: "badi/costumes/badi_costume_gym-workout_01.png",
          dog: "badi",
          tone: "emerald",
          statLabel: "Presets",
        },
      }[key];
      setCompanionMoment({
        id: `created-${key}-${uid()}`,
        kind: "created",
        tone: map.tone,
        dog: map.dog,
        mascot: map.mascot,
        eyebrow: map.eyebrow,
        title: map.title,
        message: `“${itemOrChanges.title || "Your new item"}” is saved and ready whenever you want to dive in.`,
        stats: [{ label: map.statLabel, value: String((nextData[key] || []).length) }],
        primaryAction: { label: "Got it!", closeOnly: true },
      });
    }
  }

  function update(
    key,
    id,
    changes,
    title = "Changes saved",
    path,
  ) {
    commit(
      title,
      (d) => ({
        ...d,
        [key]: d[key].map((x) => (x.id === id ? { ...x, ...changes } : x)),
      }),
      path,
    );
    triggerCelebrationForMutation(key, "update", changes, dataRef.current);
  }

  function add(key, item, title, path) {
    const record = { id: uid(), ...item };
    commit(title, (d) => ({ ...d, [key]: [...(d[key] || []), record] }), path);
    triggerCelebrationForMutation(key, "add", record, dataRef.current);
    return record;
  }

  return (
    <Store.Provider
      value={{
        data,
        setData,
        commit,
        update,
        add,
        toast,
        setToast,
        companionMoment,
        setCompanionMoment,
        notify,
        undo,
        assistant,
        setAssistant,
        assistantDocs,
        setAssistantDocs,
        bringDocumentsToAssistant,
        removeAssistantDoc,
        companionActivity,
        setCompanionActivity,
        followCompanion,
        setFollowCompanion,
        activeWorkout,
        setActiveWorkout,
        openDocs,
        setOpenDocs,
        drafts,
        setDrafts,
        saveError,
        authUser,
        setAuthUser,
        authReady,
        pinConfigured,
        setPinConfigured,
        pinVerified,
        setPinVerified,
        serverConnected,
        setServerConnected,
        networkOnline,
        syncState,
        lastSyncedAt,
        pendingSyncCount,
        providers,
        setProviders,
        fetchServerWorkspace,
        mergeDriveImport,
        pushToServer,
        backgroundDownloads,
        startBackgroundFileDownload: downloadFileInBackground,
        startBackgroundFolderDownload: downloadFolderInBackground,
        cancelBackgroundDownload: cancelDownload,
        dismissBackgroundDownload: dismissDownload,
      }}
    >
      {children}
    </Store.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  return useContext(Store);
}
