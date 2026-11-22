const API_BASE = "/api/v1";

export async function apiRequest(path, options = {}) {
  const { method = "GET", body, headers = {} } = options;
  const init = {
    method,
    credentials: "include",
    headers: {
      "X-Requested-With": "PersonalWorkspace",
      ...headers,
    },
  };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}${path}`, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      json?.error?.message || `Request failed with status ${res.status}`,
    );
    err.status = res.status;
    err.code = json?.error?.code || "API_ERROR";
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
  savePinSmtpConfig: (payload) =>
    apiRequest("/auth/pin/smtp-config", { method: "POST", body: payload }),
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
  syncWorkspace: (workspace) =>
    apiRequest("/sync", { method: "POST", body: { workspace } }),
  resetWorkspace: () => apiRequest("/workspace/reset", { method: "POST" }),

  getVaultStatus: () => apiRequest("/vault/status"),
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

  connectIntegration: (provider) =>
    apiRequest(`/integrations/${provider}/connect`, { method: "POST" }),
  disconnectIntegration: (provider) =>
    apiRequest(`/integrations/${provider}`, { method: "DELETE" }),
  saveGoogleConfig: (payload) =>
    apiRequest("/integrations/google/config", { method: "POST", body: payload }),
  getMailMessages: () => apiRequest("/mail/messages"),
  getDriveFiles: () => apiRequest("/drive/files"),
  uploadFile: (payload) =>
    apiRequest("/files", { method: "POST", body: payload }),
};
