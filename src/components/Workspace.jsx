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
  Film,
  ChevronRight,
  FolderOpen,
} from "lucide-react";
import { zipSync, strToU8 } from "fflate";
import { useStore } from "./Store";
import { formats, TODAY, uid } from "../data/fixtures";
import { api } from "../lib/apiClient";
import { exportDocxBuffer, importDocxBuffer } from "../lib/editors/docxCodec.js";
import {
  exportXlsxBuffer,
  importXlsxBuffer,
  parseWorkbook,
  serializeWorkbook,
} from "../lib/editors/xlsxCodec.js";
import { evaluateFormula } from "../lib/editors/formulaEngine.js";
import { useUnifiedDrag } from "../lib/drag";
import { playSelect, playTap } from "../lib/soundEffects";
import {
  supportsFileSystemAccess,
  pickLocalVideoHandle,
  saveLocalFileHandle,
  rememberSessionMediaUrl,
  deleteLocalFileHandle,
  removeOpfsVideo,
  removeOfflineSubtitle,
  getTotalOpfsStorageBytes,
  formatFileSize,
  supportsOpfs,
  isVideoSavedOffline,
  isSubtitleFile,
  getOfflineSubtitle,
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
  const [folder, setFolder] = useState(defaultFolder);
  const [template, setTemplate] = useState("Blank");
  const [xlsxCols, setXlsxCols] = useState(6);
  const [xlsxRows, setXlsxRows] = useState(15);
  const [xlsxColWidth, setXlsxColWidth] = useState(120);
  const selected = formats.find((f) => f.type === type);
  const folderOptions = Array.from(
    new Set([
      "Personal",
      "Projects",
      "Travel",
      ...(data?.folders || []),
      defaultFolder,
    ].filter(Boolean)),
  );

  function create(e) {
    e.preventDefault();
    let content = "";
    if (type === "xlsx") {
      const cols = Math.max(1, Math.min(26, Number(xlsxCols) || 6));
      const rowCount = Math.max(2, Math.min(200, Number(xlsxRows) || 15));
      const colWidth = Math.max(60, Math.min(400, Number(xlsxColWidth) || 120));
      const header = Array.from({ length: cols }, (_, i) => `Column ${String.fromCharCode(65 + i)}`);
      const body = Array.from({ length: rowCount - 1 }, () => Array(cols).fill(""));
      content = JSON.stringify({
        sheets: { "Sheet 1": [header, ...body] },
        activeSheet: "Sheet 1",
        styles: {},
        colWidth,
      });
    } else if (type === "json") {
      content = "{\n  \n}";
    } else if (type === "csv") {
      content = "Name,Value\n,";
    } else if (type === "note" || type === "docx") {
      content = `<h1>${name.replace(/[<>&]/g, "")}</h1><p>Start with a little thought.</p>`;
    }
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
      "/workspace/app-drive",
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
            PDF and image documents open from imported files.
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
              options={defaultFolder === "" ? [{ value: "", label: "Library" }, ...folderOptions] : folderOptions}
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
          {type === "xlsx" && (
            <div className="pw-form-grid">
              <Field
                label="Initial columns (1–26)"
                type="number"
                min={1}
                max={26}
                value={xlsxCols}
                onChange={(e) => setXlsxCols(Number(e.target.value) || 6)}
              />
              <Field
                label="Initial rows"
                type="number"
                min={2}
                max={200}
                value={xlsxRows}
                onChange={(e) => setXlsxRows(Number(e.target.value) || 15)}
              />
              <Field
                label="Column width (px)"
                type="number"
                min={60}
                max={400}
                value={xlsxColWidth}
                onChange={(e) => setXlsxColWidth(Number(e.target.value) || 120)}
              />
            </div>
          )}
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

function DriveFolderPath({
  rootLabel,
  path,
  onOpen,
  onDropFiles,
  onDropFolder,
  getDropProps,
  children,
}) {
  const canDrop = Boolean(onDropFiles || onDropFolder);

  const handleLegacyDrop = (e, targetId) => {
    const draggedFolder = e.dataTransfer.getData("text/pw-folder-path");
    if (draggedFolder && onDropFolder) {
      onDropFolder(draggedFolder, targetId);
      return;
    }
    const rawIds = e.dataTransfer.getData("text/pw-file-ids");
    const singleId = e.dataTransfer.getData("text/pw-file-id");
    let ids = [];
    if (rawIds) {
      try {
        ids = JSON.parse(rawIds);
      } catch {
        ids = [];
      }
    } else if (singleId) {
      ids = [singleId];
    }
    if (ids.length && onDropFiles) onDropFiles(ids, targetId);
  };

  const getCrumbDropBindings = (targetId) => {
    if (!canDrop) return {};
    let handledByUnified = false;
    const unified = getDropProps
      ? getDropProps(`folder:${targetId}`, {
          mode: "inside",
          onDrop: (dragData) => {
            handledByUnified = true;
            if (dragData.itemType === "folder" && dragData.folderPath && onDropFolder) {
              onDropFolder(dragData.folderPath, targetId);
            } else if (dragData.itemType === "file" && dragData.fileIds?.length && onDropFiles) {
              onDropFiles(dragData.fileIds, targetId);
            }
          },
        })
      : {};
    return {
      "data-drop-over": unified["data-drop-over"],
      onDragOver: (e) => {
        e.preventDefault();
        e.stopPropagation();
        unified.onDragOver?.(e);
      },
      onDragLeave: (e) => {
        unified.onDragLeave?.(e);
      },
      onDrop: (e) => {
        e.preventDefault();
        e.stopPropagation();
        unified.onDrop?.(e);
        if (
          handledByUnified ||
          e.dataTransfer?.types?.includes?.("application/x-personal-space-drag")
        ) {
          return;
        }
        handleLegacyDrop(e, targetId);
      },
    };
  };

  return (
    <nav className="pw-drive-path" aria-label="Folder path">
      <button
        type="button"
        className="pw-drive-crumb"
        aria-current={!path.length ? "location" : undefined}
        onClick={() => onOpen("")}
        {...getCrumbDropBindings("")}
      >
        <FolderOpen size={15} aria-hidden="true" />
        {rootLabel}
      </button>
      {path.map(({ id, name }, index) => (
        <span key={id} className="pw-drive-crumb-seg">
          <ChevronRight size={14} aria-hidden="true" />
          <button
            type="button"
            className="pw-drive-crumb"
            aria-current={index === path.length - 1 ? "location" : undefined}
            onClick={() => onOpen(id)}
            {...getCrumbDropBindings(id)}
          >
            {name}
          </button>
        </span>
      ))}
      {children}
    </nav>
  );
}

function GoogleDrive() {
  const { data, setData, mergeDriveImport, notify, providers, serverConnected } = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [driveResult, setDriveResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  const [copyDialog, setCopyDialog] = useState(null);
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [copyResult, setCopyResult] = useState(null);
  const [morePending, setMorePending] = useState(false);
  const [filter, setFilter] = useState("");
  const accounts = data?.driveAccounts || [];
  const account = accounts.find(({ key }) => key === params.get("account")) || accounts[0];
  const accountKey = account?.key;
  const folderId = params.get("folder") || "root";
  const canUseDrive = serverConnected && !data?.settings?.offline;
  const canLoad = canUseDrive && Boolean(accountKey);
  const result = driveResult?.accountKey === accountKey && driveResult?.folderId === folderId && driveResult?.retry === retry
    ? driveResult
    : null;
  const driveFiles = (result?.files || []).filter((file) =>
    file.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const folders = driveFiles.filter((file) => file.type === "folder");
  const files = driveFiles.filter((file) => file.type !== "folder");
  const needsReconnect = result?.code === "DRIVE_NOT_CONNECTED";
  const oauthFailed = params.has("oauth_error");

  useEffect(() => {
    if (!canLoad) return;
    let active = true;
    api
      .getDriveFiles(accountKey, folderId)
      .then((res) => {
        if (active) setDriveResult({
          accountKey, folderId, retry, files: res.data || [],
          path: res.meta?.path || [], nextPageToken: res.meta?.nextPageToken,
        });
      })
      .catch((err) => {
        if (active) setDriveResult({
          accountKey,
          folderId,
          retry,
          code: err.code || "DRIVE_FETCH_ERROR",
          message: err.status ? err.message : "Google Drive files could not be loaded. Try again.",
        });
      });
    return () => {
      active = false;
    };
  }, [canLoad, accountKey, folderId, retry]);

  function openFolder(id) {
    setFilter("");
    setParams(id ? { account: accountKey, folder: id } : { account: accountKey });
  }

  function prepareCopy(item) {
    setCopyError("");
    setCopyResult(null);
    setCopyDialog({ item, account: accountKey, requestId: crypto.randomUUID() });
  }

  async function copyItem() {
    setCopying(true);
    setCopyError("");
    try {
      const { data: saved } = await api.copyDriveItem({
        account: copyDialog.account,
        id: copyDialog.item.id,
        requestId: copyDialog.requestId,
      });
      if (!Array.isArray(saved?.files) || !Array.isArray(saved.folders)) {
        throw new Error("The server did not confirm the copy.");
      }
      mergeDriveImport(saved);
      notify(copyDialog.item.type === "folder" ? "Folder added to Library" : "File added to Library");
      setCopyResult({ name: copyDialog.item.name, folder: saved.folder });
      setCopyDialog(null);
    } catch (error) {
      setCopyError(error.message);
    } finally {
      setCopying(false);
    }
  }

  async function loadMore() {
    setMorePending(true);
    try {
      const page = await api.getDriveFiles(accountKey, folderId, result.nextPageToken);
      setDriveResult((current) => current === result ? {
        ...current,
        files: [...new Map([...current.files, ...page.data].map((file) => [file.id, file])).values()],
        nextPageToken: page.meta?.nextPageToken,
      } : current);
    } catch (error) {
      notify(error.message);
    } finally {
      setMorePending(false);
    }
  }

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
        const driveAccounts = (current?.driveAccounts || []).filter(({ key }) => key !== accountKey);
        return {
          ...current,
          driveAccounts,
          connections: { ...(current?.connections || {}), [accountKey]: false, drive: driveAccounts.length > 0 },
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
        {providers?.googleOAuthConfigured && (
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
            onChange={(event) => {
              setFilter("");
              setParams({ account: event.target.value });
            }}
          />
          {needsReconnect && providers?.googleOAuthConfigured && (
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
      {data?.settings?.offline && (
        <div className="pw-notice">
          Offline mode. New provider connections and uncached files are
          unavailable.
        </div>
      )}
      {account && (
        <div className="pw-explorer-toolbar">
          <DriveFolderPath rootLabel="My Drive" path={result?.path || []} onOpen={openFolder} />
          <SearchField value={filter} onChange={setFilter} placeholder="Filter loaded items" />
          {folderId !== "root" && result?.path?.length > 0 && (
            <Button icon={Copy} onClick={() => prepareCopy({ ...result.path.at(-1), type: "folder" })}>
              Copy this folder
            </Button>
          )}
        </div>
      )}
      {copyResult && (
        <div className="pw-explorer-result">
          <p role="status"><strong>{copyResult.name}</strong> was added to Library.</p>
          <Button onClick={() => {
            const folder = copyResult.folder ? `?${new URLSearchParams({ folder: copyResult.folder })}` : "";
            navigate(`/workspace/app-drive${folder}`);
          }}>View in Library</Button>
        </div>
      )}
      {canLoad && !result?.code && !oauthFailed && (
        result === null ? (
          <p className="pw-muted" role="status">Loading Google Drive files&hellip;</p>
        ) : driveFiles.length === 0 ? (
          <Empty title={filter.trim() ? "No matching items" : "This folder is empty"} />
        ) : (
          <div className="pw-explorer-sections">
            {folders.length > 0 && (
              <section aria-labelledby="google-drive-folders">
                <h2 id="google-drive-folders">Folders</h2>
                <div className="pw-list-surface">
                  {folders.map((folder) => (
                    <div className="pw-explorer-row" key={folder.id}>
                      <button type="button" className="pw-explorer-name" onClick={() => openFolder(folder.id)}>
                        <Folder size={21} aria-hidden="true" />
                        <strong>{folder.name}</strong>
                      </button>
                      <Button icon={Copy} onClick={() => prepareCopy(folder)}>Copy folder</Button>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {files.length > 0 && (
              <section aria-labelledby="google-drive-files">
                <h2 id="google-drive-files">Files</h2>
                <div className="pw-list-surface">
                  {files.map((file) => (
                    <div className="pw-explorer-row" key={file.id}>
                      <a className="pw-explorer-name" href={file.webViewLink} target="_blank" rel="noreferrer">
                        {file.type === "video" ? <Film size={20} aria-hidden="true" /> : <FileText size={20} aria-hidden="true" />}
                        <span>
                          <strong>{file.name}</strong>
                          {file.sizeBytes > 0 && <small>{formatFileSize(file.sizeBytes)}</small>}
                        </span>
                      </a>
                      <Button icon={Copy} onClick={() => prepareCopy(file)}>Add to Library</Button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )
      )}
      {result?.nextPageToken && (
        <Button className="pw-explorer-more" disabled={morePending} onClick={loadMore}>
          {morePending ? "Loading more items..." : "Load more"}
        </Button>
      )}
      {copyDialog && (
        <Modal
          title={copyDialog.item.type === "folder" ? "Copy folder to Library" : "Add file to Library"}
          onClose={() => { if (!copying) setCopyDialog(null); }}
        >
          <p><strong>{copyDialog.item.name}</strong></p>
          <p className="pw-muted">
            Text files within the copy limits are saved in Library. Videos and other files stay linked to their Google Drive originals.
          </p>
          {copyError && <p className="pw-error" role="alert">{copyError}</p>}
          <div className="pw-row-wrap">
            <Button disabled={copying} onClick={() => setCopyDialog(null)}>Cancel</Button>
            <Button disabled={copying} kind="primary" onClick={copyItem}>
              {copying ? "Adding to Library..." : "Add to Library"}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function FileCover({ file, onOpen, disabled, pressed }) {
  const raw = String(file.content || "");
  if (file.type === "image") {
    const src = file.mediaUrl || (raw.startsWith("data:image/") ? raw : "");
    return (
      <button
        type="button"
        className={`pw-file-cover ${src ? "pw-file-cover-img" : "pw-file-cover-media"}`}
        disabled={disabled}
        aria-label={pressed === undefined ? undefined : `Select ${file.name}`}
        aria-pressed={pressed}
        onClick={onOpen}
      >
        {src ? (
          <img src={src} alt={file.name} loading="lazy" />
        ) : (
          <>
            <FileText size={26} />
            <span>IMAGE</span>
          </>
        )}
      </button>
    );
  }
  if (file.type === "video") {
    return (
      <button
        type="button"
        className="pw-file-cover pw-file-cover-media"
        disabled={disabled}
        aria-label={pressed === undefined ? undefined : `Select ${file.name}`}
        aria-pressed={pressed}
        onClick={onOpen}
      >
        <Film size={28} />
        <span>{isVideoSavedOffline(file.id) ? "VIDEO · OFFLINE" : "VIDEO"}</span>
      </button>
    );
  }
  if (file.type === "pdf" || file.type === "drive-link") {
    return (
      <button
        type="button"
        className="pw-file-cover pw-file-cover-media"
        disabled={disabled}
        aria-label={pressed === undefined ? undefined : `Select ${file.name}`}
        aria-pressed={pressed}
        onClick={onOpen}
      >
        <FileText size={28} />
        <span>{file.type === "drive-link" ? "DRIVE LINK" : "PDF DOCUMENT"}</span>
      </button>
    );
  }
  if (file.type === "xlsx" || file.type === "csv") {
    let previewRows = [];
    if (file.type === "xlsx") {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) previewRows = parsed.slice(0, 4);
        else if (parsed?.sheets) {
          const firstKey = parsed.activeSheet || Object.keys(parsed.sheets)[0];
          previewRows = (parsed.sheets[firstKey] || []).slice(0, 4);
        }
      } catch {
        previewRows = [];
      }
    } else {
      previewRows = raw
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(0, 4)
        .map((line) => line.split(","));
    }
    return (
      <button
        type="button"
        className="pw-file-cover"
        disabled={disabled}
        aria-label={pressed === undefined ? undefined : `Select ${file.name}`}
        aria-pressed={pressed}
        onClick={onOpen}
      >
        {previewRows.length > 0 ? (
          <table className="pw-file-cover-table" aria-hidden="true">
            <tbody>
              {previewRows.map((row, ri) => (
                <tr key={ri}>
                  {(Array.isArray(row) ? row : [row]).slice(0, 3).map((cell, ci) => (
                    <td key={ci}>{String(cell || "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="pw-file-cover-text">Empty spreadsheet</div>
        )}
      </button>
    );
  }
  const plain = raw
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    <button
      type="button"
      className="pw-file-cover"
      disabled={disabled}
      aria-label={pressed === undefined ? undefined : `Select ${file.name}`}
      aria-pressed={pressed}
      onClick={onOpen}
    >
      <div className="pw-file-cover-text">
        <strong>{file.name}</strong>
        {plain ? plain.slice(0, 200) : "Empty document — click to start writing."}
      </div>
    </button>
  );
}

export default function Workspace() {
  const { view } = useParams();
  const {
    data,
    update,
    add,
    commit,
    drafts,
    notify,
    serverConnected,
    setAssistant,
    bringDocumentsToAssistant,
    backgroundDownloads,
    startBackgroundFolderDownload,
    cancelBackgroundDownload,
    dismissBackgroundDownload,
  } = useStore();
  const navigate = useNavigate();
  const [libraryParams, setLibraryParams] = useSearchParams();
  const currentFolder = libraryParams.get("folder") || "";
  const query = libraryParams.get("q") || "";
  const type = libraryParams.get("type") || "All types";
  const favorites = libraryParams.get("fav") === "1";

  function updateLibParams(patch) {
    const next = new URLSearchParams(libraryParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v || v === "All types" || v === "0") next.delete(k);
      else next.set(k, String(v));
    }
    setLibraryParams(next, { replace: true });
  }
  function setCurrentFolder(folder) {
    updateLibParams({ folder, q: "" });
  }
  const setQuery = (q) => updateLibParams({ q });
  const setType = (t) => updateLibParams({ type: t });

  const [grid, setGrid] = useState(true);
  const [chooser, setChooser] = useState(false);
  const [selected, setSelected] = useState([]);
  const [selectMode, setSelectMode] = useState(false);
  const longPressTimer = useRef(null);
  const longPressTriggered = useRef(false);

  const [selectedFolders, setSelectedFolders] = useState([]);
  const [selectionMenuOpen, setSelectionMenuOpen] = useState(false);

  useEffect(() => {
    if (!selectMode) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setSelected([]);
        setSelectedFolders([]);
        setSelectMode(false);
        setSelectionMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectMode]);

  function startLongPress(itemId, isFolder = false) {
    clearTimeout(longPressTimer.current);
    longPressTriggered.current = false;
    longPressTimer.current = setTimeout(() => {
      longPressTriggered.current = true;
      playSelect();
      setSelectMode(true);
      if (itemId) {
        if (isFolder) {
          setSelectedFolders((prev) => (prev.includes(itemId) ? prev : [...prev, itemId]));
        } else {
          setSelected((prev) => (prev.includes(itemId) ? prev : [...prev, itemId]));
        }
      }
    }, 450);
  }
  function cancelLongPress() {
    clearTimeout(longPressTimer.current);
  }
  const [action, setAction] = useState(null);
  const [folderAction, setFolderAction] = useState(null);
  const [renameFolderVal, setRenameFolderVal] = useState("");
  const { getDragProps, getDropProps } = useUnifiedDrag({ type: "workspace-item" });
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("Personal");
  const [confirm, setConfirm] = useState(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [offlineVersion, setOfflineVersion] = useState(0);
  const [upload, setUpload] = useState(null);
  const [folderNew, setFolderNew] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderError, setFolderError] = useState("");
  const [cloudVideoModal, setCloudVideoModal] = useState(false);
  const [cloudVideoName, setCloudVideoName] = useState("");
  const [cloudVideoUrl, setCloudVideoUrl] = useState("");
  const [cloudVideoError, setCloudVideoError] = useState("");
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [moveModal, setMoveModal] = useState(false);
  const [moveTarget, setMoveTarget] = useState("");
  const [exportDriveFiles, setExportDriveFiles] = useState(null);
  const [exportAccount, setExportAccount] = useState("");
  const [exportingDrive, setExportingDrive] = useState(false);
  const [exportDriveError, setExportDriveError] = useState("");
  const input = useRef(null);
  const activeFilterCount = type !== "All types" ? 1 : 0;

  useEffect(() => {
    const onWorkspaceAction = (e) => {
      const actionType = typeof e?.detail === "string" ? e.detail : e?.detail?.type;
      if (actionType === "new-folder") {
        setNewFolderName("");
        setFolderError("");
        setFolderNew(true);
      } else if (actionType === "import-files") {
        setImportMenuOpen(true);
      } else if (actionType === "cloud-video") {
        setCloudVideoName("");
        setCloudVideoUrl("");
        setCloudVideoError("");
        setCloudVideoModal(true);
      }
    };
    window.addEventListener("pw:workspace-action", onWorkspaceAction);
    return () => window.removeEventListener("pw:workspace-action", onWorkspaceAction);
  }, []);

  if (view === "google-drive") return <GoogleDrive />;

  const rawFolders = Array.from(
    new Set([
      "Personal",
      "Projects",
      "Travel",
      ...(data?.folders || []),
      ...(data?.files || []).map((f) => f.folder).filter(Boolean),
    ]),
  );
  // Ensure every parent segment of nested paths (e.g. "Projects/Backend") is also tracked
  const allFolders = Array.from(
    new Set(
      rawFolders.flatMap((fp) => {
        const parts = String(fp).split("/").filter(Boolean);
        return parts.map((_, idx) => parts.slice(0, idx + 1).join("/"));
      }),
    ),
  );

  const trash = view === "trash";
  const isAppDrive = view === "app-drive";
  const isFiltering =
    Boolean(query.trim()) || favorites || type !== "All types";
  const activeFiles = (data?.files || []).filter((f) => !f.deleted);
  const defaultFolders = ["Personal", "Projects", "Travel"];

  // Compute direct child folders inside currentFolder (Library folder explorer)
  const visibleFolders =
    trash || (!isAppDrive && !currentFolder)
      ? []
      : allFolders
          .filter((fp) => {
            if (query.trim()) {
              const leaf = fp.split("/").pop() || fp;
              return leaf.toLowerCase().includes(query.trim().toLowerCase());
            }
            if (!currentFolder) return !fp.includes("/");
            if (!fp.startsWith(currentFolder + "/")) return false;
            const rest = fp.slice(currentFolder.length + 1);
            return rest.length > 0 && !rest.includes("/");
          })
          .sort((a, b) => a.localeCompare(b));

  const files = (data?.files || []).filter((f) => {
    if (!!f.deleted !== trash) return false;
    if (favorites && !f.favorite) return false;
    if (query.trim() && !f.name.toLowerCase().includes(query.trim().toLowerCase()))
      return false;
    if (type !== "All types" && f.type !== type) return false;
    if (trash) return true;
    if (currentFolder) {
      return f.folder === currentFolder;
    }
    if (isAppDrive && !isFiltering) {
      // At Library root, show files that aren't placed inside a folder (folders appear right above)
      return !f.folder || !allFolders.includes(f.folder);
    }
    return true;
  });

  files.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
  );

  const title = isAppDrive
    ? "Library"
    : trash
      ? "Trash"
      : "All Documents";

  const breadcrumbParts = currentFolder
    ? currentFolder.split("/").filter(Boolean)
    : [];

  function countItemsInFolder(folderPath) {
    const inside = activeFiles.filter(
      (f) => f.folder === folderPath || f.folder?.startsWith(folderPath + "/"),
    );
    const videos = inside.filter((f) => f.type === "video");
    const offlineVideos = videos.filter((f) => isVideoSavedOffline(f.id));
    const subCount = allFolders.filter((fp) =>
      fp.startsWith(folderPath + "/"),
    ).length;
    return {
      fileCount: inside.length,
      subCount,
      videoCount: videos.length,
      offlineVideoCount: offlineVideos.length,
    };
  }

  async function removeFolderOffline(folderPath) {
    if (!folderPath) return;
    const leaf = folderPath.split("/").pop() || folderPath;
    const folderFiles = activeFiles.filter(
      (f) => f.folder === folderPath || f.folder?.startsWith(folderPath + "/"),
    );
    let removed = 0;
    for (const f of folderFiles) {
      if (f.type === "video" && isVideoSavedOffline(f.id)) {
        await removeOpfsVideo(f.id);
        removed++;
      } else if (isSubtitleFile(f)) {
        removeOfflineSubtitle(f.id);
      }
    }
    setOfflineVersion((v) => v + 1);
    notify(
      removed > 0
        ? `Removed ${removed} offline ${removed === 1 ? "video" : "videos"} from “${leaf}”.`
        : `No offline video copies found in “${leaf}”.`,
    );
  }

  function openNewFolderModal() {
    setNewFolderName("");
    setFolderError("");
    setFolderNew(true);
  }

  function handleCreateFolder(e) {
    e.preventDefault();
    const cleaned = newFolderName.trim().replace(/\/+/g, "-");
    if (!cleaned) {
      setFolderError("Enter a folder name.");
      return;
    }
    const fullPath = currentFolder ? `${currentFolder}/${cleaned}` : cleaned;
    const existing = allFolders.find(
      (f) => f.toLowerCase() === fullPath.toLowerCase(),
    );
    if (existing) {
      setFolderError(`Folder “${cleaned}” already exists here.`);
      return;
    }
    commit(`Folder “${cleaned}” created`, (d) => ({
      ...d,
      folders: [...(d.folders || []), fullPath],
    }));
    setNewFolderName("");
    setFolderError("");
    setFolderNew(false);
  }

  function handleRenameFolder(e) {
    e.preventDefault();
    if (!folderAction) return;
    const cleaned = renameFolderVal.trim().replace(/\/+/g, "-");
    if (!cleaned) return;
    const parent = folderAction.includes("/")
      ? folderAction.slice(0, folderAction.lastIndexOf("/"))
      : "";
    const nextPath = parent ? `${parent}/${cleaned}` : cleaned;
    if (nextPath === folderAction) {
      setFolderAction(null);
      return;
    }
    commit(`Folder renamed to “${cleaned}”`, (d) => ({
      ...d,
      folders: (d.folders || []).map((fp) =>
        fp === folderAction
          ? nextPath
          : fp.startsWith(folderAction + "/")
            ? nextPath + fp.slice(folderAction.length)
            : fp,
      ),
      files: (d.files || []).map((f) =>
        f.folder === folderAction
          ? { ...f, folder: nextPath }
          : f.folder?.startsWith(folderAction + "/")
            ? { ...f, folder: nextPath + f.folder.slice(folderAction.length) }
            : f,
      ),
    }));
    if (currentFolder === folderAction) setCurrentFolder(nextPath);
    setFolderAction(null);
  }

  function handleRemoveFolder(folderPath) {
    const parent = folderPath.includes("/")
      ? folderPath.slice(0, folderPath.lastIndexOf("/"))
      : "";
    const fallbackFolder = isAppDrive ? parent : parent || "Personal";
    commit(`Folder “${folderPath.split("/").pop()}” removed`, (d) => ({
      ...d,
      folders: (d.folders || []).filter(
        (x) => x !== folderPath && !x.startsWith(folderPath + "/"),
      ),
      files: (d.files || []).map((f) =>
        f.folder === folderPath || f.folder?.startsWith(folderPath + "/")
          ? { ...f, folder: fallbackFolder }
          : f,
      ),
    }));
    if (
      currentFolder === folderPath ||
      currentFolder.startsWith(folderPath + "/")
    ) {
      setCurrentFolder(
        folderPath.includes("/")
          ? folderPath.slice(0, folderPath.lastIndexOf("/"))
          : "",
      );
    }
    setFolderAction(null);
  }

  const activeFolderDownload = (backgroundDownloads || []).find(
    (d) =>
      d.type === "folder" &&
      (d.folderPath === currentFolder ||
        (currentFolder && d.name === currentFolder.split("/").pop())),
  );

  async function saveFolderOffline(folderPath) {
    if (!folderPath) return;
    const leaf = folderPath.split("/").pop() || folderPath;
    const folderFiles = activeFiles.filter(
      (f) => f.folder === folderPath || f.folder?.startsWith(folderPath + "/"),
    );
    if (!folderFiles.length) {
      notify(`Folder “${leaf}” is empty.`);
      return;
    }
    const videos = folderFiles.filter((f) => f.type === "video");
    const needVideos = videos.filter((f) => !isVideoSavedOffline(f.id));
    const subtitles = folderFiles.filter(isSubtitleFile);
    const needSubtitles = subtitles.filter(
      (f) => !f.content?.trim() && !getOfflineSubtitle(f.id),
    );
    if (!needVideos.length && !needSubtitles.length) {
      notify(`Folder “${leaf}” (${folderFiles.length} items/subtitles) is ready for offline use.`);
      return;
    }
    if (needVideos.length && !supportsOpfs()) {
      notify("Offline OPFS downloads are not supported on this browser.");
      return;
    }
    notify(
      `Downloading “${leaf}” in background (${needVideos.length} videos, ${subtitles.length} subtitles). You can navigate away anytime.`,
    );
    try {
      const { savedCount, savedSubtitles } = await startBackgroundFolderDownload({
        folderPath,
        folderName: leaf,
        videos: needVideos,
        subtitles,
        onSubtitleSaved: (subId, text) => {
          update("files", subId, { content: text }, "");
        },
      });
      notify(
        `Saved folder “${leaf}” offline (${savedCount} videos, ${savedSubtitles} subtitles ready).`,
      );
    } catch (err) {
      if (err?.name !== "AbortError") {
        notify(err?.message || "Could not save all items in folder offline.");
      }
    }
  }

  function moveFilesToFolder(fileIds, targetFolderPath) {
    const idSet = new Set(Array.isArray(fileIds) ? fileIds : [fileIds]);
    const movable = (data?.files || []).filter(
      (f) => idSet.has(f.id) && (f.folder || "") !== (targetFolderPath || ""),
    );
    if (!movable.length) return;
    const destLabel = targetFolderPath ? targetFolderPath.split("/").pop() : "Library";
    commit(
      movable.length === 1
        ? `Moved “${movable[0].name}” to ${destLabel}`
        : `Moved ${movable.length} files to ${destLabel}`,
      (d) => ({
        ...d,
        files: (d.files || []).map((f) =>
          idSet.has(f.id) ? { ...f, folder: targetFolderPath } : f,
        ),
      }),
    );
    setSelected((prev) => prev.filter((id) => !idSet.has(id)));
  }

  function moveFolderToFolder(sourceFolder, targetFolder) {
    if (!sourceFolder) return;
    const dest = targetFolder || "";
    if (sourceFolder === dest || dest.startsWith(sourceFolder + "/")) {
      notify("Cannot move a folder into itself.");
      return;
    }
    const leaf = sourceFolder.split("/").pop() || sourceFolder;
    const nextPath = dest ? `${dest}/${leaf}` : leaf;
    if (nextPath === sourceFolder) return;
    if (allFolders.some((fp) => fp.toLowerCase() === nextPath.toLowerCase())) {
      notify(`A folder named “${leaf}” already exists there.`);
      return;
    }
    const destLabel = dest ? dest.split("/").pop() : "Library";
    commit(`Moved folder “${leaf}” to ${destLabel}`, (d) => {
      const existingFolders = Array.from(
        new Set([...(d.folders || []), sourceFolder]),
      );
      return {
        ...d,
        folders: existingFolders.map((fp) =>
          fp === sourceFolder
            ? nextPath
            : fp.startsWith(sourceFolder + "/")
              ? nextPath + fp.slice(sourceFolder.length)
              : fp,
        ),
        files: (d.files || []).map((f) =>
          f.folder === sourceFolder
            ? { ...f, folder: nextPath }
            : f.folder?.startsWith(sourceFolder + "/")
              ? { ...f, folder: nextPath + f.folder.slice(sourceFolder.length) }
              : f,
        ),
      };
    });
    if (currentFolder === sourceFolder) {
      setCurrentFolder(nextPath);
    } else if (currentFolder.startsWith(sourceFolder + "/")) {
      setCurrentFolder(nextPath + currentFolder.slice(sourceFolder.length));
    }
  }

  function openExportToDrive(fileList) {
    const accounts = data?.driveAccounts || [];
    setExportAccount(accounts[0]?.key || "");
    setExportDriveError("");
    setExportDriveFiles(fileList);
  }

  async function runExportToDrive(e) {
    e.preventDefault();
    if (!exportDriveFiles?.length || !exportAccount) return;
    setExportingDrive(true);
    setExportDriveError("");
    try {
      const payloadFiles = exportDriveFiles.map((f) => ({
        name: f.name,
        type: f.type,
        content: drafts?.[f.id] ?? f.content ?? "",
      }));
      const res = await api.exportToDrive({
        account: exportAccount,
        files: payloadFiles,
      });
      const count = res?.data?.exported?.length || payloadFiles.length;
      notify(
        count === 1
          ? `Exported “${payloadFiles[0].name}” to Google Drive`
          : `Exported ${count} files to Google Drive`,
      );
      setExportDriveFiles(null);
      setSelected([]);
    } catch (err) {
      setExportDriveError(err.message || "Could not export to Google Drive.");
    } finally {
      setExportingDrive(false);
    }
  }

  async function importFiles(list) {
    const chosen = [...list];
    if (!chosen.length) return;
    setUpload({
      name: chosen.length === 1 ? chosen[0].name : `${chosen.length} files`,
      progress: 15,
    });
    const records = [];
    const uploadErrors = [];
    for (const f of chosen) {
      const ext = f.name.split(".").pop().toLowerCase();
      const fileType =
        ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp"
          ? "image"
          : ["mp4", "webm", "mov", "m4v", "ogv", "mkv"].includes(ext)
            ? "video"
            : ext === "tsv"
              ? "csv"
              : ["txt", "md", "json", "csv", "docx", "xlsx", "pdf", "srt", "vtt", "sub", "ass", "ssa"].includes(ext)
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
      let annotations;
      let cachedBuf = null;
      if (["txt", "md", "json", "csv", "srt", "vtt", "sub", "ass", "ssa"].includes(fileType))
        content = await f.text();
      if (fileType === "image") {
        try {
          cachedBuf = await f.arrayBuffer();
          const bytes = new Uint8Array(cachedBuf);
          let binary = "";
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const mime = f.type || "image/png";
          content = `data:${mime};base64,${btoa(binary)}`;
        } catch {
          content = "";
        }
      }
      if (fileType === "docx") {
        try {
          cachedBuf = await f.arrayBuffer();
          const decoded = importDocxBuffer(cachedBuf);
          content = decoded.html || "<p></p>";
          if (decoded.pageSetup) {
            annotations = { ...decoded.pageSetup, pageSetup: decoded.pageSetup };
          }
        } catch {
          content =
            "<h1>Imported Word file</h1><p>This document has been imported into your Library.</p>";
          notify(`${f.name}: could not decode DOCX contents; imported as editable placeholder.`);
        }
      }
      if (fileType === "xlsx") {
        try {
          cachedBuf = await f.arrayBuffer();
          const decodedWb = importXlsxBuffer(cachedBuf);
          content = serializeWorkbook(decodedWb);
        } catch {
          content = JSON.stringify([
            ["Imported workbook", "Notes"],
            ["Original file", "Preserved"],
          ]);
          notify(`${f.name}: could not decode XLSX contents; imported as editable placeholder.`);
        }
      }
      const duplicate = (data?.files || []).some(
        (x) => x.name === f.name.replace(/\.[^.]+$/, "") && !x.deleted,
      );
      const id = uid();
      const targetFolder = isAppDrive ? currentFolder : currentFolder || "Personal";
      const cleanName =
        f.name.replace(/\.[^.]+$/, "") + (duplicate ? " (imported copy)" : "");
      const blobUrl = URL.createObjectURL(f);
      let uploadedRow = null;
      let uploadError = "";
      const canTryServer =
        !data?.settings?.offline &&
        (typeof navigator === "undefined" || navigator.onLine !== false);

      if (fileType === "video") {
        rememberSessionMediaUrl(id, blobUrl);
        if (canTryServer) {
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
          } catch (err) {
            uploadError = err?.message || "Video upload failed";
          }
        }
      } else if (canTryServer) {
        try {
          setUpload({ name: `Uploading ${f.name}…`, progress: 55 });
          const buf = cachedBuf || (await f.arrayBuffer());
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
            source: "Library upload · original preserved",
            content,
            ...(annotations ? { annotations } : {}),
            base64Data: btoa(binary),
            modified: TODAY,
          });
          uploadedRow = res?.data || null;
        } catch (err) {
          uploadError = err?.message || "Server upload failed";
        }
      }

      if (uploadError) {
        uploadErrors.push(`${f.name}: ${uploadError}`);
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
            : uploadedRow?.storageKey
              ? "Library copy · original preserved"
              : "Local import · not yet on server",
        content,
        ...(annotations ? { annotations } : {}),
        url: blobUrl,
        temporary: !uploadedRow?.storageKey,
        modified: TODAY,
        pending: data?.settings?.offline || Boolean(uploadError),
      });
    }
    if (records.length) {
      setUpload({ name: "Syncing to Neon…", progress: 85 });
      const synced = await commit(
        `${records.length} file ${records.length === 1 ? "copy" : "copies"} imported`,
        (d) => ({ ...d, files: [...(d.files || []), ...records] }),
        isAppDrive ? "/workspace/app-drive" : "/workspace/all-documents",
        { silent: true, forceSync: true },
      );
      if (uploadErrors.length > 0) {
        notify(`Saved locally only — ${uploadErrors[0]}`);
        setUpload({ name: "Saved locally (server upload failed)", progress: 100 });
      } else if (synced) {
        notify(
          `${records.length} file ${records.length === 1 ? "copy" : "copies"} saved to Neon`,
          true,
        );
        setUpload({ name: "Saved to Neon", progress: 100 });
      } else if (data?.settings?.offline) {
        notify(
          `${records.length} file ${records.length === 1 ? "copy" : "copies"} saved offline (queued for sync)`,
          true,
        );
        setUpload({ name: "Saved offline", progress: 100 });
      } else {
        notify(
          `${records.length} file ${records.length === 1 ? "copy" : "copies"} saved locally (sync pending)`,
          true,
        );
        setUpload({ name: "Saved locally (sync pending)", progress: 100 });
      }
    } else {
      setUpload(null);
    }
    setTimeout(() => setUpload(null), 2500);
  }

  async function linkOfflineLocalVideo() {
    try {
      const picked = await pickLocalVideoHandle();
      if (!picked) return;
      const { handle, file } = picked;
      const id = uid();
      const targetFolder = isAppDrive ? currentFolder : currentFolder || "Personal";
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
      if (!isAppDrive) navigate(`/workspace/editor/${id}`);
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
    const targetFolder = isAppDrive ? currentFolder : currentFolder || "Personal";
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
    if (!isAppDrive) navigate(`/workspace/editor/${record.id}`);
  }

  function downloadSelection() {
    const fileMap = new Map();
    for (const id of selected) {
      const f = (data?.files || []).find((item) => item.id === id);
      if (f) fileMap.set(f.id, f);
    }
    for (const fp of selectedFolders) {
      for (const f of data?.files || []) {
        if (!f.deleted && (f.folder === fp || f.folder?.startsWith(fp + "/"))) {
          fileMap.set(f.id, f);
        }
      }
    }
    const targetFiles = Array.from(fileMap.values());
    if (!targetFiles.length) {
      notify("No downloadable files in this selection.");
      return;
    }

    const getFilename = (file) => {
      const ext =
        file.type === "xlsx"
          ? ".xlsx"
          : file.type === "docx"
            ? ".docx"
            : file.type === "note"
              ? ".txt"
              : "." + file.type;
      return file.name.toLowerCase().endsWith(ext.toLowerCase())
        ? file.name
        : file.name + ext;
    };

    const buildExportPayload = (file) => {
      const raw = drafts?.[file.id] ?? file.content ?? "";
      if (file.type === "docx") {
        const pageSetup = {
          ...(file.annotations?.pageSetup || {}),
          ...(file.annotations || {}),
        };
        const bytes = exportDocxBuffer({
          html: String(raw),
          title: file.name,
          pageSetup,
        });
        return {
          bytes,
          data: bytes,
          mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        };
      }
      if (file.type === "xlsx") {
        const wb = parseWorkbook(raw, false);
        const bytes = exportXlsxBuffer(wb, evaluateFormula);
        return {
          bytes,
          data: bytes,
          mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        };
      }
      const text = String(raw);
      return {
        bytes: strToU8(text),
        data: text,
        mime: file.mimeType || "text/plain",
      };
    };

    // Single file selected -> download directly without zipping
    if (targetFiles.length === 1 && selectedFolders.length === 0) {
      const file = targetFiles[0];
      if (file.annotations?.driveFileId) {
        notify("Google Drive links can be opened from the file list.");
        return;
      }
      const payload = buildExportPayload(file);
      download(getFilename(file), payload.data, payload.mime);
      notify(`Downloaded ${file.name}`);
      return;
    }

    // Multiple files or folder(s) -> compress into a .zip archive
    const bundle = {};
    for (const file of targetFiles) {
      if (
        file?.temporary &&
        ["docx", "xlsx", "pdf", "image", "video"].includes(file.type)
      ) {
        continue;
      }
      if (file?.annotations?.driveFileId) {
        continue;
      }
      const entryName =
        selectedFolders.length > 0 && file.folder
          ? `${file.folder}/${getFilename(file)}`
          : getFilename(file);
      bundle[entryName] = buildExportPayload(file).bytes;
    }
    if (!Object.keys(bundle).length) {
      notify("No downloadable local files in this selection.");
      return;
    }
    download(
      "folio-library-files.zip",
      zipSync(bundle),
      "application/zip",
    );
    notify(`Downloaded ${Object.keys(bundle).length} files as ZIP`);
  }

  return (
    <>
      <PageTitle
        title={title}
        description={
          trash
            ? "A second chance for things you’ve set aside."
            : view === "app-drive"
              ? undefined
              : "Thoughts, plans and ideas. A place to keep them."
        }
      >
        {trash && files.length > 0 ? (
          <Button
            kind="danger"
            icon={Trash2}
            onClick={() => setConfirmEmptyTrash(true)}
          >
            Empty Trash
          </Button>
        ) : null}
      </PageTitle>
      {!trash && (currentFolder || isAppDrive) && (
        <DriveFolderPath
          rootLabel={title}
          path={breadcrumbParts.map((name, index) => ({ name, id: breadcrumbParts.slice(0, index + 1).join("/") }))}
          onOpen={(nextFolder) => {
            setCurrentFolder(nextFolder);
            setSelected([]);
            setSelectedFolders([]);
            setSelectMode(false);
          }}
          onDropFiles={moveFilesToFolder}
          onDropFolder={moveFolderToFolder}
          getDropProps={getDropProps}
        >
          {currentFolder && (
            <Button
              type="button"
              kind="text"
              icon={Download}
              className="pw-drive-save-offline"
              disabled={activeFolderDownload?.status === "downloading"}
              onClick={() => saveFolderOffline(currentFolder)}
            >
              {activeFolderDownload?.status === "downloading"
                ? `Saving (${activeFolderDownload.current}/${activeFolderDownload.total})…`
                : "Save folder offline"}
            </Button>
          )}
          <Button type="button" kind="text" icon={FolderPlus} className="pw-drive-new-folder" onClick={openNewFolderModal}>
            New folder
          </Button>
        </DriveFolderPath>
      )}
      <div className="pw-docs-toolbar">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={isAppDrive ? "Search Library…" : "Search documents…"}
        />
        <div className="pw-docs-toolbar-actions">
          <IconButton
            label={activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : "Filters"}
            className={`pw-filter-symbol-btn ${filtersOpen || activeFilterCount > 0 ? "selected" : ""}`}
            onClick={() => {
              playTap();
              setFiltersOpen((v) => !v);
            }}
          >
            <SlidersHorizontal size={18} />
            {activeFilterCount > 0 && <span className="pw-bell-dot" />}
          </IconButton>
          <IconButton
            label={grid ? "Switch to list" : "Switch to grid"}
            onClick={() => {
              playTap();
              setGrid(!grid);
            }}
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
      {filtersOpen && (
        <div className="pw-file-filters-panel">
          <label className="pw-file-filter-field">
            <span>File type</span>
            <select
              aria-label="File type filter"
              value={type}
              onChange={(e) => {
                playTap();
                setType(e.target.value);
              }}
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
          </label>
          {type !== "All types" && (
            <Button
              type="button"
              kind="text"
              onClick={() => {
                playTap();
                setType("All types");
              }}
            >
              Reset
            </Button>
          )}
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
      {activeFolderDownload && (
        <div className="pw-upload-progress" role="status" aria-live="polite">
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", marginBottom: 4 }}>
            <span>
              <strong>Saving offline: {activeFolderDownload.folderName}</strong>
              {activeFolderDownload.status === "downloading" && activeFolderDownload.currentName
                ? ` — ${activeFolderDownload.currentName} (${activeFolderDownload.current}/${activeFolderDownload.total})`
                : activeFolderDownload.status === "completed"
                  ? " — Complete ✓"
                  : activeFolderDownload.status === "error"
                    ? ` — ${activeFolderDownload.error || "Failed"}`
                    : ""}
            </span>
            <span className="pw-muted pw-tabular" style={{ fontSize: "0.85em" }}>
              {activeFolderDownload.progress}%
            </span>
          </div>
          <Progress value={activeFolderDownload.progress} />
          {activeFolderDownload.status === "downloading" ? (
            <Button kind="text" onClick={() => cancelBackgroundDownload(activeFolderDownload.id)}>
              Cancel
            </Button>
          ) : (
            <Button kind="text" onClick={() => dismissBackgroundDownload(activeFolderDownload.id)}>
              Dismiss
            </Button>
          )}
        </div>
      )}
      {(selectMode || selected.length > 0 || selectedFolders.length > 0) && (
        <div className="pw-selection-toolbar pw-bulk-bar pw-bulk-compact">
          <span className="pw-bulk-count pw-tabular">
            {selected.length + selectedFolders.length} selected
          </span>
          <div className="pw-bulk-actions">
            {!trash && selected.length > 0 && (
              <IconButton
                label="Move selected files"
                onClick={() => {
                  playTap();
                  setMoveTarget(currentFolder || "");
                  setMoveModal(true);
                }}
              >
                <Folder size={18} />
              </IconButton>
            )}
            {(selected.length > 0 || selectedFolders.length > 0) && (
              <IconButton
                label={
                  selected.length === 1 && selectedFolders.length === 0
                    ? "Download file"
                    : "Download selected as ZIP"
                }
                onClick={() => {
                  playTap();
                  downloadSelection();
                }}
              >
                <Download size={18} />
              </IconButton>
            )}
            <IconButton
              label={trash ? "Restore selected" : "Move selected to Trash"}
              onClick={() => {
                playTap();
                selected.forEach((id) =>
                  update(
                    "files",
                    id,
                    { deleted: !trash },
                    trash ? "File restored" : "File moved to Trash",
                  ),
                );
                if (!trash && selectedFolders.length > 0) {
                  selectedFolders.forEach((fp) => handleRemoveFolder(fp));
                }
                setSelected([]);
                setSelectedFolders([]);
                setSelectMode(false);
              }}
            >
              {trash ? <RotateCcw size={18} /> : <Trash2 size={18} />}
            </IconButton>
            <IconButton
              label="More selection actions"
              onClick={() => {
                playTap();
                setSelectionMenuOpen(true);
              }}
            >
              <MoreHorizontal size={18} />
            </IconButton>
            <Button
              kind="text"
              onClick={() => {
                playTap();
                setSelected([]);
                setSelectedFolders([]);
                setSelectMode(false);
                setSelectionMenuOpen(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {selectionMenuOpen && (
        <Modal
          title={`${selected.length + selectedFolders.length} selected`}
          onClose={() => setSelectionMenuOpen(false)}
          actions={
            <Button kind="text" onClick={() => setSelectionMenuOpen(false)}>
              Close
            </Button>
          }
        >
          <div className="pw-modal-stack">
            <Button
              type="button"
              onClick={() => {
                playSelect();
                const allSelected =
                  selected.length === files.length &&
                  selectedFolders.length === visibleFolders.length;
                if (allSelected) {
                  setSelected([]);
                  setSelectedFolders([]);
                } else {
                  setSelected(files.map((f) => f.id));
                  setSelectedFolders([...visibleFolders]);
                }
                setSelectionMenuOpen(false);
              }}
            >
              {selected.length === files.length &&
              selectedFolders.length === visibleFolders.length
                ? "Deselect all"
                : "Select all in this folder"}
            </Button>
            {!trash && selected.length > 0 && (
              <>
                <Button
                  type="button"
                  kind="primary"
                  icon={Sparkles}
                  onClick={() => {
                    bringDocumentsToAssistant(selected, "max");
                    setSelected([]);
                    setSelectedFolders([]);
                    setSelectMode(false);
                    setSelectionMenuOpen(false);
                  }}
                >
                  Ask Folio AI ({selected.length})
                </Button>
                <Button
                  type="button"
                  icon={Cloud}
                  onClick={() => {
                    openExportToDrive(
                      (data?.files || []).filter((f) => selected.includes(f.id)),
                    );
                    setSelectionMenuOpen(false);
                  }}
                >
                  Export to Drive
                </Button>
                <Button
                  type="button"
                  icon={Download}
                  onClick={() => {
                    downloadSelection();
                    setSelectionMenuOpen(false);
                  }}
                >
                  Download ZIP
                </Button>
              </>
            )}
            {trash && selected.length > 0 && (
              <Button
                type="button"
                kind="danger"
                icon={Trash2}
                onClick={() => {
                  selected.forEach((id) => {
                    deleteLocalFileHandle(id);
                    removeOfflineSubtitle(id);
                  });
                  const doomed = new Set(selected);
                  commit(
                    `${selected.length} ${selected.length === 1 ? "file" : "files"} permanently removed`,
                    (d) => ({
                      ...d,
                      files: d.files.filter((f) => !doomed.has(f.id)),
                    }),
                  );
                  setSelected([]);
                  setSelectMode(false);
                  setSelectionMenuOpen(false);
                }}
              >
                Delete permanently
              </Button>
            )}
          </div>
        </Modal>
      )}
      <div
        className="pw-drive-explorer"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.length) {
            importFiles(e.dataTransfer.files);
          }
        }}
      >
        {visibleFolders.length > 0 && (
          <section className={isAppDrive ? "pw-drive-section pw-app-explorer-section" : "pw-drive-section"} aria-label="Folders">
            <div className="pw-drive-section-head">
              <span>Folders</span>
              {!currentFolder && !isAppDrive && (
                <button
                  type="button"
                  className="pw-drive-inline-add"
                  onClick={openNewFolderModal}
                >
                  <FolderPlus size={14} /> New folder
                </button>
              )}
            </div>
            <div
              className={
                grid ? "pw-drive-folder-grid" : "pw-list-surface pw-drive-folder-list"
              }
            >
              {visibleFolders.map((folderPath) => {
                const leaf = folderPath.split("/").pop() || folderPath;
                const { fileCount, subCount, videoCount, offlineVideoCount } =
                  countItemsInFolder(folderPath);
                const metaParts = [];
                if (subCount > 0)
                  metaParts.push(`${subCount} ${subCount === 1 ? "folder" : "folders"}`);
                metaParts.push(`${fileCount} ${fileCount === 1 ? "item" : "items"}`);
                if (videoCount > 0 && offlineVideoCount > 0) {
                  metaParts.push(
                    offlineVideoCount === videoCount
                      ? "Offline ✓"
                      : `${offlineVideoCount}/${videoCount} offline`,
                  );
                }
                const isFolderSelected = selectedFolders.includes(folderPath);
                let handledByUnified = false;
                const folderId = `folder:${folderPath}`;
                const folderDragProps = !trash
                  ? getDragProps(folderId, { itemType: "folder", folderPath })
                  : { draggable: false };
                const folderDropProps = !trash
                  ? getDropProps(folderId, {
                      mode: "inside",
                      onDrop: (dragData) => {
                        handledByUnified = true;
                        if (dragData.itemType === "folder" && dragData.folderPath) {
                          moveFolderToFolder(dragData.folderPath, folderPath);
                        } else if (dragData.itemType === "file" && dragData.fileIds?.length) {
                          moveFilesToFolder(dragData.fileIds, folderPath);
                        }
                      },
                    })
                  : {};
                return (
                  <div
                    key={folderPath}
                    className={`pw-drive-folder-item ${grid ? "tile" : ""} ${isFolderSelected ? "selected" : ""}`}
                    {...folderDragProps}
                    {...folderDropProps}
                    onDragStart={(e) => {
                      cancelLongPress();
                      folderDragProps.onDragStart?.(e);
                      e.dataTransfer.setData("text/pw-folder-path", folderPath);
                    }}
                    onDragOver={(e) => {
                      if (trash) return;
                      e.preventDefault();
                      e.stopPropagation();
                      folderDropProps.onDragOver?.(e);
                    }}
                    onDrop={(e) => {
                      if (trash) return;
                      e.preventDefault();
                      e.stopPropagation();
                      folderDropProps.onDrop?.(e);
                      if (
                        handledByUnified ||
                        e.dataTransfer?.types?.includes?.("application/x-personal-space-drag")
                      ) {
                        return;
                      }
                      const draggedFolder = e.dataTransfer.getData("text/pw-folder-path");
                      if (draggedFolder) {
                        moveFolderToFolder(draggedFolder, folderPath);
                        return;
                      }
                      const rawIds = e.dataTransfer.getData("text/pw-file-ids");
                      const draggedId = e.dataTransfer.getData("text/pw-file-id");
                      if (rawIds) {
                        try {
                          const ids = JSON.parse(rawIds);
                          if (Array.isArray(ids) && ids.length) {
                            moveFilesToFolder(ids, folderPath);
                            return;
                          }
                        } catch {
                          // fallback
                        }
                      }
                      if (draggedId) {
                        moveFilesToFolder([draggedId], folderPath);
                      }
                    }}
                  >
                    <button
                      type="button"
                      className="pw-drive-folder-open"
                      aria-pressed={selectMode ? isFolderSelected : undefined}
                      onPointerDown={() => startLongPress(folderPath, true)}
                      onPointerUp={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onClick={() => {
                        if (longPressTriggered.current) {
                          longPressTriggered.current = false;
                          return;
                        }
                        if (selectMode) {
                          playSelect();
                          const nextFolders = selectedFolders.includes(folderPath)
                            ? selectedFolders.filter((p) => p !== folderPath)
                            : [...selectedFolders, folderPath];
                          setSelectedFolders(nextFolders);
                          if (nextFolders.length === 0 && selected.length === 0) {
                            setSelectMode(false);
                          }
                          return;
                        }
                        playTap();
                        setCurrentFolder(folderPath);
                      }}
                    >
                      <span className="pw-drive-folder-icon">
                        <Folder size={22} />
                      </span>
                      <span className="pw-drive-folder-copy">
                        <strong>{leaf}</strong>
                        <small>{metaParts.join(" · ")}</small>
                      </span>
                    </button>
                    <IconButton
                      label={`Folder options for ${leaf}`}
                      onClick={() => {
                        setFolderAction(folderPath);
                        setRenameFolderVal(leaf);
                      }}
                    >
                      <MoreHorizontal size={18} />
                    </IconButton>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {(files.length > 0 || visibleFolders.length === 0) && (
          <section className={isAppDrive ? "pw-drive-section pw-app-explorer-section" : "pw-drive-section"} aria-label="Files">
            {visibleFolders.length > 0 && files.length > 0 && (
              <div className="pw-drive-section-head">
                <span>Files</span>
              </div>
            )}
            <div
              className={grid ? "pw-file-grid" : "pw-list-surface pw-files-table"}
            >
              {!grid && files.length > 0 && (
                <div className="pw-file-table-head">
                  <span>Name</span>
                  <span>Format</span>
                  <span>Modified</span>
                  <span />
                </div>
              )}
              {files.length ? (
                files.map((f) => {
                  const isSelected = selected.includes(f.id);
                  const isDownloaded =
                    (f.type === "video" && isVideoSavedOffline(f.id)) ||
                    (isSubtitleFile(f) && (f.content?.trim() || getOfflineSubtitle(f.id)));
                  const isLinked = f.type === "drive-link" || Boolean(f.annotations?.driveFileId);
                  const statusKind = isDownloaded
                    ? "downloaded"
                    : isLinked
                      ? "linked"
                      : "local";
                  const statusLabel = isDownloaded
                    ? "Downloaded"
                    : isLinked
                      ? "Linked"
                      : "Local";
                  const openFile = () => {
                    if (longPressTriggered.current) {
                      longPressTriggered.current = false;
                      return;
                    }
                    if (selectMode) {
                      playSelect();
                      const nextFiles = selected.includes(f.id)
                        ? selected.filter((id) => id !== f.id)
                        : [...selected, f.id];
                      setSelected(nextFiles);
                      if (nextFiles.length === 0 && selectedFolders.length === 0) {
                        setSelectMode(false);
                      }
                      return;
                    }
                    playTap();
                    if (f.type === "drive-link") {
                      window.open(
                        `https://drive.google.com/open?id=${encodeURIComponent(f.annotations?.driveFileId || "")}`,
                        "_blank",
                        "noopener,noreferrer",
                      );
                      return;
                    }
                    navigate("/workspace/editor/" + f.id);
                  };
                  const dragIds = selected.includes(f.id) ? selected : [f.id];
                  const fileDragProps = !trash
                    ? getDragProps(`file:${f.id}`, {
                        itemType: "file",
                        fileId: f.id,
                        fileIds: dragIds,
                      })
                    : { draggable: false };
                  return grid ? (
                    <div
                      className={`pw-file-row tile${isSelected ? " selected" : ""}`}
                      key={f.id}
                      {...fileDragProps}
                      onPointerDown={() => startLongPress(f.id)}
                      onPointerUp={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onDragStart={(e) => {
                        cancelLongPress();
                        fileDragProps.onDragStart?.(e);
                        e.dataTransfer.setData("text/pw-file-id", f.id);
                        e.dataTransfer.setData("text/pw-file-ids", JSON.stringify(dragIds));
                      }}
                    >
                      <div className="pw-file-tile-head">
                        <span className={`pw-file-icon ${f.type}`}>
                          {f.type === "video" ? <Film size={16} /> : <FileText size={16} />}
                        </span>
                        <button
                          className="pw-file-name"
                          title={f.name}
                          disabled={trash && !selectMode}
                          aria-label={selectMode ? `Select ${f.name}` : undefined}
                          aria-pressed={selectMode ? isSelected : undefined}
                          onClick={openFile}
                        >
                          <strong>{f.name}</strong>
                        </button>
                        {!trash ? (
                          <IconButton
                            label={`Actions for ${f.name}`}
                            onClick={() => {
                              setAction(f);
                              setName(f.name);
                              setDestination(f.folder);
                            }}
                          >
                            <MoreHorizontal size={16} />
                          </IconButton>
                        ) : (
                          <IconButton
                            label={`Restore ${f.name}`}
                            onClick={() =>
                              update(
                                "files",
                                f.id,
                                { deleted: false },
                                "File restored",
                                "/workspace/app-drive",
                              )
                            }
                          >
                            <RotateCcw size={16} />
                          </IconButton>
                        )}
                      </div>
                      <FileCover
                        file={f}
                        onOpen={openFile}
                        disabled={trash && !selectMode}
                        pressed={selectMode ? isSelected : undefined}
                      />
                      <div className="pw-file-tile-foot">
                        <span className="pw-row-wrap" style={{ gap: 6 }}>
                          <span className={`pw-file-status-pill ${statusKind}`}>
                            {statusLabel}
                          </span>
                          <span>
                            {f.modified === TODAY ? "Today" : f.modified}
                          </span>
                        </span>
                        {!trash ? (
                          <IconButton
                            label={f.favorite ? `Unfavorite ${f.name}` : `Favorite ${f.name}`}
                            className={f.favorite ? "pw-star-active" : ""}
                            onClick={() =>
                              update(
                                "files",
                                f.id,
                                { favorite: !f.favorite },
                                f.favorite ? "Favorite removed" : "Document favorited",
                              )
                            }
                          >
                            <Star size={14} fill={f.favorite ? "currentColor" : "none"} />
                          </IconButton>
                        ) : (
                          <IconButton
                            label={`Permanently remove ${f.name}`}
                            onClick={() => setConfirm(f)}
                          >
                            <Trash2 size={14} />
                          </IconButton>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`pw-file-row${isSelected ? " selected" : ""}`}
                      key={f.id}
                      {...fileDragProps}
                      onPointerDown={() => startLongPress(f.id)}
                      onPointerUp={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onDragStart={(e) => {
                        cancelLongPress();
                        fileDragProps.onDragStart?.(e);
                        e.dataTransfer.setData("text/pw-file-id", f.id);
                        e.dataTransfer.setData("text/pw-file-ids", JSON.stringify(dragIds));
                      }}
                    >
                      <span className={`pw-file-icon ${f.type}`}>
                        {f.type === "video" ? <Film size={21} /> : <FileText size={21} />}
                      </span>
                      <button
                        className="pw-file-name"
                        disabled={trash && !selectMode}
                        aria-label={selectMode ? `Select ${f.name}` : undefined}
                        aria-pressed={selectMode ? isSelected : undefined}
                        onClick={openFile}
                      >
                        <strong>{f.name}</strong>
                        <small>
                          <span className={`pw-file-status-pill ${statusKind}`}>
                            {statusLabel}
                          </span>{" "}
                          {f.folder || "Library"}
                          {f.sizeBytes ? ` · ${formatFileSize(f.sizeBytes)}` : ""}
                          {f.pending ? " · Pending sync" : ""}
                          {drafts?.[f.id] !== undefined ? " · Draft" : ""}
                        </small>
                      </button>
                      <Badge>{f.type === "drive-link" ? "LINK" : f.type.toUpperCase()}</Badge>
                      <span className="pw-file-date pw-tabular">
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
                                "/workspace/app-drive",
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
                            label={f.favorite ? `Unfavorite ${f.name}` : `Favorite ${f.name}`}
                            className={f.favorite ? "pw-star-active" : ""}
                            onClick={() =>
                              update(
                                "files",
                                f.id,
                                { favorite: !f.favorite },
                                f.favorite ? "Favorite removed" : "Document favorited",
                              )
                            }
                          >
                            <Star size={16} fill={f.favorite ? "currentColor" : "none"} />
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
                  );
                })
              ) : (
                <Empty
                  icon={trash ? Trash2 : FolderOpen}
                  title={
                    trash
                      ? "Nothing set aside."
                      : currentFolder
                        ? `“${currentFolder.split("/").pop()}” is empty.`
                        : "A little space for your next idea."
                  }
                  text={
                    trash
                      ? "Deleted documents will appear here."
                      : currentFolder
                        ? "Create a document, add a subfolder, or import files right into this folder."
                        : "Create a document, import a local file, or ask Folio AI to draft a note for you."
                  }
                  helperAction={
                    !trash
                      ? {
                          label: "Draft with Folio AI",
                          onClick: () => setAssistant("max"),
                        }
                      : undefined
                  }
                >
                  {!trash && (
                    <Button
                      kind="primary"
                      icon={Plus}
                      onClick={() => setChooser(true)}
                    >
                      New document
                    </Button>
                  )}
                </Empty>
              )}
            </div>
          </section>
        )}
      </div>
      <div className="pw-bottom-note" data-offline-rev={offlineVersion}>
        <Folder size={16} />
        <span className="pw-tabular">
          {files.length} documents ·{" "}
          {serverConnected && !data?.settings?.offline
            ? "Synced with Neon."
            : "Saved on this device."}
          {getTotalOpfsStorageBytes() > 0
            ? ` · Offline media: ${formatFileSize(getTotalOpfsStorageBytes())}`
            : ""}
        </span>
        {view === "app-drive" && (
          <span>Drop local files here to import copies.</span>
        )}
      </div>
      {chooser && (
        <NewDocument
          defaultFolder={isAppDrive ? currentFolder : currentFolder || "Personal"}
          onClose={() => setChooser(false)}
        />
      )}
      {moveModal && (
        <Modal
          title={`Move ${selected.length} ${selected.length === 1 ? "file" : "files"}`}
          onClose={() => setMoveModal(false)}
        >
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              moveFilesToFolder(selected, moveTarget);
              setMoveModal(false);
            }}
          >
            <Select
              label="Destination folder"
              options={[{ value: "", label: "Library (Root)" }, ...allFolders]}
              value={moveTarget}
              onChange={(e) => setMoveTarget(e.target.value)}
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setMoveModal(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Move here
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {exportDriveFiles && (
        <Modal
          title="Export to Google Drive"
          onClose={() => {
            if (!exportingDrive) setExportDriveFiles(null);
          }}
        >
          {!(data?.driveAccounts || []).length ? (
            <div className="pw-form">
              <p className="pw-muted">
                Connect a Google account in Settings → Connected Apps first to export files to Google Drive.
              </p>
              <div className="pw-form-actions">
                <Button type="button" onClick={() => setExportDriveFiles(null)}>
                  Cancel
                </Button>
                <Button
                  kind="primary"
                  type="button"
                  onClick={() => {
                    setExportDriveFiles(null);
                    navigate("/settings?section=connected-apps");
                  }}
                >
                  Open Connected Apps
                </Button>
              </div>
            </div>
          ) : (
            <form className="pw-form" onSubmit={runExportToDrive}>
              <p className="pw-muted">
                Export{" "}
                <strong>
                  {exportDriveFiles.length === 1
                    ? exportDriveFiles[0].name
                    : `${exportDriveFiles.length} selected files`}
                </strong>{" "}
                directly to your Google Drive. Notes/DOCX export as Google Docs; spreadsheets export as Google Sheets.
              </p>
              <Select
                label="Google account"
                options={(data?.driveAccounts || []).map((acc, idx) => ({
                  value: acc.key,
                  label:
                    acc.label && !acc.label.includes("@")
                      ? `${acc.label} (${acc.email || ""})`
                      : acc.email || `Google Account ${idx + 1}`,
                }))}
                value={exportAccount}
                onChange={(e) => setExportAccount(e.target.value)}
              />
              {exportDriveError && (
                <div className="pw-error-banner" role="alert">
                  {exportDriveError}
                </div>
              )}
              <div className="pw-form-actions">
                <Button
                  type="button"
                  disabled={exportingDrive}
                  onClick={() => setExportDriveFiles(null)}
                >
                  Cancel
                </Button>
                {exportDriveError.includes("Settings") && (
                  <Button
                    type="button"
                    onClick={() => {
                      setExportDriveFiles(null);
                      navigate("/settings?section=connected-apps");
                    }}
                  >
                    Reconnect in Settings
                  </Button>
                )}
                <Button
                  kind="primary"
                  type="submit"
                  icon={Cloud}
                  disabled={exportingDrive || !serverConnected || data?.settings?.offline}
                >
                  {exportingDrive ? "Exporting…" : "Export to Drive"}
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}
      {folderAction && (
        <Modal title="Folder options" onClose={() => setFolderAction(null)}>
          <form className="pw-form" onSubmit={handleRenameFolder}>
            <Field
              label="Folder name"
              value={renameFolderVal}
              onChange={(e) => setRenameFolderVal(e.target.value)}
              required
              autoFocus
              maxLength={60}
              disabled={defaultFolders.includes(folderAction)}
            />
            <div className="pw-row-wrap">
              <Button
                type="button"
                icon={FolderOpen}
                onClick={() => {
                  setCurrentFolder(folderAction);
                  setFolderAction(null);
                }}
              >
                Open folder
              </Button>
              <Button
                type="button"
                icon={Cloud}
                onClick={() => {
                  const folderItems = activeFiles.filter(
                    (f) =>
                      f.folder === folderAction ||
                      f.folder?.startsWith(folderAction + "/"),
                  );
                  setFolderAction(null);
                  if (!folderItems.length) {
                    notify("This folder has no files to export.");
                    return;
                  }
                  openExportToDrive(folderItems);
                }}
              >
                Export folder to Drive
              </Button>
              <Button
                type="button"
                icon={Download}
                disabled={Boolean(
                  (backgroundDownloads || []).find(
                    (d) =>
                      d.type === "folder" &&
                      d.folderPath === folderAction &&
                      d.status === "downloading",
                  ),
                )}
                onClick={() => {
                  const target = folderAction;
                  setFolderAction(null);
                  saveFolderOffline(target);
                }}
              >
                Save folder offline
              </Button>
              {countItemsInFolder(folderAction).offlineVideoCount > 0 && (
                <Button
                  type="button"
                  icon={Trash2}
                  onClick={() => {
                    const target = folderAction;
                    setFolderAction(null);
                    removeFolderOffline(target);
                  }}
                >
                  Remove offline copies
                </Button>
              )}
              {!defaultFolders.includes(folderAction) && (
                <Button
                  type="button"
                  kind="danger"
                  icon={Trash2}
                  onClick={() => handleRemoveFolder(folderAction)}
                >
                  Delete folder
                </Button>
              )}
            </div>
            {!defaultFolders.includes(folderAction) && (
              <div className="pw-form-actions">
                <Button type="button" onClick={() => setFolderAction(null)}>
                  Cancel
                </Button>
                <Button kind="primary" type="submit">
                  Save name
                </Button>
              </div>
            )}
          </form>
        </Modal>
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
              options={[{ value: "", label: "Library" }, ...allFolders]}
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
                Ask Folio AI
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
                icon={Cloud}
                onClick={() => {
                  const target = action;
                  setAction(null);
                  openExportToDrive([target]);
                }}
              >
                Export to Drive
              </Button>
              <Button
                type="button"
                icon={Download}
                onClick={() => {
                  if (action.annotations?.driveFileId) {
                    window.open(`https://drive.google.com/open?id=${encodeURIComponent(action.annotations.driveFileId)}`, "_blank", "noopener,noreferrer");
                  } else if (action.url) {
                    const a = document.createElement("a");
                    a.href = action.url;
                    a.download = action.originalName || action.name;
                    a.click();
                  } else if (action.storageKey && serverConnected) {
                    window.open(
                      `/api/v1/files/${action.id}/download`,
                      "_blank",
                    );
                  } else if (action.type === "docx") {
                    const raw = drafts?.[action.id] ?? action.content ?? "";
                    const bytes = exportDocxBuffer({
                      html: String(raw),
                      title: action.name,
                      pageSetup: {
                        ...(action.annotations?.pageSetup || {}),
                        ...(action.annotations || {}),
                      },
                    });
                    download(
                      action.name.toLowerCase().endsWith(".docx")
                        ? action.name
                        : `${action.name}.docx`,
                      bytes,
                      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    );
                  } else if (action.type === "xlsx") {
                    const raw = drafts?.[action.id] ?? action.content ?? "";
                    const bytes = exportXlsxBuffer(
                      parseWorkbook(raw, false),
                      evaluateFormula,
                    );
                    download(
                      action.name.toLowerCase().endsWith(".xlsx")
                        ? action.name
                        : `${action.name}.xlsx`,
                      bytes,
                      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    );
                  } else {
                    download(
                      action.name +
                        (action.type === "note" ? ".txt" : "." + action.type),
                      drafts?.[action.id] ?? action.content ?? "",
                    );
                  }
                }}
              >
                {action.annotations?.driveFileId ? "Open in Google" : "Download"}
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
          text={`“${confirm.name}” will be permanently removed from your Library. The original device file is unchanged.`}
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            deleteLocalFileHandle(confirm.id);
            removeOfflineSubtitle(confirm.id);
            commit("File permanently removed", (d) => ({
              ...d,
              files: (d.files || []).filter((f) => f.id !== confirm.id),
            }));
            setSelected((s) => s.filter((id) => id !== confirm.id));
          }}
        />
      )}
      {confirmEmptyTrash && (
        <Confirm
          title="Empty Trash permanently?"
          text={`All ${files.length} trashed ${files.length === 1 ? "file" : "files"} will be permanently removed from your Library and offline cache.`}
          danger
          onClose={() => setConfirmEmptyTrash(false)}
          onConfirm={() => {
            files.forEach((f) => {
              deleteLocalFileHandle(f.id);
              removeOfflineSubtitle(f.id);
            });
            commit("Trash emptied", (d) => ({
              ...d,
              files: (d.files || []).filter((f) => !f.deleted),
            }));
            setSelected([]);
            setConfirmEmptyTrash(false);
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
        <Modal
          title={
            currentFolder
              ? `New folder in ${currentFolder.split("/").pop()}`
              : "New folder"
          }
          onClose={() => setFolderNew(false)}
        >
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
