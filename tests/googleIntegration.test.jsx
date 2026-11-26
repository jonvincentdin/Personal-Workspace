import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../server/app.js";
import { collectDriveImport, copyGoogleDriveItem } from "../server/driveImport.js";
import { query, withTransaction } from "../db/pool.js";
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
    withTransaction.mockReset();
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

  it("lists direct folder children with a breadcrumb and forwards pagination", async () => {
    query.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{
        token_encrypted: encryptVaultValue(JSON.stringify({ access_token: "test-token" })),
        expires_at: new Date(Date.now() + 3_600_000),
      }],
    });
    const folderMime = "application/vnd.google-apps.folder";
    const fetchDrive = vi.fn(async (url) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith("/files")) {
        expect(searchParams.get("q")).toBe("'reports' in parents and trashed = false");
        return Response.json({ nextPageToken: "more", files: [
          { id: "documents", name: "Documents", mimeType: folderMime },
          { id: "notes", name: "Notes.md", mimeType: "text/markdown" },
        ] });
      }
      return Response.json(pathname.endsWith("/reports")
        ? { id: "reports", name: "Reports", mimeType: folderMime, parents: ["driveRoot"] }
        : { id: "driveRoot", name: "My Drive", mimeType: folderMime });
    });
    vi.stubGlobal("fetch", fetchDrive);
    const page = await fetchGoogleDriveFilesForUser("owner", "drive", { folder: "reports" });
    expect(page.path).toEqual([{ id: "reports", name: "Reports" }]);
    expect(page.entries.map(({ type }) => type)).toEqual(["folder", "md"]);
    expect(page.nextPageToken).toBe("more");
  });

  it("saves a folder tree and its file records under one owner transaction", async () => {
    query.mockResolvedValue({
      rowCount: 1,
      rows: [{
        token_encrypted: encryptVaultValue(JSON.stringify({ access_token: "test-token" })),
        expires_at: new Date(Date.now() + 3_600_000),
      }],
    });
    const folderMime = "application/vnd.google-apps.folder";
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const { pathname, searchParams } = new URL(url);
      if (searchParams.get("alt") === "media") return new Response("Complete report");
      if (!pathname.endsWith("/files")) return Response.json({ id: "reports", name: "Reports", mimeType: folderMime });
      return Response.json({ files: searchParams.get("q").includes("'reports'") ? [
        { id: "archive", name: "Archive", mimeType: folderMime },
        { id: "readme", name: "Readme.txt", mimeType: "text/plain" },
        { id: "recording", name: "Recording.mkv", mimeType: "video/matroska", size: "4000000000" },
      ] : [] });
    }));

    const folderRows = [];
    const fileRows = [];
    const client = { query: vi.fn(async (sql, values) => {
      expect(values.includes("owner")).toBe(true);
      if (sql.startsWith("SELECT name FROM folders") && sql.includes("UNION")) return { rows: [{ name: "Reports" }] };
      if (sql.startsWith("INSERT INTO folders")) folderRows.push({ name: values[2] });
      if (sql.startsWith("INSERT INTO files")) {
        const [id, , folder, name, original, type, mime, source, content, size, annotations] = values;
        fileRows.push({ id, folder_name: folder, name, original_name: original, type, mime_type: mime, source, content, size_bytes: size, annotations: JSON.parse(annotations) });
      }
      if (sql.startsWith("SELECT * FROM files")) return { rows: fileRows };
      if (sql.startsWith("SELECT name FROM folders") && sql.includes("starts_with")) return { rows: folderRows };
      return { rows: [], rowCount: 0 };
    }) };
    withTransaction.mockImplementation((work) => work(client));
    const saved = await copyGoogleDriveItem("owner", "drive", "reports", "b31e9c85-9f61-4bbd-bfcc-8be82fee89e0");
    expect(withTransaction).toHaveBeenCalledTimes(1);
    expect(client.query.mock.calls[0][0]).toContain("pg_advisory_xact_lock");
    expect(saved.folder).toBe("Reports (2)");
    expect(saved.folders).toEqual(["Reports (2)", "Reports (2)/Archive"]);
    expect(saved.files).toMatchObject([
      { name: "Readme", content: "Complete report", source: "Google Drive text copy" },
      { type: "video", sizeBytes: 4_000_000_000, annotations: { driveFileId: "recording", driveAccountKey: "drive" } },
    ]);
  });
});

it("allows AI connector configuration on Vercel without requiring host env vars", async () => {
  vi.stubEnv("VERCEL", "1");
  try {
    const handler = createApp().router.stack
      .find(({ route }) => route?.path === "/api/v1/integrations/ai/config")
      .route.stack.at(-1).handle;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await handler({ userId: null, body: {} }, res);
    expect(res.status).not.toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        providers: expect.objectContaining({ aiManagedByHost: false }),
      }),
    }));
  } finally {
    vi.unstubAllEnvs();
  }
});

it("copies nested and empty folders, preserves text and subtitles, and keeps large video linked", async () => {
  const root = { id: "rootFolder", name: "Reports", type: "folder" };
  const empty = { id: "empty", name: "Empty", type: "folder" };
  const text = { id: "text", name: "Report.txt", type: "txt", mimeType: "text/plain", canDownload: true, sizeBytes: 7 };
  const sub = { id: "sub", name: "Movie.srt", type: "srt", mimeType: "application/x-subrip", canDownload: true, sizeBytes: 25 };
  const video = { id: "video", name: "Presentation.mkv", type: "video", sizeBytes: 5_000_000_000 };
  const list = vi.fn(async (id, token) => {
    if (id === empty.id) return { entries: [] };
    return token ? { entries: [video] } : { entries: [empty, text, sub], nextPageToken: "page2" };
  });
  const bytes = vi.fn(async (fileId) => new Response(fileId === "sub" ? "1\n00:00:00,000 --> 00:00:02,000\nHello" : "Summary"));
  const plan = await collectDriveImport({ item: async () => root, list, bytes }, root.id);
  expect(plan.folders).toEqual([[], ["Empty"]]);
  expect(plan.files.map(({ item, path, content }) => ({ id: item.id, path, content }))).toEqual([
    { id: text.id, path: [], content: "Summary" },
    { id: sub.id, path: [], content: "1\n00:00:00,000 --> 00:00:02,000\nHello" },
    { id: video.id, path: [], content: null },
  ]);
  expect(list).toHaveBeenCalledWith(root.id, "page2");
  expect(bytes).toHaveBeenCalledWith(text.id);
  expect(bytes).toHaveBeenCalledWith(sub.id);
});

function render(path, configured = false, driveAccounts = [], files = []) {
  useStore.mockReturnValue({
    data: { settings: {}, connections: { drive: driveAccounts.length > 0 }, profile: {}, driveAccounts, files },
    drafts: {},
    backgroundDownloads: [],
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

it.each(["app-drive", "all-documents", "trash"])(
  "uses long-press selection with file selection controls hidden on %s",
  (view) => {
    const markup = render(`/workspace/${view}`, false, [], [
      { id: "notes", name: "Notes.txt", type: "txt", deleted: view === "trash" },
    ]);
    expect(markup).toContain('aria-label="Filters"');
    expect(markup).toContain("Notes.txt");
    expect(markup).not.toContain(">Select</span>");
    expect(markup).not.toContain(">Select all<");
    expect(markup).not.toContain('type="checkbox"');
  },
);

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
