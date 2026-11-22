import { createContext, useContext, useEffect, useRef, useState } from "react";
import { initialData, uid } from "../data/fixtures";

const Store = createContext(null);
const KEY = "personal-workspace-v1";
function load() {
  try {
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
  const [activeWorkout, setActiveWorkout] = useState(null);
  const [openDocs, setOpenDocs] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [saveError, setSaveError] = useState(false);
  const previous = useRef(null);
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  const notify = (message, undo = false) =>
    setToast({ message, undo, id: uid() });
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
    const event = {
      id: uid(),
      title,
      detail: "Saved on this device",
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
      activity: [event, ...changed.activity].slice(0, 100),
    };
    dataRef.current = next;
    setData(next);
    notify(title, options.undo !== false);
  }
  function undo() {
    if (previous.current) {
      setData(previous.current);
      dataRef.current = previous.current;
      previous.current = null;
      notify("Change undone");
    }
  }
  function update(
    key,
    id,
    changes,
    title = "Changes saved on this device",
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
    commit(title, (d) => ({ ...d, [key]: [...d[key], record] }), path);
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
        activeWorkout,
        setActiveWorkout,
        openDocs,
        setOpenDocs,
        drafts,
        setDrafts,
        saveError,
      }}
    >
      {children}
    </Store.Provider>
  );
}
// The store is a replaceable boundary for a later backend phase.
// All current mutations are local; PINs and account form inputs never enter this store.
// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  return useContext(Store);
}
