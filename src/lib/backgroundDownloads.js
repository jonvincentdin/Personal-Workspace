import {
  saveVideoToOpfs,
  requestPersistentStorage,
  supportsOpfs,
  saveOfflineSubtitle,
  getOfflineSubtitle,
} from "./localMediaStore.js";

// Global in-memory download tasks map
const tasks = new Map();
const controllers = new Map();
const listeners = new Set();
let wakeLock = null;

function notifyListeners() {
  const snapshot = Array.from(tasks.values());
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // ignore listener errors
    }
  }
}

async function acquireWakeLock() {
  if (typeof navigator !== "undefined" && "wakeLock" in navigator && !wakeLock) {
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
      });
    } catch {
      // ignore
    }
  }
}

function releaseWakeLock() {
  const hasActive = Array.from(tasks.values()).some(
    (t) => t.status === "downloading",
  );
  if (!hasActive && wakeLock) {
    try {
      wakeLock.release().catch(() => {});
    } catch {
      // ignore
    }
    wakeLock = null;
  }
}

export function subscribeToDownloads(callback) {
  listeners.add(callback);
  callback(Array.from(tasks.values()));
  return () => {
    listeners.delete(callback);
  };
}

export function getActiveDownloads() {
  return Array.from(tasks.values());
}

export function cancelDownload(taskId) {
  const ctrl = controllers.get(taskId);
  if (ctrl) {
    try {
      ctrl.abort();
    } catch {
      // ignore
    }
    controllers.delete(taskId);
  }
  tasks.delete(taskId);
  releaseWakeLock();
  notifyListeners();
}

export function dismissDownload(taskId) {
  tasks.delete(taskId);
  notifyListeners();
}

async function ensureSubtitlesSavedOffline(subtitles = [], signal, onSubtitleSaved) {
  let savedSubs = 0;
  for (const sub of subtitles) {
    if (signal?.aborted) break;
    if (!sub?.id) continue;
    if (sub.content && sub.content.trim()) {
      saveOfflineSubtitle(sub.id, sub.content);
      savedSubs++;
      continue;
    }
    if (getOfflineSubtitle(sub.id)) {
      savedSubs++;
      continue;
    }
    const driveId = sub.annotations?.driveFileId;
    const driveAcc = sub.annotations?.driveAccountKey;
    const url = driveId
      ? `/api/v1/drive/files/${driveId}/stream${driveAcc ? `?account=${encodeURIComponent(driveAcc)}` : ""}`
      : sub.storageKey
        ? `/api/v1/files/${sub.id}/stream`
        : sub.url || "";
    if (!url) continue;
    try {
      const res = await fetch(url, { credentials: "include", signal });
      if (!res.ok) continue;
      const text = await res.text();
      if (text) {
        saveOfflineSubtitle(sub.id, text);
        if (typeof onSubtitleSaved === "function") {
          onSubtitleSaved(sub.id, text);
        }
        savedSubs++;
      }
    } catch (err) {
      if (signal?.aborted || err?.name === "AbortError") throw err;
    }
  }
  return savedSubs;
}

export async function downloadFileInBackground({
  fileId,
  name,
  streamUrl,
  mimeType = "video/mp4",
  folderName = "",
  subtitles = [],
  onSubtitleSaved,
}) {
  if (!fileId || !streamUrl) return null;
  if (!supportsOpfs()) {
    throw new Error("Offline OPFS downloads are not supported on this browser.");
  }
  await requestPersistentStorage();
  await acquireWakeLock();

  const taskId = `file-${fileId}`;
  const ctrl = new AbortController();
  controllers.set(taskId, ctrl);

  const task = {
    id: taskId,
    fileId,
    name: name || "File",
    type: "file",
    folderName,
    status: "downloading",
    progress: 1,
    pct: 1,
    received: 0,
    total: 0,
    startTime: Date.now(),
  };
  tasks.set(taskId, task);
  notifyListeners();

  try {
    if (subtitles.length) {
      await ensureSubtitlesSavedOffline(subtitles, ctrl.signal, onSubtitleSaved);
    }
    const saved = await saveVideoToOpfs(fileId, streamUrl, {
      mimeType,
      name,
      signal: ctrl.signal,
      onProgress: (p) => {
        const cur = tasks.get(taskId);
        if (cur) {
          cur.pct = p.pct || 0;
          cur.progress = p.pct || 0;
          cur.received = p.received || 0;
          cur.total = p.total || 0;
          notifyListeners();
        }
      },
    });
    task.status = "completed";
    task.progress = 100;
    task.pct = 100;
    task.size = saved.size;
    notifyListeners();
    releaseWakeLock();
    controllers.delete(taskId);
    setTimeout(() => {
      if (tasks.get(taskId)?.status === "completed") {
        tasks.delete(taskId);
        notifyListeners();
      }
    }, 6000);
    return saved;
  } catch (err) {
    if (ctrl.signal.aborted) {
      tasks.delete(taskId);
    } else {
      task.status = "error";
      task.error = err?.message || "Download failed";
    }
    releaseWakeLock();
    controllers.delete(taskId);
    notifyListeners();
    throw err;
  }
}

export async function downloadFolderInBackground({
  folderPath,
  folderName,
  videos = [],
  subtitles = [],
  onItemDone,
  onSubtitleSaved,
}) {
  if (!videos.length && !subtitles.length) return { savedCount: 0, savedSubtitles: 0 };
  if (videos.length && !supportsOpfs()) {
    throw new Error("Offline OPFS downloads are not supported on this browser.");
  }
  await requestPersistentStorage();
  await acquireWakeLock();

  const leaf = folderName || folderPath.split("/").pop() || folderPath;
  const taskId = `folder-${folderPath}`;
  const ctrl = new AbortController();
  controllers.set(taskId, ctrl);

  const task = {
    id: taskId,
    folderPath,
    name: leaf,
    folderName: leaf,
    type: "folder",
    status: "downloading",
    progress: 0,
    current: 0,
    total: videos.length || subtitles.length,
    currentName: subtitles.length ? "Saving subtitles…" : videos[0]?.name || "",
    startTime: Date.now(),
  };
  tasks.set(taskId, task);
  notifyListeners();

  let savedCount = 0;
  let savedSubtitles = 0;
  const fileWeight = videos.length ? 100 / videos.length : 100;

  try {
    if (subtitles.length) {
      savedSubtitles = await ensureSubtitlesSavedOffline(
        subtitles,
        ctrl.signal,
        onSubtitleSaved,
      );
    }

    for (let i = 0; i < videos.length; i++) {
      if (ctrl.signal.aborted) break;
      const v = videos[i];
      task.current = i + 1;
      task.currentName = v.name;
      task.progress = Math.round(i * fileWeight);
      notifyListeners();

      const driveId = v.annotations?.driveFileId;
      const driveAcc = v.annotations?.driveAccountKey;
      const streamUrl = driveId
        ? `/api/v1/drive/files/${driveId}/stream${driveAcc ? `?account=${encodeURIComponent(driveAcc)}` : ""}`
        : v.storageKey
          ? `/api/v1/files/${v.id}/stream`
          : v.url || v.annotations?.cloudUrl || "";

      if (streamUrl) {
        await saveVideoToOpfs(v.id, streamUrl, {
          mimeType: v.mimeType || "video/mp4",
          name: v.name,
          signal: ctrl.signal,
          onProgress: (p) => {
            const overall = Math.min(
              99,
              Math.round(i * fileWeight + (p.pct || 0) * (fileWeight / 100)),
            );
            task.progress = overall;
            notifyListeners();
          },
        });
        savedCount++;
        if (typeof onItemDone === "function") {
          onItemDone(v);
        }
      }
    }

    if (!ctrl.signal.aborted) {
      task.status = "completed";
      task.progress = 100;
      task.currentName = "All files & subtitles downloaded";
      notifyListeners();
      setTimeout(() => {
        if (tasks.get(taskId)?.status === "completed") {
          tasks.delete(taskId);
          notifyListeners();
        }
      }, 6000);
    }
    releaseWakeLock();
    controllers.delete(taskId);
    return { savedCount, savedSubtitles };
  } catch (err) {
    if (ctrl.signal.aborted) {
      tasks.delete(taskId);
    } else {
      task.status = "error";
      task.error = err?.message || "Folder download failed";
    }
    releaseWakeLock();
    controllers.delete(taskId);
    notifyListeners();
    throw err;
  }
}
