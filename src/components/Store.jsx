import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { initialData, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";

const Store = createContext(null);
const KEY = "personal-workspace-v2-clean";

function load() {
  try {
    // Purge legacy v1 sample data key if present
    localStorage.removeItem("personal-workspace-v1");
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved
      ? { ...structuredClone(initialData), ...saved }
      : structuredClone(initialData);
  } catch {
    return structuredClone(initialData);
  }
}

export function StoreProvider({ children }) {
  const [data, setData] = useState(load);
  const [toast, setToast] = useState(null);
  const [assistant, setAssistant] = useState(null);
  const [companionActivity, setCompanionActivity] = useState(null);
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
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const notify = useCallback(
    (message, undo = false) => setToast({ message, undo, id: uid() }),
    [],
  );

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
          setData((prev) => ({
            ...structuredClone(initialData),
            ...prev,
            ...wsRes.data,
          }));
          dataRef.current = {
            ...structuredClone(initialData),
            ...dataRef.current,
            ...wsRes.data,
          };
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
      const res = await api.syncWorkspace(current);
      if (res?.data) {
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
    if (options.undo !== false) previous.current = before;
    const changed = transform(before);
    const isSyncable =
      serverConnected &&
      changed.settings?.syncEnabled &&
      !changed.settings?.offline &&
      changed.settings?.mode === "Automatic" &&
      changed.settings?.afterAction;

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
      activity: [event, ...(changed.activity || [])].slice(0, 100),
    };
    dataRef.current = next;
    setData(next);
    notify(title, options.undo !== false);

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
  }

  function add(key, item, title, path) {
    const record = { id: uid(), ...item };
    commit(title, (d) => ({ ...d, [key]: [...(d[key] || []), record] }), path);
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
        notify,
        undo,
        assistant,
        setAssistant,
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
