const API_BASE = "/api/v1";

export async function apiRequest(path, options = {}) {
  const { method = "GET", body, headers = {}, timeoutMs = 0 } = options;
  const controller = timeoutMs > 0 ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;
  const init = {
    method,
    credentials: "include",
    cache: "no-store",
    headers: {
      "X-Requested-With": "PersonalWorkspace",
      ...headers,
    },
    ...(controller ? { signal: controller.signal } : {}),
  };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch (fetchErr) {
    if (fetchErr?.name === "AbortError") {
      const err = new Error("Server request timed out");
      err.status = 408;
      err.code = "TIMEOUT";
      throw err;
    }
    throw fetchErr;
  } finally {
    if (timer) clearTimeout(timer);
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallbackMessage =
      res.status === 413
        ? "File is too large for the server upload limit (~3.3 MB on Vercel)."
        : `Request failed with status ${res.status}`;
    const err = new Error(json?.error?.message || fallbackMessage);
    err.status = res.status;
    err.code = json?.error?.code || (res.status === 413 ? "PAYLOAD_TOO_LARGE" : "API_ERROR");
    err.details = json?.error?.details;
    throw err;
  }
  return json;
}

export const api = {
  getSession: () => apiRequest("/auth/session"),
  ensureOwnerSession: () =>
    apiRequest("/auth/owner-session", { method: "POST" }),
  login: (payload) => apiRequest("/auth/login", { method: "POST", body: payload }),
  register: (payload) =>
    apiRequest("/auth/register", { method: "POST", body: payload }),
  logout: () => apiRequest("/auth/logout", { method: "POST" }),
  verifyEmail: (payload) =>
    apiRequest("/auth/verify-email", { method: "POST", body: payload }),
  requestReset: (payload) =>
    apiRequest("/auth/request-reset", { method: "POST", body: payload }),
  setupPin: (pin) =>
    apiRequest("/auth/pin/setup", { method: "POST", body: { pin } }),
  verifyPin: (pin) =>
    apiRequest("/auth/pin/verify", { method: "POST", body: { pin } }),
  lockPin: () => apiRequest("/auth/pin/lock", { method: "POST" }),
  resetPin: () => apiRequest("/auth/pin/reset", { method: "POST" }),
  recoverPin: (payload) =>
    apiRequest("/auth/pin/recover", { method: "POST", body: payload }),
  requestPinResetEmail: (payload = {}) =>
    apiRequest("/auth/pin/request-reset-email", {
      method: "POST",
      body: { origin: window.location.origin, ...payload },
    }),
  verifyPinResetToken: (token) =>
    apiRequest(
      `/auth/pin/reset-token/verify?token=${encodeURIComponent(token)}`,
    ),
  resetPinWithToken: (payload) =>
    apiRequest("/auth/pin/reset-with-token", { method: "POST", body: payload }),

  getWorkspace: () => apiRequest("/workspace"),
  syncWorkspace: (workspace, options = {}) =>
    apiRequest("/sync", {
      method: "POST",
      body: {
        workspace,
        allowEmptyOverwrite: Boolean(options.allowEmptyOverwrite),
        knownLibrary: options.knownLibrary,
      },
    }),
  resetWorkspace: () => apiRequest("/workspace/reset", { method: "POST" }),

  getVaultStatus: () => apiRequest("/vault/status"),
  touchVault: () => apiRequest("/vault/status?touch=1"),
  unlockVault: (payload) =>
    apiRequest("/vault/unlock", { method: "POST", body: payload }),
  lockVault: () => apiRequest("/vault/lock", { method: "POST" }),
  getVaultItems: () => apiRequest("/vault/items"),
  createVaultItem: (payload) =>
    apiRequest("/vault/items", { method: "POST", body: payload }),
  updateVaultItem: (id, payload) =>
    apiRequest(`/vault/items/${id}`, { method: "PATCH", body: payload }),
  deleteVaultItem: (id) =>
    apiRequest(`/vault/items/${id}`, { method: "DELETE" }),

  proposeAssistantAction: (payload) =>
    apiRequest("/assistant/proposals", { method: "POST", body: payload }),
  confirmAssistantAction: (id, payload) =>
    apiRequest(`/assistant/proposals/${id}/confirm`, {
      method: "POST",
      body: { payload },
    }),
  undoAssistantAction: (id) =>
    apiRequest(`/assistant/proposals/${id}/undo`, { method: "POST" }),

  connectIntegration: (provider, body) =>
    apiRequest(`/integrations/${provider}/connect`, { method: "POST", body }),
  disconnectIntegration: (provider) =>
    apiRequest(`/integrations/${encodeURIComponent(provider)}`, { method: "DELETE" }),
  saveAiConfig: (payload) =>
    apiRequest("/integrations/ai/config", { method: "POST", body: payload }),
  getAiConnectors: () => apiRequest("/integrations/ai/connectors"),
  saveAiConnectors: (connectors) =>
    apiRequest("/integrations/ai/connectors", {
      method: "PUT",
      body: { connectors },
    }),
  getMcpTokens: () => apiRequest("/mcp/tokens"),
  createMcpToken: (payload) =>
    apiRequest("/mcp/tokens", { method: "POST", body: payload }),
  revokeMcpToken: (id) =>
    apiRequest(`/mcp/tokens/${encodeURIComponent(id)}`, { method: "DELETE" }),
  updateProject: (id, body) =>
    apiRequest(`/projects/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteProject: (id) =>
    apiRequest(`/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getMailMessages: () => apiRequest("/mail/messages"),
  getDriveFiles: (account, folder = "root", pageToken) => {
    const params = new URLSearchParams({ folder });
    if (account) params.set("account", account);
    if (pageToken) params.set("pageToken", pageToken);
    return apiRequest(`/drive/files?${params}`);
  },
  copyDriveItem: (body) => apiRequest("/drive/import", { method: "POST", body }),
  exportToDrive: (body) => apiRequest("/drive/export", { method: "POST", body }),
  uploadFile: (payload) =>
    apiRequest("/files", { method: "POST", body: payload }),
  uploadFileStream: (file, meta = {}, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE}/files/upload-stream`, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader("X-Requested-With", "PersonalWorkspace");
      xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
      if (meta.id) xhr.setRequestHeader("X-File-Id", encodeURIComponent(meta.id));
      if (meta.name)
        xhr.setRequestHeader("X-File-Name", encodeURIComponent(meta.name));
      if (meta.originalName || file.name)
        xhr.setRequestHeader(
          "X-File-Original-Name",
          encodeURIComponent(meta.originalName || file.name),
        );
      if (meta.type)
        xhr.setRequestHeader("X-File-Type", encodeURIComponent(meta.type));
      if (typeof meta.folder === "string")
        xhr.setRequestHeader("X-File-Folder", encodeURIComponent(meta.folder));
      if (meta.source)
        xhr.setRequestHeader("X-File-Source", encodeURIComponent(meta.source));
      if (meta.modified)
        xhr.setRequestHeader(
          "X-File-Modified",
          encodeURIComponent(meta.modified),
        );
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && typeof onProgress === "function") {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };
      xhr.onload = () => {
        let json = {};
        try {
          json = JSON.parse(xhr.responseText || "{}");
        } catch {
          // ignore
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(json);
        } else {
          reject(
            new Error(
              json?.error?.message || `Stream upload failed (${xhr.status})`,
            ),
          );
        }
      };
      xhr.onerror = () => reject(new Error("Network error while streaming video"));
      xhr.send(file);
    }),
};
