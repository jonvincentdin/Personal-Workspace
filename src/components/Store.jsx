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

const Store = createContext(null);
const KEY = "personal-workspace-v2-clean";
const MUTE_KEY = "pw-muted-notifications";

function loadMutedPrefs() {
  try {
    const raw = localStorage.getItem(MUTE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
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
  const [drafts, setDrafts] = useState({});
  const [saveError, setSaveError] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [pinConfigured, setPinConfigured] = useState(() =>
    Boolean(localStorage.getItem("pw-pin-hash")),
  );
  const [pinVerified, setPinVerified] = useState(false);
  const [serverConnected, setServerConnected] = useState(false);
  const [syncState, setSyncState] = useState("idle"); // idle | syncing | synced | pending | offline | error
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [providers, setProviders] = useState({
    googleOAuthConfigured: false,
    notionOAuthConfigured: false,
    smtpConfigured: false,
    ollamaConfigured: false,
  });

  const previous = useRef(null);
  const dataRef = useRef(data);
  const hydratedFromServerRef = useRef(false);
  const userMutatedRef = useRef(false);
  const pendingSyncRef = useRef(0);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  useEffect(() => {
    pendingSyncRef.current = pendingSyncCount;
  }, [pendingSyncCount]);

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
        setPinVerified(Boolean(s.pinVerified));
        setServerConnected(true);
        const wsRes = await api.getWorkspace();
        if (wsRes?.data) {
          const savedMutes = loadMutedPrefs();
          const mergeWorkspace = (prev) => {
            const merged = {
              ...structuredClone(initialData),
              ...prev,
              ...wsRes.data,
            };
            merged.settings = {
              ...initialData.settings,
              ...(merged.settings || {}),
              mutedNotifications: {
                ...initialData.settings.mutedNotifications,
                ...(prev?.settings?.mutedNotifications || {}),
                ...(savedMutes || {}),
              },
            };
            return merged;
          };
          setData(mergeWorkspace);
          dataRef.current = mergeWorkspace(dataRef.current);
          hydratedFromServerRef.current = true;
          setSyncState("synced");
          setLastSyncedAt(wsRes.meta?.syncedAt || new Date().toISOString());
          setPendingSyncCount(0);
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

  const pushToServer = useCallback(async (snapshot, force = false) => {
    const current = snapshot || dataRef.current;
    // Never push an unhydrated local state (e.g. brand-new installed PWA) over shared Neon data
    if (!hydratedFromServerRef.current) {
      setSyncState("pending");
      return false;
    }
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
    try {
      setSyncState("syncing");
      const res = await api.syncWorkspace(current, {
        allowEmptyOverwrite:
          hydratedFromServerRef.current && userMutatedRef.current,
      });
      if (res?.data) {
        if (res.meta?.preservedServerData) {
          const savedMutes = loadMutedPrefs();
          const restored = {
            ...structuredClone(initialData),
            ...res.data,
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
          setData(restored);
          dataRef.current = restored;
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

  // Keep shared Neon database in sync across browser tabs and installed standalone app windows
  useEffect(() => {
    const refreshSharedDb = () => {
      if (document.visibilityState === "hidden") return;
      if (dataRef.current?.settings?.offline) return;
      if (pendingSyncRef.current > 0 && hydratedFromServerRef.current) {
        pushToServer(dataRef.current, false);
        return;
      }
      fetchServerWorkspace();
    };
    window.addEventListener("focus", refreshSharedDb);
    window.addEventListener("online", refreshSharedDb);
    document.addEventListener("visibilitychange", refreshSharedDb);
    return () => {
      window.removeEventListener("focus", refreshSharedDb);
      window.removeEventListener("online", refreshSharedDb);
      document.removeEventListener("visibilitychange", refreshSharedDb);
    };
  }, [fetchServerWorkspace, pushToServer]);

  // Scheduled background sync interval when Automatic + scheduled is active
  useEffect(() => {
    const s = data.settings;
    if (
      !serverConnected ||
      !s?.syncEnabled ||
      s?.offline ||
      s?.mode !== "Automatic" ||
      !s?.scheduled
    ) {
      return;
    }
    const intervalMs = Math.max(1, Number(s.interval || 10)) * 60_000;
    const id = setInterval(() => {
      pushToServer(dataRef.current, false);
    }, intervalMs);
    return () => clearInterval(id);
  }, [
    serverConnected,
    data.settings,
    pushToServer,
  ]);

  useEffect(() => {
    try {
      const serializable = {
        ...data,
        files: data.files
          .filter((f) => !f.temporary)
          .map((f) => ({ ...f, url: undefined })),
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

  function commit(title, transform, path, options = {}) {
    const before = dataRef.current;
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
    if (!muted.toasts) {
      notify(title, options.undo !== false);
    }

    if (isSyncable) {
      pushToServer(next, false);
    } else {
      setPendingSyncCount((n) => n + 1);
      setSyncState(changed.settings?.offline ? "offline" : "pending");
    }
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
        dog: allClear ? "duo" : "max",
        mascot: allClear
          ? "duo/duo_celebration_01.png"
          : "max/costumes/max_costume_achievements_01.png",
        eyebrow: allClear ? "Daily list cleared" : "Task completed",
        title: allClear ? "ALL CLEAR TODAY!" : "CONGRATULATIONS!",
        message: allClear
          ? "Max and Badi are giving you a paw high-five — every task for today is done!"
          : "Nice momentum! Another step checked off and synced to your workspace.",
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
        dog: "badi",
        mascot: "badi/costumes/badi_costume_achievements_01.png",
        eyebrow: "Workout finished",
        title: "WORKOUT CRUSHED!",
        message: `Badi’s proud of you — “${itemOrChanges.title || "Session"}” is locked into your streak.`,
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
        syncState,
        lastSyncedAt,
        pendingSyncCount,
        providers,
        setProviders,
        fetchServerWorkspace,
        pushToServer,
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
