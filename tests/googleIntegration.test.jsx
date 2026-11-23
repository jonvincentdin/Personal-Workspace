import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../server/app.js";
import { query } from "../db/pool.js";
import { encryptVaultValue } from "../server/crypto.js";
import {
  createGoogleAuthUrl,
  fetchGoogleDriveFilesForUser,
  getGoogleConfig,
  streamGoogleDriveFile,
  verifyGoogleOAuthState,
} from "../server/googleIntegration.js";
import { useStore } from "../src/components/Store.jsx";
import { Settings } from "../src/components/Utilities.jsx";
import Workspace from "../src/components/Workspace.jsx";

vi.mock("../src/components/Store.jsx", () => ({ useStore: vi.fn() }));
vi.mock("../db/pool.js", () => ({ query: vi.fn(), withTransaction: vi.fn() }));

const callback = "/api/v1/integrations/google/callback";
const origin = "https://workspace.example.test";

describe("Google OAuth deployment configuration", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("GOOGLE_CLIENT_ID", "test-client");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret");
    vi.stubEnv("GOOGLE_REDIRECT_URI", origin + callback);
    vi.stubEnv("FRONTEND_ORIGIN", origin);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    query.mockReset();
  });

  function driveAuthUrl() {
    return new URL(createGoogleAuthUrl({
      userId: "owner",
      accountKey: "drive",
      sessionId: "session",
    }));
  }

  it("requires explicit public URLs on Vercel", () => {
    expect(getGoogleConfig().configured).toBe(true);
    vi.stubEnv("GOOGLE_REDIRECT_URI", "");
    expect(getGoogleConfig().configured).toBe(false);
    expect(driveAuthUrl).toThrow("Google sign-in is unavailable");
  });

  it("uses the configured callback and rejects modified or expired state", () => {
    const url = driveAuthUrl();
    const state = url.searchParams.get("state");
    expect(url.searchParams.get("redirect_uri")).toBe(origin + callback);
    expect(url.searchParams.get("prompt")).toBe("select_account consent");
    expect(verifyGoogleOAuthState(state)).toMatchObject({
      accountKey: "drive",
      userId: "owner",
      sessionId: "session",
    });
    expect(verifyGoogleOAuthState("x" + state)).toBeNull();
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 16 * 60 * 1000);
    try {
      expect(verifyGoogleOAuthState(state)).toBeNull();
    } finally {
      now.mockRestore();
    }
  });

  it("removes credential writes and returns failed Drive authorization to Drive", async () => {
    const routes = createApp().router.stack.map(({ route }) => route).filter(Boolean);
    expect(routes.some(({ path }) => path === "/api/v1/integrations/google/config")).toBe(false);
    const handler = routes.find(({ path }) => path === callback).stack[0].handle;
    const res = { redirect: vi.fn() };
    await handler({ query: { state: driveAuthUrl().searchParams.get("state"), error: "access_denied" } }, res);
    expect(res.redirect).toHaveBeenCalledWith(origin + "/#/workspace/google-drive?oauth_error=1");
  });

  it("preserves the legacy account and saves another account under its own key", async () => {
    const handler = createApp().router.stack
      .find(({ route }) => route?.path === callback).route.stack[0].handle;
    const state = driveAuthUrl().searchParams.get("state");
    for (const [subject, email, existing, expected] of [
      ["101", "first@example.test", [{ account_key: "drive" }], "drive"],
      ["202", "second@example.test", [], "drive:MjAy"],
    ]) {
      query.mockReset()
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: "session", user_id: "owner" }] })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ rows: existing })
        .mockResolvedValueOnce({});
      vi.stubGlobal("fetch", vi.fn()
        .mockResolvedValueOnce(Response.json({ access_token: "test-access", refresh_token: "test-refresh" }))
        .mockResolvedValueOnce(Response.json({ sub: subject, email, email_verified: true })));

      const res = { redirect: vi.fn() };
      await handler({ query: { state, code: "test-code" }, headers: { authorization: "Bearer test-session" } }, res);
      expect(query.mock.calls[2][1]).toEqual(["owner", `drive:${Buffer.from(subject).toString("base64url")}`, email]);
      expect(query.mock.calls[3][1].slice(1, 4)).toEqual(["owner", "google_drive", expected]);
      expect(res.redirect).toHaveBeenCalledWith(origin + "/#/workspace/google-drive?account=" + encodeURIComponent(expected));
    }
  });

  it("reports a disabled Drive API for the selected account", async () => {
    query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{
        token_encrypted: encryptVaultValue(JSON.stringify({ access_token: "second-drive-token" })),
        expires_at: new Date(Date.now() + 3_600_000),
      }],
    });
    const fetchDrive = vi.fn().mockResolvedValue(Response.json({
      error: { details: [{ reason: "SERVICE_DISABLED" }] },
    }, { status: 403 }));
    vi.stubGlobal("fetch", fetchDrive);
    await expect(fetchGoogleDriveFilesForUser("owner", "drive:MjAy"))
      .rejects.toMatchObject({ code: "DRIVE_API_DISABLED", status: 503 });
    expect(query.mock.calls[0][1]).toEqual(["owner", "drive:MjAy"]);
    expect(fetchDrive.mock.calls[0][1].headers.Authorization).toBe("Bearer second-drive-token");
  });

  it("does not fall back to another account when an explicitly selected stream account is disconnected", async () => {
    query.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    await expect(streamGoogleDriveFile("owner", "drive-file-id", "bytes=0-", "drive:MjAy"))
      .rejects.toMatchObject({ code: "DRIVE_NOT_CONNECTED" });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual(["owner", "drive:MjAy"]);
  });
});

function render(path, configured = false, driveAccounts = []) {
  useStore.mockReturnValue({
    data: { settings: {}, connections: { drive: driveAccounts.length > 0 }, profile: {}, driveAccounts },
    providers: { googleOAuthConfigured: configured },
    serverConnected: true,
  });
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/settings" element={<Settings />} />
        <Route path="/workspace/:view" element={<Workspace />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Google Drive disconnected state", () => {
  it.each(["/workspace/google-drive", "/settings?section=connected-apps"])(
    "shows one plain-language error and hides OAuth setup on %s",
    (path) => {
      const markup = render(path);
      expect(markup.match(/You are not connected to Google Drive\./g)).toHaveLength(1);
      expect(markup).not.toMatch(/GOOGLE_CLIENT|Configure Google OAuth|Update Google OAuth|>Connect(?: Drive)?<\/span>/);
    },
  );

  it("offers authorization when configured and shows loading when connected", () => {
    expect(render("/workspace/google-drive", true)).toContain(">Connect Drive</span>");
    const connected = render("/workspace/google-drive?account=drive%3AMjAy", true, [
      { key: "drive", email: "first@example.test" },
      { key: "drive:MjAy", email: "second@example.test" },
    ]);
    expect(connected).toContain(">Add Google account</span>");
    expect(connected).toContain('value="drive:MjAy" selected="">second@example.test');
    expect(connected).toContain("first@example.test");
    expect(connected).toContain(">Disconnect Drive</span>");
    expect(connected).toContain("Loading Google Drive files");
    expect(connected).not.toContain("You are not connected");
  });
});
