const DB_NAME = "pw-local-media-v1";
const STORE_NAME = "handles";

const sessionBlobUrls = new Map();

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Could not open local media store"));
  });
}

export function supportsFileSystemAccess() {
  return (
    typeof window !== "undefined" &&
    typeof window.showOpenFilePicker === "function"
  );
}

export function rememberSessionMediaUrl(fileId, url) {
  if (!fileId || !url) return;
  sessionBlobUrls.set(fileId, url);
}

export function getSessionMediaUrl(fileId) {
  return sessionBlobUrls.get(fileId) || null;
}

export async function saveLocalFileHandle(fileId, handle) {
  if (!fileId || !handle) return;
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(handle, fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export async function getLocalFileHandle(fileId) {
  if (!fileId) return null;
  try {
    const db = await openDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(fileId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function deleteLocalFileHandle(fileId) {
  if (!fileId) return;
  const prev = sessionBlobUrls.get(fileId);
  if (prev) {
    try {
      URL.revokeObjectURL(prev);
    } catch {
      // ignore
    }
    sessionBlobUrls.delete(fileId);
  }
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function pickLocalVideoHandle() {
  if (!supportsFileSystemAccess()) return null;
  const [handle] = await window.showOpenFilePicker({
    multiple: false,
    types: [
      {
        description: "Video files",
        accept: {
          "video/*": [".mp4", ".webm", ".mov", ".m4v", ".ogv", ".mkv"],
        },
      },
    ],
  });
  if (!handle) return null;
  const file = await handle.getFile();
  return { handle, file };
}

export async function resolveLocalVideoUrl(fileId, requestPermission = false) {
  const existing = getSessionMediaUrl(fileId);
  if (existing) {
    return { status: "ready", url: existing };
  }
  const handle = await getLocalFileHandle(fileId);
  if (!handle) {
    return { status: "missing" };
  }
  try {
    let perm = await handle.queryPermission({ mode: "read" });
    if (perm !== "granted" && requestPermission) {
      perm = await handle.requestPermission({ mode: "read" });
    }
    if (perm !== "granted") {
      return { status: "needs-permission", name: handle.name || "Local video" };
    }
    const file = await handle.getFile();
    const url = URL.createObjectURL(file);
    rememberSessionMediaUrl(fileId, url);
    return { status: "ready", url, size: file.size, name: file.name };
  } catch {
    return { status: "needs-permission", name: handle.name || "Local video" };
  }
}

export function formatFileSize(bytes = 0) {
  const n = Number(bytes || 0);
  if (!n || n <= 0) return "";
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

export function formatTimestamp(seconds = 0) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (v) => String(v).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
