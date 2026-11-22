import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Save,
  Download,
  X,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  ImagePlus,
  Undo2,
  Redo2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Quote,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Copy,
  Plus,
  Maximize2,
  Search,
  Highlighter,
  Crop,
  MessageSquare,
} from "lucide-react";
import { useStore } from "./Store";
import { TODAY, uid } from "../data/fixtures";
import {
  Button,
  IconButton,
  Badge,
  Field,
  Modal,
  Segments,
  download,
  Empty,
} from "./ui";

function RichTools({ onCommand, onImage }) {
  return (
    <>
      <select
        aria-label="Paragraph style"
        onChange={(e) => onCommand("formatBlock", e.target.value)}
        defaultValue="p"
      >
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      {[
        [Bold, "Bold", "bold"],
        [Italic, "Italic", "italic"],
        [Underline, "Underline", "underline"],
        [List, "Bullet list", "insertUnorderedList"],
        [ListOrdered, "Numbered list", "insertOrderedList"],
        [AlignLeft, "Align left", "justifyLeft"],
        [AlignCenter, "Align center", "justifyCenter"],
        [AlignRight, "Align right", "justifyRight"],
        [Quote, "Quote", "formatBlock", "blockquote"],
        [Undo2, "Undo", "undo"],
        [Redo2, "Redo", "redo"],
      ].map(([I, label, command, value]) => (
        <IconButton
          key={label}
          label={label}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onCommand(command, value)}
        >
          <I size={17} />
        </IconButton>
      ))}
      <label className="pw-icon-btn" title="Insert local image">
        <ImagePlus size={18} />
        <span className="pw-sr-only">Insert image</span>
        <input
          className="pw-sr-only"
          type="file"
          accept="image/*"
          onChange={onImage}
        />
      </label>
      <label className="pw-color-picker">
        Text color
        <input
          aria-label="Text color"
          type="color"
          onChange={(e) => onCommand("foreColor", e.target.value)}
        />
      </label>
    </>
  );
}
function RichCanvas({ file, value, onChange, paged = false }) {
  const ref = useRef(null);
  const [orientation, setOrientation] = useState("Portrait");
  const [zoom, setZoom] = useState(100);
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [finding, setFinding] = useState(false);
  const [alt, setAlt] = useState("Attached reference image");
  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== value)
      ref.current.innerHTML = value;
  }, [value]);
  function command(cmd, arg) {
    ref.current.focus();
    document.execCommand(cmd, false, arg);
    onChange(ref.current.innerHTML);
  }
  function image(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return;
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
    reader.readAsDataURL(file);
  }
  return (
    <>
      <div className="pw-editor-tools">
        <RichTools onCommand={command} onImage={image} />
        <IconButton
          label="Find and replace"
          onClick={() => setFinding(!finding)}
        >
          <Search size={17} />
        </IconButton>
        {paged && (
          <>
            <select
              aria-label="Page orientation"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value)}
            >
              <option>Portrait</option>
              <option>Landscape</option>
            </select>
            <select
              aria-label="Page zoom"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            >
              {[75, 100, 125].map((n) => (
                <option key={n} value={n}>
                  {n}%
                </option>
              ))}
            </select>
            <Button
              onClick={() =>
                command(
                  "insertHTML",
                  "<hr><h2>New page</h2><p>Start writing here.</p>",
                )
              }
            >
              Page break
            </Button>
          </>
        )}
      </div>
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
          Document layout · Export an HTML copy anytime; imported original files
          are preserved.
        </div>
      )}
      <div className={`pw-rich-layout ${paged ? "paged" : ""}`}>
        <aside className="pw-outline">
          <strong>Outline</strong>
          <p>Start with a little thought.</p>
          {[...value.matchAll(/<h[123][^>]*>(.*?)<\/h[123]>/g)].map((m, i) => (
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
            style={{ fontSize: `${zoom / 100}em` }}
          >
            {paged && (
              <div className="pw-document-header">
                {file.name} · Personal Workspace
              </div>
            )}
            <div
              className="pw-rich-content"
              contentEditable
              suppressContentEditableWarning
              ref={ref}
              onInput={() => onChange(ref.current.innerHTML)}
              role="textbox"
              aria-label={
                paged ? "Word document content" : "Personal note content"
              }
              aria-multiline="true"
            />
            {paged && <footer>Page 1</footer>}
          </div>
        </div>
      </div>
    </>
  );
}
function PlainTextEditor({ value, onChange }) {
  const [wrap, setWrap] = useState(true);
  const [lines, setLines] = useState(true);
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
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
        <span className="pw-muted">UTF-8 · LF</span>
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
        {value.length} characters{" "}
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
  return (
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
        aria-label={label}
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        wrap={wrap ? "soft" : "off"}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const a = e.target.selectionStart;
            onChange(
              value.slice(0, a) + "  " + value.slice(e.target.selectionEnd),
            );
            requestAnimationFrame(() => {
              e.target.selectionStart = e.target.selectionEnd = a + 2;
            });
          }
        }}
      />
    </div>
  );
}
function MarkdownPreview({ value }) {
  return (
    <div className="pw-markdown-preview">
      {value.split("\n").map((line, i) => {
        const text = line.replace(/^#{1,3} |^- /, "");
        if (line.startsWith("# ")) return <h1 key={i}>{text}</h1>;
        if (line.startsWith("## ")) return <h2 key={i}>{text}</h2>;
        if (line.startsWith("### ")) return <h3 key={i}>{text}</h3>;
        if (line.startsWith("- "))
          return (
            <div className="pw-md-bullet" key={i}>
              • {text}
            </div>
          );
        return (
          <p key={i}>
            {text
              .split(/(\*\*.*?\*\*)/)
              .map((part, j) =>
                part.startsWith("**") ? (
                  <strong key={j}>{part.slice(2, -2)}</strong>
                ) : (
                  part
                ),
              )}
          </p>
        );
      })}
    </div>
  );
}
function MarkdownEditor({ value, onChange }) {
  const [mode, setMode] = useState(() =>
    window.innerWidth < 700 ? "Source" : "Split",
  );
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
        <span className="pw-muted">
          Formatted Markdown view
        </span>
      </div>
      <div className={`pw-markdown ${mode.toLowerCase()}`}>
        {mode !== "Preview" && <Source value={value} onChange={onChange} />}
        {mode !== "Source" && <MarkdownPreview value={value} />}
      </div>
    </>
  );
}
function JsonEditor({ value, onChange }) {
  const [result, setResult] = useState(null);
  function validate(format = false) {
    try {
      const json = JSON.parse(value);
      setResult({ valid: true, text: "Valid JSON." });
      if (format) onChange(JSON.stringify(json, null, 2));
    } catch (e) {
      setResult({ valid: false, text: e.message });
    }
  }
  return (
    <>
      <div className="pw-editor-tools">
        <Badge>JSON</Badge>
        <Button onClick={() => validate()}>Validate JSON</Button>
        <Button onClick={() => validate(true)}>Format</Button>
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
    </>
  );
}
function parseRows(value, csv, delimiter = ",") {
  try {
    return csv
      ? value
          .split("\n")
          .filter(Boolean)
          .map((l) => l.split(delimiter))
      : JSON.parse(value);
  } catch {
    return [
      ["Column A", "Column B"],
      ["", ""],
    ];
  }
}
function SpreadsheetEditor({ value, onChange, csv = false }) {
  const [delimiter, setDelimiter] = useState(",");
  const rows = parseRows(value, csv, delimiter);
  const [active, setActive] = useState([1, 1]);
  const [sheet, setSheet] = useState("Sheet 1");
  const [sheets, setSheets] = useState(["Sheet 1"]);
  const [otherSheets, setOtherSheets] = useState({});
  const [filter, setFilter] = useState("");
  const [freeze, setFreeze] = useState(false);
  const [r, c] = active;
  const cell = rows[r]?.[c] || "";
  const serialize = (next) =>
    onChange(
      csv
        ? next.map((row) => row.join(delimiter)).join("\n")
        : JSON.stringify(next),
    );
  const setCell = (row, col, text) => {
    const next = rows.map((x) => [...x]);
    while (next.length <= row) next.push(Array(rows[0]?.length || 3).fill(""));
    next[row][col] = text;
    serialize(next);
  };
  const evaluate = (v) => {
    if (!v?.startsWith("=")) return v;
    const sum = v.match(/^=SUM\(([A-Z])(\d+):([A-Z])(\d+)\)$/i);
    if (sum) {
      let total = 0;
      for (let a = Number(sum[2]) - 1; a < Number(sum[4]); a++)
        for (
          let b = sum[1].toUpperCase().charCodeAt(0) - 65;
          b <= sum[3].toUpperCase().charCodeAt(0) - 65;
          b++
        )
          total += Number(rows[a]?.[b]) || 0;
      return total;
    }
    return "#UNSUPPORTED";
  };
  function switchSheet(next) {
    setOtherSheets((v) => ({ ...v, [sheet]: value }));
    onChange(
      otherSheets[next] ||
        JSON.stringify([
          ["Column A", "Column B"],
          ["", ""],
        ]),
    );
    setSheet(next);
    setActive([0, 0]);
  }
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
          : "Workbook editor · Supports SUM ranges and multi-sheet tabs. Download exports the active sheet as CSV."}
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
                        value={i === r && j === c ? v : csv ? v : evaluate(v)}
                        onFocus={() => setActive([i, j])}
                        onChange={(e) => setCell(i, j, e.target.value)}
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
              className={sheet === s ? "active" : ""}
              onClick={() => switchSheet(s)}
              key={s}
            >
              {s}
            </button>
          ))}
          <IconButton
            label="Add worksheet"
            onClick={() => {
              const next = `Sheet ${sheets.length + 1}`;
              setSheets([...sheets, next]);
              switchSheet(next);
            }}
          >
            <Plus size={16} />
          </IconButton>
          <span className="pw-muted">
            Additional sheets remain in this editor session.
          </span>
        </div>
      )}
      <div className="pw-editor-footer">
        {rows.length} rows · {rows[0]?.length || 0} columns{" "}
        <span>{csv ? "Values only" : `${sheet} · Local workbook`}</span>
      </div>
    </>
  );
}
function PDFEditor({ file }) {
  const [zoom, setZoom] = useState(100);
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState([]);
  const [highlight, setHighlight] = useState(false);
  return (
    <>
      <div className="pw-editor-tools">
        <Badge>PDF viewer</Badge>
        <IconButton
          label="Zoom out"
          onClick={() => setZoom(Math.max(50, zoom - 25))}
        >
          <ZoomOut size={18} />
        </IconButton>
        <span>{zoom}%</span>
        <IconButton
          label="Zoom in"
          onClick={() => setZoom(Math.min(200, zoom + 25))}
        >
          <ZoomIn size={18} />
        </IconButton>
        <Button icon={Highlighter} onClick={() => setHighlight(!highlight)}>
          {highlight ? "Remove highlight" : "Highlight page"}
        </Button>
        <Button
          icon={Download}
          onClick={() =>
            download(
              file.name + "-annotations.json",
              JSON.stringify({ comments, highlight }, null, 2),
              "application/json",
            )
          }
        >
          Export annotation notes
        </Button>
      </div>
      <div className="pw-compatibility">
        {file.url
          ? "Original PDF viewer. Annotation notes are exported separately; the original PDF is unchanged."
          : "PDF reader & checklist view. Import a PDF file to view its pages."}
      </div>
      <div className="pw-pdf-layout">
        <aside className="pw-pdf-thumbs">
          <div>1</div>
          <span>Page 1</span>
        </aside>
        <div className="pw-page-ground">
          {file.url ? (
            <object
              data={file.url}
              type="application/pdf"
              className="pw-pdf-object"
            >
              <p>PDF preview isn’t supported in this browser.</p>
              <a href={file.url} download={file.name}>
                Download original PDF
              </a>
            </object>
          ) : (
            <article
              className={`pw-pdf-page ${highlight ? "highlighted" : ""}`}
              style={{ fontSize: zoom / 100 + "em" }}
            >
              <small>PERSONAL WORKSPACE · TRAVEL</small>
              <h1>Before you go.</h1>
              <p>A little preparation for a lovely adventure.</p>
              {file.content
                .split("\n")
                .filter(Boolean)
                .slice(1)
                .map((s, i) => (
                  <p key={i}>
                    <input type="checkbox" aria-label={s} /> {s}
                  </p>
                ))}
              <footer>1</footer>
            </article>
          )}
        </div>
        <aside className="pw-annotations">
          <h3>Notes & annotations</h3>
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
                setComments([...comments, comment]);
                setComment("");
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
    </>
  );
}
function ImageEditor({ file }) {
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [original, setOriginal] = useState(false);
  const [crop, setCrop] = useState(false);
  const [annotation, setAnnotation] = useState("");
  const img = new URL("../assets/duo/duo_welcome_01.png", import.meta.url).href;
  return (
    <>
      <div className="pw-editor-tools">
        <Badge>Image</Badge>
        <IconButton
          label="Zoom out"
          onClick={() => setZoom(Math.max(25, zoom - 25))}
        >
          <ZoomOut size={18} />
        </IconButton>
        <span>{zoom}%</span>
        <IconButton
          label="Zoom in"
          onClick={() => setZoom(Math.min(200, zoom + 25))}
        >
          <ZoomIn size={18} />
        </IconButton>
        <Button
          icon={RotateCw}
          onClick={() => setRotation((rotation + 90) % 360)}
        >
          Rotate 90°
        </Button>
        <Button icon={Crop} onClick={() => setCrop(!crop)}>
          {crop ? "Remove crop guide" : "Crop guide"}
        </Button>
        <Button onClick={() => setOriginal(!original)}>
          {original ? "Show edited" : "Compare original"}
        </Button>
        <Button
          icon={Undo2}
          onClick={() => {
            setRotation(0);
            setZoom(100);
            setCrop(false);
            setAnnotation("");
          }}
        >
          Reset
        </Button>
      </div>
      <div className="pw-compatibility">
        Non-destructive image studio. Crop guides and annotations are saved
        alongside your original image.
      </div>
      <div className="pw-image-ground">
        <div
          className={`pw-image-preview ${crop && !original ? "crop-guide" : ""}`}
        >
          <img
            src={file.url || img}
            alt={file.name}
            style={{
              transform: original
                ? "none"
                : `rotate(${rotation}deg) scale(${zoom / 100})`,
            }}
          />
          {annotation && !original && (
            <span className="pw-image-annotation">{annotation}</span>
          )}
        </div>
      </div>
      <div className="pw-editor-tools">
        <Field
          label="Annotation text"
          value={annotation}
          onChange={(e) => setAnnotation(e.target.value)}
        />
        <Button
          icon={Copy}
          onClick={() =>
            download(
              file.name + "-edit-instructions.json",
              JSON.stringify(
                { rotation, zoom, cropGuide: crop, annotation },
                null,
                2,
              ),
              "application/json",
            )
          }
        >
          Save edit instructions
        </Button>
        <a
          className="pw-btn"
          href={file.url || img}
          download={file.name + ".png"}
        >
          Download original image
        </a>
      </div>
    </>
  );
}
export default function Editors() {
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
  } = useStore();
  const navigate = useNavigate();
  const file = data.files.find((f) => f.id === id && !f.deleted);
  const [closing, setClosing] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [history, setHistory] = useState(false);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (file)
      setOpenDocs((prev) =>
        prev.includes(file.id) ? prev : [...prev, file.id],
      );
  }, [file, setOpenDocs]);
  if (!file)
    return (
      <Empty
        title="This document isn’t available."
        text="It may have been removed or was only available in a previous session."
      >
        <Button onClick={() => navigate("/workspace/notes-library")}>
          Back to library
        </Button>
      </Empty>
    );
  const value = drafts[id] ?? file.content;
  const dirty = drafts[id] !== undefined && drafts[id] !== file.content;
  function change(next) {
    setDrafts((prev) => ({ ...prev, [id]: next }));
  }
  function save(doc = file) {
    const content = drafts[doc.id] ?? doc.content;
    update(
      "files",
      doc.id,
      {
        content,
        modified: TODAY,
        versions: [
          ...(doc.versions || []).slice(-4),
          { content: doc.content, time: new Date().toLocaleString() },
        ],
      },
      "Document saved on this device",
      "/workspace/editor/" + doc.id,
    );
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[doc.id];
      return next;
    });
  }
  function closeDoc(docId, discard = false) {
    if (
      !discard &&
      drafts[docId] !== undefined &&
      drafts[docId] !== data.files.find((f) => f.id === docId)?.content
    ) {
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
    if (id === docId)
      navigate(
        next.length
          ? "/workspace/editor/" + next.at(-1)
          : "/workspace/open-documents",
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
            r.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(","),
          )
          .join("\n"),
        "text/csv",
      );
    } else if (file.type === "image" || file.type === "pdf") {
      if (file.url) {
        const a = document.createElement("a");
        a.href = file.url;
        a.download = file.originalName || file.name;
        a.click();
      } else
        download(
          file.name + "-preview.txt",
          file.content || "Original supplied Max and Badi artwork.",
        );
    } else download(file.name + "." + file.type, value);
    notify("Local copy downloaded");
  }
  return (
    <div className={`pw-editor ${focus ? "focus" : ""}`}>
      <div className="pw-doc-tabs" role="group" aria-label="Open documents">
        {openDocs.map((docId) => {
          const doc = data.files.find((f) => f.id === docId);
          if (!doc) return null;
          return (
            <div className={docId === id ? "active" : ""} key={docId}>
              <button onClick={() => navigate("/workspace/editor/" + docId)}>
                {doc.name}
                <small>{doc.type.toUpperCase()}</small>
                {drafts[docId] !== undefined &&
                  drafts[docId] !== doc.content && (
                    <span aria-label="Unsaved changes">●</span>
                  )}
              </button>
              <IconButton
                label={`Close ${doc.name}`}
                onClick={() => closeDoc(docId)}
              >
                <X size={14} />
              </IconButton>
            </div>
          );
        })}
      </div>
      <div className="pw-editor-heading">
        <div className="pw-row-wrap">
          <IconButton
            label="Back to library"
            onClick={() => navigate("/workspace/notes-library")}
          >
            <ArrowLeft size={19} />
          </IconButton>
          <div>
            <h1>{file.name}</h1>
            <p>
              {file.type.toUpperCase()} · {file.source} ·{" "}
              {dirty ? "Unsaved changes" : "Saved on this device"}
              {data.settings.offline ? " · Offline draft" : ""}
            </p>
          </div>
        </div>
        <div className="pw-row-wrap">
          <IconButton label="Focus editor" onClick={() => setFocus(!focus)}>
            <Maximize2 size={18} />
          </IconButton>
          <Button icon={Download} onClick={exportFile}>
            Export copy
          </Button>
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
      <div className="pw-editor-secondary">
        <Button kind="text" onClick={() => setHistory(true)}>
          Version history
        </Button>
        <Button kind="text" onClick={() => setConflict(true)}>
          Compare versions
        </Button>
        <Button
          kind="text"
          icon={Copy}
          onClick={() => {
            const copy = {
              ...file,
              id: uid(),
              name: file.name + " copy",
              content: value,
              source: "App copy",
              url: undefined,
            };
            commit(
              "Document copied locally",
              (d) => ({ ...d, files: [...d.files, copy] }),
              "/workspace/editor/" + copy.id,
            );
            navigate("/workspace/editor/" + copy.id);
          }}
        >
          Save a copy
        </Button>
      </div>
      {file.type === "note" ? (
        <RichCanvas key={id} file={file} value={value} onChange={change} />
      ) : file.type === "docx" ? (
        <RichCanvas
          key={id}
          file={file}
          value={value}
          onChange={change}
          paged
        />
      ) : file.type === "xlsx" ? (
        <SpreadsheetEditor key={id} value={value} onChange={change} />
      ) : file.type === "csv" ? (
        <SpreadsheetEditor key={id} value={value} onChange={change} csv />
      ) : file.type === "txt" ? (
        <PlainTextEditor key={id} value={value} onChange={change} />
      ) : file.type === "md" ? (
        <MarkdownEditor key={id} value={value} onChange={change} />
      ) : file.type === "json" ? (
        <JsonEditor key={id} value={value} onChange={change} />
      ) : file.type === "pdf" ? (
        <PDFEditor key={id} file={file} />
      ) : (
        <ImageEditor key={id} file={file} />
      )}
      {closing && (
        <Modal title="Keep your changes?" onClose={() => setClosing(null)}>
          <p>
            This document has an unsaved local draft. Choose what to keep before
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
          title="Compare local versions"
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
                setConflict(false);
                notify(
                  "Saved local version kept. Reopen rich-text documents to reload their canvas.",
                );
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
                };
                commit("Both local versions kept", (d) => ({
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
        <Modal title="Local version history" onClose={() => setHistory(false)}>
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
              text="Saving changes creates a local version."
            />
          )}
        </Modal>
      )}
    </div>
  );
}
