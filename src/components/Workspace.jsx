import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Plus,
  Upload,
  Grid2X2,
  List,
  Star,
  FileText,
  Folder,
  MoreHorizontal,
  Trash2,
  RotateCcw,
  Download,
  Copy,
  Cloud,
  ArrowRight,
  SlidersHorizontal,
  Sparkles,
  FolderPlus,
  X,
  Film,
} from "lucide-react";
import { zipSync, strToU8 } from "fflate";
import { useStore } from "./Store";
import { formats, TODAY, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";
import {
  supportsFileSystemAccess,
  pickLocalVideoHandle,
  saveLocalFileHandle,
  rememberSessionMediaUrl,
  deleteLocalFileHandle,
  formatFileSize,
  isVideoSavedOffline,
  parseCloudVideoUrl,
} from "../lib/localMediaStore";
import {
  Button,
  IconButton,
  Badge,
  Field,
  Select,
  PageTitle,
  SearchField,
  Empty,
  Modal,
  Confirm,
  Progress,
  download,
} from "./ui";

export function NewDocument({ onClose, defaultFolder = "Personal" }) {
  const { data, add, setOpenDocs } = useStore();
  const navigate = useNavigate();
  const [type, setType] = useState(null);
  const [name, setName] = useState("");
  const [folder, setFolder] = useState(defaultFolder || "Personal");
  const [template, setTemplate] = useState("Blank");
  const selected = formats.find((f) => f.type === type);
  const folderOptions = Array.from(
    new Set([
      "Personal",
      "Projects",
      "Travel",
      ...(data.folders || []),
      defaultFolder,
    ].filter(Boolean)),
  );

  function create(e) {
    e.preventDefault();
    let content =
      type === "xlsx"
        ? JSON.stringify([
            ["Category", "Value"],
            ["", ""],
          ])
        : type === "json"
          ? "{\n  \n}"
          : type === "csv"
            ? "Name,Value\n,"
            : type === "note" || type === "docx"
              ? `<h1>${name.replace(/[<>&]/g, "")}</h1><p>Start with a little thought.</p>`
              : "";
    if (template === "Meeting notes")
      content =
        type === "md"
          ? "# Meeting notes\n\n## Discussion\n\n## Next steps"
          : type === "note" || type === "docx"
            ? "<h1>Meeting notes</h1><h2>Discussion</h2><p></p><h2>Next steps</h2><ul><li></li></ul>"
            : "Meeting notes\n\nDiscussion\n\nNext steps";
    const file = add(
      "files",
      {
        name: name.trim(),
        type,
        folder,
        source: "App copy",
        content,
        modified: TODAY,
        lastOpenedAt: new Date().toISOString(),
      },
      "Document created",
      "/workspace/all-documents",
    );
    setOpenDocs((v) => [...v, file.id]);
    navigate("/workspace/editor/" + file.id);
    onClose();
  }
  return (
    <Modal
      title={type ? "A new beginning" : "What would you like to create?"}
      onClose={onClose}
      wide
    >
      {!type ? (
        <>
          <p className="pw-muted">Choose the right space for your idea.</p>
          <div className="pw-type-chooser">
            {formats.map((f) => (
              <button key={f.type} onClick={() => setType(f.type)}>
                <span className={`pw-file-icon ${f.type}`}>
                  <FileText size={21} />
                  <small>{f.ext}</small>
                </span>
                <div>
                  <strong>{f.label}</strong>
                  <p>{f.detail}</p>
                </div>
                <ArrowRight size={17} />
              </button>
            ))}
          </div>
          <p className="pw-muted">
            PDF and image workspaces open from imported files.
          </p>
        </>
      ) : (
        <form className="pw-form" onSubmit={create}>
          <Button type="button" kind="text" onClick={() => setType(null)}>
            ← Change format
          </Button>
          <Badge>
            {selected.label} · {selected.ext}
          </Badge>
          <Field
            label="Document name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
            maxLength={120}
          />
          <div className="pw-form-grid">
            <Select
              label="Folder"
              options={folderOptions}
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
            />
            <Select
              label="Template"
              options={[
                "Blank",
                ...(["note", "docx", "txt", "md"].includes(type)
                  ? ["Meeting notes"]
                  : []),
              ]}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            />
          </div>
          <div className="pw-form-actions">
            <Button onClick={onClose} type="button">
              Cancel
            </Button>
            <Button kind="primary" type="submit">
              Create {selected.label.toLowerCase()}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function GoogleDrive() {
  const { data, setData, add, notify, providers, serverConnected } = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [driveResult, setDriveResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  const accounts = data.driveAccounts || [];
  const account = accounts.find(({ key }) => key === params.get("account")) || accounts[0];
  const accountKey = account?.key;
  const canUseDrive = serverConnected && !data.settings.offline;
  const canLoad = canUseDrive && Boolean(accountKey);
  const result = driveResult?.accountKey === accountKey && driveResult?.retry === retry
    ? driveResult
    : null;
  const driveFiles = result?.files || [];
  const needsReconnect = result?.code === "DRIVE_NOT_CONNECTED";
  const oauthFailed = params.has("oauth_error");

  useEffect(() => {
    if (!canLoad) return;
    let active = true;
    api
      .getDriveFiles(accountKey)
      .then((res) => {
        if (active) setDriveResult({ accountKey, retry, files: res.data || [] });
      })
      .catch((err) => {
        if (active) setDriveResult({
          accountKey,
          retry,
          code: err.code || "DRIVE_FETCH_ERROR",
          message: err.status ? err.message : "Google Drive files could not be loaded. Try again.",
        });
      });
    return () => {
      active = false;
    };
  }, [canLoad, accountKey, retry]);

  async function connect(reconnectAccount) {
    setPending(true);
    try {
      const res = await api.connectIntegration(
        "drive",
        reconnectAccount ? { reconnectAccount } : undefined,
      );
      if (!res?.data?.authUrl) throw new Error("Google sign-in could not start. Try again.");
      window.location.href = res.data.authUrl;
    } catch (err) {
      notify(err.message);
      setPending(false);
    }
  }

  async function disconnect() {
    setPending(true);
    try {
      await api.disconnectIntegration(accountKey);
      setData((current) => {
        const driveAccounts = current.driveAccounts.filter(({ key }) => key !== accountKey);
        return {
          ...current,
          driveAccounts,
          connections: { ...current.connections, [accountKey]: false, drive: driveAccounts.length > 0 },
        };
      });
      notify("Google Drive account disconnected");
    } catch (err) {
      notify(err.message);
    } finally {
      setPending(false);
    }
  }

  const connectionError = oauthFailed
    ? params.has("wrong_account")
      ? "Select the same Google account to reconnect this Drive."
      : "Google Drive sign-in failed. Try connecting again."
    : !account
      ? "You are not connected to Google Drive."
      : canLoad ? result?.message : null;

  return (
    <>
      <PageTitle
        title="Google Drive"
        description="Browse files from your connected Google accounts."
      >
        {providers.googleOAuthConfigured && (
          <Button
            kind="primary"
            disabled={!canUseDrive || pending}
            onClick={() => connect()}
          >
            {account ? "Add Google account" : "Connect Drive"}
          </Button>
        )}
      </PageTitle>
      {account && (
        <div className="pw-row-wrap pw-drive-account-controls">
          <Select
            label="Google account"
            options={accounts.map(({ key, email, label }) => ({
              value: key,
              label: email || label || "Google Drive",
            }))}
            value={accountKey}
            onChange={(event) => setParams({ account: event.target.value })}
          />
          {needsReconnect && providers.googleOAuthConfigured && (
            <Button
              disabled={!canUseDrive || pending}
              onClick={() => connect(accountKey)}
            >
              Reconnect Drive
            </Button>
          )}
          <Button disabled={!canUseDrive || pending} onClick={disconnect}>
            Disconnect Drive
          </Button>
        </div>
      )}
      {connectionError && (
        <div className="pw-drive-feedback">
          <div className="pw-error-banner" role="alert">
            {connectionError}
          </div>
          {canLoad && result?.code && !needsReconnect && (
            <Button onClick={() => {
              if (oauthFailed) setParams({ account: accountKey }, { replace: true });
              setRetry((value) => value + 1);
            }}>
              Retry
            </Button>
          )}
        </div>
      )}
      {data.settings.offline && (
        <div className="pw-notice">
          Offline mode. New provider connections and uncached files are
          unavailable.
        </div>
      )}
      {canLoad && driveFiles.length > 0 ? (
        <div className="pw-list-surface">
          {driveFiles.map((f) => (
            <div className="pw-file-row" key={f.id}>
              <span className={`pw-file-icon ${f.type}`}>
                <FileText size={20} />
              </span>
              <div className="pw-file-name">
                <strong>{f.name}</strong>
                <small>
                  Google Drive original · read-only · {f.modified || "Recent"}
                </small>
              </div>
              <Badge>{f.type.toUpperCase()}</Badge>
              <Button
                icon={Copy}
                onClick={() => {
                  const isVideo = f.type === "video";
                  const file = add(
                    "files",
                    {
                      name: f.name.replace(/\.[^.]+$/, ""),
                      originalName: f.name,
                      type: f.type,
                      mimeType: f.mimeType || (isVideo ? "video/mp4" : "text/plain"),
                      folder: isVideo ? "Movies" : "Personal",
                      sizeBytes: Number(f.sizeBytes || 0),
                      source: isVideo
                        ? "Google Drive video · 0 KB in Neon"
                        : "Imported Google Drive copy",
                      content: isVideo
                        ? ""
                        : f.type === "xlsx"
                          ? JSON.stringify([
                              ["Imported from Google Drive", f.name],
                              ["Source ID", f.id],
                            ])
                          : `<h1>${f.name.replace(/[<>&]/g, "")}</h1><p>Imported copy from Google Drive.</p>`,
                      annotations: isVideo
                        ? {
                            driveFileId: f.id,
                            driveAccountKey: accountKey,
                            cloudUrl: f.webViewLink || "",
                          }
                        : {},
                      modified: TODAY,
                    },
                    isVideo
                      ? "Google Drive video linked (0 KB video data in Neon)"
                      : "File imported as a separate App Drive copy",
                    "/workspace/all-documents",
                  );
                  navigate("/workspace/editor/" + file.id);
                }}
              >
                Import copy
              </Button>
              {f.webViewLink && (
                <a
                  className="pw-btn text"
                  href={f.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open in Google
                </a>
              )}
            </div>
          ))}
        </div>
      ) : canLoad && !result?.code && !oauthFailed ? (
        result === null ? (
          <p className="pw-muted" role="status">Loading Google Drive files…</p>
        ) : (
          <Empty title="No Google Drive files found." />
        )
      ) : null}
    </>
  );
}

export default function Workspace() {
  const { view } = useParams();
  const {
    data,
    update,
    add,
    commit,
    openDocs,
    drafts,
    notify,
    serverConnected,
    setAssistant,
    bringDocumentsToAssistant,
    assistantDocs,
  } = useStore();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("All folders");
  const [type, setType] = useState("All types");
  const [sort, setSort] = useState("Recent first");
  const [grid, setGrid] = useState(false);
  const [chooser, setChooser] = useState(false);
  const [selected, setSelected] = useState([]);
  const [action, setAction] = useState(null);
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("Personal");
  const [confirm, setConfirm] = useState(null);
  const [upload, setUpload] = useState(null);
  const [favorites, setFavorites] = useState(false);
  const [folderNew, setFolderNew] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderError, setFolderError] = useState("");
  const [cloudVideoModal, setCloudVideoModal] = useState(false);
  const [cloudVideoName, setCloudVideoName] = useState("");
  const [cloudVideoUrl, setCloudVideoUrl] = useState("");
  const [cloudVideoError, setCloudVideoError] = useState("");
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const input = useRef(null);
  const activeFilterCount =
    (folder !== "All folders" ? 1 : 0) +
    (type !== "All types" ? 1 : 0) +
    (favorites ? 1 : 0) +
    (sort !== "Recent first" ? 1 : 0);

  if (view === "google-drive") return <GoogleDrive />;

  const allFolders = Array.from(
    new Set([
      "Personal",
      "Projects",
      "Travel",
      ...(data.folders || []),
      ...data.files.map((f) => f.folder).filter(Boolean),
    ]),
  );

  const trash = view === "trash";
  let files = data.files.filter(
    (f) =>
      !!f.deleted === trash &&
      (!favorites || f.favorite) &&
      f.name.toLowerCase().includes(query.toLowerCase()) &&
      (folder === "All folders" || f.folder === folder) &&
      (type === "All types" || f.type === type),
  );
  if (view === "open-documents")
    files = files.filter((f) => openDocs.includes(f.id));
  if (view === "recent-documents") {
    files = [...files]
      .sort((a, b) =>
        (b.lastOpenedAt || b.modified || "").localeCompare(
          a.lastOpenedAt || a.modified || "",
        ),
      )
      .slice(0, 12);
  } else {
    files.sort((a, b) =>
      sort === "Name A–Z"
        ? a.name.localeCompare(b.name)
        : (b.modified || "").localeCompare(a.modified || ""),
    );
  }

  const title =
    view === "recent-documents"
      ? "Recent Documents"
      : view === "open-documents"
        ? "Open Documents"
        : view === "app-drive"
          ? "App Drive"
          : trash
            ? "Trash"
            : "All Documents";

  const activeFiles = data.files.filter((f) => !f.deleted);
  const defaultFolders = ["Personal", "Projects", "Travel"];

  function openNewFolderModal() {
    setNewFolderName("");
    setFolderError("");
    setFolderNew(true);
  }

  function handleCreateFolder(e) {
    e.preventDefault();
    const cleaned = newFolderName.trim();
    if (!cleaned) {
      setFolderError("Enter a folder name.");
      return;
    }
    const existing = allFolders.find(
      (f) => f.toLowerCase() === cleaned.toLowerCase(),
    );
    if (existing) {
      setFolderError(`Folder “${existing}” already exists.`);
      return;
    }
    commit(`Folder “${cleaned}” created`, (d) => ({
      ...d,
      folders: [...(d.folders || []), cleaned],
    }));
    setFolder(cleaned);
    setNewFolderName("");
    setFolderError("");
    setFolderNew(false);
  }

  function handleRemoveFolder(folderName) {
    commit(`Folder “${folderName}” removed`, (d) => ({
      ...d,
      folders: (d.folders || []).filter((x) => x !== folderName),
      files: (d.files || []).map((f) =>
        f.folder === folderName ? { ...f, folder: "Personal" } : f,
      ),
    }));
    if (folder === folderName) setFolder("All folders");
  }

  async function importFiles(list) {
    const chosen = [...list];
    if (!chosen.length) return;
    setUpload({
      name: chosen.length === 1 ? chosen[0].name : `${chosen.length} files`,
      progress: 15,
    });
    const records = [];
    for (const f of chosen) {
      const ext = f.name.split(".").pop().toLowerCase();
      const fileType =
        ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp"
          ? "image"
          : ["mp4", "webm", "mov", "m4v", "ogv", "mkv"].includes(ext)
            ? "video"
            : ext === "tsv"
              ? "csv"
              : ["txt", "md", "json", "csv", "docx", "xlsx", "pdf"].includes(ext)
                ? ext
                : null;
      if (!fileType) {
        notify(`${f.name}: unsupported type. Original file unchanged.`);
        continue;
      }
      if (fileType !== "video" && f.size > 10 * 1024 * 1024) {
        notify(`${f.name}: non-video files over 10 MB are not supported.`);
        continue;
      }
      let content = "";
      if (["txt", "md", "json", "csv"].includes(fileType))
        content = await f.text();
      if (fileType === "docx")
        content =
          "<h1>Imported Word file</h1><p>This document has been imported into your workspace library.</p>";
      if (fileType === "xlsx")
        content = JSON.stringify([
          ["Imported workbook", "Notes"],
          ["Original file", "Preserved"],
        ]);
      const duplicate = data.files.some(
        (x) => x.name === f.name.replace(/\.[^.]+$/, "") && !x.deleted,
      );
      const id = uid();
      const targetFolder = folder === "All folders" ? "Personal" : folder;
      const cleanName =
        f.name.replace(/\.[^.]+$/, "") + (duplicate ? " (imported copy)" : "");
      const blobUrl = URL.createObjectURL(f);
      let uploadedRow = null;

      if (fileType === "video") {
        rememberSessionMediaUrl(id, blobUrl);
        if (serverConnected && !data.settings.offline) {
          try {
            const res = await api.uploadFileStream(
              f,
              {
                id,
                name: cleanName,
                originalName: f.name,
                type: "video",
                folder: targetFolder,
                source: "Local disk stream · offline-ready",
                modified: TODAY,
              },
              (pct) => {
                setUpload({
                  name: `Streaming ${f.name} (${pct}%)`,
                  progress: Math.max(5, pct),
                });
              },
            );
            uploadedRow = res?.data || null;
          } catch {
            // Keep instant local blob playback even if server is offline
          }
        }
      } else if (serverConnected && !data.settings.offline) {
        try {
          const buf = await f.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = "";
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const res = await api.uploadFile({
            id,
            name: cleanName,
            originalName: f.name,
            type: fileType,
            mimeType: f.type || "application/octet-stream",
            folder: targetFolder,
            source: "App Drive upload · original preserved",
            content,
            base64Data: btoa(binary),
            modified: TODAY,
          });
          uploadedRow = res?.data || null;
        } catch {
          // Fallback to local state if upload fails
        }
      }

      records.push({
        id,
        name: cleanName,
        originalName: f.name,
        type: fileType,
        mimeType: f.type || (fileType === "video" ? "video/mp4" : "application/octet-stream"),
        folder: targetFolder,
        storageKey: uploadedRow?.storageKey || null,
        sizeBytes: f.size,
        source:
          fileType === "video"
            ? uploadedRow?.storageKey
              ? "Local disk stream · zero DB bloat"
              : "Offline session video · original preserved"
            : serverConnected && !data.settings.offline
              ? "App Drive copy · original preserved"
              : "Local import · original preserved",
        content,
        url: blobUrl,
        temporary: !uploadedRow?.storageKey,
        modified: TODAY,
        pending: data.settings.offline,
      });
    }
    if (records.length)
      commit(
        `${records.length} file ${records.length === 1 ? "copy" : "copies"} imported`,
        (d) => ({ ...d, files: [...d.files, ...records] }),
        records.length === 1 && records[0].type === "video"
          ? `/workspace/editor/${records[0].id}`
          : "/workspace/all-documents",
      );
    setUpload({ name: "Import complete", progress: 100 });
    setTimeout(() => setUpload(null), 2000);
  }

  async function linkOfflineLocalVideo() {
    try {
      const picked = await pickLocalVideoHandle();
      if (!picked) return;
      const { handle, file } = picked;
      const id = uid();
      const targetFolder = folder === "All folders" ? "Personal" : folder;
      const cleanName = file.name.replace(/\.[^.]+$/, "");
      const blobUrl = URL.createObjectURL(file);
      await saveLocalFileHandle(id, handle);
      rememberSessionMediaUrl(id, blobUrl);
      const record = {
        id,
        name: cleanName,
        originalName: file.name,
        type: "video",
        mimeType: file.type || "video/mp4",
        folder: targetFolder,
        sizeBytes: file.size,
        source: "Offline local file · zero copy",
        content: "",
        url: blobUrl,
        localLinked: true,
        modified: TODAY,
      };
      commit(
        `Linked offline video “${cleanName}”`,
        (d) => ({ ...d, files: [...d.files, record] }),
        `/workspace/editor/${id}`,
      );
      navigate(`/workspace/editor/${id}`);
    } catch (err) {
      if (err?.name !== "AbortError") {
        notify("Could not link local video. Use Import to open it instead.");
      }
    }
  }

  function handleAddCloudVideo(e) {
    e.preventDefault();
    const parsed = parseCloudVideoUrl(cloudVideoUrl);
    if (!parsed) {
      setCloudVideoError(
        "Paste a valid Google Drive share link, Drive file ID, or direct MP4/WebM URL.",
      );
      return;
    }
    const titleText =
      cloudVideoName.trim() ||
      (parsed.provider === "google-drive"
        ? "Google Drive Movie"
        : "Cloud Video");
    const targetFolder = folder === "All folders" ? "Personal" : folder;
    const record = add(
      "files",
      {
        name: titleText,
        originalName: `${titleText}.mp4`,
        type: "video",
        mimeType: "video/mp4",
        folder: targetFolder,
        source:
          parsed.provider === "google-drive"
            ? "Google Drive video · 0 KB in Neon"
            : "Cloud video stream · 0 KB in Neon",
        content: "",
        annotations: {
          driveFileId: parsed.driveFileId || "",
          cloudUrl: parsed.cloudUrl || "",
          previewUrl: parsed.previewUrl || "",
        },
        modified: TODAY,
      },
      `Linked cloud movie “${titleText}”`,
      "/workspace/all-documents",
    );
    setCloudVideoName("");
    setCloudVideoUrl("");
    setCloudVideoError("");
    setCloudVideoModal(false);
    navigate(`/workspace/editor/${record.id}`);
  }

  function downloadSelection() {
    const bundle = {};
    for (const id of selected) {
      const file = data.files.find((f) => f.id === id);
      if (
        file?.temporary &&
        ["docx", "xlsx", "pdf", "image", "video"].includes(file.type)
      ) {
        notify(
          "Original binary files must be downloaded individually. Text-based copies can be bundled.",
        );
        continue;
      }
      if (file)
        bundle[
          file.name +
            (file.type === "xlsx"
              ? ".json"
              : file.type === "docx"
                ? ".html"
                : "." + file.type)
        ] = strToU8(drafts[id] ?? file.content);
    }
    if (!Object.keys(bundle).length) return;
    download(
      "personal-workspace-files.zip",
      zipSync(bundle),
      "application/zip",
    );
    notify("ZIP archive prepared");
  }

  return (
    <>
      <PageTitle
        title={title}
        description={
          trash
            ? "A second chance for things you’ve set aside."
            : view === "app-drive"
              ? "Your private files, organized in one quiet place."
              : "Thoughts, plans and ideas. A place to keep them."
        }
      >
        <Button kind="primary" icon={Plus} onClick={() => setChooser(true)}>
          New document
        </Button>
      </PageTitle>
      {view === "app-drive" && (
        <div className="pw-notice">
          {serverConnected && !data.settings.offline
            ? "Private App Drive · Selected device files are copied into your authenticated workspace storage."
            : "Local workspace library · Selected files are stored as local browser copies for your workspace."}
        </div>
      )}
      <div className="pw-toolbar pw-docs-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Search documents…"
        />
        <div className="pw-row-wrap pw-docs-toolbar-actions">
          {!trash && (
            <Button icon={Upload} onClick={() => setImportMenuOpen(true)}>
              Import / Media
            </Button>
          )}
          <Button
            type="button"
            className={`pw-mobile-filter-btn ${filtersOpen || activeFilterCount > 0 ? "selected" : ""}`}
            icon={SlidersHorizontal}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </Button>
          <IconButton
            className="pw-desktop-only"
            label={grid ? "Switch to list" : "Switch to grid"}
            onClick={() => setGrid(!grid)}
          >
            {grid ? <List size={18} /> : <Grid2X2 size={18} />}
          </IconButton>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          importFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <div className={`pw-toolbar pw-file-filters ${filtersOpen ? "open" : ""}`}>
        <div className="pw-row-wrap">
          <select
            aria-label="Folder filter"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
          >
            {["All folders", ...allFolders].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            aria-label="File type filter"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option>All types</option>
            {[
              "note",
              "docx",
              "xlsx",
              "txt",
              "md",
              "csv",
              "json",
              "pdf",
              "image",
              "video",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <Button
            kind={favorites ? "selected" : ""}
            icon={Star}
            onClick={() => setFavorites(!favorites)}
          >
            Favorites
          </Button>
          <Button
            type="button"
            className="pw-mobile-only"
            icon={grid ? List : Grid2X2}
            onClick={() => setGrid(!grid)}
          >
            {grid ? "List view" : "Grid view"}
          </Button>
        </div>
        <select
          aria-label="Sort files"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option>Recent first</option>
          <option>Name A–Z</option>
        </select>
      </div>
      {!trash && (
        <div className="pw-folder-strip" role="navigation" aria-label="Document folders">
          <button
            type="button"
            className={`pw-folder-chip ${folder === "All folders" ? "active" : ""}`}
            onClick={() => setFolder("All folders")}
          >
            <Folder size={15} />
            <span>All folders</span>
            <em>{activeFiles.length}</em>
          </button>
          {allFolders.map((folderName) => {
            const count = activeFiles.filter((f) => f.folder === folderName).length;
            const isCustom = !defaultFolders.includes(folderName);
            return (
              <div
                key={folderName}
                className={`pw-folder-chip-wrap ${folder === folderName ? "active" : ""}`}
              >
                <button
                  type="button"
                  className={`pw-folder-chip ${folder === folderName ? "active" : ""}`}
                  onClick={() => setFolder(folderName)}
                >
                  <Folder size={15} />
                  <span>{folderName}</span>
                  <em>{count}</em>
                </button>
                {isCustom && (
                  <button
                    type="button"
                    className="pw-folder-chip-remove"
                    aria-label={`Remove folder ${folderName}`}
                    title={`Remove folder ${folderName}`}
                    onClick={() => handleRemoveFolder(folderName)}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            className="pw-folder-chip add"
            onClick={openNewFolderModal}
          >
            <Plus size={15} />
            <span>New folder</span>
          </button>
        </div>
      )}
      {upload && (
        <div className="pw-upload-progress">
          <span>{upload.name}</span>
          <Progress value={upload.progress} />
          <Button kind="text" onClick={() => setUpload(null)}>
            Dismiss
          </Button>
        </div>
      )}
      {selected.length > 0 && (
        <div className="pw-selection-toolbar">
          <span>{selected.length} selected</span>
          {!trash && (
            <Button
              kind="primary"
              icon={Sparkles}
              onClick={() => {
                bringDocumentsToAssistant(selected, "max");
                setSelected([]);
              }}
            >
              Bring to Max ({selected.length})
            </Button>
          )}
          <Button icon={Download} onClick={downloadSelection}>
            Download ZIP
          </Button>
          <Button
            onClick={() => {
              selected.forEach((id) =>
                update(
                  "files",
                  id,
                  { deleted: !trash },
                  trash ? "File restored" : "File moved to Trash",
                ),
              );
              setSelected([]);
            }}
          >
            {trash ? "Restore" : "Move to Trash"}
          </Button>
          <Button kind="text" onClick={() => setSelected([])}>
            Clear
          </Button>
        </div>
      )}
      <div
        className={grid ? "pw-file-grid" : "pw-list-surface pw-files-table"}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          importFiles(e.dataTransfer.files);
        }}
      >
        {!grid && (
          <div className="pw-file-table-head">
            <span>Name</span>
            <span>Format</span>
            <span>Modified</span>
            <span />
          </div>
        )}
        {files.length ? (
          files.map((f) => (
            <div className={`pw-file-row ${grid ? "tile" : ""}`} key={f.id}>
              <input
                type="checkbox"
                aria-label={`Select ${f.name}`}
                checked={selected.includes(f.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, f.id]
                      : selected.filter((x) => x !== f.id),
                  )
                }
              />
              <span className={`pw-file-icon ${f.type}`}>
                {f.type === "video" ? <Film size={21} /> : <FileText size={21} />}
              </span>
              <button
                className="pw-file-name"
                disabled={trash}
                onClick={() => navigate("/workspace/editor/" + f.id)}
              >
                <strong>{f.name}</strong>
                <small>
                  <span className="pw-mobile-type-tag">
                    {f.type.toUpperCase()} ·{" "}
                  </span>
                  {f.folder}
                  {f.sizeBytes ? ` · ${formatFileSize(f.sizeBytes)}` : ""}
                  {f.type === "video" && isVideoSavedOffline(f.id)
                    ? " · Offline ✓"
                    : f.pending
                      ? " · Pending sync"
                      : ""}
                  {drafts[f.id] !== undefined ? " · Draft" : ""}
                </small>
              </button>
              <Badge>{f.type.toUpperCase()}</Badge>
              <span className="pw-file-date">
                {f.modified === TODAY ? "Today" : f.modified}
              </span>
              {trash ? (
                <div className="pw-row-wrap">
                  <IconButton
                    label={`Restore ${f.name}`}
                    onClick={() =>
                      update(
                        "files",
                        f.id,
                        { deleted: false },
                        "File restored",
                        "/workspace/all-documents",
                      )
                    }
                  >
                    <RotateCcw size={17} />
                  </IconButton>
                  <IconButton
                    label={`Permanently remove ${f.name}`}
                    onClick={() => setConfirm(f)}
                  >
                    <Trash2 size={17} />
                  </IconButton>
                </div>
              ) : (
                <div className="pw-row-wrap pw-file-row-actions">
                  <IconButton
                    label={`Bring ${f.name} to Max`}
                    className={
                      assistantDocs.includes(f.id) ? "pw-rag-attached-btn" : ""
                    }
                    onClick={() => bringDocumentsToAssistant([f.id], "max")}
                  >
                    <Sparkles size={16} />
                  </IconButton>
                  <IconButton
                    label={`Actions for ${f.name}`}
                    onClick={() => {
                      setAction(f);
                      setName(f.name);
                      setDestination(f.folder);
                    }}
                  >
                    <MoreHorizontal size={18} />
                  </IconButton>
                </div>
              )}
            </div>
          ))
        ) : (
          <Empty
            mascot={
              trash
                ? "max/poses/max_pose_rest_01.png"
                : view === "app-drive"
                  ? "max/costumes/max_costume_files_01.png"
                  : "max/costumes/max_costume_notes_01.png"
            }
            mascotAlt="Max ready to help with documents"
            title={
              trash
                ? "Nothing set aside."
                : "A little space for your next idea."
            }
            text={
              trash
                ? "Deleted documents will appear here."
                : "Create a document, import a local file, or let Max draft a note for you."
            }
            helperAction={
              !trash
                ? {
                    label: "Draft with Max",
                    onClick: () => setAssistant("max"),
                  }
                : undefined
            }
          >
            {!trash && (
              <Button kind="primary" icon={Plus} onClick={() => setChooser(true)}>
                New document
              </Button>
            )}
          </Empty>
        )}
      </div>
      <div className="pw-bottom-note">
        <Folder size={16} />
        <span>
          {files.length} documents ·{" "}
          {view === "open-documents"
            ? "Drafts are kept while switching tabs."
            : serverConnected && !data.settings.offline
              ? "Synced with Neon workspace."
              : "Saved on this device."}
        </span>
        {view === "app-drive" && (
          <span>Drop local files here to import copies.</span>
        )}
      </div>
      {chooser && (
        <NewDocument
          defaultFolder={folder === "All folders" ? "Personal" : folder}
          onClose={() => setChooser(false)}
        />
      )}
      {action && (
        <Modal title="Document details" onClose={() => setAction(null)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              update(
                "files",
                action.id,
                { name: name.trim(), folder: destination },
                "Document details saved",
              );
              setAction(null);
            }}
          >
            <Field
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Select
              label="Move to folder"
              options={allFolders}
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            />
            <p>
              {action.source} · {action.type.toUpperCase()}
            </p>
            <div className="pw-row-wrap">
              <Button
                type="button"
                icon={Sparkles}
                onClick={() => {
                  bringDocumentsToAssistant([action.id], "max");
                  setAction(null);
                }}
              >
                Bring to Max
              </Button>
              <Button
                type="button"
                icon={Star}
                onClick={() => {
                  update(
                    "files",
                    action.id,
                    { favorite: !action.favorite },
                    action.favorite ? "Favorite removed" : "Document favorited",
                  );
                  setAction(null);
                }}
              >
                {action.favorite ? "Unfavorite" : "Favorite"}
              </Button>
              <Button
                type="button"
                icon={Copy}
                onClick={() => {
                  add(
                    "files",
                    {
                      ...action,
                      id: uid(),
                      name: action.name + " copy",
                      source: "App copy",
                    },
                    "Copy created",
                  );
                  setAction(null);
                }}
              >
                Copy
              </Button>
              <Button
                type="button"
                icon={Download}
                onClick={() => {
                  if (action.url) {
                    const a = document.createElement("a");
                    a.href = action.url;
                    a.download = action.originalName || action.name;
                    a.click();
                  } else if (action.storageKey && serverConnected) {
                    window.open(
                      `/api/v1/files/${action.id}/download`,
                      "_blank",
                    );
                  } else
                    download(
                      action.name +
                        (action.type === "docx" ? ".html" : "." + action.type),
                      action.content,
                    );
                }}
              >
                Download
              </Button>
              <Button
                type="button"
                icon={Trash2}
                onClick={() => {
                  update(
                    "files",
                    action.id,
                    { deleted: true },
                    "Moved to Trash · Undo available",
                    "/workspace/trash",
                  );
                  setAction(null);
                }}
              >
                Trash
              </Button>
            </div>
            <Button kind="primary">Save details</Button>
          </form>
        </Modal>
      )}
      {confirm && (
        <Confirm
          title="Permanently remove this file?"
          text={`“${confirm.name}” will be permanently removed from your workspace library. The original device file is unchanged.`}
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            deleteLocalFileHandle(confirm.id);
            commit("File permanently removed", (d) => ({
              ...d,
              files: d.files.filter((f) => f.id !== confirm.id),
            }));
            setSelected((s) => s.filter((id) => id !== confirm.id));
          }}
        />
      )}
      {importMenuOpen && (
        <Modal
          title="Import & organize"
          onClose={() => setImportMenuOpen(false)}
        >
          <div className="pw-quick-grid">
            <button
              type="button"
              className="pw-quick-card tone-workspace"
              onClick={() => {
                setImportMenuOpen(false);
                input.current?.click();
              }}
            >
              <span className="pw-quick-icon">
                <Upload size={20} />
              </span>
              <span className="pw-quick-copy">
                <strong>Import files</strong>
                <small>Docs, PDFs, images, or MP4</small>
              </span>
            </button>
            <button
              type="button"
              className="pw-quick-card tone-plan"
              onClick={() => {
                setImportMenuOpen(false);
                setCloudVideoName("");
                setCloudVideoUrl("");
                setCloudVideoError("");
                setCloudVideoModal(true);
              }}
            >
              <span className="pw-quick-icon">
                <Cloud size={20} />
              </span>
              <span className="pw-quick-copy">
                <strong>Cloud movie</strong>
                <small>Google Drive or MP4 link</small>
              </span>
            </button>
            {supportsFileSystemAccess() && (
              <button
                type="button"
                className="pw-quick-card tone-lifestyle"
                onClick={() => {
                  setImportMenuOpen(false);
                  linkOfflineLocalVideo();
                }}
              >
                <span className="pw-quick-icon">
                  <Film size={20} />
                </span>
                <span className="pw-quick-copy">
                  <strong>Local video</strong>
                  <small>Offline 0-copy from PC</small>
                </span>
              </button>
            )}
            <button
              type="button"
              className="pw-quick-card tone-goals"
              onClick={() => {
                setImportMenuOpen(false);
                openNewFolderModal();
              }}
            >
              <span className="pw-quick-icon">
                <FolderPlus size={20} />
              </span>
              <span className="pw-quick-copy">
                <strong>New folder</strong>
                <small>Group your documents</small>
              </span>
            </button>
          </div>
        </Modal>
      )}
      {cloudVideoModal && (
        <Modal
          title="Link cloud or Google Drive movie"
          onClose={() => setCloudVideoModal(false)}
        >
          <form className="pw-form" onSubmit={handleAddCloudVideo}>
            <p className="pw-muted">
              Stream on your phone even when your PC is off — and save a copy
              offline on your phone anytime. Neon stores only ~0.5 KB metadata.
            </p>
            <Field
              label="Movie / video title"
              value={cloudVideoName}
              onChange={(e) => setCloudVideoName(e.target.value)}
              placeholder="e.g. Interstellar (3h)"
              required
              autoFocus
              maxLength={120}
            />
            <Field
              label="Google Drive link or direct MP4 URL"
              value={cloudVideoUrl}
              onChange={(e) => {
                setCloudVideoUrl(e.target.value);
                if (cloudVideoError) setCloudVideoError("");
              }}
              placeholder="https://drive.google.com/file/d/.../view"
              required
            />
            {cloudVideoError && (
              <p className="pw-error" role="alert">
                {cloudVideoError}
              </p>
            )}
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setCloudVideoModal(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit" icon={Cloud}>
                Link movie
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {folderNew && (
        <Modal title="New folder" onClose={() => setFolderNew(false)}>
          <form className="pw-form" onSubmit={handleCreateFolder}>
            <Field
              label="Folder name"
              name="folder"
              value={newFolderName}
              onChange={(e) => {
                setNewFolderName(e.target.value);
                if (folderError) setFolderError("");
              }}
              placeholder="e.g. Research, Finance, Study"
              required
              autoFocus
              maxLength={60}
            />
            {folderError && (
              <p className="pw-error" role="alert">
                {folderError}
              </p>
            )}
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setFolderNew(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Create folder
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
