import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Save,
  Download,
  X,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  CheckSquare,
  ImagePlus,
  Undo2,
  Redo2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  IndentIncrease,
  IndentDecrease,
  ArrowRightToLine,
  Quote,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Copy,
  Plus,
  Maximize2,
  Minimize2,
  Search,
  Highlighter,
  Crop,
  MessageSquare,
  Table,
  Link2,
  Minus,
  Eraser,
  Printer,
  Lock,
  Unlock,
  PenTool,
  Stamp,
  Calculator,
  Trash2,
  SlidersHorizontal,
  Sparkles,
  Film,
  Bookmark,
  FolderOpen,
  CloudDownload,
  HardDrive,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useStore } from "./Store";
import DocxDocsEditor from "./DocxDocsEditor";
import XlsxSheetsEditor from "./XlsxSheetsEditor";
import { TODAY, uid } from "../data/fixtures";
import {
  supportsFileSystemAccess,
  supportsOpfs,
  pickLocalVideoHandle,
  saveLocalFileHandle,
  rememberSessionMediaUrl,
  resolveLocalVideoUrl,
  saveVideoToOpfs,
  removeOpfsVideo,
  isVideoSavedOffline,
  isSubtitleFile,
  getOfflineSubtitle,
  formatFileSize,
  formatTimestamp,
} from "../lib/localMediaStore";
import {
  Button,
  IconButton,
  Badge,
  Field,
  Select,
  Modal,
  Segments,
  download,
  Empty,
} from "./ui";

function RichTools({ onCommand, onImage, onInsertTable, onInsertChecklist, onInsertLink, disabled = false }) {
  return (
    <>
      <select
        aria-label="Paragraph style"
        disabled={disabled}
        onChange={(e) => onCommand("formatBlock", e.target.value)}
        defaultValue="p"
      >
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
        <option value="pre">Code block</option>
      </select>
      {[
        [Bold, "Bold", "bold"],
        [Italic, "Italic", "italic"],
        [Underline, "Underline", "underline"],
        [Strikethrough, "Strikethrough", "strikeThrough"],
        [List, "Bullet list", "insertUnorderedList"],
        [ListOrdered, "Numbered list", "insertOrderedList"],
        [AlignLeft, "Align left", "justifyLeft"],
        [AlignCenter, "Align center", "justifyCenter"],
        [AlignRight, "Align right", "justifyRight"],
        [IndentDecrease, "Decrease indent (Shift+Tab)", "outdent"],
        [IndentIncrease, "Increase indent (Tab)", "indent"],
        [Quote, "Quote", "formatBlock", "blockquote"],
        [Minus, "Horizontal line", "insertHorizontalRule"],
        [Eraser, "Clear formatting", "removeFormat"],
        [Undo2, "Undo", "undo"],
        [Redo2, "Redo", "redo"],
      ].map(([I, label, command, value]) => (
        <IconButton
          key={label}
          label={label}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCommand(command, value)}
        >
          <I size={17} />
        </IconButton>
      ))}
      <IconButton
        label="Insert checklist"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onInsertChecklist}
      >
        <CheckSquare size={17} />
      </IconButton>
      <IconButton
        label="Insert table"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onInsertTable}
      >
        <Table size={17} />
      </IconButton>
      <IconButton
        label="Insert link"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onInsertLink}
      >
        <Link2 size={17} />
      </IconButton>
      <label className={`pw-icon-btn ${disabled ? "disabled" : ""}`} title="Insert local image">
        <ImagePlus size={18} />
        <span className="pw-sr-only">Insert image</span>
        <input
          className="pw-sr-only"
          type="file"
          accept="image/*"
          disabled={disabled}
          onChange={onImage}
        />
      </label>
      <label className="pw-color-picker">
        Text color
        <input
          aria-label="Text color"
          type="color"
          disabled={disabled}
          onChange={(e) => onCommand("foreColor", e.target.value)}
        />
      </label>
      <label className="pw-color-picker">
        Highlight
        <input
          aria-label="Highlight color"
          type="color"
          defaultValue="#fff3b0"
          disabled={disabled}
          onChange={(e) => onCommand("hiliteColor", e.target.value)}
        />
      </label>
    </>
  );
}

function RichCanvas({ file, value, onChange, annotations = {}, onAnnotate, paged = false }) {
  const ref = useRef(null);
  const [orientation, setOrientation] = useState(annotations.orientation || "Portrait");
  const [pageSize, setPageSize] = useState(annotations.pageSize || "A4");
  const [margins, setMargins] = useState(annotations.margins || "Normal");
  const [lineSpacing, setLineSpacing] = useState(annotations.lineSpacing || "1.5");
  const [zoom, setZoom] = useState(annotations.zoom || 100);
  const [headerText, setHeaderText] = useState(
    annotations.headerText ?? `${file.name} · Personal Workspace`,
  );
  const [footerText, setFooterText] = useState(annotations.footerText ?? "Page 1");
  const [showPageNumbers, setShowPageNumbers] = useState(
    annotations.showPageNumbers ?? true,
  );
  const [watermark, setWatermark] = useState(annotations.watermark || "None");
  const [protectedDoc, setProtectedDoc] = useState(Boolean(annotations.protectedDoc));
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [finding, setFinding] = useState(false);
  const [linkModal, setLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkText, setLinkText] = useState("");
  const [alt, setAlt] = useState("Attached reference image");

  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== value)
      ref.current.innerHTML = value;
  }, [value]);

  function syncMeta(patch) {
    onAnnotate?.({
      ...annotations,
      orientation,
      pageSize,
      margins,
      lineSpacing,
      zoom,
      headerText,
      footerText,
      showPageNumbers,
      watermark,
      protectedDoc,
      ...patch,
    });
  }

  function command(cmd, arg) {
    if (protectedDoc) return;
    ref.current.focus();
    document.execCommand(cmd, false, arg);
    onChange(ref.current.innerHTML);
  }

  function insertTable() {
    if (protectedDoc) return;
    const html =
      '<table style="width:100%;border-collapse:collapse;margin:12px 0;" border="1"><thead><tr><th style="padding:8px;text-align:left;">Column 1</th><th style="padding:8px;text-align:left;">Column 2</th><th style="padding:8px;text-align:left;">Column 3</th></tr></thead><tbody><tr><td style="padding:8px;">Item</td><td style="padding:8px;">Details</td><td style="padding:8px;">Notes</td></tr><tr><td style="padding:8px;">Item</td><td style="padding:8px;">Details</td><td style="padding:8px;">Notes</td></tr></tbody></table><p></p>';
    command("insertHTML", html);
  }

  function insertChecklist() {
    if (protectedDoc) return;
    const html =
      '<ul style="list-style:none;padding-left:4px;"><li><input type="checkbox" /> Action item</li><li><input type="checkbox" /> Next step</li></ul><p></p>';
    command("insertHTML", html);
  }

  function image(e) {
    if (protectedDoc) return;
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = document.createElement("img");
      img.src = reader.result;
      img.alt = alt;
      img.style.maxWidth = "100%";
      img.style.width = "300px";
      ref.current.appendChild(img);
      onChange(ref.current.innerHTML);
    };
    reader.readAsDataURL(f);
  }

  const plainText = useMemo(
    () =>
      String(value || "")
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    [value],
  );
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;
  const charCount = plainText.length;
  const headings = [...String(value || "").matchAll(/<h[123][^>]*>(.*?)<\/h[123]>/g)];
  const marginPad =
    margins === "Narrow" ? "24px" : margins === "Wide" ? "64px" : "42px";

  return (
    <>
      <div className={`pw-editor-tools ${moreToolsOpen ? "expanded" : ""}`}>
        <RichTools
          onCommand={command}
          onImage={image}
          onInsertTable={insertTable}
          onInsertChecklist={insertChecklist}
          onInsertLink={() => setLinkModal(true)}
          disabled={protectedDoc}
        />
        <Button
          type="button"
          className="pw-mobile-tools-toggle"
          icon={SlidersHorizontal}
          onClick={() => setMoreToolsOpen((v) => !v)}
        >
          {moreToolsOpen ? "Fewer tools" : "More tools"}
        </Button>
        <div className="pw-editor-extra-tools">
        <IconButton
          label="Find and replace"
          onClick={() => setFinding(!finding)}
        >
          <Search size={17} />
        </IconButton>
        <IconButton
          label={protectedDoc ? "Unlock document editing" : "Protect document (read-only)"}
          onClick={() => {
            const next = !protectedDoc;
            setProtectedDoc(next);
            syncMeta({ protectedDoc: next });
          }}
        >
          {protectedDoc ? <Lock size={17} /> : <Unlock size={17} />}
        </IconButton>
        <IconButton label="Print document" onClick={() => window.print()}>
          <Printer size={17} />
        </IconButton>
        {paged && (
          <>
            <select
              aria-label="Page orientation"
              value={orientation}
              onChange={(e) => {
                setOrientation(e.target.value);
                syncMeta({ orientation: e.target.value });
              }}
            >
              <option>Portrait</option>
              <option>Landscape</option>
            </select>
            <select
              aria-label="Page size"
              value={pageSize}
              onChange={(e) => {
                setPageSize(e.target.value);
                syncMeta({ pageSize: e.target.value });
              }}
            >
              <option>A4</option>
              <option>Letter</option>
              <option>Legal</option>
            </select>
            <select
              aria-label="Page margins"
              value={margins}
              onChange={(e) => {
                setMargins(e.target.value);
                syncMeta({ margins: e.target.value });
              }}
            >
              <option value="Normal">Margins: Normal</option>
              <option value="Narrow">Margins: Narrow</option>
              <option value="Wide">Margins: Wide</option>
            </select>
            <select
              aria-label="Line spacing"
              value={lineSpacing}
              onChange={(e) => {
                setLineSpacing(e.target.value);
                syncMeta({ lineSpacing: e.target.value });
              }}
            >
              <option value="1.15">Spacing 1.15</option>
              <option value="1.5">Spacing 1.5</option>
              <option value="2.0">Spacing 2.0</option>
            </select>
            <select
              aria-label="Page zoom"
              value={zoom}
              onChange={(e) => {
                const z = Number(e.target.value);
                setZoom(z);
                syncMeta({ zoom: z });
              }}
            >
              {[50, 75, 100, 125, 150, 200].map((n) => (
                <option key={n} value={n}>
                  {n}%
                </option>
              ))}
            </select>
            <Button
              disabled={protectedDoc}
              onClick={() =>
                command(
                  "insertHTML",
                  "<hr><h2>New page</h2><p>Start writing here.</p>",
                )
              }
            >
              Page break
            </Button>
            <Button onClick={() => setLayoutOpen(!layoutOpen)}>
              Header & Footer
            </Button>
          </>
        )}
        </div>
      </div>
      {layoutOpen && paged && (
        <div className="pw-editor-tools">
          <Field
            label="Header text"
            value={headerText}
            onChange={(e) => {
              setHeaderText(e.target.value);
              syncMeta({ headerText: e.target.value });
            }}
          />
          <Field
            label="Footer text"
            value={footerText}
            onChange={(e) => {
              setFooterText(e.target.value);
              syncMeta({ footerText: e.target.value });
            }}
          />
          <Field label="Watermark">
            <select
              aria-label="Watermark"
              value={watermark}
              onChange={(e) => {
                setWatermark(e.target.value);
                syncMeta({ watermark: e.target.value });
              }}
            >
              {["None", "DRAFT", "CONFIDENTIAL", "FINAL"].map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </Field>
          <label className="pw-checkbox">
            <input
              type="checkbox"
              checked={showPageNumbers}
              onChange={(e) => {
                setShowPageNumbers(e.target.checked);
                syncMeta({ showPageNumbers: e.target.checked });
              }}
            />{" "}
            Page numbers
          </label>
        </div>
      )}
      {finding && (
        <div className="pw-editor-tools">
          <Field
            label="Find"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          <Field
            label="Replace with"
            value={replace}
            onChange={(e) => setReplace(e.target.value)}
          />
          <Button
            disabled={protectedDoc}
            onClick={() => {
              if (find) {
                const nodes = document.createTreeWalker(
                  ref.current,
                  NodeFilter.SHOW_TEXT,
                );
                let node;
                while ((node = nodes.nextNode()))
                  node.textContent = node.textContent.replaceAll(find, replace);
                onChange(ref.current.innerHTML);
              }
            }}
          >
            Replace all
          </Button>
        </div>
      )}
      {paged && (
        <div className="pw-compatibility">
          OOXML Document layout ({pageSize} · {orientation} · {margins} margins) · Export an HTML copy anytime; imported original files are preserved.
        </div>
      )}
      <div className={`pw-rich-layout ${paged ? "paged" : ""}`}>
        <aside className="pw-outline">
          <strong>Outline & Navigation</strong>
          <p>{headings.length ? `${headings.length} headings` : "Start with a heading or thought."}</p>
          {headings.map((m, i) => (
            <span key={i}>{m[1].replace(/<[^>]*>/g, "")}</span>
          ))}
          <Field
            label="Image alternative text"
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
          />
        </aside>
        <div className="pw-page-ground">
          <div
            className={`pw-rich-paper ${orientation.toLowerCase()}`}
            style={{
              fontSize: `${zoom / 100}em`,
              lineHeight: lineSpacing,
              padding: paged ? marginPad : undefined,
              position: "relative",
            }}
          >
            {paged && watermark !== "None" && (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "3.2rem",
                  fontWeight: 700,
                  opacity: 0.07,
                  pointerEvents: "none",
                  transform: "rotate(-24deg)",
                  letterSpacing: "0.18em",
                }}
              >
                {watermark}
              </div>
            )}
            {paged && headerText && (
              <div className="pw-document-header">{headerText}</div>
            )}
            <div
              className="pw-rich-content"
              contentEditable={!protectedDoc}
              suppressContentEditableWarning
              ref={ref}
              onInput={() => onChange(ref.current.innerHTML)}
              role="textbox"
              aria-label={
                paged ? "Word document content" : "Personal note content"
              }
              aria-readonly={protectedDoc}
              aria-multiline="true"
              onKeyDown={(e) => {
                if (e.key === "Tab" && !protectedDoc) {
                  e.preventDefault();
                  const sel = window.getSelection();
                  const anchor = sel?.anchorNode;
                  const inList =
                    anchor &&
                    (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest("li");
                  if (e.shiftKey) command("outdent");
                  else if (inList) command("indent");
                  else command("insertHTML", "&nbsp;&nbsp;&nbsp;&nbsp;");
                }
              }}
            />
            {paged && (footerText || showPageNumbers) && (
              <footer>
                {footerText}
                {showPageNumbers ? " · Page 1" : ""}
              </footer>
            )}
          </div>
        </div>
      </div>
      <div className="pw-editor-footer">
        {wordCount} words · {charCount} characters · {headings.length} headings{" "}
        <span>
          {protectedDoc
            ? "Protected (Read-only)"
            : paged
              ? `${pageSize} ${orientation} · ${zoom}%`
              : "Structured personal note"}
        </span>
      </div>
      {linkModal && (
        <Modal title="Insert hyperlink" onClose={() => setLinkModal(false)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (linkUrl.trim()) {
                const safeUrl = linkUrl.trim().replace(/"/g, "&quot;");
                const label = (linkText.trim() || linkUrl.trim()).replace(
                  /[<>&]/g,
                  "",
                );
                command(
                  "insertHTML",
                  `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`,
                );
              }
              setLinkModal(false);
              setLinkText("");
              setLinkUrl("https://");
            }}
          >
            <Field
              label="Display text"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder="Optional link text"
            />
            <Field
              label="URL"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              required
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setLinkModal(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Insert link
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function PlainTextEditor({ value, onChange }) {
  const [wrap, setWrap] = useState(true);
  const [lines, setLines] = useState(true);
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
  const lineCount = value ? value.split("\n").length : 1;
  return (
    <>
      <div className="pw-editor-tools">
        <label className="pw-checkbox">
          <input
            type="checkbox"
            checked={wrap}
            onChange={(e) => setWrap(e.target.checked)}
          />{" "}
          Word wrap
        </label>
        <label className="pw-checkbox">
          <input
            type="checkbox"
            checked={lines}
            onChange={(e) => setLines(e.target.checked)}
          />{" "}
          Line numbers
        </label>
        <span className="pw-muted">UTF-8 · LF · {lineCount} lines</span>
      </div>
      <div className="pw-text-find">
        <input
          aria-label="Find text"
          placeholder="Find text"
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />
        <input
          aria-label="Replace text"
          placeholder="Replace with"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
        />
        <Button
          onClick={() => find && onChange(value.replaceAll(find, replacement))}
        >
          Replace all
        </Button>
      </div>
      <Source value={value} onChange={onChange} wrap={wrap} lines={lines} />
      <div className="pw-editor-footer">
        {value.trim() ? value.trim().split(/\s+/).length : 0} words ·{" "}
        {value.length} characters · {lineCount} lines{" "}
        <span>Plain text · formatting is not stored</span>
      </div>
    </>
  );
}

function Source({
  value,
  onChange,
  wrap = true,
  lines = true,
  label = "Source code",
}) {
  const taRef = useRef(null);

  function applyTab(outdent = false) {
    const el = taRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (!outdent) {
      onChange(value.slice(0, start) + "  " + value.slice(end));
      requestAnimationFrame(() => {
        el.focus();
        el.selectionStart = el.selectionEnd = start + 2;
      });
      return;
    }
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const linePrefix = value.slice(lineStart, lineStart + 2);
    if (linePrefix === "  ") {
      onChange(value.slice(0, lineStart) + value.slice(lineStart + 2));
      requestAnimationFrame(() => {
        el.focus();
        const nextPos = Math.max(lineStart, start - 2);
        el.selectionStart = el.selectionEnd = nextPos;
      });
    } else if (value[lineStart] === "\t" || value[lineStart] === " ") {
      onChange(value.slice(0, lineStart) + value.slice(lineStart + 1));
      requestAnimationFrame(() => {
        el.focus();
        const nextPos = Math.max(lineStart, start - 1);
        el.selectionStart = el.selectionEnd = nextPos;
      });
    }
  }

  return (
    <div className="pw-source-wrap">
      <div className="pw-source-tabbar" role="toolbar" aria-label="Indentation controls">
        <button
          type="button"
          className="pw-gdoc-mode-btn"
          title="Indent (Tab)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyTab(false)}
        >
          <IndentIncrease size={14} /> Tab
        </button>
        <button
          type="button"
          className="pw-gdoc-mode-btn"
          title="Outdent (Shift+Tab)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyTab(true)}
        >
          <IndentDecrease size={14} /> Outdent
        </button>
      </div>
      <div className={`pw-source ${wrap ? "wrap" : ""}`}>
        {lines && (
          <pre aria-hidden="true">
            {value
              .split("\n")
              .map((_, i) => i + 1)
              .join("\n")}
          </pre>
        )}
        <textarea
          ref={taRef}
          aria-label={label}
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          wrap={wrap ? "soft" : "off"}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              applyTab(e.shiftKey);
            }
          }}
        />
      </div>
    </div>
  );
}

function renderInlineMarkdown(text) {
  const tokens = String(text || "").split(
    /(\*\*.*?\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g,
  );
  return tokens.map((part, j) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={j}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={j}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={j}>{part.slice(1, -1)}</code>;
    }
    const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(part);
    if (linkMatch) {
      return (
        <a key={j} href={linkMatch[2]} target="_blank" rel="noreferrer">
          {linkMatch[1]}
        </a>
      );
    }
    return part;
  });
}

function MarkdownPreview({ value }) {
  const rawLines = String(value || "").split("\n");
  const blocks = [];
  let inCode = false;
  let codeLines = [];

  rawLines.forEach((line, i) => {
    if (line.trim().startsWith("```")) {
      if (inCode) {
        blocks.push(
          <pre key={`code-${i}`} className="pw-md-code">
            <code>{codeLines.join("\n")}</code>
          </pre>,
        );
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      return;
    }
    if (inCode) {
      codeLines.push(line);
      return;
    }
    if (line.startsWith("# ")) {
      blocks.push(<h1 key={i}>{renderInlineMarkdown(line.slice(2))}</h1>);
    } else if (line.startsWith("## ")) {
      blocks.push(<h2 key={i}>{renderInlineMarkdown(line.slice(3))}</h2>);
    } else if (line.startsWith("### ")) {
      blocks.push(<h3 key={i}>{renderInlineMarkdown(line.slice(4))}</h3>);
    } else if (line.startsWith("> ")) {
      blocks.push(<blockquote key={i}>{renderInlineMarkdown(line.slice(2))}</blockquote>);
    } else if (/^- \[[ xX]\] /.test(line)) {
      const checked = /^- \[[xX]\] /.test(line);
      blocks.push(
        <div className="pw-md-bullet" key={i}>
          <input type="checkbox" checked={checked} readOnly />{" "}
          {renderInlineMarkdown(line.slice(6))}
        </div>,
      );
    } else if (line.startsWith("- ")) {
      blocks.push(
        <div className="pw-md-bullet" key={i}>
          • {renderInlineMarkdown(line.slice(2))}
        </div>,
      );
    } else if (line.startsWith("|") && line.endsWith("|")) {
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      if (cells.every((c) => /^[-:]+$/.test(c))) return;
      blocks.push(
        <div
          key={i}
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${cells.length}, 1fr)`,
            borderBottom: "1px solid var(--border, #e2e8f0)",
            padding: "4px 0",
          }}
        >
          {cells.map((c, j) => (
            <span key={j}>{renderInlineMarkdown(c)}</span>
          ))}
        </div>,
      );
    } else {
      blocks.push(<p key={i}>{renderInlineMarkdown(line)}</p>);
    }
  });

  if (inCode && codeLines.length) {
    blocks.push(
      <pre key="code-unclosed" className="pw-md-code">
        <code>{codeLines.join("\n")}</code>
      </pre>,
    );
  }

  return <div className="pw-markdown-preview">{blocks}</div>;
}

function MarkdownEditor({ value, onChange }) {
  const [mode, setMode] = useState(() =>
    window.innerWidth < 700 ? "Source" : "Split",
  );
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  return (
    <>
      <div className="pw-editor-tools">
        <Segments
          items={["Source", "Split", "Preview"]}
          value={mode}
          onChange={setMode}
        />
        <Button onClick={() => onChange(value + "\n## New heading\n")}>
          Heading
        </Button>
        <Button onClick={() => onChange(value + "\n- New list item\n")}>
          List item
        </Button>
        <Button onClick={() => onChange(value + "\n- [ ] Action item\n")}>
          Checklist
        </Button>
        <Button
          onClick={() =>
            onChange(
              value +
                "\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n",
            )
          }
        >
          Table
        </Button>
        <Button onClick={() => onChange(value + "\n```\ncode\n```\n")}>
          Code block
        </Button>
        <span className="pw-muted">Formatted Markdown view</span>
      </div>
      <div className={`pw-markdown ${mode.toLowerCase()}`}>
        {mode !== "Preview" && <Source value={value} onChange={onChange} />}
        {mode !== "Source" && <MarkdownPreview value={value} />}
      </div>
      <div className="pw-editor-footer">
        {words} words · {value.length} characters{" "}
        <span>Markdown ({mode} view)</span>
      </div>
    </>
  );
}

function sortJsonKeys(val) {
  if (Array.isArray(val)) return val.map(sortJsonKeys);
  if (val && typeof val === "object") {
    return Object.keys(val)
      .sort()
      .reduce((acc, k) => {
        acc[k] = sortJsonKeys(val[k]);
        return acc;
      }, {});
  }
  return val;
}

function JsonEditor({ value, onChange }) {
  const [result, setResult] = useState(null);
  function validate(mode = "check") {
    try {
      const json = JSON.parse(value);
      setResult({ valid: true, text: "Valid JSON." });
      if (mode === "format") onChange(JSON.stringify(json, null, 2));
      if (mode === "minify") onChange(JSON.stringify(json));
      if (mode === "sort")
        onChange(JSON.stringify(sortJsonKeys(json), null, 2));
    } catch (e) {
      setResult({ valid: false, text: e.message });
    }
  }
  return (
    <>
      <div className="pw-editor-tools">
        <Badge>JSON</Badge>
        <Button onClick={() => validate("check")}>Validate JSON</Button>
        <Button onClick={() => validate("format")}>Format</Button>
        <Button onClick={() => validate("minify")}>Minify</Button>
        <Button onClick={() => validate("sort")}>Sort keys</Button>
        <span className="pw-muted">UTF-8 · 2 spaces</span>
      </div>
      {result && (
        <div
          role="status"
          className={result.valid ? "pw-success" : "pw-error-banner"}
        >
          {result.text}
        </div>
      )}
      <Source value={value} onChange={onChange} label="JSON source" />
      <div className="pw-editor-footer">
        {value.split("\n").length} lines · {value.length} bytes{" "}
        <span>Structured JSON / Code</span>
      </div>
    </>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function parseWorkbook(value, csv, delimiter = ",") {
  if (csv) {
    const rows = String(value || "")
      .split("\n")
      .filter(Boolean)
      .map((l) => l.split(delimiter));
    return {
      sheets: {
        "Sheet 1": rows.length
          ? rows
          : [
              ["Column A", "Column B"],
              ["", ""],
            ],
      },
      activeSheet: "Sheet 1",
    };
  }
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return {
        sheets: {
          "Sheet 1": parsed.length
            ? parsed
            : [
                ["Column A", "Column B"],
                ["", ""],
              ],
        },
        activeSheet: "Sheet 1",
      };
    }
    if (parsed && typeof parsed === "object" && parsed.sheets) {
      const names = Object.keys(parsed.sheets);
      const first = names[0] || "Sheet 1";
      return {
        sheets: parsed.sheets,
        activeSheet: parsed.activeSheet || first,
      };
    }
  } catch {
    // Fallback below
  }
  return {
    sheets: {
      "Sheet 1": [
        ["Column A", "Column B"],
        ["", ""],
      ],
    },
    activeSheet: "Sheet 1",
  };
}

function parseRows(value, csv, delimiter = ",") {
  const wb = parseWorkbook(value, csv, delimiter);
  return wb.sheets[wb.activeSheet] || Object.values(wb.sheets)[0];
}

// eslint-disable-next-line react-refresh/only-export-components
export function evaluateFormula(v, rows) {
  if (typeof v !== "string" || !v.startsWith("=")) return v;
  const expr = v.trim().slice(1).trim();

  const getCellVal = (colLetter, rowNum) => {
    const colIdx = colLetter.toUpperCase().charCodeAt(0) - 65;
    const rowIdx = Number(rowNum) - 1;
    const raw = rows[rowIdx]?.[colIdx] ?? "";
    if (typeof raw === "string" && raw.startsWith("=") && raw !== v) {
      return evaluateFormula(raw, rows);
    }
    return raw;
  };

  const getRangeValues = (c1, r1, c2, r2) => {
    const vals = [];
    const startR = Math.min(Number(r1), Number(r2)) - 1;
    const endR = Math.max(Number(r1), Number(r2)) - 1;
    const startC = Math.min(
      c1.toUpperCase().charCodeAt(0) - 65,
      c2.toUpperCase().charCodeAt(0) - 65,
    );
    const endC = Math.max(
      c1.toUpperCase().charCodeAt(0) - 65,
      c2.toUpperCase().charCodeAt(0) - 65,
    );
    for (let a = startR; a <= endR; a++) {
      for (let b = startC; b <= endC; b++) {
        const raw = rows[a]?.[b] ?? "";
        const resolved =
          typeof raw === "string" && raw.startsWith("=") && raw !== v
            ? evaluateFormula(raw, rows)
            : raw;
        vals.push(resolved);
      }
    }
    return vals;
  };

  // Range aggregate functions: SUM, AVERAGE, AVG, MIN, MAX, COUNT, COUNTA, MEDIAN, PRODUCT
  const rangeFn = expr.match(
    /^(SUM|AVERAGE|AVG|MIN|MAX|COUNT|COUNTA|MEDIAN|PRODUCT)\(\s*([A-Z])(\d+)\s*:\s*([A-Z])(\d+)\s*\)$/i,
  );
  if (rangeFn) {
    const fn = rangeFn[1].toUpperCase();
    const rawVals = getRangeValues(
      rangeFn[2],
      rangeFn[3],
      rangeFn[4],
      rangeFn[5],
    );
    const nums = rawVals
      .filter((x) => x !== "" && x !== null && !Number.isNaN(Number(x)))
      .map(Number);

    if (fn === "SUM") return nums.reduce((a, b) => a + b, 0);
    if (fn === "AVERAGE" || fn === "AVG")
      return nums.length
        ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) /
            100
        : 0;
    if (fn === "MIN") return nums.length ? Math.min(...nums) : 0;
    if (fn === "MAX") return nums.length ? Math.max(...nums) : 0;
    if (fn === "COUNT") return nums.length;
    if (fn === "COUNTA")
      return rawVals.filter((x) => String(x).trim() !== "").length;
    if (fn === "PRODUCT")
      return nums.length ? nums.reduce((a, b) => a * b, 1) : 0;
    if (fn === "MEDIAN") {
      if (!nums.length) return 0;
      const sorted = [...nums].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;
    }
  }

  // TODAY() / NOW()
  if (/^TODAY\(\)$/i.test(expr)) return TODAY;
  if (/^NOW\(\)$/i.test(expr)) return new Date().toISOString().slice(0, 16).replace("T", " ");

  // Single-argument functions: UPPER, LOWER, LEN, ABS, ROUND
  const singleFn = expr.match(/^(UPPER|LOWER|LEN|ABS|ROUND)\((.+)\)$/i);
  if (singleFn) {
    const fn = singleFn[1].toUpperCase();
    const args = singleFn[2].split(",").map((s) => s.trim());
    const resolveArg = (arg) => {
      const cellRef = arg.match(/^([A-Z])(\d+)$/i);
      if (cellRef) return getCellVal(cellRef[1], cellRef[2]);
      return arg.replace(/^["']|["']$/g, "");
    };
    const firstVal = resolveArg(args[0]);
    if (fn === "UPPER") return String(firstVal).toUpperCase();
    if (fn === "LOWER") return String(firstVal).toLowerCase();
    if (fn === "LEN") return String(firstVal).length;
    if (fn === "ABS") return Math.abs(Number(firstVal) || 0);
    if (fn === "ROUND") {
      const digits = Number(args[1] || 0);
      const factor = 10 ** digits;
      return Math.round((Number(firstVal) || 0) * factor) / factor;
    }
  }

  // CONCAT(A1, B1, ...)
  const concatMatch = expr.match(/^CONCAT\((.+)\)$/i);
  if (concatMatch) {
    return concatMatch[1]
      .split(",")
      .map((s) => {
        const t = s.trim();
        const ref = t.match(/^([A-Z])(\d+)$/i);
        if (ref) return String(getCellVal(ref[1], ref[2]) ?? "");
        return t.replace(/^["']|["']$/g, "");
      })
      .join("");
  }

  // IF(A2>100, "Over", "OK")
  const ifMatch = expr.match(
    /^IF\(\s*([A-Z]\d+|\d+(?:\.\d+)?)\s*(>=|<=|=|>|<)\s*([A-Z]\d+|\d+(?:\.\d+)?)\s*,\s*([^,]+)\s*,\s*(.+)\s*\)$/i,
  );
  if (ifMatch) {
    const resolveNum = (tok) => {
      const ref = tok.match(/^([A-Z])(\d+)$/i);
      return ref ? Number(getCellVal(ref[1], ref[2])) || 0 : Number(tok) || 0;
    };
    const left = resolveNum(ifMatch[1]);
    const op = ifMatch[2];
    const right = resolveNum(ifMatch[3]);
    const tVal = ifMatch[4].trim().replace(/^["']|["']$/g, "");
    const fVal = ifMatch[5].trim().replace(/^["']|["']$/g, "");
    const cond =
      op === ">"
        ? left > right
        : op === "<"
          ? left < right
          : op === ">="
            ? left >= right
            : op === "<="
              ? left <= right
              : left === right;
    return cond ? tVal : fVal;
  }

  // Safe arithmetic expression with cell references: e.g. =A2+B2, =(B2-C2)*2
  if (/^[A-Z0-9+\-*/().\s]+$/i.test(expr)) {
    try {
      const substituted = expr.replace(/([A-Z])(\d+)/gi, (_, col, row) => {
        const val = Number(getCellVal(col, row));
        return Number.isNaN(val) ? "0" : String(val);
      });
      if (/^[0-9+\-*/().\s]+$/.test(substituted)) {
        const result = Function(`"use strict"; return (${substituted});`)();
        if (!Number.isFinite(result)) return "#DIV/0!";
        return Math.round(result * 10000) / 10000;
      }
    } catch {
      return "#ERROR";
    }
  }

  return "#UNSUPPORTED";
}

function SpreadsheetEditor({ value, onChange, csv = false }) {
  const [delimiter, setDelimiter] = useState(",");
  const wb = useMemo(
    () => parseWorkbook(value, csv, delimiter),
    [value, csv, delimiter],
  );
  const sheets = Object.keys(wb.sheets);
  const [sheet, setSheet] = useState(wb.activeSheet || sheets[0] || "Sheet 1");
  const activeSheetName = wb.sheets[sheet] ? sheet : sheets[0] || "Sheet 1";
  const rows = useMemo(
    () =>
      wb.sheets[activeSheetName] || [
        ["Column A", "Column B"],
        ["", ""],
      ],
    [wb, activeSheetName],
  );

  const [active, setActive] = useState([
    Math.min(1, rows.length - 1),
    Math.min(1, (rows[0]?.length || 1) - 1),
  ]);
  const [filter, setFilter] = useState("");
  const [freeze, setFreeze] = useState(false);
  const [r, c] = active;
  const cell = rows[r]?.[c] || "";

  const serialize = (nextRows, targetSheet = activeSheetName, nextSheetsMap = wb.sheets) => {
    if (csv) {
      onChange(nextRows.map((row) => row.join(delimiter)).join("\n"));
      return;
    }
    const updatedMap = { ...nextSheetsMap, [targetSheet]: nextRows };
    const names = Object.keys(updatedMap);
    // Keep backwards-compatible 2D JSON array when single sheet "Sheet 1"
    if (names.length === 1 && names[0] === "Sheet 1") {
      onChange(JSON.stringify(nextRows));
    } else {
      onChange(
        JSON.stringify({
          sheets: updatedMap,
          activeSheet: targetSheet,
        }),
      );
    }
  };

  const setCell = (row, col, text) => {
    const next = rows.map((x) => [...x]);
    while (next.length <= row) next.push(Array(rows[0]?.length || 3).fill(""));
    next[row][col] = text;
    serialize(next);
  };

  function switchSheet(nextName) {
    setSheet(nextName);
    setActive([0, 0]);
  }

  // Compute ONLYOFFICE-style live statusbar aggregates for numeric values in the active sheet
  const sheetStats = useMemo(() => {
    const nums = [];
    rows.slice(1).forEach((row) =>
      row.forEach((raw) => {
        const v = csv ? raw : evaluateFormula(raw, rows);
        if (v !== "" && v !== null && !Number.isNaN(Number(v))) {
          nums.push(Number(v));
        }
      }),
    );
    const sum = nums.reduce((a, b) => a + b, 0);
    const avg = nums.length ? Math.round((sum / nums.length) * 100) / 100 : 0;
    return {
      count: nums.length,
      sum: Math.round(sum * 100) / 100,
      avg,
      min: nums.length ? Math.min(...nums) : 0,
      max: nums.length ? Math.max(...nums) : 0,
    };
  }, [rows, csv]);

  return (
    <>
      <div className="pw-editor-tools">
        <Badge>{csv ? "CSV / TSV" : "XLSX"}</Badge>
        <Button
          onClick={() =>
            serialize([...rows, Array(rows[0]?.length || 3).fill("")])
          }
        >
          Insert row
        </Button>
        <Button onClick={() => serialize(rows.map((row) => [...row, ""]))}>
          Insert column
        </Button>
        <Button
          onClick={() => serialize(rows.filter((_, i) => i !== r))}
          disabled={rows.length < 2}
        >
          Delete row
        </Button>
        <Button
          onClick={() =>
            serialize(rows.map((row) => row.filter((_, j) => j !== c)))
          }
          disabled={(rows[0]?.length || 0) < 2}
        >
          Delete column
        </Button>
        <Button
          onClick={() =>
            serialize([
              rows[0],
              ...rows
                .slice(1)
                .sort((a, b) =>
                  String(a[c] || "").localeCompare(String(b[c] || "")),
                ),
            ])
          }
        >
          Sort A–Z
        </Button>
        <Button
          onClick={() =>
            serialize([
              rows[0],
              ...rows
                .slice(1)
                .sort((a, b) =>
                  String(b[c] || "").localeCompare(String(a[c] || "")),
                ),
            ])
          }
        >
          Sort Z–A
        </Button>
        <Button
          onClick={() => {
            const seen = new Set();
            const deduped = rows.filter((row, idx) => {
              if (idx === 0) return true;
              const key = JSON.stringify(row);
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            });
            serialize(deduped);
          }}
        >
          Remove duplicates
        </Button>
        {!csv && (
          <select
            aria-label="Insert formula function"
            value=""
            onChange={(e) => {
              const fn = e.target.value;
              if (!fn) return;
              const colChar = String.fromCharCode(65 + c);
              const endRow = Math.max(2, r);
              const tpl =
                fn === "IF"
                  ? `=IF(${colChar}2>0, "Yes", "No")`
                  : `=${fn}(${colChar}2:${colChar}${endRow})`;
              setCell(r, c, tpl);
            }}
          >
            <option value="">fx Insert function…</option>
            <option value="SUM">SUM (Range total)</option>
            <option value="AVERAGE">AVERAGE (Range mean)</option>
            <option value="MIN">MIN (Smallest value)</option>
            <option value="MAX">MAX (Largest value)</option>
            <option value="COUNT">COUNT (Numeric cells)</option>
            <option value="MEDIAN">MEDIAN (Middle value)</option>
            <option value="IF">IF (Conditional check)</option>
          </select>
        )}
        {csv ? (
          <select
            aria-label="Delimiter"
            value={delimiter}
            onChange={(e) => {
              const next = e.target.value;
              onChange(rows.map((row) => row.join(next)).join("\n"));
              setDelimiter(next);
            }}
          >
            <option value=",">Comma</option>
            <option value={"\t"}>Tab</option>
            <option value=";">Semicolon</option>
          </select>
        ) : (
          <Button onClick={() => setFreeze(!freeze)}>
            {freeze ? "Unfreeze" : "Freeze"} header
          </Button>
        )}
        <input
          aria-label="Filter table rows"
          placeholder="Filter rows…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div className="pw-compatibility">
        {csv
          ? "Single-table values editor. Export or save your delimiter-separated values anytime."
          : "Workbook editor · Supports SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, MEDIAN, PRODUCT, IF, ROUND, CONCAT, cell arithmetic, and persisted multi-sheet tabs."}
      </div>
      <div className="pw-formula-bar">
        <span>
          {String.fromCharCode(65 + c)}
          {r + 1}
        </span>
        {!csv && <strong>fx</strong>}
        <input
          aria-label="Active cell value"
          value={cell}
          onChange={(e) => setCell(r, c, e.target.value)}
        />
        <button
          type="button"
          className="pw-gdoc-tool"
          title="Next cell (Tab)"
          aria-label="Next cell"
          onClick={() => {
            const colCount = rows[0]?.length || 1;
            let nextRow = r;
            let nextCol = c + 1;
            if (nextCol >= colCount) {
              nextCol = 0;
              nextRow = Math.min(rows.length - 1, r + 1);
            }
            setActive([nextRow, nextCol]);
            document
              .querySelector(`.pw-spreadsheet input[data-cell="${nextRow}-${nextCol}"]`)
              ?.focus();
          }}
        >
          <ArrowRightToLine size={15} />
        </button>
      </div>
      <div className={`pw-spreadsheet-scroll ${freeze ? "freeze" : ""}`}>
        <table className="pw-spreadsheet">
          <thead>
            <tr>
              <th />
              <>
                {Array.from(
                  { length: Math.max(...rows.map((x) => x.length), 3) },
                  (_, i) => (
                    <th key={i}>{String.fromCharCode(65 + i)}</th>
                  ),
                )}
              </>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) =>
              filter &&
              i > 0 &&
              !row
                .join(" ")
                .toLowerCase()
                .includes(filter.toLowerCase()) ? null : (
                <tr key={i}>
                  <th>{i + 1}</th>
                  {row.map((v, j) => (
                    <td key={j} className={i === r && j === c ? "active" : ""}>
                      <input
                        aria-label={`Cell ${String.fromCharCode(65 + j)}${i + 1}`}
                        data-cell={`${i}-${j}`}
                        value={
                          i === r && j === c
                            ? v
                            : csv
                              ? v
                              : evaluateFormula(v, rows)
                        }
                        onFocus={() => setActive([i, j])}
                        onChange={(e) => setCell(i, j, e.target.value)}
                        onKeyDown={(e) => {
                          let nextRow = i;
                          let nextCol = j;
                          const colCount = rows[0]?.length || 1;
                          if (e.key === "Tab") {
                            e.preventDefault();
                            if (e.shiftKey) {
                              nextCol = j - 1;
                              if (nextCol < 0) {
                                nextCol = colCount - 1;
                                nextRow = Math.max(0, i - 1);
                              }
                            } else {
                              nextCol = j + 1;
                              if (nextCol >= colCount) {
                                nextCol = 0;
                                nextRow = Math.min(rows.length - 1, i + 1);
                              }
                            }
                          } else if (e.key === "Enter" || e.key === "ArrowDown") {
                            e.preventDefault();
                            nextRow = Math.min(rows.length - 1, i + 1);
                          } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            nextRow = Math.max(0, i - 1);
                          } else {
                            return;
                          }
                          setActive([nextRow, nextCol]);
                          const target = e.currentTarget
                            .closest("table")
                            ?.querySelector(`input[data-cell="${nextRow}-${nextCol}"]`);
                          target?.focus();
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      {!csv && (
        <div className="pw-sheet-tabs">
          {sheets.map((s) => (
            <button
              className={activeSheetName === s ? "active" : ""}
              onClick={() => switchSheet(s)}
              key={s}
            >
              {s}
            </button>
          ))}
          <IconButton
            label="Add worksheet"
            onClick={() => {
              const nextName = `Sheet ${sheets.length + 1}`;
              const initialRows = [
                ["Column A", "Column B"],
                ["", ""],
              ];
              serialize(initialRows, nextName, {
                ...wb.sheets,
                [nextName]: initialRows,
              });
              switchSheet(nextName);
            }}
          >
            <Plus size={16} />
          </IconButton>
          {sheets.length > 1 && (
            <IconButton
              label={`Remove ${activeSheetName}`}
              onClick={() => {
                const copy = { ...wb.sheets };
                delete copy[activeSheetName];
                const nextActive = Object.keys(copy)[0];
                serialize(copy[nextActive], nextActive, copy);
                switchSheet(nextActive);
              }}
            >
              <Trash2 size={15} />
            </IconButton>
          )}
          <span className="pw-muted">
            {sheets.length} {sheets.length === 1 ? "worksheet" : "worksheets"} persisted in workbook
          </span>
        </div>
      )}
      <div className="pw-editor-footer">
        {rows.length} rows · {rows[0]?.length || 0} columns{" "}
        {sheetStats.count > 0 && (
          <span>
            <Calculator size={13} /> Sum: {sheetStats.sum} · Avg:{" "}
            {sheetStats.avg} · Min: {sheetStats.min} · Max: {sheetStats.max} ·
            Count: {sheetStats.count}
          </span>
        )}
        <span>{csv ? "Values only" : `${activeSheetName} · Workbook`}</span>
      </div>
    </>
  );
}

function PDFEditor({ file, annotations = {}, onAnnotate, serverConnected = true }) {
  const [zoom, setZoom] = useState(annotations.zoom || 100);
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState(annotations.comments || []);
  const [highlight, setHighlight] = useState(Boolean(annotations.highlight));
  const [stamp, setStamp] = useState(annotations.stamp || "None");
  const [signature, setSignature] = useState(annotations.signature || "");
  const [signing, setSigning] = useState(false);
  const [sigInput, setSigInput] = useState("");
  const [notesSheetOpen, setNotesSheetOpen] = useState(false);
  const [checkedItems, setCheckedItems] = useState(
    annotations.checkedItems || {},
  );
  const resolvedPdfUrl =
    file.url || (file.storageKey && serverConnected ? `/api/v1/files/${file.id}/stream` : "");

  function syncPdfAnnotations(patch) {
    onAnnotate?.({
      ...annotations,
      zoom,
      comments,
      highlight,
      stamp,
      signature,
      checkedItems,
      ...patch,
    });
  }

  return (
    <>
      <div className="pw-editor-tools">
        <Badge>PDF viewer & annotations</Badge>
        {!resolvedPdfUrl && (
          <>
            <IconButton
              label="Zoom out"
              onClick={() => {
                const z = Math.max(50, zoom - 25);
                setZoom(z);
                syncPdfAnnotations({ zoom: z });
              }}
            >
              <ZoomOut size={18} />
            </IconButton>
            <span>{zoom}%</span>
            <IconButton
              label="Zoom in"
              onClick={() => {
                const z = Math.min(200, zoom + 25);
                setZoom(z);
                syncPdfAnnotations({ zoom: z });
              }}
            >
              <ZoomIn size={18} />
            </IconButton>
            <Button
              icon={Highlighter}
              onClick={() => {
                const next = !highlight;
                setHighlight(next);
                syncPdfAnnotations({ highlight: next });
              }}
            >
              {highlight ? "Remove highlight" : "Highlight page"}
            </Button>
            <select
              aria-label="PDF Stamp"
              value={stamp}
              onChange={(e) => {
                setStamp(e.target.value);
                syncPdfAnnotations({ stamp: e.target.value });
              }}
            >
              {["None", "APPROVED", "DRAFT", "CONFIDENTIAL", "REVIEWED", "FINAL"].map(
                (s) => (
                  <option key={s} value={s}>
                    Stamp: {s}
                  </option>
                ),
              )}
            </select>
            <Button icon={PenTool} onClick={() => setSigning(true)}>
              {signature ? "Update signature" : "Sign PDF"}
            </Button>
          </>
        )}
        <Button
          type="button"
          className="pw-mobile-only"
          icon={MessageSquare}
          onClick={() => setNotesSheetOpen(true)}
        >
          Notes ({comments.length})
        </Button>
        <Button
          icon={Download}
          onClick={() =>
            download(
              file.name + "-annotations.json",
              JSON.stringify(
                {
                  comments,
                  highlight,
                  stamp,
                  signature,
                  checkedItems,
                },
                null,
                2,
              ),
              "application/json",
            )
          }
        >
          Export annotation notes
        </Button>
      </div>
      <div className="pw-compatibility">
        {resolvedPdfUrl
          ? "Original PDF viewer. Annotation notes are saved separately; the original PDF bytes remain unchanged."
          : "PDF reader, form & checklist studio. Annotations, stamps, and signatures are saved with your workspace document."}
      </div>
      <div className="pw-pdf-layout">
        {!resolvedPdfUrl && (
          <aside className="pw-pdf-thumbs">
            <div>1</div>
            <span>Page 1</span>
          </aside>
        )}
        <div className="pw-page-ground">
          {resolvedPdfUrl ? (
            <object
              data={resolvedPdfUrl}
              type="application/pdf"
              className="pw-pdf-object"
            >
              <p>PDF preview isn’t supported in this browser.</p>
              <a href={resolvedPdfUrl} download={file.name}>
                Download original PDF
              </a>
            </object>
          ) : (
            <article
              className={`pw-pdf-page ${highlight ? "highlighted" : ""}`}
              style={{ fontSize: zoom / 100 + "em", position: "relative" }}
            >
              {stamp !== "None" && (
                <div
                  style={{
                    position: "absolute",
                    top: "18px",
                    right: "22px",
                    border: "2px solid #1d9a96",
                    color: "#1d9a96",
                    padding: "4px 12px",
                    borderRadius: "6px",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    fontSize: "0.8rem",
                  }}
                >
                  <Stamp size={13} /> {stamp}
                </div>
              )}
              <small>PERSONAL WORKSPACE · PDF DOCUMENT</small>
              <h1>{file.name}</h1>
              {String(file.content || "Checklist item")
                .split("\n")
                .filter(Boolean)
                .map((s, i) => (
                  <p key={i}>
                    <input
                      type="checkbox"
                      aria-label={s}
                      checked={Boolean(checkedItems[i])}
                      onChange={(e) => {
                        const next = {
                          ...checkedItems,
                          [i]: e.target.checked,
                        };
                        setCheckedItems(next);
                        syncPdfAnnotations({ checkedItems: next });
                      }}
                    />{" "}
                    <span>{s}</span>
                  </p>
                ))}
              {signature && (
                <div
                  style={{
                    marginTop: "28px",
                    paddingTop: "12px",
                    borderTop: "1px dashed #94a3b8",
                    fontStyle: "italic",
                  }}
                >
                  Signed electronically by <strong>{signature}</strong> · {TODAY}
                </div>
              )}
              <footer>1</footer>
            </article>
          )}
        </div>
        <aside className="pw-annotations">
          <h3>Notes & annotations ({comments.length})</h3>
          {comments.map((c, i) => (
            <div key={i} className="pw-pdf-comment">
              <span>Page 1</span>
              <p>{c}</p>
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (comment.trim()) {
                const next = [...comments, comment.trim()];
                setComments(next);
                setComment("");
                syncPdfAnnotations({ comments: next });
              }
            }}
          >
            <Field label="Add a page note">
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows="3"
                required
              />
            </Field>
            <Button icon={MessageSquare}>Add note</Button>
          </form>
        </aside>
      </div>
      {notesSheetOpen && (
        <Modal title={`Notes & annotations (${comments.length})`} onClose={() => setNotesSheetOpen(false)}>
          <div className="pw-form">
            {comments.length ? (
              comments.map((c, i) => (
                <div key={i} className="pw-pdf-comment">
                  <span>Page 1</span>
                  <p>{c}</p>
                </div>
              ))
            ) : (
              <p className="pw-muted">No notes added yet.</p>
            )}
            <form
              className="pw-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (comment.trim()) {
                  const next = [...comments, comment.trim()];
                  setComments(next);
                  setComment("");
                  syncPdfAnnotations({ comments: next });
                }
              }}
            >
              <Field label="Add a page note">
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows="3"
                  required
                />
              </Field>
              <Button kind="primary" icon={MessageSquare} type="submit">Add note</Button>
            </form>
          </div>
        </Modal>
      )}
      {signing && (
        <Modal title="Electronic signature" onClose={() => setSigning(false)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              setSignature(sigInput.trim());
              syncPdfAnnotations({ signature: sigInput.trim() });
              setSigning(false);
            }}
          >
            <Field
              label="Signer full name"
              value={sigInput}
              onChange={(e) => setSigInput(e.target.value)}
              placeholder="Jon Vincent Din"
              required
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setSigning(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Apply signature
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function ImageEditor({ file, annotations = {}, onAnnotate, serverConnected = true }) {
  const [rotation, setRotation] = useState(annotations.rotation || 0);
  const [zoom, setZoom] = useState(annotations.zoom || 100);
  const [compareMode, setCompareMode] = useState(false);
  const [splitPos, setSplitPos] = useState(50);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropRect, setCropRect] = useState(
    annotations.cropRect && typeof annotations.cropRect === "object"
      ? annotations.cropRect
      : { top: 0, right: 0, bottom: 0, left: 0 },
  );
  const [grayscale, setGrayscale] = useState(Boolean(annotations.grayscale));
  const [brightness, setBrightness] = useState(annotations.brightness || 100);
  const [annotation, setAnnotation] = useState(annotations.annotation || "");
  const compareRef = useRef(null);
  const draggingSplit = useRef(false);

  const contentDataUrl =
    typeof file.content === "string" && file.content.trim().startsWith("data:image")
      ? file.content.trim()
      : "";
  const resolvedImageUrl =
    file.url ||
    contentDataUrl ||
    file.annotations?.dataUrl ||
    (file.storageKey && serverConnected ? `/api/v1/files/${file.id}/stream` : "") ||
    (file.annotations?.driveFileId && serverConnected
      ? `/api/v1/drive/stream/${encodeURIComponent(file.annotations.driveFileId)}${
          file.annotations?.driveAccountKey
            ? `?accountKey=${encodeURIComponent(file.annotations.driveAccountKey)}`
            : ""
        }`
      : "");

  const hasCrop =
    cropRect.top > 0 ||
    cropRect.right > 0 ||
    cropRect.bottom > 0 ||
    cropRect.left > 0;

  function syncImg(patch) {
    onAnnotate?.({
      ...annotations,
      rotation,
      zoom,
      cropRect,
      crop: hasCrop,
      grayscale,
      brightness,
      annotation,
      ...patch,
    });
  }

  function updateCrop(next) {
    const clamped = {
      top: Math.max(0, Math.min(45, Number(next.top) || 0)),
      right: Math.max(0, Math.min(45, Number(next.right) || 0)),
      bottom: Math.max(0, Math.min(45, Number(next.bottom) || 0)),
      left: Math.max(0, Math.min(45, Number(next.left) || 0)),
    };
    setCropRect(clamped);
    syncImg({
      cropRect: clamped,
      crop:
        clamped.top > 0 ||
        clamped.right > 0 ||
        clamped.bottom > 0 ||
        clamped.left > 0,
    });
  }

  function handleSplitPointer(e) {
    const el = compareRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return;
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplitPos(Math.max(2, Math.min(98, Math.round(pct * 10) / 10)));
  }

  async function downloadEditedImage() {
    if (!resolvedImageUrl) return;
    try {
      const imgEl = new Image();
      imgEl.crossOrigin = "anonymous";
      await new Promise((resolve, reject) => {
        imgEl.onload = resolve;
        imgEl.onerror = reject;
        imgEl.src = resolvedImageUrl;
      });
      const sx = (cropRect.left / 100) * imgEl.naturalWidth;
      const sy = (cropRect.top / 100) * imgEl.naturalHeight;
      const sw = Math.max(
        1,
        imgEl.naturalWidth * (1 - (cropRect.left + cropRect.right) / 100),
      );
      const sh = Math.max(
        1,
        imgEl.naturalHeight * (1 - (cropRect.top + cropRect.bottom) / 100),
      );
      const rad = (rotation * Math.PI) / 180;
      const swapped = rotation === 90 || rotation === 270;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(swapped ? sh : sw);
      canvas.height = Math.round(swapped ? sw : sh);
      const ctx = canvas.getContext("2d");
      ctx.filter = `${grayscale ? "grayscale(100%) " : ""}brightness(${brightness}%)`;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rad);
      ctx.drawImage(imgEl, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${file.name.replace(/\.[^.]+$/, "")}-edited.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      // Fallback: direct download of original URL
      const a = document.createElement("a");
      a.href = resolvedImageUrl;
      a.download = file.originalName || file.name + ".png";
      a.click();
    }
  }

  const editedStyle = {
    transform: `rotate(${rotation}deg) scale(${zoom / 100})`,
    filter: `${grayscale ? "grayscale(100%) " : ""}brightness(${brightness}%)`,
    clipPath: hasCrop
      ? `inset(${cropRect.top}% ${cropRect.right}% ${cropRect.bottom}% ${cropRect.left}%)`
      : undefined,
  };

  return (
    <>
      <div className="pw-editor-tools">
        <Badge>Image Studio</Badge>
        <IconButton
          label="Zoom out"
          onClick={() => {
            const z = Math.max(25, zoom - 25);
            setZoom(z);
            syncImg({ zoom: z });
          }}
        >
          <ZoomOut size={18} />
        </IconButton>
        <span>{zoom}%</span>
        <IconButton
          label="Zoom in"
          onClick={() => {
            const z = Math.min(200, zoom + 25);
            setZoom(z);
            syncImg({ zoom: z });
          }}
        >
          <ZoomIn size={18} />
        </IconButton>
        <Button
          icon={RotateCw}
          onClick={() => {
            const r = (rotation + 90) % 360;
            setRotation(r);
            syncImg({ rotation: r });
          }}
        >
          Rotate 90°
        </Button>
        <Button
          kind={cropOpen || hasCrop ? "selected" : ""}
          icon={Crop}
          onClick={() => setCropOpen((v) => !v)}
        >
          {hasCrop ? "Crop (active)" : "Crop"}
        </Button>
        <Button
          kind={grayscale ? "selected" : ""}
          onClick={() => {
            const next = !grayscale;
            setGrayscale(next);
            syncImg({ grayscale: next });
          }}
        >
          {grayscale ? "Color" : "Grayscale"}
        </Button>
        <select
          aria-label="Brightness"
          value={brightness}
          onChange={(e) => {
            const b = Number(e.target.value);
            setBrightness(b);
            syncImg({ brightness: b });
          }}
        >
          {[75, 90, 100, 110, 125].map((b) => (
            <option key={b} value={b}>
              Brightness {b}%
            </option>
          ))}
        </select>
        <Button
          kind={compareMode ? "selected" : ""}
          onClick={() => setCompareMode((v) => !v)}
        >
          {compareMode ? "Exit compare" : "Compare original"}
        </Button>
        <Button
          icon={Undo2}
          onClick={() => {
            setRotation(0);
            setZoom(100);
            setCropRect({ top: 0, right: 0, bottom: 0, left: 0 });
            setGrayscale(false);
            setBrightness(100);
            setAnnotation("");
            syncImg({
              rotation: 0,
              zoom: 100,
              crop: false,
              cropRect: { top: 0, right: 0, bottom: 0, left: 0 },
              grayscale: false,
              brightness: 100,
              annotation: "",
            });
          }}
        >
          Reset
        </Button>
      </div>
      {cropOpen && (
        <div className="pw-image-crop-panel">
          <div className="pw-row-wrap" style={{ marginBottom: 8 }}>
            <strong style={{ fontSize: "0.85rem" }}>Crop edges (%)</strong>
            <Button
              type="button"
              kind="text"
              onClick={() => updateCrop({ top: 0, right: 0, bottom: 0, left: 0 })}
            >
              Reset crop
            </Button>
            <Button
              type="button"
              kind="text"
              onClick={() => updateCrop({ top: 10, right: 10, bottom: 10, left: 10 })}
            >
              Trim 10%
            </Button>
            <Button
              type="button"
              kind="text"
              onClick={() => updateCrop({ top: 15, right: 0, bottom: 15, left: 0 })}
            >
              Widescreen
            </Button>
          </div>
          <div className="pw-crop-sliders">
            {["top", "bottom", "left", "right"].map((side) => (
              <label key={side} className="pw-crop-slider-item">
                <span>
                  {side[0].toUpperCase() + side.slice(1)}: {cropRect[side]}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={45}
                  value={cropRect[side]}
                  onChange={(e) =>
                    updateCrop({ ...cropRect, [side]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="pw-image-ground">
        {!resolvedImageUrl ? (
          <div className="pw-notice">
            This image file does not have a local preview available.
          </div>
        ) : compareMode ? (
          <div
            ref={compareRef}
            className="pw-image-compare-stage"
            onPointerDown={(e) => {
              draggingSplit.current = true;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              handleSplitPointer(e);
            }}
            onPointerMove={(e) => {
              if (!draggingSplit.current) return;
              handleSplitPointer(e);
            }}
            onPointerUp={(e) => {
              draggingSplit.current = false;
              e.currentTarget.releasePointerCapture?.(e.pointerId);
            }}
            onPointerCancel={() => {
              draggingSplit.current = false;
            }}
          >
            {/* Right side: Original image */}
            <img
              className="pw-compare-img pw-compare-original"
              src={resolvedImageUrl}
              alt={`${file.name} (original)`}
              draggable={false}
            />
            {/* Left side: Edited image clipped to splitPos% */}
            <div
              className="pw-compare-edited-layer"
              style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
            >
              <img
                className="pw-compare-img"
                src={resolvedImageUrl}
                alt={`${file.name} (edited)`}
                style={editedStyle}
                draggable={false}
              />
              {annotation && (
                <span className="pw-image-annotation">{annotation}</span>
              )}
            </div>
            <span className="pw-compare-badge left">Edited</span>
            <span className="pw-compare-badge right">Original</span>
            <div
              className="pw-compare-divider"
              style={{ left: `${splitPos}%` }}
              role="slider"
              aria-label="Compare edited and original"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(splitPos)}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") setSplitPos((p) => Math.max(2, p - 5));
                if (e.key === "ArrowRight") setSplitPos((p) => Math.min(98, p + 5));
              }}
            >
              <span className="pw-compare-handle">◂ ▸</span>
            </div>
          </div>
        ) : (
          <div className="pw-image-preview">
            <img
              src={resolvedImageUrl}
              alt={file.name}
              style={editedStyle}
            />
            {annotation && (
              <span className="pw-image-annotation">{annotation}</span>
            )}
          </div>
        )}
      </div>
      <div className="pw-editor-tools">
        <Field
          label="Annotation text"
          value={annotation}
          onChange={(e) => {
            setAnnotation(e.target.value);
            syncImg({ annotation: e.target.value });
          }}
        />
        <Button kind="primary" onClick={downloadEditedImage}>
          Download edited image
        </Button>
        {resolvedImageUrl && (
          <a
            className="pw-btn"
            href={resolvedImageUrl}
            download={file.originalName || file.name + ".png"}
          >
            Download original
          </a>
        )}
      </div>
    </>
  );
}

function assTimeToVtt(t) {
  const m = /^(\d+):(\d{2}):(\d{2})\.(\d{2,3})$/.exec(String(t || "").trim());
  if (!m) return null;
  const hrs = String(m[1]).padStart(2, "0");
  const ms = m[4].length === 2 ? `${m[4]}0` : m[4];
  return `${hrs}:${m[2]}:${m[3]}.${ms}`;
}

function srtToVtt(rawText) {
  if (!rawText) return "";
  if (/^\s*WEBVTT/i.test(rawText)) return rawText;
  const normalized = String(rawText).replace(/\r\n|\r/g, "\n");
  if (/^Dialogue:/m.test(normalized)) {
    const cues = [];
    for (const line of normalized.split("\n")) {
      if (!line.startsWith("Dialogue:")) continue;
      const parts = line.slice(9).split(",");
      if (parts.length < 10) continue;
      const start = assTimeToVtt(parts[1]);
      const end = assTimeToVtt(parts[2]);
      if (!start || !end) continue;
      const text = parts
        .slice(9)
        .join(",")
        .replace(/\{[^}]*\}/g, "")
        .replace(/\\[Nn]/g, "\n")
        .trim();
      if (text) cues.push(`${start} --> ${end}\n${text}`);
    }
    return `WEBVTT\n\n${cues.join("\n\n")}`;
  }
  const converted = normalized.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${converted}`;
}

function VideoPlayer({
  file,
  annotations = {},
  onAnnotate,
  serverConnected,
  offline,
  driveConnected,
  notify,
  siblingFiles = [],
  backgroundDownloads = [],
  startBackgroundFileDownload,
  cancelBackgroundDownload,
  onSubtitleSaved,
  onNavigateVideo,
}) {
  const videoRef = useRef(null);
  const filePickerRef = useRef(null);
  const subtitlePickerRef = useRef(null);
  const [videoUrl, setVideoUrl] = useState(file.url || "");
  const [playbackMode, setPlaybackMode] = useState("native"); // native | iframe
  const [sourceKind, setSourceKind] = useState("loading"); // loading | opfs | local | server | drive | direct | iframe | needs-permission | missing
  const [savedOffline, setSavedOffline] = useState(() =>
    isVideoSavedOffline(file.id),
  );
  const activeDownload = (backgroundDownloads || []).find(
    (d) => d.type === "file" && d.fileId === file.id && d.status === "downloading",
  );
  const [speed, setSpeed] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [bookmarkNote, setBookmarkNote] = useState("");
  const [embeddedTracks, setEmbeddedTracks] = useState(null);
  const [nativePlaybackError, setNativePlaybackError] = useState(null);
  const [manualSubtitles, setManualSubtitles] = useState([]);
  const [selectedExternalSub, setSelectedExternalSub] = useState("");
  const restoredRef = useRef(false);

  const folderVideos = useMemo(() => {
    const list = [file, ...(siblingFiles || []).filter((f) => f.type === "video")];
    return list.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { numeric: true }));
  }, [file, siblingFiles]);
  const currentVideoIdx = folderVideos.findIndex((v) => v.id === file.id);
  const prevVideo = currentVideoIdx > 0 ? folderVideos[currentVideoIdx - 1] : null;
  const nextVideo =
    currentVideoIdx >= 0 && currentVideoIdx < folderVideos.length - 1
      ? folderVideos[currentVideoIdx + 1]
      : null;

  const externalSubtitles = useMemo(() => {
    const fromFolder = (siblingFiles || [])
      .filter((f) => isSubtitleFile(f))
      .map((f) => {
        try {
          const text = f.content || getOfflineSubtitle(f.id);
          if (!text) return null;
          const vtt = srtToVtt(text);
          const blob = new Blob([vtt], { type: "text/vtt" });
          const url = URL.createObjectURL(blob);
          return { id: f.id, name: f.name || "Subtitle", url };
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    return [...fromFolder, ...manualSubtitles];
  }, [siblingFiles, manualSubtitles]);

  useEffect(() => {
    return () => {
      externalSubtitles.forEach((s) => {
        try {
          URL.revokeObjectURL(s.url);
        } catch {
          // ignore
        }
      });
    };
  }, [externalSubtitles]);

  const driveFileId = annotations?.driveFileId || "";
  const driveAccountKey = annotations?.driveAccountKey;
  const driveStreamUrl = `/api/v1/drive/files/${driveFileId}/stream${driveAccountKey
    ? `?account=${encodeURIComponent(driveAccountKey)}`
    : ""}`;
  const cloudUrl = annotations?.cloudUrl || "";
  const drivePreviewUrl =
    annotations?.previewUrl ||
    (driveFileId
      ? `https://drive.google.com/file/d/${driveFileId}/preview`
      : "");
  const isDirectVideoUrl = Boolean(
    cloudUrl && !/drive\.google\.com/i.test(cloudUrl),
  );
  const downloadableStreamUrl =
    driveFileId && driveConnected && serverConnected && !offline
      ? driveStreamUrl
      : file.storageKey && serverConnected && !offline
        ? `/api/v1/files/${file.id}/stream`
        : isDirectVideoUrl && !offline
          ? cloudUrl
          : "";

  const stageRef = useRef(null);
  const [fsOrientation, setFsOrientation] = useState("auto");
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setFsOrientation("auto");
        try {
          window.screen?.orientation?.unlock?.();
        } catch {
          // ignore orientation unlock errors
        }
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  async function lockFullscreenOrientation(mode) {
    setFsOrientation(mode);
    const stageEl = stageRef.current || videoRef.current;
    try {
      if (!document.fullscreenElement && stageEl?.requestFullscreen) {
        await stageEl.requestFullscreen();
      }
      if (window.screen?.orientation?.lock) {
        await window.screen.orientation.lock(mode).catch(() => {});
      }
    } catch {
      // Fallback CSS rotation handles devices that do not support screen.orientation.lock
    }
  }

  const bookmarks = Array.isArray(annotations.bookmarks)
    ? annotations.bookmarks
    : [];
  const savedResume = (() => {
    try {
      const local = Number(localStorage.getItem(`pw-video-pos-${file.id}`) || 0);
      return Math.max(local, Number(annotations.resumeSeconds || 0));
    } catch {
      return Number(annotations.resumeSeconds || 0);
    }
  })();

  useEffect(() => {
    let active = true;
    restoredRef.current = false;
    async function hydrateSource() {
      const localRes = await resolveLocalVideoUrl(file.id, false);
      if (!active) return;
      if (localRes.status === "ready") {
        setVideoUrl(localRes.url);
        setPlaybackMode("native");
        setSourceKind(localRes.source === "opfs" ? "opfs" : "local");
        setSavedOffline(isVideoSavedOffline(file.id));
        return;
      }
      if (file.url) {
        setVideoUrl(file.url);
        setPlaybackMode("native");
        setSourceKind("local");
        return;
      }
      if (file.storageKey && serverConnected && !offline) {
        setVideoUrl(`/api/v1/files/${file.id}/stream`);
        setPlaybackMode("native");
        setSourceKind("server");
        return;
      }
      if (driveFileId && !offline) {
        if (driveConnected && serverConnected) {
          setVideoUrl(driveStreamUrl);
          setPlaybackMode("native");
          setSourceKind("drive");
          return;
        }
        setVideoUrl(drivePreviewUrl);
        setPlaybackMode("iframe");
        setSourceKind("iframe");
        return;
      }
      if (isDirectVideoUrl && !offline) {
        setVideoUrl(cloudUrl);
        setPlaybackMode("native");
        setSourceKind("direct");
        return;
      }
      if (localRes.status === "needs-permission") {
        setSourceKind("needs-permission");
        return;
      }
      setSourceKind("missing");
    }
    hydrateSource();
    return () => {
      active = false;
    };
  }, [
    file.id,
    file.url,
    file.storageKey,
    serverConnected,
    offline,
    driveFileId,
    driveStreamUrl,
    driveConnected,
    drivePreviewUrl,
    cloudUrl,
    isDirectVideoUrl,
  ]);

  async function saveForOfflinePlayback() {
    if (!downloadableStreamUrl) {
      notify(
        driveFileId && !driveConnected
          ? "Connect Google Drive in Settings → Connected Apps to download Drive movies for offline playback."
          : "Connect to the internet first to download this movie to your device.",
      );
      return;
    }
    const siblingSubtitles = (siblingFiles || []).filter(isSubtitleFile);
    notify(`Downloading “${file.name}” in background. You can navigate away anytime.`);
    try {
      const saved = startBackgroundFileDownload
        ? await startBackgroundFileDownload({
            fileId: file.id,
            name: file.name,
            streamUrl: downloadableStreamUrl,
            mimeType: file.mimeType || "video/mp4",
            folderName: file.folder,
            subtitles: siblingSubtitles,
            onSubtitleSaved,
          })
        : await saveVideoToOpfs(file.id, downloadableStreamUrl, {
            mimeType: file.mimeType || "video/mp4",
            name: file.name,
          });
      if (saved?.url) {
        setVideoUrl(saved.url);
        setPlaybackMode("native");
        setSourceKind("opfs");
        setSavedOffline(true);
      }
      notify(
        `Saved “${file.name}” (${formatFileSize(saved?.size || 0)}) offline on this device. 0 KB added to Neon.`,
      );
    } catch (err) {
      if (err?.name !== "AbortError") {
        notify(err?.message || "Could not save video offline.");
      }
    }
  }

  async function removeOfflineCopy() {
    await removeOpfsVideo(file.id);
    setSavedOffline(false);
    if (downloadableStreamUrl) {
      setVideoUrl(downloadableStreamUrl);
      setPlaybackMode("native");
      setSourceKind(driveFileId ? "drive" : file.storageKey ? "server" : "direct");
    } else if (drivePreviewUrl && !offline) {
      setVideoUrl(drivePreviewUrl);
      setPlaybackMode("iframe");
      setSourceKind("iframe");
    } else {
      setVideoUrl("");
      setSourceKind("missing");
    }
    notify("Removed local offline copy from this device (cloud copy kept).");
  }

  async function grantLocalAccess() {
    const res = await resolveLocalVideoUrl(file.id, true);
    if (res.status === "ready") {
      setVideoUrl(res.url);
      setPlaybackMode("native");
      setSourceKind("local");
    } else {
      await relinkLocalFile();
    }
  }

  async function relinkLocalFile() {
    if (supportsFileSystemAccess()) {
      try {
        const picked = await pickLocalVideoHandle();
        if (!picked) return;
        const url = URL.createObjectURL(picked.file);
        await saveLocalFileHandle(file.id, picked.handle);
        rememberSessionMediaUrl(file.id, url);
        setVideoUrl(url);
        setPlaybackMode("native");
        setSourceKind("local");
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    filePickerRef.current?.click();
  }

  function skip(delta) {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(el.duration || Infinity, el.currentTime + delta));
  }

  function applySpeed(next) {
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  }

  function addBookmark(e) {
    e.preventDefault();
    const t = Math.floor(videoRef.current?.currentTime || currentTime || 0);
    const label = bookmarkNote.trim() || `Moment at ${formatTimestamp(t)}`;
    const next = [
      ...bookmarks,
      { id: uid(), time: t, label },
    ].sort((a, b) => a.time - b.time);
    onAnnotate({ ...annotations, bookmarks: next, resumeSeconds: t });
    setBookmarkNote("");
  }

  function removeBookmark(bmId) {
    onAnnotate({
      ...annotations,
      bookmarks: bookmarks.filter((b) => b.id !== bmId),
    });
  }

  function jumpTo(seconds) {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = seconds;
    el.play?.().catch(() => {});
  }

  const ready =
    Boolean(videoUrl) &&
    !["loading", "needs-permission", "missing"].includes(sourceKind);
  const videoTracks = embeddedTracks?.url === videoUrl ? embeddedTracks : null;
  const audioVolume = videoTracks?.audioVolume;
  const audioControls = videoTracks?.audioControls;
  const videoError = nativePlaybackError?.url === videoUrl ? nativePlaybackError : null;

  useEffect(() => {
    const video = videoRef.current;
    if (!ready || playbackMode !== "native" || !video) return;
    const controller = new AbortController();
    function updateTracks(update) {
      if (controller.signal.aborted) return;
      setEmbeddedTracks((current) => ({
        ...(current?.url === videoUrl ? current : {}),
        ...update,
        url: videoUrl,
      }));
    }
    void import("../lib/videoEmbeddedTracks")
      .then(({ attachEmbeddedVideoTracks }) => {
        if (!controller.signal.aborted) {
          return attachEmbeddedVideoTracks(video, videoUrl, controller.signal, updateTracks);
        }
      })
      .catch(() => {
        updateTracks({
          audioScanned: true,
          trackError: "Embedded tracks could not be read. Standard playback is still available.",
        });
      });
    return () => controller.abort();
  }, [playbackMode, ready, videoUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !ready || playbackMode !== "native") return;
    function onKeyDown(e) {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (video.paused) video.play().catch(() => {});
        else video.pause();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        video.currentTime = Math.max(0, (video.currentTime || 0) - 10);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        video.currentTime = Math.min(video.duration || Infinity, (video.currentTime || 0) + 10);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        if (audioControls) audioControls.toggleMute();
        else video.muted = !video.muted;
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        else video.requestFullscreen?.().catch(() => {});
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ready, playbackMode, audioControls]);

  function applyExternalSubtitleSelection(nextExtId) {
    setSelectedExternalSub(nextExtId);
    const video = videoRef.current;
    if (!video?.textTracks) return;
    const extTrackMap = new Map(externalSubtitles.map((s) => [s.name, s.id]));
    for (let i = 0; i < video.textTracks.length; i++) {
      const tr = video.textTracks[i];
      const matchedId = extTrackMap.get(tr.label);
      if (matchedId) {
        tr.mode = matchedId === nextExtId ? "showing" : "disabled";
      }
    }
  }

  async function handleLoadLocalSubtitle(e) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    try {
      const raw = await picked.text();
      const vtt = srtToVtt(raw);
      const blob = new Blob([vtt], { type: "text/vtt" });
      const url = URL.createObjectURL(blob);
      const sub = { id: `manual-${uid()}`, name: picked.name, url };
      setManualSubtitles((prev) => [...prev, sub]);
      videoTracks?.subtitles?.select(-1);
      setEmbeddedTracks((cur) => (cur ? { ...cur, subtitleIndex: -1 } : cur));
      setSelectedExternalSub(sub.id);
      requestAnimationFrame(() => applyExternalSubtitleSelection(sub.id));
      notify(`Loaded subtitle “${picked.name}”`);
    } catch {
      notify("Could not read subtitle file.");
    }
  }

  return (
    <div className="pw-video-workspace">
      <input
        ref={subtitlePickerRef}
        type="file"
        accept=".srt,.vtt,.ass,.ssa,.sub,text/vtt"
        hidden
        onChange={handleLoadLocalSubtitle}
      />
      <input
        ref={filePickerRef}
        type="file"
        accept="video/*,.mp4,.webm,.mov,.m4v,.mkv"
        hidden
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) {
            const url = URL.createObjectURL(picked);
            rememberSessionMediaUrl(file.id, url);
            setVideoUrl(url);
            setPlaybackMode("native");
            setSourceKind("local");
          }
          e.target.value = "";
        }}
      />
      <section className={`pw-video-watch${ready ? " is-ready" : ""}`} aria-label="Video playback">
        <div
          ref={stageRef}
          className={`pw-video-stage${
            isFullscreen && fsOrientation === "landscape"
              ? " orient-landscape-forced"
              : isFullscreen && fsOrientation === "portrait"
                ? " orient-portrait-forced"
                : ""
          }`}
        >
          {isFullscreen && (
            <div className="pw-video-fs-orient-bar" role="group" aria-label="Fullscreen orientation">
              <button
                type="button"
                className={fsOrientation === "portrait" ? "active" : ""}
                onClick={() => lockFullscreenOrientation("portrait")}
              >
                Vertical
              </button>
              <button
                type="button"
                className={fsOrientation === "landscape" ? "active" : ""}
                onClick={() => lockFullscreenOrientation("landscape")}
              >
                Horizontal
              </button>
              <button
                type="button"
                onClick={() => document.exitFullscreen?.().catch(() => {})}
              >
                Exit
              </button>
            </div>
          )}
          {ready && playbackMode === "iframe" ? (
            <iframe
              className="pw-video-iframe"
              src={videoUrl}
              title={file.name}
              allow="autoplay; fullscreen"
              allowFullScreen
            />
          ) : ready ? (
            <video
              key={videoUrl}
              ref={videoRef}
              className="pw-video-player"
              src={videoUrl}
              controls
              playsInline
              preload="metadata"
              onError={(event) => setNativePlaybackError({
                url: videoUrl,
                code: event.currentTarget.error?.code,
              })}
              onLoadedMetadata={(e) => {
                setNativePlaybackError(null);
                const el = e.currentTarget;
                el.playbackRate = speed;
                if (!restoredRef.current && savedResume > 5 && savedResume < (el.duration || 0) - 5) {
                  el.currentTime = savedResume;
                  restoredRef.current = true;
                }
              }}
              onTimeUpdate={(e) => {
                const t = Math.floor(e.currentTarget.currentTime || 0);
                setCurrentTime(t);
                if (t % 5 === 0) {
                  try {
                    localStorage.setItem(`pw-video-pos-${file.id}`, String(t));
                  } catch {
                    // ignore storage errors
                  }
                }
              }}
              onPause={(e) => {
                const t = Math.floor(e.currentTarget.currentTime || 0);
                try {
                  localStorage.setItem(`pw-video-pos-${file.id}`, String(t));
                } catch {
                  // ignore
                }
                if (t > 0 && Math.abs(t - Number(annotations.resumeSeconds || 0)) >= 5) {
                  onAnnotate({ ...annotations, resumeSeconds: t });
                }
              }}
            >
              {externalSubtitles.map((sub, idx) => (
                <track
                  key={sub.id}
                  label={sub.name}
                  kind="subtitles"
                  src={sub.url}
                  default={idx === 0 && !videoTracks?.subtitles?.options?.length}
                />
              ))}
            </video>
          ) : (
            <div className="pw-video-relink">
              <Film size={36} />
              <h3>
                {sourceKind === "needs-permission"
                  ? "Reconnect offline video file"
                  : offline && (driveFileId || cloudUrl)
                    ? "Not saved offline on this device yet"
                    : "Select your local video file to play offline"}
              </h3>
              <p>
                {sourceKind === "needs-permission"
                  ? "Your browser asks for one-click read permission after a restart. Zero bytes are uploaded to Neon."
                  : offline && (driveFileId || cloudUrl)
                    ? "Reconnect to Wi-Fi once and click “Save offline on this device” so you can watch this movie with zero internet."
                    : "This video stays on your device or Google Drive with zero Neon storage bloat. Locate an MP4 on this device to play immediately."}
              </p>
              <div className="pw-row-wrap">
                {sourceKind === "needs-permission" && (
                  <Button kind="primary" icon={FolderOpen} onClick={grantLocalAccess}>
                    Grant read access &amp; play
                  </Button>
                )}
                <Button
                  kind={sourceKind === "needs-permission" ? "" : "primary"}
                  icon={FolderOpen}
                  onClick={relinkLocalFile}
                >
                  Locate local video
                </Button>
              </div>
            </div>
          )}
        </div>

        {ready && playbackMode === "native" && (
          <div className="pw-video-controls">
            <div className="pw-video-skip" role="group" aria-label="Skip through video">
              {prevVideo && onNavigateVideo && (
                <Button type="button" onClick={() => onNavigateVideo(prevVideo.id)} title={prevVideo.name}>
                  Prev
                </Button>
              )}
              <Button type="button" aria-label="Back 10 seconds" onClick={() => skip(-10)}>-10s</Button>
              <Button type="button" aria-label="Forward 10 seconds" onClick={() => skip(10)}>+10s</Button>
              {nextVideo && onNavigateVideo && (
                <Button type="button" onClick={() => onNavigateVideo(nextVideo.id)} title={nextVideo.name}>
                  Next
                </Button>
              )}
            </div>
            <Select
              label="Speed"
              value={String(speed)}
              options={[0.75, 1, 1.25, 1.5, 2].map((rate) => ({ value: String(rate), label: `${rate}×` }))}
              onChange={(event) => applySpeed(Number(event.target.value))}
            />
            {(videoTracks?.subtitles?.options.some((track) => track.supported) || externalSubtitles.length > 0) && (
              <Select
                label="Subtitles"
                value={
                  selectedExternalSub
                    ? `ext:${selectedExternalSub}`
                    : String(videoTracks?.subtitleIndex ?? -1)
                }
                options={[
                  { value: "-1", label: "Off" },
                  ...(videoTracks?.subtitles?.options || [])
                    .filter((track) => track.supported)
                    .map((track) => ({ value: String(track.index), label: track.label })),
                  ...externalSubtitles.map((sub) => ({
                    value: `ext:${sub.id}`,
                    label: `${sub.name} (file)`,
                  })),
                ]}
                onChange={(event) => {
                  const raw = event.target.value;
                  if (raw.startsWith("ext:")) {
                    const extId = raw.slice(4);
                    videoTracks?.subtitles?.select(-1);
                    setEmbeddedTracks((current) =>
                      current ? { ...current, subtitleIndex: -1, subtitlesLoading: false, subtitleError: "" } : current,
                    );
                    applyExternalSubtitleSelection(extId);
                  } else {
                    const subtitleIndex = Number(raw);
                    applyExternalSubtitleSelection("");
                    setEmbeddedTracks((current) =>
                      current ? { ...current, subtitleIndex, subtitlesLoading: false, subtitleError: "" } : current,
                    );
                    videoTracks?.subtitles?.select(subtitleIndex);
                  }
                }}
              />
            )}
            <Button type="button" onClick={() => subtitlePickerRef.current?.click()}>
              Load subtitle
            </Button>
            <Button
              type="button"
              onClick={() => lockFullscreenOrientation("landscape")}
              title="Watch fullscreen horizontally (landscape)"
            >
              Horizontal FS
            </Button>
            <Button
              type="button"
              onClick={() => lockFullscreenOrientation("portrait")}
              title="Watch fullscreen vertically (portrait)"
            >
              Vertical FS
            </Button>
            {audioControls && audioVolume && (
              <div className="pw-video-volume" role="group" aria-label="Audio controls">
                <IconButton
                  type="button"
                  label={audioVolume.muted ? "Unmute audio" : "Mute audio"}
                  onClick={audioControls.toggleMute}
                >
                  {audioVolume.muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
                </IconButton>
                <label>
                  <span>Volume</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={audioVolume.muted ? 0 : Math.round(audioVolume.level * 100)}
                    onChange={(event) => audioControls.setVolume(Number(event.target.value) / 100)}
                  />
                </label>
              </div>
            )}
            {videoTracks?.resumeAudio && ["needs-gesture", "error"].includes(videoTracks.audioStatus) && (
              <Button type="button" onClick={videoTracks.resumeAudio}>
                {videoTracks.audioStatus === "error" ? "Retry audio" : "Enable audio"}
              </Button>
            )}
          </div>
        )}

        {ready && playbackMode === "native" && (
          (videoError || !videoTracks?.audioScanned || videoTracks?.subtitleScanning || videoTracks?.subtitlesLoading || videoTracks?.trackError || videoTracks?.audioError || videoTracks?.subtitleError || videoTracks?.subtitles?.options.some((track) => !track.supported)) && (
            <div className="pw-video-feedback">
            {videoError && (
              <p className="pw-error" role="alert">
                {videoError.code === 4
                  ? "This browser could not play the video format."
                  : "The video stream stopped. Reload the video to try again."}
              </p>
            )}
            {(!videoTracks?.audioScanned || videoTracks?.subtitleScanning) && (
              <p className="pw-muted" role="status">Checking embedded audio and subtitles…</p>
            )}
            {videoTracks?.subtitlesLoading && <p className="pw-muted" role="status">Reading subtitles…</p>}
            {videoTracks?.subtitleError && videoTracks.subtitles && videoTracks.subtitleIndex >= 0 && (
              <Button type="button" onClick={() => videoTracks.subtitles.select(videoTracks.subtitleIndex)}>
                Retry subtitles
              </Button>
            )}
            {videoTracks?.subtitles?.options.some((track) => !track.supported) && (
              <p className="pw-muted">Some embedded subtitle tracks use an unsupported format.</p>
            )}
            {(videoTracks?.trackError || videoTracks?.audioError || videoTracks?.subtitleError) && (
              <p className="pw-muted" role="status">
                {videoTracks.trackError || videoTracks.audioError || videoTracks.subtitleError}
              </p>
            )}
            </div>
          )
        )}
      </section>
      <div className="pw-video-source">
        <div className="pw-video-source-label">
          <HardDrive size={16} aria-hidden="true" />
          <span>{{
            opfs: "Offline copy",
            drive: "Google Drive",
            iframe: "Google Drive preview",
            local: "Device file",
            server: "App Drive",
            direct: "Online video",
          }[sourceKind] || "Video source"}</span>
          {file.sizeBytes > 0 && <span>{formatFileSize(file.sizeBytes)}</span>}
        </div>
        <div className="pw-row-wrap">
          {activeDownload ? (
            <>
              <Badge tone="brand">
                Saving offline {activeDownload.pct}%
                {activeDownload.received
                  ? ` (${formatFileSize(activeDownload.received)})`
                  : ""}
              </Badge>
              <Button
                type="button"
                onClick={() => cancelBackgroundDownload?.(activeDownload.id)}
              >
                Cancel
              </Button>
            </>
          ) : savedOffline ? (
            <>
              <Badge tone="teal">Saved offline ✓</Badge>
              <Button type="button" onClick={removeOfflineCopy}>
                Remove local copy
              </Button>
            </>
          ) : supportsOpfs() && downloadableStreamUrl ? (
            <Button
              type="button"
              icon={CloudDownload}
              onClick={saveForOfflinePlayback}
            >
              Save offline
            </Button>
          ) : null}
          {ready && playbackMode === "native" && (
            <Button type="button" icon={FolderOpen} onClick={relinkLocalFile}>Relink file</Button>
          )}
        </div>
      </div>

      <section className="pw-video-bookmarks">
        <div className="pw-row-between">
          <h3>Bookmarks</h3>
          <Badge>{bookmarks.length} saved</Badge>
        </div>
        <form className="pw-video-bm-form" onSubmit={addBookmark}>
          <input
            type="text"
            aria-label="Bookmark note"
            placeholder="Add a note"
            value={bookmarkNote}
            onChange={(e) => setBookmarkNote(e.target.value)}
            maxLength={180}
          />
          <Button type="submit" icon={Bookmark}>
            Bookmark {formatTimestamp(currentTime)}
          </Button>
        </form>
        {bookmarks.length > 0 && (
          <div className="pw-video-bm-list">
            {bookmarks.map((bm) => (
              <div key={bm.id} className="pw-video-bm-row">
                <button
                  type="button"
                  className="pw-video-bm-jump"
                  onClick={() => jumpTo(bm.time)}
                >
                  <Badge tone="brand">{formatTimestamp(bm.time)}</Badge>
                  <span>{bm.label}</span>
                </button>
                <IconButton
                  label="Remove bookmark"
                  onClick={() => removeBookmark(bm.id)}
                >
                  <Trash2 size={15} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function Editors({ fullscreen = false }) {
  const { id } = useParams();
  const {
    data,
    commit,
    openDocs,
    setOpenDocs,
    drafts,
    setDrafts,
    notify,
    update,
    serverConnected,
    bringDocumentsToAssistant,
    backgroundDownloads,
    startBackgroundFileDownload,
    cancelBackgroundDownload,
  } = useStore();
  const navigate = useNavigate();
  const file = data.files.find((f) => f.id === id && !f.deleted);
  const [closing, setClosing] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [history, setHistory] = useState(false);
  const [annotationDrafts, setAnnotationDrafts] = useState({});

  useEffect(() => {
    if (file)
      setOpenDocs((prev) =>
        prev.includes(file.id) ? prev : [...prev, file.id],
      );
  }, [file, setOpenDocs]);

  useEffect(() => {
    if (!file) return;
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        const isDirty =
          (drafts[file.id] !== undefined && drafts[file.id] !== file.content) ||
          annotationDrafts[file.id] !== undefined;
        if (isDirty) save(file);
        else notify("Already saved");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!file)
    return (
      <Empty
        title="This document isn’t available."
        text="It may have been removed or was only available in a previous session."
      >
        <Button onClick={() => navigate("/workspace/app-drive")}>
          Back to App Drive
        </Button>
      </Empty>
    );

  if (file.type === "drive-link") {
    return (
      <Empty title={file.name} text="This file is linked from Google Drive.">
        <a className="pw-btn" href={`https://drive.google.com/open?id=${encodeURIComponent(file.annotations?.driveFileId || "")}`} target="_blank" rel="noreferrer">
          Open in Google Drive
        </a>
        <Button onClick={() => {
          const folder = file.folder ? `?${new URLSearchParams({ folder: file.folder })}` : "";
          navigate(`/workspace/app-drive${folder}`);
        }}>Back to App Drive</Button>
      </Empty>
    );
  }

  const value = drafts[id] ?? file.content;
  const activeAnnotations = annotationDrafts[id] ?? file.annotations ?? {};
  const dirty =
    (drafts[id] !== undefined && drafts[id] !== file.content) ||
    annotationDrafts[id] !== undefined;

  function change(next) {
    setDrafts((prev) => ({ ...prev, [id]: next }));
  }

  function changeAnnotations(nextAnnot) {
    setAnnotationDrafts((prev) => ({ ...prev, [id]: nextAnnot }));
  }

  function save(doc = file) {
    const content = drafts[doc.id] ?? doc.content;
    const annotations = annotationDrafts[doc.id] ?? doc.annotations ?? {};
    update(
      "files",
      doc.id,
      {
        content,
        annotations,
        modified: TODAY,
        lastOpenedAt: new Date().toISOString(),
        versions: [
          ...(doc.versions || []).slice(-9),
          {
            content: doc.content,
            annotations: doc.annotations,
            time: new Date().toLocaleString(),
          },
        ],
      },
      serverConnected &&
        data.settings.syncEnabled &&
        !data.settings.offline &&
        data.settings.mode === "Automatic"
        ? "Document saved to Neon workspace"
        : "Document saved on this device",
      "/workspace/editor/" + doc.id,
    );
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[doc.id];
      return next;
    });
    setAnnotationDrafts((prev) => {
      const next = { ...prev };
      delete next[doc.id];
      return next;
    });
  }

  function closeDoc(docId, discard = false) {
    const targetDoc = data.files.find((f) => f.id === docId);
    const hasUnsaved =
      (drafts[docId] !== undefined && drafts[docId] !== targetDoc?.content) ||
      annotationDrafts[docId] !== undefined;
    if (!discard && hasUnsaved) {
      setClosing(docId);
      return;
    }
    const next = openDocs.filter((x) => x !== docId);
    setOpenDocs(next);
    setDrafts((prev) => {
      const n = { ...prev };
      delete n[docId];
      return n;
    });
    setAnnotationDrafts((prev) => {
      const n = { ...prev };
      delete n[docId];
      return n;
    });
    if (id === docId)
      navigate(
        next.length
          ? "/workspace/editor/" + next.at(-1)
          : "/workspace/all-documents",
      );
    setClosing(null);
  }

  function exportFile() {
    if (file.type === "docx" || file.type === "note")
      download(
        file.name + ".html",
        `<!doctype html><meta charset="utf-8"><title>${file.name.replace(/[<>]/g, "")}</title>${value}`,
        "text/html",
      );
    else if (file.type === "xlsx") {
      const rows = parseRows(value, false);
      download(
        file.name + ".csv",
        rows
          .map((r) =>
            r
              .map((v) => '"' + String(evaluateFormula(v, rows)).replaceAll('"', '""') + '"')
              .join(","),
          )
          .join("\n"),
        "text/csv",
      );
    } else if (file.type === "image" || file.type === "pdf" || file.type === "video") {
      if (file.url) {
        const a = document.createElement("a");
        a.href = file.url;
        a.download = file.originalName || file.name;
        a.click();
      } else if (file.storageKey && serverConnected) {
        window.open(`/api/v1/files/${file.id}/download`, "_blank");
      } else
        download(
          file.name + "-annotations.json",
          JSON.stringify(activeAnnotations, null, 2),
          "application/json",
        );
    } else download(file.name + "." + file.type, value);
    notify("Exported copy downloaded");
  }

  const isVideo = file.type === "video";
  const isDocsStudio = file.type === "docx" || file.type === "xlsx";
  const syncLabel =
    serverConnected && !data.settings.offline
      ? "Saved to Neon"
      : "Saved on this device";

  function toggleFullscreen() {
    navigate(
      fullscreen
        ? `/workspace/editor/${file.id}`
        : `/workspace/fullscreen/${file.id}`,
    );
  }

  function handleDuplicate() {
    const copy = {
      ...file,
      id: uid(),
      name: file.name + " copy",
      content: value,
      annotations: activeAnnotations,
      source: "App copy",
      url: undefined,
    };
    commit(
      "Document copied",
      (d) => ({ ...d, files: [...d.files, copy] }),
      "/workspace/editor/" + copy.id,
    );
    navigate((fullscreen ? "/workspace/fullscreen/" : "/workspace/editor/") + copy.id);
  }

  function handleBack() {
    if (dirty) setClosing(file.id);
    else navigate("/workspace/app-drive");
  }

  const fileActions = (
    <>
        <Button kind="text" onClick={() => setHistory(true)}>
          Version history ({file.versions?.length || 0})
        </Button>
        <Button kind="text" onClick={() => setConflict(true)}>
          Compare versions
        </Button>
        <Button
          kind="text"
          className={isVideo ? "" : "pw-mobile-only"}
          icon={Download}
          onClick={exportFile}
        >
          Export copy
        </Button>
        <Button kind="text" icon={Copy} onClick={handleDuplicate}>
          Save a copy
        </Button>
    </>
  );

  return (
    <div className={`pw-editor${isVideo ? " pw-editor-video" : ""}${isDocsStudio ? " pw-editor-studio" : ""}${fullscreen ? " focus" : ""}`}>
      {!fullscreen && openDocs.length > 1 && (
        <div className="pw-doc-tabs" role="group" aria-label="Open documents">
          {openDocs.map((docId) => {
            const doc = data.files.find((f) => f.id === docId);
            if (!doc) return null;
            const isDirty =
              (drafts[docId] !== undefined && drafts[docId] !== doc.content) ||
              annotationDrafts[docId] !== undefined;
            return (
              <div className={docId === id ? "active" : ""} key={docId}>
                <button
                  type="button"
                  className="pw-doc-tab-open"
                  aria-current={docId === id ? "page" : undefined}
                  title={doc.name}
                  onClick={() => navigate("/workspace/editor/" + docId)}
                >
                  <span className="pw-doc-tab-name">{doc.name}</span>
                  <small>{doc.type.toUpperCase()}</small>
                  {isDirty && <span className="pw-doc-tab-dirty" role="img" aria-label="Unsaved changes" />}
                </button>
                <IconButton
                  type="button"
                  className="pw-doc-tab-close"
                  label={`Close ${doc.name}`}
                  onClick={() => closeDoc(docId)}
                >
                  <X size={14} />
                </IconButton>
              </div>
            );
          })}
        </div>
      )}
      {!isDocsStudio && (
        <div className="pw-editor-heading">
          <div className="pw-row-wrap">
            <IconButton label="Back to App Drive" onClick={handleBack}>
              <ArrowLeft size={19} />
            </IconButton>
            <div>
              <h1 title={isVideo ? file.name : undefined}>{file.name}</h1>
              <p>
                {isVideo ? "Video" : `${file.type.toUpperCase()} · ${file.source}`} ·{" "}
                {dirty ? "Unsaved changes" : syncLabel}
                {data.settings.offline ? " · Offline draft" : ""}
              </p>
            </div>
          </div>
          <div className="pw-row-wrap pw-editor-head-actions">
            {isVideo ? (
              <>
                <IconButton
                  label={fullscreen ? "Exit full screen" : "Maximize full screen"}
                  onClick={toggleFullscreen}
                >
                  {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                </IconButton>
                <details className="pw-video-file-options">
                  <summary className="pw-btn"><SlidersHorizontal size={16} aria-hidden="true" /> File options</summary>
                  <div className="pw-video-file-menu">
                    <Button kind="text" icon={fullscreen ? Minimize2 : Maximize2} onClick={toggleFullscreen}>
                      {fullscreen ? "Exit full screen" : "Maximize full screen"}
                    </Button>
                    <Button kind="text" icon={Sparkles} onClick={() => bringDocumentsToAssistant([file.id], "max")}>
                      Ask Max
                    </Button>
                    {fileActions}
                  </div>
                </details>
              </>
            ) : (
              <>
                <IconButton
                  label={fullscreen ? "Exit full screen" : "Maximize full screen"}
                  onClick={toggleFullscreen}
                >
                  {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                </IconButton>
                <Button
                  icon={Sparkles}
                  onClick={() => bringDocumentsToAssistant([file.id], "max")}
                >
                  Max
                </Button>
                <Button
                  className="pw-desktop-only"
                  icon={Download}
                  onClick={exportFile}
                >
                  Export copy
                </Button>
              </>
            )}
            <Button
              kind="primary"
              icon={Save}
              onClick={() => save()}
              disabled={!dirty}
            >
              Save
            </Button>
          </div>
        </div>
      )}
      {!isVideo && !isDocsStudio && <div className="pw-editor-secondary">{fileActions}</div>}
      {file.type === "note" ? (
        <RichCanvas
          key={id}
          file={file}
          value={value}
          onChange={change}
          annotations={activeAnnotations}
          onAnnotate={changeAnnotations}
        />
      ) : file.type === "docx" ? (
        <DocxDocsEditor
          key={id}
          file={file}
          value={value}
          onChange={change}
          annotations={activeAnnotations}
          onAnnotate={changeAnnotations}
          dirty={dirty}
          syncLabel={syncLabel}
          fullscreen={fullscreen}
          onToggleFullscreen={toggleFullscreen}
          onBack={handleBack}
          onSave={() => save()}
          onRename={(nextName) => update("files", file.id, { name: nextName }, "Document renamed")}
          onToggleFavorite={() =>
            update(
              "files",
              file.id,
              { favorite: !file.favorite },
              file.favorite ? "Favorite removed" : "Document favorited",
            )
          }
          onOpenHistory={() => setHistory(true)}
          onOpenCompare={() => setConflict(true)}
          onExport={exportFile}
          onDuplicate={handleDuplicate}
          onTrash={() => {
            update("files", file.id, { deleted: true }, "Moved to Trash");
            navigate("/workspace/all-documents");
          }}
          onAskMax={() => bringDocumentsToAssistant([file.id], "max")}
        />
      ) : file.type === "xlsx" ? (
        <XlsxSheetsEditor
          key={id}
          file={file}
          value={value}
          onChange={change}
          parseWorkbook={parseWorkbook}
          evaluateFormula={evaluateFormula}
          dirty={dirty}
          syncLabel={syncLabel}
          fullscreen={fullscreen}
          onToggleFullscreen={toggleFullscreen}
          onBack={handleBack}
          onSave={() => save()}
          onRename={(nextName) => update("files", file.id, { name: nextName }, "Workbook renamed")}
          onToggleFavorite={() =>
            update(
              "files",
              file.id,
              { favorite: !file.favorite },
              file.favorite ? "Favorite removed" : "Workbook favorited",
            )
          }
          onOpenHistory={() => setHistory(true)}
          onOpenCompare={() => setConflict(true)}
          onExport={exportFile}
          onDuplicate={handleDuplicate}
          onTrash={() => {
            update("files", file.id, { deleted: true }, "Moved to Trash");
            navigate("/workspace/all-documents");
          }}
          onAskMax={() => bringDocumentsToAssistant([file.id], "max")}
        />
      ) : file.type === "csv" ? (
        <SpreadsheetEditor key={id} value={value} onChange={change} csv />
      ) : ["txt", "srt", "vtt", "sub", "ass", "ssa"].includes(file.type) ? (
        <PlainTextEditor key={id} value={value} onChange={change} />
      ) : file.type === "md" ? (
        <MarkdownEditor key={id} value={value} onChange={change} />
      ) : file.type === "json" ? (
        <JsonEditor key={id} value={value} onChange={change} />
      ) : file.type === "pdf" ? (
        <PDFEditor
          key={id}
          file={file}
          annotations={activeAnnotations}
          onAnnotate={changeAnnotations}
          serverConnected={serverConnected}
        />
      ) : file.type === "video" ? (
        <VideoPlayer
          key={id}
          file={file}
          annotations={activeAnnotations}
          onAnnotate={changeAnnotations}
          serverConnected={serverConnected}
          offline={data.settings.offline}
          driveConnected={file.annotations?.driveAccountKey
            ? Boolean(data.connections?.[file.annotations.driveAccountKey])
            : Boolean(data.connections?.drive)}
          notify={notify}
          siblingFiles={data.files.filter(
            (f) => !f.deleted && f.folder === file.folder && f.id !== file.id,
          )}
          backgroundDownloads={backgroundDownloads}
          startBackgroundFileDownload={startBackgroundFileDownload}
          cancelBackgroundDownload={cancelBackgroundDownload}
          onSubtitleSaved={(subId, text) => update("files", subId, { content: text }, "")}
          onNavigateVideo={(targetId) => navigate(`/workspace/editor/${targetId}`)}
        />
      ) : (
        <ImageEditor
          key={id}
          file={file}
          annotations={activeAnnotations}
          onAnnotate={changeAnnotations}
          serverConnected={serverConnected}
        />
      )}
      {closing && (
        <Modal title="Keep your changes?" onClose={() => setClosing(null)}>
          <p>
            This document has an unsaved draft. Choose what to keep before
            closing.
          </p>
          <div className="pw-form-actions">
            <Button onClick={() => setClosing(null)}>Cancel</Button>
            <Button onClick={() => closeDoc(closing, true)}>
              Discard draft
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                save(data.files.find((f) => f.id === closing));
                closeDoc(closing, true);
              }}
            >
              Save & close
            </Button>
          </div>
        </Modal>
      )}
      {conflict && (
        <Modal
          title="Compare versions"
          wide
          onClose={() => setConflict(false)}
        >
          <div className="pw-notice">
            Compare your saved version against your current unsaved draft.
          </div>
          <div className="pw-conflict-grid">
            <section>
              <h3>Saved version</h3>
              <pre>{file.content.slice(0, 1500)}</pre>
            </section>
            <section>
              <h3>Current draft</h3>
              <pre>{value.slice(0, 1500)}</pre>
            </section>
          </div>
          <div className="pw-form-actions">
            <Button
              onClick={() => {
                setDrafts((prev) => {
                  const next = { ...prev };
                  delete next[id];
                  return next;
                });
                setAnnotationDrafts((prev) => {
                  const next = { ...prev };
                  delete next[id];
                  return next;
                });
                setConflict(false);
                notify("Saved version kept.");
              }}
            >
              Keep saved
            </Button>
            <Button
              onClick={() => {
                const copy = {
                  ...file,
                  id: uid(),
                  name: file.name + " recovered copy",
                  content: value,
                  annotations: activeAnnotations,
                };
                commit("Both versions kept", (d) => ({
                  ...d,
                  files: [...d.files, copy],
                }));
                setConflict(false);
              }}
            >
              Keep both
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                save();
                setConflict(false);
              }}
            >
              Keep my draft
            </Button>
          </div>
        </Modal>
      )}
      {history && (
        <Modal title="Version history" onClose={() => setHistory(false)}>
          {file.versions?.length ? (
            file.versions.map((v, i) => (
              <div className="pw-setting-row" key={i}>
                <div>
                  <strong>Version {i + 1}</strong>
                  <p>{v.time}</p>
                </div>
                <Button
                  onClick={() => {
                    change(v.content);
                    if (v.annotations) changeAnnotations(v.annotations);
                    setHistory(false);
                    notify("Version restored as a draft. Save to keep it.");
                  }}
                >
                  Restore draft
                </Button>
              </div>
            ))
          ) : (
            <Empty
              title="Your first chapter."
              text="Saving changes creates a version snapshot."
            />
          )}
        </Modal>
      )}
    </div>
  );
}
