const DB_NAME = "pw-local-media-v1";
const STORE_NAME = "handles";
const OPFS_INDEX_KEY = "pw-opfs-videos-v1";
const OPFS_DIR_NAME = "offline-videos";
const OFFLINE_SUBS_KEY = "pw-offline-subtitles-v1";

export function isSubtitleFile(file) {
  if (!file) return false;
  const name = String(file.name || file.original_name || "").toLowerCase();
  const type = String(file.type || "").toLowerCase();
  return (
    ["srt", "vtt", "sub", "ass", "ssa"].includes(type) ||
    /\.(srt|vtt|sub|ass|ssa)$/i.test(name)
  );
}

export function getOfflineSubtitle(fileId) {
  if (!fileId) return "";
  try {
    const raw = localStorage.getItem(OFFLINE_SUBS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return typeof map?.[fileId] === "string" ? map[fileId] : "";
  } catch {
    return "";
  }
}

export function saveOfflineSubtitle(fileId, content) {
  if (!fileId || typeof content !== "string") return;
  try {
    const raw = localStorage.getItem(OFFLINE_SUBS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[fileId] = content;
    localStorage.setItem(OFFLINE_SUBS_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function removeOfflineSubtitle(fileId) {
  if (!fileId) return;
  try {
    const raw = localStorage.getItem(OFFLINE_SUBS_KEY);
    if (!raw) return;
    const map = JSON.parse(raw);
    if (map && fileId in map) {
      delete map[fileId];
      localStorage.setItem(OFFLINE_SUBS_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

export function getTotalOpfsStorageBytes() {
  const index = listOpfsVideos();
  return Object.values(index).reduce((sum, item) => sum + Number(item?.size || 0), 0);
}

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
    req.onerror = () =>
      reject(req.error || new Error("Could not open local media store"));
  });
}

export function supportsFileSystemAccess() {
  return (
    typeof window !== "undefined" &&
    typeof window.showOpenFilePicker === "function"
  );
}

export function supportsOpfs() {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.storage) &&
    typeof navigator.storage.getDirectory === "function"
  );
}

export async function requestPersistentStorage() {
  try {
    if (navigator?.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export function listOpfsVideos() {
  try {
    const raw = localStorage.getItem(OPFS_INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveOpfsIndex(next) {
  try {
    localStorage.setItem(OPFS_INDEX_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function isVideoSavedOffline(fileId) {
  if (!fileId) return false;
  return Boolean(listOpfsVideos()[fileId]);
}

async function getOpfsVideoDir() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
}

export async function saveVideoToOpfs(
  fileId,
  streamUrl,
  { mimeType = "video/mp4", name = "Video", onProgress, signal } = {},
) {
  if (!supportsOpfs()) {
    throw new Error(
      "This browser does not support Origin Private File System offline downloads.",
    );
  }
  await requestPersistentStorage();
  const res = await fetch(streamUrl, {
    credentials: "include",
    signal,
  });
  if (!res.ok) {
    throw new Error(`Could not download video (HTTP ${res.status}).`);
  }
  const totalBytes = Number(res.headers.get("content-length") || 0);
  const resolvedMime =
    res.headers.get("content-type")?.split(";")[0]?.trim() || mimeType;
  const dir = await getOpfsVideoDir();
  const safeName = `${String(fileId).replace(/[^a-zA-Z0-9_-]/g, "_")}.bin`;
  const handle = await dir.getFileHandle(safeName, { create: true });
  const writable = await handle.createWritable();

  let received = 0;
  try {
    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          await writable.write(value);
          received += value.byteLength;
          if (typeof onProgress === "function") {
            const pct =
              totalBytes > 0
                ? Math.min(99, Math.round((received / totalBytes) * 100))
                : 50;
            onProgress({ received, total: totalBytes, pct });
          }
        }
      }
    } else {
      const blob = await res.blob();
      await writable.write(blob);
      received = blob.size;
    }
    await writable.close();
  } catch (err) {
    try {
      await writable.abort();
      await dir.removeEntry(safeName);
    } catch {
      // ignore cleanup errors
    }
    throw err;
  }

  const index = listOpfsVideos();
  index[fileId] = {
    id: fileId,
    name,
    size: received,
    mimeType: resolvedMime,
    fileName: safeName,
    savedAt: new Date().toISOString(),
  };
  saveOpfsIndex(index);

  if (typeof onProgress === "function") {
    onProgress({ received, total: received, pct: 100 });
  }

  const savedFile = await handle.getFile();
  const typedBlob = savedFile.slice(0, savedFile.size, resolvedMime);
  const url = URL.createObjectURL(typedBlob);
  rememberSessionMediaUrl(fileId, url);
  return { url, size: received, mimeType: resolvedMime };
}

export async function getOpfsVideoUrl(fileId) {
  if (!fileId || !supportsOpfs()) return { status: "missing" };
  const meta = listOpfsVideos()[fileId];
  if (!meta?.fileName) return { status: "missing" };
  try {
    const dir = await getOpfsVideoDir();
    const handle = await dir.getFileHandle(meta.fileName);
    const file = await handle.getFile();
    const typedBlob = file.slice(0, file.size, meta.mimeType || "video/mp4");
    const url = URL.createObjectURL(typedBlob);
    rememberSessionMediaUrl(fileId, url);
    return { status: "ready", url, size: file.size, source: "opfs" };
  } catch {
    return { status: "missing" };
  }
}

export async function removeOpfsVideo(fileId) {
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
  const index = listOpfsVideos();
  const meta = index[fileId];
  delete index[fileId];
  saveOpfsIndex(index);
  if (meta?.fileName && supportsOpfs()) {
    try {
      const dir = await getOpfsVideoDir();
      await dir.removeEntry(meta.fileName);
    } catch {
      // ignore
    }
  }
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
  await removeOpfsVideo(fileId);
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
    return { status: "ready", url: existing, source: isVideoSavedOffline(fileId) ? "opfs" : "session" };
  }
  const opfsRes = await getOpfsVideoUrl(fileId);
  if (opfsRes.status === "ready") {
    return opfsRes;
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
    return { status: "ready", url, size: file.size, name: file.name, source: "handle" };
  } catch {
    return { status: "needs-permission", name: handle.name || "Local video" };
  }
}

export function parseCloudVideoUrl(raw = "") {
  const input = String(raw || "").trim();
  if (!input) return null;

  // Match Google Drive share URLs: /file/d/<ID>/..., open?id=<ID>, uc?id=<ID>
  const driveMatch =
    input.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{8,128})/i) ||
    input.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{8,128})/i);
  if (driveMatch) {
    return {
      provider: "google-drive",
      driveFileId: driveMatch[1],
      previewUrl: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
      cloudUrl: input,
    };
  }

  // Raw Drive file ID pasted directly
  if (/^[a-zA-Z0-9_-]{20,64}$/.test(input)) {
    return {
      provider: "google-drive",
      driveFileId: input,
      previewUrl: `https://drive.google.com/file/d/${input}/preview`,
      cloudUrl: `https://drive.google.com/file/d/${input}/view`,
    };
  }

  // Direct http(s) video URL
  try {
    const parsed = new URL(input);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return {
        provider: "direct",
        driveFileId: null,
        cloudUrl: parsed.href,
      };
    }
  } catch {
    return null;
  }
  return null;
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
  return hrs > 0
    ? `${hrs}:${pad(mins)}:${pad(secs)}`
    : `${pad(mins)}:${pad(secs)}`;
}
