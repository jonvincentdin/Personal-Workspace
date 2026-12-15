import { useRef } from "react";
import {
  X,
  ArrowUp,
  Check,
  ImagePlus,
  FileText,
  BookOpen,
  Folder,
} from "lucide-react";
import { Button, IconButton } from "../ui";

export default function AssistantComposer({
  text,
  setText,
  thinking,
  docPickerOpen,
  setDocPickerOpen,
  docPickerMode,
  setDocPickerMode,
  docQuery,
  setDocQuery,
  pickerFolder,
  setPickerFolder,
  folders,
  libraryFiles,
  pickerFiles,
  assistantDocs,
  attachedDocs,
  tempDocs,
  setTempDocs,
  attachedImages,
  setAttachedImages,
  onToggleAttachedDoc,
  onRemoveAttachedDoc,
  onClearAttachedDocs,
  onOpenDoc,
  onHandleImageFiles,
  onSubmit,
}) {
  const fileInputRef = useRef(null);
  const tempDocInputRef = useRef(null);

  const allDriveFolders = Array.from(
    new Set(
      [
        "Personal",
        "Projects",
        "Travel",
        ...(folders || []),
        ...libraryFiles.map((f) => f.folder).filter(Boolean),
      ].flatMap((fp) => {
        const parts = String(fp).split("/").filter(Boolean);
        return parts.map((_, idx) => parts.slice(0, idx + 1).join("/"));
      }),
    ),
  );

  const childFolders = docQuery.trim()
    ? []
    : allDriveFolders
        .filter((fp) => {
          if (!pickerFolder) return !fp.includes("/");
          if (!fp.startsWith(pickerFolder + "/")) return false;
          const rest = fp.slice(pickerFolder.length + 1);
          return rest.length > 0 && !rest.includes("/");
        })
        .sort((a, b) => a.localeCompare(b));

  const shownFiles = docQuery.trim()
    ? pickerFiles
    : libraryFiles.filter((f) =>
        pickerFolder
          ? f.folder === pickerFolder
          : !f.folder || !allDriveFolders.includes(f.folder),
      );

  const crumbs = pickerFolder ? pickerFolder.split("/").filter(Boolean) : [];
  const totalContextCount = attachedDocs.length + tempDocs.length;
  const canSend =
    (text.trim().length > 0 ||
      attachedImages.length > 0 ||
      totalContextCount > 0) &&
    !thinking;

  return (
    <form
      className="pw-assistant-composer"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(text);
      }}
    >
      {docPickerOpen && (
        <div className="pw-rag-picker" role="region" aria-label="Attach documents">
          <div className="pw-rag-picker-head">
            <div className="pw-rag-mode-tabs" role="tablist" aria-label="Document source">
              <button
                type="button"
                role="tab"
                aria-selected={docPickerMode === "drive"}
                className={docPickerMode === "drive" ? "active" : ""}
                onClick={() => setDocPickerMode("drive")}
              >
                Library
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={docPickerMode === "import"}
                className={docPickerMode === "import" ? "active" : ""}
                onClick={() => setDocPickerMode("import")}
              >
                Import (Temp)
              </button>
            </div>
            <IconButton
              label="Close reference browser"
              type="button"
              onClick={() => setDocPickerOpen(false)}
            >
              <X size={15} />
            </IconButton>
          </div>

          {docPickerMode === "import" ? (
            <div className="pw-rag-temp-import">
              <p className="pw-muted" style={{ margin: "0 0 8px", fontSize: "12px" }}>
                Import a file for this chat only — it will not be saved to Library.
              </p>
              <input
                ref={tempDocInputRef}
                type="file"
                multiple
                accept=".txt,.md,.csv,.json,.html,.xml,.js,.ts,.jsx,.tsx,.py,.css"
                hidden
                onChange={async (e) => {
                  const picked = Array.from(e.target.files || []);
                  e.target.value = "";
                  if (!picked.length) return;
                  const loaded = await Promise.all(
                    picked.map(async (file) => ({
                      id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      name: file.name,
                      type: file.name.split(".").pop()?.toLowerCase() || "txt",
                      content: await file.text().catch(() => ""),
                      temporary: true,
                    })),
                  );
                  setTempDocs((prev) => [...prev, ...loaded]);
                }}
              />
              <Button
                type="button"
                kind="primary"
                className="sm"
                onClick={() => tempDocInputRef.current?.click()}
              >
                Choose file from device
              </Button>
              {tempDocs.length > 0 && (
                <div className="pw-rag-picker-list" style={{ marginTop: 8 }}>
                  {tempDocs.map((td) => (
                    <div key={td.id} className="pw-rag-picker-item selected">
                      <span className="pw-rag-item-copy">
                        <strong>{td.name}</strong>
                        <small>Temporary · not saved to Library</small>
                      </span>
                      <IconButton
                        label={`Remove ${td.name}`}
                        type="button"
                        onClick={() =>
                          setTempDocs((prev) =>
                            prev.filter((item) => item.id !== td.id),
                          )
                        }
                      >
                        <X size={13} />
                      </IconButton>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="pw-rag-crumbs">
                <button type="button" onClick={() => setPickerFolder("")}>
                  Library
                </button>
                {crumbs.map((seg, i) => {
                  const path = crumbs.slice(0, i + 1).join("/");
                  return (
                    <span key={path}>
                      {" / "}
                      <button
                        type="button"
                        onClick={() => setPickerFolder(path)}
                      >
                        {seg}
                      </button>
                    </span>
                  );
                })}
              </div>
              <input
                type="text"
                className="pw-rag-picker-search"
                placeholder="Search Library files…"
                value={docQuery}
                onChange={(e) => setDocQuery(e.target.value)}
              />
              <div className="pw-rag-picker-list">
                {childFolders.map((fp) => (
                  <button
                    key={fp}
                    type="button"
                    className="pw-rag-picker-item folder"
                    onClick={() => setPickerFolder(fp)}
                  >
                    <span className="pw-rag-folder-icon" aria-hidden="true">
                      <Folder size={14} />
                    </span>
                    <span className="pw-rag-item-copy">
                      <strong>{fp.split("/").pop()}</strong>
                      <small>Folder</small>
                    </span>
                  </button>
                ))}
                {shownFiles.length ? (
                  shownFiles.map((file) => {
                    const checked = assistantDocs.includes(file.id);
                    return (
                      <button
                        key={file.id}
                        type="button"
                        className={`pw-rag-picker-item ${checked ? "selected" : ""}`}
                        onClick={() => onToggleAttachedDoc(file.id)}
                      >
                        <span className="pw-rag-check">
                          {checked && <Check size={11} />}
                        </span>
                        <span className="pw-rag-item-copy">
                          <strong>{file.name}</strong>
                          <small>
                            {String(file.type || "note").toUpperCase()} ·{" "}
                            {file.folder || "Library"}
                          </small>
                        </span>
                      </button>
                    );
                  })
                ) : childFolders.length === 0 ? (
                  <p className="pw-rag-picker-empty">No files in this folder.</p>
                ) : null}
              </div>
            </>
          )}
        </div>
      )}

      {totalContextCount > 0 && (
        <div className="pw-rag-bar" aria-label="Attached knowledge documents">
          <span className="pw-rag-bar-label">
            <BookOpen size={12} aria-hidden="true" /> Context ({totalContextCount})
          </span>
          <div className="pw-rag-pills">
            {attachedDocs.map((doc) => (
              <span key={doc.id} className="pw-rag-pill">
                <button
                  type="button"
                  className="pw-rag-pill-open"
                  onClick={() => onOpenDoc(`/workspace/editor/${doc.id}`)}
                >
                  <em>{String(doc.type || "note").toUpperCase()}</em>
                  <span>{doc.name}</span>
                </button>
                <button
                  type="button"
                  className="pw-rag-pill-remove"
                  aria-label={`Remove ${doc.name} from context`}
                  onClick={() => onRemoveAttachedDoc(doc.id)}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            {tempDocs.map((td) => (
              <span key={td.id} className="pw-rag-pill">
                <span className="pw-rag-pill-open">
                  <em>TEMP</em>
                  <span>{td.name}</span>
                </span>
                <button
                  type="button"
                  className="pw-rag-pill-remove"
                  aria-label={`Remove ${td.name}`}
                  onClick={() =>
                    setTempDocs((prev) => prev.filter((item) => item.id !== td.id))
                  }
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            {attachedDocs.length > 1 && (
              <button
                type="button"
                className="pw-rag-clear"
                onClick={onClearAttachedDocs}
              >
                Clear all
              </button>
            )}
          </div>
        </div>
      )}

      {attachedImages.length > 0 && (
        <div className="pw-attach-list">
          {attachedImages.map((im) => (
            <div className="pw-attach-preview" key={im.id}>
              <img src={im.dataUrl} alt={im.name} />
              <span>{im.name}</span>
              <IconButton
                label={`Remove ${im.name}`}
                type="button"
                onClick={() =>
                  setAttachedImages((prev) => prev.filter((x) => x.id !== im.id))
                }
              >
                <X size={13} />
              </IconButton>
            </div>
          ))}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          if (e.target.files?.length) {
            onHandleImageFiles(e.target.files);
          }
          e.target.value = "";
        }}
      />

      <div className="pw-composer-box">
        <label className="pw-sr-only" htmlFor="pw-chat">
          Ask Folio AI
        </label>
        <textarea
          id="pw-chat"
          placeholder={
            attachedDocs.length > 0
              ? `Ask about ${attachedDocs.length === 1 ? `“${attachedDocs[0].name}”` : `${attachedDocs.length} documents`}…`
              : "Ask Folio AI…"
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows="1"
          onPaste={(e) => {
            const items = e.clipboardData?.items || [];
            const pastedImages = [];
            for (const item of items) {
              if (item.type.startsWith("image/")) {
                const file = item.getAsFile();
                if (file) pastedImages.push(file);
              }
            }
            if (pastedImages.length) {
              e.preventDefault();
              onHandleImageFiles(pastedImages);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmit(text);
            }
          }}
        />
        <div className="pw-composer-actions">
          <div className="pw-composer-tools">
            <IconButton
              label="Attach documents from Library"
              size="sm"
              type="button"
              className={
                docPickerOpen || totalContextCount > 0
                  ? "pw-rag-attached-btn"
                  : ""
              }
              disabled={thinking}
              onClick={() => setDocPickerOpen((v) => !v)}
            >
              <FileText size={15} />
            </IconButton>
            <IconButton
              label="Attach image"
              size="sm"
              type="button"
              disabled={thinking}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={15} />
            </IconButton>
          </div>
          <IconButton
            label="Send message"
            size="sm"
            type="submit"
            className="pw-send-btn"
            disabled={!canSend}
          >
            <ArrowUp size={15} />
          </IconButton>
        </div>
      </div>
    </form>
  );
}
