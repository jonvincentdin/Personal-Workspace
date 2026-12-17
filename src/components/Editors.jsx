import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import Typography from "@tiptap/extension-typography";
import {
  Table as TiptapTable,
  TableRow,
  TableCell,
  TableHeader,
} from "@tiptap/extension-table";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions/placeholder";
import { CharacterCount } from "@tiptap/extensions/character-count";
import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  defaultKeymap,
  history as cmHistory,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  defaultHighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { json as jsonLang } from "@codemirror/lang-json";
import { markdown as markdownLang } from "@codemirror/lang-markdown";
import {
  highlightSelectionMatches,
  openSearchPanel,
  search,
  searchKeymap,
} from "@codemirror/search";
import {
  ArrowLeft,
  Save,
  Download,
  X,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  List,
  ListOrdered,
  CheckSquare,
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
  Maximize2,
  Minimize2,
  Search,
  Highlighter,
  Crop,
  MessageSquare,
  Table,
  Link2,
  Minus,
  Printer,
  PenTool,
  Stamp,
  Trash2,
  Sparkles,
  Film,
  Bookmark,
  FolderOpen,
  CloudDownload,
  HardDrive,
  Volume2,
  VolumeX,
  Star,
  MoreHorizontal,
  Clock,
  SlidersHorizontal,
  Heading1,
  Heading2,
  Heading3,
  WrapText,
  Hash,
  CheckCircle2,
  AlertTriangle,
  FileCode2,
} from "lucide-react";
import { useStore } from "./Store";
import DocxDocsEditor from "./DocxDocsEditor";
import XlsxSheetsEditor from "./XlsxSheetsEditor";
import { TODAY, uid } from "../data/fixtures";
import { evaluateFormula } from "../lib/editors/formulaEngine.js";
import {
  exportXlsxBuffer,
  parseWorkbook,
  serializeCsv,
} from "../lib/editors/xlsxCodec.js";
import {
  exportDocxBuffer,
  exportHtmlDocument,
} from "../lib/editors/docxCodec.js";
import {
  htmlToMarkdown,
  markdownToHtml,
} from "../lib/editors/markdownCodec.js";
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
  InspectorSection,
  download,
  Empty,
} from "./ui";

// eslint-disable-next-line react-refresh/only-export-components
export { evaluateFormula, parseWorkbook };

const SLASH_ITEMS = [
  {
    id: "h1",
    label: "Heading 1",
    hint: "Large section title",
    icon: Heading1,
    run: (ed) => ed.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: "h2",
    label: "Heading 2",
    hint: "Medium heading",
    icon: Heading2,
    run: (ed) => ed.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: "h3",
    label: "Heading 3",
    hint: "Small subheading",
    icon: Heading3,
    run: (ed) => ed.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: "bullet",
    label: "Bullet List",
    hint: "Unordered list",
    icon: List,
    run: (ed) => ed.chain().focus().toggleBulletList().run(),
  },
  {
    id: "ordered",
    label: "Numbered List",
    hint: "Ordered steps",
    icon: ListOrdered,
    run: (ed) => ed.chain().focus().toggleOrderedList().run(),
  },
  {
    id: "task",
    label: "Checklist",
    hint: "Interactive task items",
    icon: CheckSquare,
    run: (ed) => ed.chain().focus().toggleTaskList().run(),
  },
  {
    id: "table",
    label: "Table",
    hint: "3×3 structured grid",
    icon: Table,
    run: (ed) =>
      ed
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  {
    id: "quote",
    label: "Quote",
    hint: "Callout blockquote",
    icon: Quote,
    run: (ed) => ed.chain().focus().toggleBlockquote().run(),
  },
  {
    id: "code",
    label: "Code Block",
    hint: "Monospace snippet",
    icon: FileCode2,
    run: (ed) => ed.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: "hr",
    label: "Divider",
    hint: "Horizontal hairline",
    icon: Minus,
    run: (ed) => ed.chain().focus().setHorizontalRule().run(),
  },
  {
    id: "image",
    label: "Image",
    hint: "Insert local image",
    icon: ImagePlus,
    needsImagePicker: true,
  },
];

function safeLocalStorageGet(key) {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key, val) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, val);
  } catch {
    // ignore storage errors
  }
}

function triggerBinaryDownload(filename, uint8Array, mime) {
  if (typeof document === "undefined") return;
  const blob = new Blob([uint8Array], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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

/* --------------------------------------------------------------------------
   CodeMirror 6 Host (.json, .txt/.srt/.vtt/.sub/.ass/.ssa, .md Source)
   -------------------------------------------------------------------------- */
function CodeMirrorHost({
  value,
  onChange,
  language = "plain", // "json" | "markdown" | "plain"
  wrap = true,
  showLineNumbers = true,
  label = "Code editor",
  editorViewRef,
}) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const externalSyncRef = useRef(false);
  const wrapCompartmentRef = useRef(null);
  const gutterCompartmentRef = useRef(null);
  const langCompartmentRef = useRef(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return undefined;

    const wrapComp = new Compartment();
    const gutterComp = new Compartment();
    const langComp = new Compartment();
    wrapCompartmentRef.current = wrapComp;
    gutterCompartmentRef.current = gutterComp;
    langCompartmentRef.current = langComp;

    const langExt =
      language === "json"
        ? jsonLang()
        : language === "markdown"
          ? markdownLang()
          : [];

    const state = EditorState.create({
      doc: String(value ?? ""),
      extensions: [
        gutterComp.of(showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
        wrapComp.of(wrap ? EditorView.lineWrapping : []),
        langComp.of(langExt),
        cmHistory(),
        drawSelection(),
        highlightActiveLine(),
        bracketMatching(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        search({ top: true }),
        highlightSelectionMatches(),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        EditorView.contentAttributes.of({ "aria-label": label }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !externalSyncRef.current) {
            onChangeRef.current?.(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: el });
    viewRef.current = view;
    if (editorViewRef) editorViewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
      if (editorViewRef) editorViewRef.current = null;
    };
    // Mount once per component key; dynamic props reconfigured below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !wrapCompartmentRef.current) return;
    view.dispatch({
      effects: wrapCompartmentRef.current.reconfigure(
        wrap ? EditorView.lineWrapping : [],
      ),
    });
  }, [wrap]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !gutterCompartmentRef.current) return;
    view.dispatch({
      effects: gutterCompartmentRef.current.reconfigure(
        showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : [],
      ),
    });
  }, [showLineNumbers]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !langCompartmentRef.current) return;
    const langExt =
      language === "json"
        ? jsonLang()
        : language === "markdown"
          ? markdownLang()
          : [];
    view.dispatch({
      effects: langCompartmentRef.current.reconfigure(langExt),
    });
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const nextStr = String(value ?? "");
    const curStr = view.state.doc.toString();
    if (nextStr !== curStr) {
      externalSyncRef.current = true;
      try {
        view.dispatch({
          changes: { from: 0, to: curStr.length, insert: nextStr },
        });
      } finally {
        externalSyncRef.current = false;
      }
    }
  }, [value]);

  return <div className="pw-cm-host" ref={hostRef} />;
}

/* --------------------------------------------------------------------------
   Shared Tiptap Floating Selection Bubble & Slash Command Menu
   -------------------------------------------------------------------------- */
function SelectionBubble({ editor, onOpenLink }) {
  if (!editor) return null;
  const { from, to, empty } = editor.state.selection;
  if (empty || from === to || typeof window === "undefined") return null;

  let left;
  let top;
  try {
    const start = editor.view.coordsAtPos(from);
    const end = editor.view.coordsAtPos(to);
    left = Math.max(
      140,
      Math.min(window.innerWidth - 140, (start.left + end.left) / 2),
    );
    top = Math.max(56, Math.min(start.top, end.top));
  } catch {
    return null;
  }

  return (
    <div
      className="pw-selection-bubble"
      style={{ left, top }}
      role="toolbar"
      aria-label="Selection formatting"
      onMouseDown={(e) => e.preventDefault()}
    >
      <button
        type="button"
        title="Bold"
        className={editor.isActive("bold") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold size={13} />
      </button>
      <button
        type="button"
        title="Italic"
        className={editor.isActive("italic") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic size={13} />
      </button>
      <button
        type="button"
        title="Underline"
        className={editor.isActive("underline") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline size={13} />
      </button>
      <button
        type="button"
        title="Strikethrough"
        className={editor.isActive("strike") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough size={13} />
      </button>
      <button
        type="button"
        title="Inline code"
        className={editor.isActive("code") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <Code size={13} />
      </button>
      <button
        type="button"
        title="Highlight"
        className={editor.isActive("highlight") ? "active" : ""}
        onClick={() => editor.chain().focus().toggleHighlight().run()}
      >
        <Highlighter size={13} />
      </button>
      <button
        type="button"
        title="Link"
        className={editor.isActive("link") ? "active" : ""}
        onClick={onOpenLink}
      >
        <Link2 size={13} />
      </button>
      <button
        type="button"
        title="Heading 1"
        className={editor.isActive("heading", { level: 1 }) ? "active" : ""}
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
      >
        H1
      </button>
      <button
        type="button"
        title="Heading 2"
        className={editor.isActive("heading", { level: 2 }) ? "active" : ""}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        H2
      </button>
      <button
        type="button"
        title="Body paragraph"
        className={editor.isActive("paragraph") ? "active" : ""}
        onClick={() => editor.chain().focus().setParagraph().run()}
      >
        P
      </button>
    </div>
  );
}

/* --------------------------------------------------------------------------
   Apple Notes Rich Editor (.note)
   -------------------------------------------------------------------------- */
function NoteStudio({
  value,
  onChange,
  onReadyApi,
}) {
  const imageInputRef = useRef(null);
  const lastEmittedRef = useRef(value || "");
  const [linkModal, setLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkLabel, setLinkLabel] = useState("");
  const [, setSelectionTick] = useState(0);
  const [slashState, setSlashState] = useState(null); // { query, range: { from, to }, left, top, index }
  const slashStateRef = useRef(null);
  const runSlashItemRef = useRef(null);

  const filteredSlashItems = useMemo(() => {
    if (!slashState) return [];
    const q = slashState.query.toLowerCase();
    return SLASH_ITEMS.filter(
      (item) =>
        !q ||
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q),
    );
  }, [slashState]);

  const detectSlashCommand = useCallback((ed) => {
    if (!ed || typeof window === "undefined") {
      slashStateRef.current = null;
      setSlashState(null);
      return;
    }
    const { selection } = ed.state;
    if (!selection.empty) {
      slashStateRef.current = null;
      setSlashState(null);
      return;
    }
    const { $from } = selection;
    const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
    const match = /(?:^|\s)\/([a-zA-Z0-9]*)$/.exec(textBefore);
    if (!match) {
      slashStateRef.current = null;
      setSlashState(null);
      return;
    }
    const query = match[1] || "";
    const from = selection.from - query.length - 1;
    const to = selection.from;
    try {
      const coords = ed.view.coordsAtPos(selection.from);
      const next = {
        query,
        range: { from, to },
        left: Math.max(16, Math.min(window.innerWidth - 276, coords.left)),
        top: Math.min(window.innerHeight - 280, coords.bottom + 6),
        index: 0,
      };
      slashStateRef.current = next;
      setSlashState(next);
    } catch {
      slashStateRef.current = null;
      setSlashState(null);
    }
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false },
      }),
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Image.configure({ allowBase64: true }),
      TiptapTable.configure({ resizable: false }),
      TableRow,
      TableCell,
      TableHeader,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: "Start writing, or type / to insert blocks…",
      }),
      CharacterCount,
      Typography,
    ],
    content: value || "",
    onUpdate({ editor: ed }) {
      const html = ed.getHTML();
      lastEmittedRef.current = html;
      onChange(html);
      detectSlashCommand(ed);
    },
    onSelectionUpdate({ editor: ed }) {
      setSelectionTick((n) => n + 1);
      detectSlashCommand(ed);
    },
    onBlur() {
      setTimeout(() => {
        setSelectionTick((n) => n + 1);
      }, 120);
    },
    editorProps: {
      handleKeyDown(_view, event) {
        const cur = slashStateRef.current;
        if (!cur) return false;
        const q = cur.query.toLowerCase();
        const list = SLASH_ITEMS.filter(
          (item) =>
            !q ||
            item.label.toLowerCase().includes(q) ||
            item.hint.toLowerCase().includes(q),
        );
        if (!list.length) return false;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          const next = { ...cur, index: (cur.index + 1) % list.length };
          slashStateRef.current = next;
          setSlashState(next);
          return true;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          const next = {
            ...cur,
            index: (cur.index - 1 + list.length) % list.length,
          };
          slashStateRef.current = next;
          setSlashState(next);
          return true;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          const chosen = list[Math.min(cur.index, list.length - 1)];
          if (chosen) runSlashItemRef.current?.(chosen, cur.range);
          return true;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          slashStateRef.current = null;
          setSlashState(null);
          return true;
        }
        return false;
      },
    },
  });

  const runSlashItem = useCallback(
    (item, range) => {
      if (!editor) return;
      editor.chain().focus().deleteRange(range).run();
      slashStateRef.current = null;
      setSlashState(null);
      if (item.needsImagePicker) {
        imageInputRef.current?.click();
      } else {
        item.run(editor);
      }
    },
    [editor],
  );

  useEffect(() => {
    runSlashItemRef.current = runSlashItem;
  }, [runSlashItem]);

  useEffect(() => {
    if (!editor) return;
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value || "";
    editor.commands.setContent(value || "", { emitUpdate: false });
  }, [editor, value]);

  const wordCount = editor ? editor.storage.characterCount.words() : 0;
  const charCount = editor ? editor.storage.characterCount.characters() : 0;

  useEffect(() => {
    onReadyApi?.({
      editor,
      wordCount,
      charCount,
      openImagePicker: () => imageInputRef.current?.click(),
      openLinkModal: () => setLinkModal(true),
    });
  }, [editor, wordCount, charCount, onReadyApi]);

  function handleImagePicked(e) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked || picked.size > 4 * 1024 * 1024 || !editor) return;
    const reader = new FileReader();
    reader.onload = () => {
      editor
        .chain()
        .focus()
        .setImage({ src: String(reader.result || ""), alt: picked.name })
        .run();
    };
    reader.readAsDataURL(picked);
  }

  return (
    <>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handleImagePicked}
      />

      <div className="pw-editor-tools">
        <div className="pw-studio-pillbar" role="toolbar" aria-label="Note formatting">
          <button
            type="button"
            className="pw-studio-tool"
            title="Undo"
            disabled={!editor?.can().undo()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().undo().run()}
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="pw-studio-tool"
            title="Redo"
            disabled={!editor?.can().redo()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().redo().run()}
          >
            <Redo2 size={15} />
          </button>
          <span className="pw-studio-sep" />
          <select
            className="pw-studio-select"
            aria-label="Block style"
            value={
              editor?.isActive("heading", { level: 1 })
                ? "h1"
                : editor?.isActive("heading", { level: 2 })
                  ? "h2"
                  : editor?.isActive("heading", { level: 3 })
                    ? "h3"
                    : "p"
            }
            onChange={(e) => {
              const v = e.target.value;
              if (!editor) return;
              if (v === "p") editor.chain().focus().setParagraph().run();
              else editor.chain().focus().toggleHeading({ level: Number(v.slice(1)) }).run();
            }}
          >
            <option value="p">Body</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
          </select>
          <span className="pw-studio-sep" />
          <button
            type="button"
            className={`pw-studio-tool ${editor?.isActive("bold") ? "active" : ""}`}
            title="Bold"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Bold size={15} />
          </button>
          <button
            type="button"
            className={`pw-studio-tool ${editor?.isActive("italic") ? "active" : ""}`}
            title="Italic"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Italic size={15} />
          </button>
          <button
            type="button"
            className={`pw-studio-tool ${editor?.isActive("underline") ? "active" : ""}`}
            title="Underline"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
          >
            <Underline size={15} />
          </button>
          <button
            type="button"
            className={`pw-studio-tool ${editor?.isActive("strike") ? "active" : ""}`}
            title="Strikethrough"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
          >
            <Strikethrough size={15} />
          </button>
          <button
            type="button"
            className={`pw-studio-tool ${editor?.isActive("highlight") ? "active" : ""}`}
            title="Highlight"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleHighlight().run()}
          >
            <Highlighter size={15} />
          </button>
          <span className="pw-studio-sep" />
          <button
            type="button"
            className={`pw-studio-tool ${editor?.isActive("bulletList") ? "active" : ""}`}
            title="Bullet list"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <List size={15} />
          </button>
          <button
            type="button"
            className={`pw-studio-tool ${editor?.isActive("orderedList") ? "active" : ""}`}
            title="Numbered list"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered size={15} />
          </button>
          <button
            type="button"
            className={`pw-studio-tool ${editor?.isActive("taskList") ? "active" : ""}`}
            title="Checklist"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().toggleTaskList().run()}
          >
            <CheckSquare size={15} />
          </button>
          <button
            type="button"
            className="pw-studio-tool"
            title="Insert table"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              editor
                ?.chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            <Table size={15} />
          </button>
          <button
            type="button"
            className="pw-studio-tool"
            title="Insert link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setLinkModal(true)}
          >
            <Link2 size={15} />
          </button>
          <button
            type="button"
            className="pw-studio-tool"
            title="Insert image"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => imageInputRef.current?.click()}
          >
            <ImagePlus size={15} />
          </button>
        </div>
      </div>

      <div className="pw-page-ground">
        <div className="pw-note-canvas">
          <div className="pw-tiptap-editor">
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>

      <SelectionBubble editor={editor} onOpenLink={() => setLinkModal(true)} />

      {slashState && filteredSlashItems.length > 0 && (
        <div
          className="pw-slash-menu"
          style={{ left: slashState.left, top: slashState.top }}
          role="listbox"
          aria-label="Insert block"
          onMouseDown={(e) => e.preventDefault()}
        >
          {filteredSlashItems.map((item, idx) => {
            const Glyph = item.icon;
            const activeIdx = Math.min(slashState.index, filteredSlashItems.length - 1);
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className={`pw-slash-item ${idx === activeIdx ? "active" : ""}`}
                onClick={() => runSlashItem(item, slashState.range)}
              >
                <span className="pw-slash-item-icon" aria-hidden="true">
                  <Glyph size={14} />
                </span>
                <span className="pw-slash-item-copy">
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="pw-editor-footer">
        <span className="pw-tabular">
          {wordCount} {wordCount === 1 ? "word" : "words"} · {charCount} characters
        </span>
        <span>Type / to insert blocks · Note</span>
      </div>

      {linkModal && (
        <Modal title="Insert link" onClose={() => setLinkModal(false)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              const safeUrl = linkUrl.trim();
              if (safeUrl && editor) {
                if (editor.state.selection.empty && linkLabel.trim()) {
                  editor
                    .chain()
                    .focus()
                    .insertContent({
                      type: "text",
                      text: linkLabel.trim(),
                      marks: [{ type: "link", attrs: { href: safeUrl } }],
                    })
                    .run();
                } else {
                  editor
                    .chain()
                    .focus()
                    .extendMarkRange("link")
                    .setLink({ href: safeUrl })
                    .run();
                }
              }
              setLinkModal(false);
              setLinkLabel("");
              setLinkUrl("https://");
            }}
          >
            <Field
              label="Display text (optional if text selected)"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Link label"
            />
            <Field
              label="URL"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              required
              autoFocus
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setLinkModal(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Apply link
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/* --------------------------------------------------------------------------
   Bidirectional Markdown Studio (.md — Tiptap v3 + CodeMirror 6)
   -------------------------------------------------------------------------- */
function MarkdownStudio({ value, onChange, onReadyApi }) {
  const [mode, setMode] = useState(() =>
    typeof window !== "undefined" && window.innerWidth < 760 ? "Rich" : "Split",
  );
  const lastEmittedMdRef = useRef(String(value ?? ""));
  const cmViewRef = useRef(null);
  const [linkModal, setLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [, setSelectionTick] = useState(0);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false },
      }),
      Highlight.configure({ multicolor: true }),
      TiptapTable.configure({ resizable: false }),
      TableRow,
      TableCell,
      TableHeader,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: "Write Markdown notes…",
      }),
      CharacterCount,
      Typography,
    ],
    content: markdownToHtml(String(value ?? "")),
    onUpdate({ editor: ed }) {
      const nextMd = htmlToMarkdown(ed.getHTML());
      lastEmittedMdRef.current = nextMd;
      onChange(nextMd);
    },
    onSelectionUpdate() {
      setSelectionTick((n) => n + 1);
    },
  });

  // Sync external Markdown updates (Source pane typing, Version History restore, Quick inserts)
  useEffect(() => {
    if (!editor) return;
    const normalized = String(value ?? "");
    if (normalized === lastEmittedMdRef.current) return;
    lastEmittedMdRef.current = normalized;
    editor.commands.setContent(markdownToHtml(normalized), { emitUpdate: false });
  }, [editor, value]);

  const mdText = String(value ?? "");
  const words = mdText.trim() ? mdText.trim().split(/\s+/).length : 0;

  useEffect(() => {
    onReadyApi?.({
      mode,
      setMode,
      editor,
      words,
      chars: mdText.length,
    });
  }, [mode, editor, words, mdText.length, onReadyApi]);

  function insertSnippet(snippet) {
    const next = mdText ? `${mdText.replace(/\n+$/, "")}\n\n${snippet}\n` : `${snippet}\n`;
    onChange(next);
  }

  return (
    <>
      <div className="pw-editor-tools">
        <Segments
          items={["Rich", "Split", "Source"]}
          value={mode}
          onChange={setMode}
        />
        <span className="pw-studio-sep" />
        <Button onClick={() => insertSnippet("## New heading")}>Heading</Button>
        <Button onClick={() => insertSnippet("- List item")}>List</Button>
        <Button onClick={() => insertSnippet("- [ ] Action item")}>Checklist</Button>
        <Button
          onClick={() =>
            insertSnippet("| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |")
          }
        >
          Table
        </Button>
        <Button onClick={() => insertSnippet("```\ncode\n```")}>Code block</Button>
        {mode !== "Rich" && (
          <Button
            icon={Search}
            onClick={() => {
              if (cmViewRef.current) openSearchPanel(cmViewRef.current);
            }}
          >
            Find
          </Button>
        )}
      </div>

      <div className={`pw-markdown ${mode.toLowerCase()}`}>
        {mode !== "Rich" && (
          <CodeMirrorHost
            value={mdText}
            onChange={(nextMd) => {
              // Explicitly differ from lastEmittedMdRef so Tiptap updates if in Split/Rich
              lastEmittedMdRef.current = "__source_update__";
              onChange(nextMd);
            }}
            language="markdown"
            wrap
            showLineNumbers={mode === "Source"}
            label="Markdown source"
            editorViewRef={cmViewRef}
          />
        )}
        {mode !== "Source" && (
          <div className="pw-markdown-preview">
            <div className="pw-tiptap-editor">
              <EditorContent editor={editor} />
            </div>
          </div>
        )}
      </div>

      {mode !== "Source" && (
        <SelectionBubble editor={editor} onOpenLink={() => setLinkModal(true)} />
      )}

      <div className="pw-editor-footer">
        <span className="pw-tabular">
          {words} {words === 1 ? "word" : "words"} · {mdText.length} characters
        </span>
        <span>Markdown ({mode} mode · persists .md)</span>
      </div>

      {linkModal && (
        <Modal title="Insert link" onClose={() => setLinkModal(false)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (linkUrl.trim() && editor) {
                editor.chain().focus().extendMarkRange("link").setLink({ href: linkUrl.trim() }).run();
              }
              setLinkModal(false);
              setLinkUrl("https://");
            }}
          >
            <Field
              label="URL"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              required
              autoFocus
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setLinkModal(false)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Apply link
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/* --------------------------------------------------------------------------
   JSON Studio (.json — CodeMirror 6 + Live Validation)
   -------------------------------------------------------------------------- */
function JsonStudio({ value, onChange, onReadyApi }) {
  const [wrap, setWrap] = useState(true);
  const [lines, setLines] = useState(true);
  const cmViewRef = useRef(null);
  const text = String(value ?? "");

  const validation = useMemo(() => {
    try {
      JSON.parse(text);
      return { valid: true, text: "Valid JSON" };
    } catch (err) {
      return { valid: false, text: err?.message || "Invalid JSON syntax" };
    }
  }, [text]);

  const applyTransform = useCallback(
    (mode) => {
      try {
        const parsed = JSON.parse(text);
        if (mode === "format") onChange(JSON.stringify(parsed, null, 2));
        else if (mode === "minify") onChange(JSON.stringify(parsed));
        else if (mode === "sort") onChange(JSON.stringify(sortJsonKeys(parsed), null, 2));
      } catch {
        // Invalid JSON cannot be formatted until fixed
      }
    },
    [text, onChange],
  );

  const applyTransformRef = useRef(applyTransform);
  useEffect(() => {
    applyTransformRef.current = applyTransform;
  }, [applyTransform]);

  useEffect(() => {
    onReadyApi?.({
      validation,
      wrap,
      setWrap,
      lines,
      setLines,
      applyTransform: (mode) => applyTransformRef.current?.(mode),
      openFind: () => cmViewRef.current && openSearchPanel(cmViewRef.current),
    });
  }, [validation, wrap, lines, onReadyApi]);

  const lineCount = text ? text.split("\n").length : 1;

  return (
    <>
      <div className="pw-editor-tools">
        <span
          role="status"
          className={`pw-json-status ${validation.valid ? "valid" : "invalid"}`}
        >
          {validation.valid ? (
            <CheckCircle2 size={13} />
          ) : (
            <AlertTriangle size={13} />
          )}
          <span>{validation.text}</span>
        </span>
        <span className="pw-studio-sep" />
        <Button disabled={!validation.valid} onClick={() => applyTransform("format")}>
          Format
        </Button>
        <Button disabled={!validation.valid} onClick={() => applyTransform("minify")}>
          Minify
        </Button>
        <Button disabled={!validation.valid} onClick={() => applyTransform("sort")}>
          Sort keys
        </Button>
        <Button
          icon={Search}
          onClick={() => cmViewRef.current && openSearchPanel(cmViewRef.current)}
        >
          Find & Replace
        </Button>
        <Button
          kind={wrap ? "selected" : ""}
          icon={WrapText}
          onClick={() => setWrap((v) => !v)}
        >
          Wrap
        </Button>
        <Button
          kind={lines ? "selected" : ""}
          icon={Hash}
          onClick={() => setLines((v) => !v)}
        >
          Lines
        </Button>
      </div>
      <CodeMirrorHost
        value={text}
        onChange={onChange}
        language="json"
        wrap={wrap}
        showLineNumbers={lines}
        label="JSON source"
        editorViewRef={cmViewRef}
      />
      <div className="pw-editor-footer">
        <span className="pw-tabular">
          {lineCount} lines · {text.length} bytes
        </span>
        <span>UTF-8 · JSON</span>
      </div>
    </>
  );
}

/* --------------------------------------------------------------------------
   Plain Text / Subtitles Studio (.txt, .srt, .vtt, .sub, .ass, .ssa)
   -------------------------------------------------------------------------- */
function PlainTextStudio({ fileType, value, onChange, onReadyApi }) {
  const [wrap, setWrap] = useState(true);
  const [lines, setLines] = useState(true);
  const cmViewRef = useRef(null);
  const text = String(value ?? "");
  const lineCount = text ? text.split("\n").length : 1;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  useEffect(() => {
    onReadyApi?.({
      wrap,
      setWrap,
      lines,
      setLines,
      openFind: () => cmViewRef.current && openSearchPanel(cmViewRef.current),
      lineCount,
      wordCount,
      charCount: text.length,
    });
  }, [wrap, lines, lineCount, wordCount, text.length, onReadyApi]);

  return (
    <>
      <div className="pw-editor-tools">
        <Button
          kind={wrap ? "selected" : ""}
          icon={WrapText}
          onClick={() => setWrap((v) => !v)}
        >
          Word wrap
        </Button>
        <Button
          kind={lines ? "selected" : ""}
          icon={Hash}
          onClick={() => setLines((v) => !v)}
        >
          Line numbers
        </Button>
        <Button
          icon={Search}
          onClick={() => cmViewRef.current && openSearchPanel(cmViewRef.current)}
        >
          Find & Replace
        </Button>
        <span className="pw-muted pw-tabular">
          UTF-8 · LF · {lineCount} lines
        </span>
      </div>
      <CodeMirrorHost
        value={text}
        onChange={onChange}
        language="plain"
        wrap={wrap}
        showLineNumbers={lines}
        label="Plain text source"
        editorViewRef={cmViewRef}
      />
      <div className="pw-editor-footer">
        <span className="pw-tabular">
          {wordCount} words · {text.length} characters · {lineCount} lines
        </span>
        <span>{String(fileType || "txt").toUpperCase()} · Plain text</span>
      </div>
    </>
  );
}

/* --------------------------------------------------------------------------
   PDF Studio (.pdf)
   -------------------------------------------------------------------------- */
function PDFStudio({
  file,
  annotations = {},
  onAnnotate,
  serverConnected = true,
  onReadyApi,
}) {
  const [zoom, setZoom] = useState(annotations.zoom || 100);
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState(annotations.comments || []);
  const [highlight, setHighlight] = useState(Boolean(annotations.highlight));
  const [stamp, setStamp] = useState(annotations.stamp || "None");
  const [signature, setSignature] = useState(annotations.signature || "");
  const [signing, setSigning] = useState(false);
  const [sigInput, setSigInput] = useState(annotations.signature || "");
  const [notesSheetOpen, setNotesSheetOpen] = useState(false);
  const [checkedItems, setCheckedItems] = useState(annotations.checkedItems || {});

  const resolvedPdfUrl =
    file.url ||
    (file.storageKey && serverConnected ? `/api/v1/files/${file.id}/stream` : "");

  const syncPdfAnnotations = useCallback(
    (patch) => {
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
    },
    [annotations, zoom, comments, highlight, stamp, signature, checkedItems, onAnnotate],
  );

  const syncPdfRef = useRef(syncPdfAnnotations);
  useEffect(() => {
    syncPdfRef.current = syncPdfAnnotations;
  }, [syncPdfAnnotations]);

  useEffect(() => {
    onReadyApi?.({
      zoom,
      setZoom: (z) => {
        setZoom(z);
        syncPdfRef.current?.({ zoom: z });
      },
      highlight,
      toggleHighlight: () => {
        const next = !highlight;
        setHighlight(next);
        syncPdfRef.current?.({ highlight: next });
      },
      stamp,
      setStamp: (s) => {
        setStamp(s);
        syncPdfRef.current?.({ stamp: s });
      },
      signature,
      openSigning: () => setSigning(true),
      comments,
      addComment: (text) => {
        const clean = String(text || "").trim();
        if (!clean) return;
        const next = [...comments, clean];
        setComments(next);
        syncPdfRef.current?.({ comments: next });
      },
    });
  }, [zoom, highlight, stamp, signature, comments, onReadyApi]);

  return (
    <>
      <div className="pw-editor-tools">
        <Badge>PDF Annotations</Badge>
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
              <ZoomOut size={17} />
            </IconButton>
            <span className="pw-tabular">{zoom}%</span>
            <IconButton
              label="Zoom in"
              onClick={() => {
                const z = Math.min(200, zoom + 25);
                setZoom(z);
                syncPdfAnnotations({ zoom: z });
              }}
            >
              <ZoomIn size={17} />
            </IconButton>
            <Button
              kind={highlight ? "selected" : ""}
              icon={Highlighter}
              onClick={() => {
                const next = !highlight;
                setHighlight(next);
                syncPdfAnnotations({ highlight: next });
              }}
            >
              {highlight ? "Highlighted" : "Highlight"}
            </Button>
            <select
              className="pw-studio-select"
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
                { comments, highlight, stamp, signature, checkedItems },
                null,
                2,
              ),
              "application/json",
            )
          }
        >
          Export annotations
        </Button>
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
                    border: "2px solid var(--teal)",
                    color: "var(--teal)",
                    padding: "4px 12px",
                    borderRadius: "6px",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    fontSize: "0.8rem",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                  }}
                >
                  <Stamp size={13} /> {stamp}
                </div>
              )}
              <small>FOLIO · PDF DOCUMENT</small>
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
                    borderTop: "1px dashed var(--border-strong)",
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
        <Modal
          title={`Notes & annotations (${comments.length})`}
          onClose={() => setNotesSheetOpen(false)}
        >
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
              <Button kind="primary" icon={MessageSquare} type="submit">
                Add note
              </Button>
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
              placeholder="Full name"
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

/* --------------------------------------------------------------------------
   Image Studio (.image)
   -------------------------------------------------------------------------- */
function ImageStudio({
  file,
  annotations = {},
  onAnnotate,
  serverConnected = true,
  onReadyApi,
}) {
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

  const [imgBroken, setImgBroken] = useState(false);

  const contentDataUrl =
    typeof file.content === "string" && file.content.trim().startsWith("data:image")
      ? file.content.trim()
      : "";
  const safeDirectUrl =
    file.mediaUrl ||
    contentDataUrl ||
    file.annotations?.dataUrl ||
    (file.storageKey && serverConnected ? `/api/v1/files/${file.id}/stream` : "") ||
    (file.annotations?.driveFileId && serverConnected
      ? `/api/v1/drive/files/${encodeURIComponent(file.annotations.driveFileId)}/stream${
          file.annotations?.driveAccountKey
            ? `?account=${encodeURIComponent(file.annotations.driveAccountKey)}`
            : ""
        }`
      : "") ||
    (typeof file.url === "string" && !file.url.startsWith("blob:") ? file.url : "") ||
    file.url ||
    "";
  const resolvedImageUrl = safeDirectUrl;

  const hasCrop =
    cropRect.top > 0 ||
    cropRect.right > 0 ||
    cropRect.bottom > 0 ||
    cropRect.left > 0;

  const syncImg = useCallback(
    (patch) => {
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
    },
    [annotations, rotation, zoom, cropRect, hasCrop, grayscale, brightness, annotation, onAnnotate],
  );

  const updateCrop = useCallback(
    (next) => {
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
    },
    [syncImg],
  );

  const resetAll = useCallback(() => {
    const emptyRect = { top: 0, right: 0, bottom: 0, left: 0 };
    setRotation(0);
    setZoom(100);
    setCropRect(emptyRect);
    setGrayscale(false);
    setBrightness(100);
    setAnnotation("");
    syncImg({
      rotation: 0,
      zoom: 100,
      crop: false,
      cropRect: emptyRect,
      grayscale: false,
      brightness: 100,
      annotation: "",
    });
  }, [syncImg]);

  const downloadEditedImage = useCallback(async () => {
    if (!resolvedImageUrl || typeof document === "undefined") return;
    try {
      const imgEl = new window.Image();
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
      const a = document.createElement("a");
      a.href = resolvedImageUrl;
      a.download = file.originalName || file.name + ".png";
      a.click();
    }
  }, [resolvedImageUrl, cropRect, rotation, grayscale, brightness, file.name, file.originalName]);

  const imageActionsRef = useRef({
    syncImg,
    updateCrop,
    resetAll,
    downloadEditedImage,
  });
  useEffect(() => {
    imageActionsRef.current = {
      syncImg,
      updateCrop,
      resetAll,
      downloadEditedImage,
    };
  }, [syncImg, updateCrop, resetAll, downloadEditedImage]);

  useEffect(() => {
    onReadyApi?.({
      rotation,
      rotate90: () => {
        const r = (rotation + 90) % 360;
        setRotation(r);
        imageActionsRef.current.syncImg?.({ rotation: r });
      },
      zoom,
      setZoom: (z) => {
        setZoom(z);
        imageActionsRef.current.syncImg?.({ zoom: z });
      },
      grayscale,
      toggleGrayscale: () => {
        const next = !grayscale;
        setGrayscale(next);
        imageActionsRef.current.syncImg?.({ grayscale: next });
      },
      brightness,
      setBrightness: (b) => {
        setBrightness(b);
        imageActionsRef.current.syncImg?.({ brightness: b });
      },
      cropRect,
      updateCrop: (next) => imageActionsRef.current.updateCrop?.(next),
      compareMode,
      setCompareMode,
      annotation,
      setAnnotation: (val) => {
        setAnnotation(val);
        imageActionsRef.current.syncImg?.({ annotation: val });
      },
      resetAll: () => imageActionsRef.current.resetAll?.(),
      downloadEditedImage: () => imageActionsRef.current.downloadEditedImage?.(),
    });
  }, [
    rotation,
    zoom,
    grayscale,
    brightness,
    cropRect,
    compareMode,
    annotation,
    onReadyApi,
  ]);

  function handleSplitPointer(e) {
    const el = compareRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return;
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplitPos(Math.max(2, Math.min(98, Math.round(pct * 10) / 10)));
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
          <ZoomOut size={17} />
        </IconButton>
        <span className="pw-tabular">{zoom}%</span>
        <IconButton
          label="Zoom in"
          onClick={() => {
            const z = Math.min(200, zoom + 25);
            setZoom(z);
            syncImg({ zoom: z });
          }}
        >
          <ZoomIn size={17} />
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
          className="pw-studio-select"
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
        <Button icon={Undo2} onClick={resetAll}>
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
        {!resolvedImageUrl || imgBroken ? (
          <div className="pw-notice">
            {imgBroken
              ? "This image binary is no longer cached on the server. Re-import the image into Library to save it permanently."
              : "This image file does not have a local preview available."}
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
            <img
              className="pw-compare-img pw-compare-original"
              src={resolvedImageUrl}
              alt={`${file.name} (original)`}
              draggable={false}
            />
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
              onError={() => setImgBroken(true)}
            />
            {annotation && (
              <span className="pw-image-annotation">{annotation}</span>
            )}
          </div>
        )}
      </div>

      <div className="pw-image-footer-bar">
        <div className="pw-image-caption-input">
          <label htmlFor={`pw-img-caption-${file.id}`}>Caption</label>
          <input
            id={`pw-img-caption-${file.id}`}
            type="text"
            placeholder="Add an annotation or caption…"
            value={annotation}
            onChange={(e) => {
              setAnnotation(e.target.value);
              syncImg({ annotation: e.target.value });
            }}
          />
        </div>
        <div className="pw-image-footer-actions">
          {resolvedImageUrl && !imgBroken && (
            <a
              className="pw-btn"
              href={resolvedImageUrl}
              download={file.originalName || file.name + ".png"}
            >
              Download original
            </a>
          )}
          <Button
            kind="primary"
            onClick={downloadEditedImage}
            disabled={!resolvedImageUrl || imgBroken}
          >
            Download edited image
          </Button>
        </div>
      </div>
    </>
  );
}

/* --------------------------------------------------------------------------
   Video Studio (.video) — Preserves 100% of OPFS, Drive, Subtitles & Bookmarks
   -------------------------------------------------------------------------- */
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
  const [playbackMode, setPlaybackMode] = useState("native");
  const [sourceKind, setSourceKind] = useState("loading");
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
    return list.sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""), undefined, {
        numeric: true,
      }),
    );
  }, [file, siblingFiles]);
  const currentVideoIdx = folderVideos.findIndex((v) => v.id === file.id);
  const prevVideo = currentVideoIdx > 0 ? folderVideos[currentVideoIdx - 1] : null;
  const nextVideo =
    currentVideoIdx >= 0 && currentVideoIdx < folderVideos.length - 1
      ? folderVideos[currentVideoIdx + 1]
      : null;

  const externalSubtitles = useMemo(() => {
    if (typeof Blob === "undefined" || typeof URL === "undefined") {
      return [...manualSubtitles];
    }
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
  const driveStreamUrl = `/api/v1/drive/files/${driveFileId}/stream${
    driveAccountKey ? `?account=${encodeURIComponent(driveAccountKey)}` : ""
  }`;
  const cloudUrl = annotations?.cloudUrl || "";
  const drivePreviewUrl =
    annotations?.previewUrl ||
    (driveFileId ? `https://drive.google.com/file/d/${driveFileId}/preview` : "");
  const isDirectVideoUrl = Boolean(cloudUrl && !/drive\.google\.com/i.test(cloudUrl));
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
    if (typeof document === "undefined") return undefined;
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
      if (
        typeof document !== "undefined" &&
        !document.fullscreenElement &&
        stageEl?.requestFullscreen
      ) {
        await stageEl.requestFullscreen();
      }
      if (typeof window !== "undefined" && window.screen?.orientation?.lock) {
        await window.screen.orientation.lock(mode).catch(() => {});
      }
    } catch {
      // Fallback CSS rotation handles devices without screen.orientation.lock
    }
  }

  const bookmarks = Array.isArray(annotations.bookmarks)
    ? annotations.bookmarks
    : [];
  const savedResume = (() => {
    const local = Number(safeLocalStorageGet(`pw-video-pos-${file.id}`) || 0);
    return Math.max(local, Number(annotations.resumeSeconds || 0));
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
    notify(
      `Downloading “${file.name}” in background. You can navigate away anytime.`,
    );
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
    el.currentTime = Math.max(
      0,
      Math.min(el.duration || Infinity, el.currentTime + delta),
    );
  }

  function applySpeed(next) {
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  }

  function addBookmark(e) {
    e.preventDefault();
    const t = Math.floor(videoRef.current?.currentTime || currentTime || 0);
    const label = bookmarkNote.trim() || `Moment at ${formatTimestamp(t)}`;
    const next = [...bookmarks, { id: uid(), time: t, label }].sort(
      (a, b) => a.time - b.time,
    );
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
    if (!ready || playbackMode !== "native" || !video) return undefined;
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
          return attachEmbeddedVideoTracks(
            video,
            videoUrl,
            controller.signal,
            updateTracks,
          );
        }
      })
      .catch(() => {
        updateTracks({
          audioScanned: true,
          trackError:
            "Embedded tracks could not be read. Standard playback is still available.",
        });
      });
    return () => controller.abort();
  }, [playbackMode, ready, videoUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !ready || playbackMode !== "native" || typeof window === "undefined") {
      return undefined;
    }
    function onKeyDown(e) {
      const tag = e.target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        e.target?.isContentEditable
      ) {
        return;
      }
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
        video.currentTime = Math.min(
          video.duration || Infinity,
          (video.currentTime || 0) + 10,
        );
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

      <section
        className={`pw-video-watch${ready ? " is-ready" : ""}`}
        aria-label="Video playback"
      >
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
            <div
              className="pw-video-fs-orient-bar"
              role="group"
              aria-label="Fullscreen orientation"
            >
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
              onError={(event) =>
                setNativePlaybackError({
                  url: videoUrl,
                  code: event.currentTarget.error?.code,
                })
              }
              onLoadedMetadata={(e) => {
                setNativePlaybackError(null);
                const el = e.currentTarget;
                el.playbackRate = speed;
                if (
                  !restoredRef.current &&
                  savedResume > 5 &&
                  savedResume < (el.duration || 0) - 5
                ) {
                  el.currentTime = savedResume;
                  restoredRef.current = true;
                }
              }}
              onTimeUpdate={(e) => {
                const t = Math.floor(e.currentTarget.currentTime || 0);
                setCurrentTime(t);
                if (t % 5 === 0) {
                  safeLocalStorageSet(`pw-video-pos-${file.id}`, String(t));
                }
              }}
              onPause={(e) => {
                const t = Math.floor(e.currentTarget.currentTime || 0);
                safeLocalStorageSet(`pw-video-pos-${file.id}`, String(t));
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
            <div
              className="pw-video-skip"
              role="group"
              aria-label="Skip through video"
            >
              {prevVideo && onNavigateVideo && (
                <Button
                  type="button"
                  onClick={() => onNavigateVideo(prevVideo.id)}
                  title={prevVideo.name}
                >
                  Prev
                </Button>
              )}
              <Button
                type="button"
                aria-label="Back 10 seconds"
                onClick={() => skip(-10)}
              >
                -10s
              </Button>
              <Button
                type="button"
                aria-label="Forward 10 seconds"
                onClick={() => skip(10)}
              >
                +10s
              </Button>
              {nextVideo && onNavigateVideo && (
                <Button
                  type="button"
                  onClick={() => onNavigateVideo(nextVideo.id)}
                  title={nextVideo.name}
                >
                  Next
                </Button>
              )}
            </div>
            <Select
              label="Speed"
              value={String(speed)}
              options={[0.75, 1, 1.25, 1.5, 2].map((rate) => ({
                value: String(rate),
                label: `${rate}×`,
              }))}
              onChange={(event) => applySpeed(Number(event.target.value))}
            />
            {(videoTracks?.subtitles?.options.some((track) => track.supported) ||
              externalSubtitles.length > 0) && (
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
                    .map((track) => ({
                      value: String(track.index),
                      label: track.label,
                    })),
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
                      current
                        ? {
                            ...current,
                            subtitleIndex: -1,
                            subtitlesLoading: false,
                            subtitleError: "",
                          }
                        : current,
                    );
                    applyExternalSubtitleSelection(extId);
                  } else {
                    const subtitleIndex = Number(raw);
                    applyExternalSubtitleSelection("");
                    setEmbeddedTracks((current) =>
                      current
                        ? {
                            ...current,
                            subtitleIndex,
                            subtitlesLoading: false,
                            subtitleError: "",
                          }
                        : current,
                    );
                    videoTracks?.subtitles?.select(subtitleIndex);
                  }
                }}
              />
            )}
            <Button
              type="button"
              onClick={() => subtitlePickerRef.current?.click()}
            >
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
              <div
                className="pw-video-volume"
                role="group"
                aria-label="Audio controls"
              >
                <IconButton
                  type="button"
                  label={audioVolume.muted ? "Unmute audio" : "Mute audio"}
                  onClick={audioControls.toggleMute}
                >
                  {audioVolume.muted ? (
                    <VolumeX size={18} aria-hidden="true" />
                  ) : (
                    <Volume2 size={18} aria-hidden="true" />
                  )}
                </IconButton>
                <label>
                  <span>Volume</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={
                      audioVolume.muted ? 0 : Math.round(audioVolume.level * 100)
                    }
                    onChange={(event) =>
                      audioControls.setVolume(Number(event.target.value) / 100)
                    }
                  />
                </label>
              </div>
            )}
            {videoTracks?.resumeAudio &&
              ["needs-gesture", "error"].includes(videoTracks.audioStatus) && (
                <Button type="button" onClick={videoTracks.resumeAudio}>
                  {videoTracks.audioStatus === "error"
                    ? "Retry audio"
                    : "Enable audio"}
                </Button>
              )}
          </div>
        )}

        {ready &&
          playbackMode === "native" &&
          (videoError ||
            !videoTracks?.audioScanned ||
            videoTracks?.subtitleScanning ||
            videoTracks?.subtitlesLoading ||
            videoTracks?.trackError ||
            videoTracks?.audioError ||
            videoTracks?.subtitleError ||
            videoTracks?.subtitles?.options.some((track) => !track.supported)) && (
            <div className="pw-video-feedback">
              {videoError && (
                <p className="pw-error" role="alert">
                  {videoError.code === 4
                    ? "This browser could not play the video format."
                    : "The video stream stopped. Reload the video to try again."}
                </p>
              )}
              {(!videoTracks?.audioScanned || videoTracks?.subtitleScanning) && (
                <p className="pw-muted" role="status">
                  Checking embedded audio and subtitles…
                </p>
              )}
              {videoTracks?.subtitlesLoading && (
                <p className="pw-muted" role="status">
                  Reading subtitles…
                </p>
              )}
              {videoTracks?.subtitleError &&
                videoTracks.subtitles &&
                videoTracks.subtitleIndex >= 0 && (
                  <Button
                    type="button"
                    onClick={() =>
                      videoTracks.subtitles.select(videoTracks.subtitleIndex)
                    }
                  >
                    Retry subtitles
                  </Button>
                )}
              {videoTracks?.subtitles?.options.some((track) => !track.supported) && (
                <p className="pw-muted">
                  Some embedded subtitle tracks use an unsupported format.
                </p>
              )}
              {(videoTracks?.trackError ||
                videoTracks?.audioError ||
                videoTracks?.subtitleError) && (
                <p className="pw-muted" role="status">
                  {videoTracks.trackError ||
                    videoTracks.audioError ||
                    videoTracks.subtitleError}
                </p>
              )}
            </div>
          )}
      </section>

      <div className="pw-video-source">
        <div className="pw-video-source-label">
          <HardDrive size={16} aria-hidden="true" />
          <span>
            {{
              opfs: "Offline copy",
              drive: "Google Drive",
              iframe: "Google Drive preview",
              local: "Device file",
              server: "Library",
              direct: "Online video",
            }[sourceKind] || "Video source"}
          </span>
          {file.sizeBytes > 0 && (
            <span className="pw-tabular">{formatFileSize(file.sizeBytes)}</span>
          )}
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
            <Button type="button" icon={FolderOpen} onClick={relinkLocalFile}>
              Relink file
            </Button>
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

/* --------------------------------------------------------------------------
   Inline Editable Document Title (reset cleanly via key={file.id})
   -------------------------------------------------------------------------- */
function StudioTitleInput({ name, onRename }) {
  const [draft, setDraft] = useState(name || "");
  return (
    <input
      className="pw-studio-title-input"
      aria-label="Document title"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const clean = draft.trim();
        if (clean && clean !== name) {
          onRename?.(clean);
        } else {
          setDraft(name || "");
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(name || "");
          e.currentTarget.blur();
        }
      }}
    />
  );
}

/* --------------------------------------------------------------------------
   Format Inspector Content for Non-DOCX/XLSX Formats
   -------------------------------------------------------------------------- */
function FormatInspectorBody({
  file,
  value,
  annotations,
  noteApi,
  mdApi,
  jsonApi,
  textApi,
  pdfApi,
  imageApi,
}) {
  if (file.type === "note") {
    const ed = noteApi?.editor;
    return (
      <>
        <InspectorSection title="Text Style">
          <div className="pw-row-wrap">
            <Button
              kind={ed?.isActive("heading", { level: 1 }) ? "primary" : ""}
              onClick={() => ed?.chain().focus().toggleHeading({ level: 1 }).run()}
            >
              H1
            </Button>
            <Button
              kind={ed?.isActive("heading", { level: 2 }) ? "primary" : ""}
              onClick={() => ed?.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              H2
            </Button>
            <Button
              kind={ed?.isActive("heading", { level: 3 }) ? "primary" : ""}
              onClick={() => ed?.chain().focus().toggleHeading({ level: 3 }).run()}
            >
              H3
            </Button>
            <Button
              kind={ed?.isActive("paragraph") ? "primary" : ""}
              onClick={() => ed?.chain().focus().setParagraph().run()}
            >
              Body
            </Button>
          </div>
          <div className="pw-row-wrap" style={{ marginTop: 8 }}>
            <IconButton
              label="Align left"
              onClick={() => ed?.chain().focus().setTextAlign("left").run()}
            >
              <AlignLeft size={15} />
            </IconButton>
            <IconButton
              label="Align center"
              onClick={() => ed?.chain().focus().setTextAlign("center").run()}
            >
              <AlignCenter size={15} />
            </IconButton>
            <IconButton
              label="Align right"
              onClick={() => ed?.chain().focus().setTextAlign("right").run()}
            >
              <AlignRight size={15} />
            </IconButton>
          </div>
        </InspectorSection>
        <InspectorSection title="Insert Blocks">
          <div className="pw-row-wrap">
            <Button
              icon={CheckSquare}
              onClick={() => ed?.chain().focus().toggleTaskList().run()}
            >
              Checklist
            </Button>
            <Button
              icon={Table}
              onClick={() =>
                ed
                  ?.chain()
                  .focus()
                  .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                  .run()
              }
            >
              Table
            </Button>
            <Button
              icon={Quote}
              onClick={() => ed?.chain().focus().toggleBlockquote().run()}
            >
              Quote
            </Button>
            <Button
              icon={ImagePlus}
              onClick={() => noteApi?.openImagePicker?.()}
            >
              Image
            </Button>
            <Button
              icon={Link2}
              onClick={() => noteApi?.openLinkModal?.()}
            >
              Link
            </Button>
          </div>
        </InspectorSection>
        <InspectorSection title="Document Info">
          <p className="pw-muted pw-tabular">
            {noteApi?.wordCount ?? 0} words · {noteApi?.charCount ?? 0} characters
          </p>
          <p className="pw-muted">
            Folder: {file.folder || "Library"} · Modified {file.modified || TODAY}
          </p>
        </InspectorSection>
      </>
    );
  }

  if (file.type === "md") {
    return (
      <>
        <InspectorSection title="Markdown Mode">
          <Segments
            items={["Rich", "Split", "Source"]}
            value={mdApi?.mode || "Split"}
            onChange={(m) => mdApi?.setMode?.(m)}
          />
        </InspectorSection>
        <InspectorSection title="Document Info">
          <p className="pw-muted pw-tabular">
            {mdApi?.words ?? 0} words · {mdApi?.chars ?? String(value || "").length} characters
          </p>
          <p className="pw-muted">
            Persists raw Markdown (.md) across Rich, Split, and Source views.
          </p>
        </InspectorSection>
      </>
    );
  }

  if (file.type === "json") {
    return (
      <>
        <InspectorSection title="JSON Validation">
          <p className="pw-muted">
            {jsonApi?.validation?.valid
              ? "Valid JSON structure."
              : jsonApi?.validation?.text || "Syntax error."}
          </p>
          <div className="pw-row-wrap" style={{ marginTop: 8 }}>
            <Button
              disabled={!jsonApi?.validation?.valid}
              onClick={() => jsonApi?.applyTransform?.("format")}
            >
              Format (2 spaces)
            </Button>
            <Button
              disabled={!jsonApi?.validation?.valid}
              onClick={() => jsonApi?.applyTransform?.("minify")}
            >
              Minify
            </Button>
            <Button
              disabled={!jsonApi?.validation?.valid}
              onClick={() => jsonApi?.applyTransform?.("sort")}
            >
              Sort keys
            </Button>
          </div>
        </InspectorSection>
        <InspectorSection title="Editor Options">
          <div className="pw-row-wrap">
            <Button
              kind={jsonApi?.wrap ? "primary" : ""}
              onClick={() => jsonApi?.setWrap?.((v) => !v)}
            >
              Word wrap
            </Button>
            <Button
              kind={jsonApi?.lines ? "primary" : ""}
              onClick={() => jsonApi?.setLines?.((v) => !v)}
            >
              Line numbers
            </Button>
            <Button icon={Search} onClick={() => jsonApi?.openFind?.()}>
              Find & Replace
            </Button>
          </div>
        </InspectorSection>
      </>
    );
  }

  if (["txt", "srt", "vtt", "sub", "ass", "ssa"].includes(file.type)) {
    return (
      <>
        <InspectorSection title="Editor Options">
          <div className="pw-row-wrap">
            <Button
              kind={textApi?.wrap ? "primary" : ""}
              onClick={() => textApi?.setWrap?.((v) => !v)}
            >
              Word wrap
            </Button>
            <Button
              kind={textApi?.lines ? "primary" : ""}
              onClick={() => textApi?.setLines?.((v) => !v)}
            >
              Line numbers
            </Button>
            <Button icon={Search} onClick={() => textApi?.openFind?.()}>
              Find & Replace
            </Button>
          </div>
        </InspectorSection>
        <InspectorSection title="Document Info">
          <p className="pw-muted pw-tabular">
            {textApi?.lineCount ?? 1} lines · {textApi?.wordCount ?? 0} words ·{" "}
            {textApi?.charCount ?? 0} chars
          </p>
        </InspectorSection>
      </>
    );
  }

  if (file.type === "pdf") {
    return (
      <>
        <InspectorSection title="Page & Annotations">
          <div className="pw-row-wrap">
            <Button onClick={() => pdfApi?.toggleHighlight?.()}>
              {pdfApi?.highlight ? "Remove highlight" : "Highlight page"}
            </Button>
            <Button icon={PenTool} onClick={() => pdfApi?.openSigning?.()}>
              {pdfApi?.signature ? "Update signature" : "Sign PDF"}
            </Button>
          </div>
          <Select
            label="Stamp"
            value={pdfApi?.stamp || "None"}
            options={["None", "APPROVED", "DRAFT", "CONFIDENTIAL", "REVIEWED", "FINAL"]}
            onChange={(e) => pdfApi?.setStamp?.(e.target.value)}
          />
          <Select
            label="Zoom"
            value={String(pdfApi?.zoom || 100)}
            options={[50, 75, 100, 125, 150, 200].map((z) => ({
              value: String(z),
              label: `${z}%`,
            }))}
            onChange={(e) => pdfApi?.setZoom?.(Number(e.target.value))}
          />
        </InspectorSection>
        <InspectorSection title={`Notes (${pdfApi?.comments?.length || 0})`}>
          {(pdfApi?.comments || []).length === 0 ? (
            <p className="pw-muted">No annotations yet.</p>
          ) : (
            (pdfApi?.comments || []).map((c, idx) => (
              <div key={idx} className="pw-pdf-comment">
                <span>Page 1</span>
                <p>{c}</p>
              </div>
            ))
          )}
        </InspectorSection>
      </>
    );
  }

  if (file.type === "image") {
    return (
      <>
        <InspectorSection title="Adjustments">
          <div className="pw-row-wrap">
            <Button icon={RotateCw} onClick={() => imageApi?.rotate90?.()}>
              Rotate 90°
            </Button>
            <Button
              kind={imageApi?.grayscale ? "primary" : ""}
              onClick={() => imageApi?.toggleGrayscale?.()}
            >
              {imageApi?.grayscale ? "Color" : "Grayscale"}
            </Button>
            <Button
              kind={imageApi?.compareMode ? "primary" : ""}
              onClick={() => imageApi?.setCompareMode?.((v) => !v)}
            >
              Compare
            </Button>
            <Button icon={Undo2} onClick={() => imageApi?.resetAll?.()}>
              Reset
            </Button>
          </div>
          <Select
            label="Brightness"
            value={String(imageApi?.brightness || 100)}
            options={[75, 90, 100, 110, 125].map((b) => ({
              value: String(b),
              label: `${b}%`,
            }))}
            onChange={(e) => imageApi?.setBrightness?.(Number(e.target.value))}
          />
        </InspectorSection>
        <InspectorSection title="Caption">
          <Field
            label="Annotation text"
            value={imageApi?.annotation || ""}
            onChange={(e) => imageApi?.setAnnotation?.(e.target.value)}
          />
          <Button kind="primary" onClick={() => imageApi?.downloadEditedImage?.()}>
            Download edited image
          </Button>
        </InspectorSection>
      </>
    );
  }

  return (
    <InspectorSection title="File Details">
      <p className="pw-muted">
        Format: {String(file.type || "file").toUpperCase()} · Folder:{" "}
        {file.folder || "Library"}
      </p>
      <p className="pw-muted">
        Bookmarks: {Array.isArray(annotations?.bookmarks) ? annotations.bookmarks.length : 0}
      </p>
    </InspectorSection>
  );
}

const EMPTY_ANNOTATIONS = Object.freeze({});

/* --------------------------------------------------------------------------
   Main Unified Editors Studio Shell
   -------------------------------------------------------------------------- */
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
    assistant,
    setAssistant,
    bringDocumentsToAssistant,
    backgroundDownloads,
    startBackgroundFileDownload,
    cancelBackgroundDownload,
  } = useStore();
  const navigate = useNavigate();
  const file = (data?.files || []).find((f) => f.id === id && !f.deleted);

  const [closing, setClosing] = useState(null);
  const [closingMode, setClosingMode] = useState("tab"); // "tab" | "back"
  const [conflict, setConflict] = useState(false);
  const [history, setHistory] = useState(false);
  const [annotationDrafts, setAnnotationDrafts] = useState({});

  // Single unified right-hand inspector state coordinated with Store.assistant (⌘J / Escape / mobile nav)
  const [formatOpen, setFormatOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Child studio API handles for Format Inspector bindings
  const [noteApi, setNoteApi] = useState(null);
  const [mdApi, setMdApi] = useState(null);
  const [jsonApi, setJsonApi] = useState(null);
  const [textApi, setTextApi] = useState(null);
  const [pdfApi, setPdfApi] = useState(null);
  const [imageApi, setImageApi] = useState(null);

  const inspectorOpen = formatOpen;
  const assistantOpen = Boolean(assistant);

  const openInspector = useCallback(() => {
    setFormatOpen(true);
  }, []);

  const closeInspector = useCallback(() => {
    setFormatOpen(false);
  }, []);

  const toggleAssistant = useCallback(() => {
    if (assistant) {
      setAssistant(null);
    } else if (file) {
      bringDocumentsToAssistant([file.id], "max");
    } else {
      setAssistant("max");
    }
  }, [assistant, file, bringDocumentsToAssistant, setAssistant]);

  useEffect(() => {
    if (file) {
      setOpenDocs((prev) =>
        prev.includes(file.id) ? prev : [...prev, file.id],
      );
    }
  }, [file, setOpenDocs]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onInspectorSync = () => setFormatOpen(false);
    const onEscape = (e) => {
      if (e.key === "Escape") {
        setFormatOpen(false);
        setExportMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    const onDocClick = () => {
      setExportMenuOpen(false);
      setMoreMenuOpen(false);
    };
    window.addEventListener("pw:editor-inspector-sync", onInspectorSync);
    window.addEventListener("keydown", onEscape);
    window.addEventListener("click", onDocClick);
    return () => {
      window.removeEventListener("pw:editor-inspector-sync", onInspectorSync);
      window.removeEventListener("keydown", onEscape);
      window.removeEventListener("click", onDocClick);
    };
  }, []);

  const save = useCallback(
    (doc = file) => {
      if (!doc) return;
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
          data.settings?.syncEnabled &&
          !data.settings?.offline &&
          data.settings?.mode === "Automatic"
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
    },
    [
      file,
      drafts,
      annotationDrafts,
      update,
      serverConnected,
      data.settings,
      setDrafts,
    ],
  );

  useEffect(() => {
    if (!file || typeof window === "undefined") return undefined;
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
  }, [file, drafts, annotationDrafts, save, notify]);

  const change = useCallback(
    (next) => {
      setDrafts((prev) => ({ ...prev, [id]: next }));
    },
    [id, setDrafts],
  );

  const changeAnnotations = useCallback(
    (nextAnnot) => {
      setAnnotationDrafts((prev) => ({ ...prev, [id]: nextAnnot }));
    },
    [id],
  );

  if (!file) {
    return (
      <Empty
        title="This document isn’t available."
        text="It may have been removed or was only available in a previous session."
      >
        <Button onClick={() => navigate("/workspace/app-drive")}>
          Back to Library
        </Button>
      </Empty>
    );
  }

  if (file.type === "drive-link") {
    return (
      <Empty title={file.name} text="This file is linked from Google Drive.">
        <a
          className="pw-btn"
          href={`https://drive.google.com/open?id=${encodeURIComponent(
            file.annotations?.driveFileId || "",
          )}`}
          target="_blank"
          rel="noreferrer"
        >
          Open in Google Drive
        </a>
        <Button
          onClick={() => {
            const folder = file.folder
              ? `?${new URLSearchParams({ folder: file.folder })}`
              : "";
            navigate(`/workspace/app-drive${folder}`);
          }}
        >
          Back to Library
        </Button>
      </Empty>
    );
  }

  const value = drafts[id] ?? file.content;
  const activeAnnotations =
    annotationDrafts[id] ?? file.annotations ?? EMPTY_ANNOTATIONS;
  const dirty =
    (drafts[id] !== undefined && drafts[id] !== file.content) ||
    annotationDrafts[id] !== undefined;

  function getLibraryReturnPath(targetDoc = file) {
    const folder = targetDoc?.folder
      ? `?${new URLSearchParams({ folder: targetDoc.folder })}`
      : "";
    return `/workspace/app-drive${folder}`;
  }

  function closeDoc(docId, discard = false, forceLibrary = false) {
    const targetDoc = data.files.find((f) => f.id === docId);
    const hasUnsaved =
      (drafts[docId] !== undefined && drafts[docId] !== targetDoc?.content) ||
      annotationDrafts[docId] !== undefined;
    if (!discard && hasUnsaved) {
      setClosingMode(forceLibrary ? "back" : "tab");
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
    if (forceLibrary) {
      navigate(getLibraryReturnPath(targetDoc));
    } else if (id === docId) {
      navigate(
        next.length
          ? "/workspace/editor/" + next.at(-1)
          : getLibraryReturnPath(targetDoc),
      );
    }
    setClosing(null);
    setClosingMode("tab");
  }

  function handleExport(format) {
    if (format === "print") {
      if (typeof window !== "undefined") window.print();
      return;
    }
    const baseName = String(file.name || "document").replace(/\.[^.]+$/, "");
    if (
      format === "docx" ||
      (file.type === "docx" && !format)
    ) {
      if (format === "docx") {
        const html =
          file.type === "md" ? markdownToHtml(String(value || "")) : String(value || "");
        const buf = exportDocxBuffer({
          html,
          title: file.name,
          pageSetup: activeAnnotations,
        });
        triggerBinaryDownload(
          `${baseName}.docx`,
          buf,
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        );
        notify("Exported DOCX downloaded");
        return;
      }
      const htmlDoc = exportHtmlDocument({
        html: String(value || ""),
        title: file.name,
        pageSetup: activeAnnotations,
      });
      download(`${baseName}.html`, htmlDoc, "text/html");
      notify("Exported HTML downloaded");
      return;
    }

    if (format === "xlsx") {
      const buf = exportXlsxBuffer(value, evaluateFormula);
      triggerBinaryDownload(
        `${baseName}.xlsx`,
        buf,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      notify("Exported XLSX downloaded");
      return;
    }

    if (
      format === "csv" ||
      ((file.type === "xlsx" || file.type === "csv") && !format)
    ) {
      const wb = parseWorkbook(value, file.type === "csv");
      const rows = wb.sheets[wb.activeSheet] || Object.values(wb.sheets)[0] || [];
      const evaluated = rows.map((r) =>
        r.map((cell) => String(evaluateFormula(cell, rows) ?? "")),
      );
      download(`${baseName}.csv`, serializeCsv(evaluated), "text/csv");
      notify("Exported CSV downloaded");
      return;
    }

    if (format === "html" || (file.type === "note" && !format)) {
      const htmlBody =
        file.type === "md" ? markdownToHtml(String(value || "")) : String(value || "");
      const htmlDoc = exportHtmlDocument({
        html: htmlBody,
        title: file.name,
        pageSetup: activeAnnotations,
      });
      download(`${baseName}.html`, htmlDoc, "text/html");
      notify("Exported HTML downloaded");
      return;
    }

    if (file.type === "image" || file.type === "pdf" || file.type === "video") {
      if (format === "annotations") {
        download(
          `${baseName}-annotations.json`,
          JSON.stringify(activeAnnotations, null, 2),
          "application/json",
        );
        notify("Annotations exported");
        return;
      }
      if (file.url && typeof document !== "undefined") {
        const a = document.createElement("a");
        a.href = file.url;
        a.download = file.originalName || file.name;
        a.click();
      } else if (file.storageKey && serverConnected && typeof window !== "undefined") {
        window.open(`/api/v1/files/${file.id}/download`, "_blank");
      } else {
        download(
          `${baseName}-annotations.json`,
          JSON.stringify(activeAnnotations, null, 2),
          "application/json",
        );
      }
      notify("Exported copy downloaded");
      return;
    }

    download(`${baseName}.${file.type || "txt"}`, String(value ?? ""));
    notify("Exported copy downloaded");
  }

  const isVideo = file.type === "video";
  const isDocsStudio =
    file.type === "docx" || file.type === "xlsx" || file.type === "csv";
  const syncLabel =
    serverConnected && !data.settings?.offline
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
    navigate(
      (fullscreen ? "/workspace/fullscreen/" : "/workspace/editor/") + copy.id,
    );
  }

  function handleBack() {
    if (dirty) {
      setClosingMode("back");
      setClosing(file.id);
    } else {
      navigate(getLibraryReturnPath(file));
    }
  }

  function handleRename(nextName) {
    update("files", file.id, { name: nextName }, "Document renamed");
  }

  function handleToggleFavorite() {
    update(
      "files",
      file.id,
      { favorite: !file.favorite },
      file.favorite ? "Favorite removed" : "Document favorited",
    );
  }

  function handleTrash() {
    update("files", file.id, { deleted: true }, "Moved to Trash");
    navigate("/workspace/app-drive");
  }

  const delegatedProps = {
    file,
    value,
    onChange: change,
    annotations: activeAnnotations,
    onAnnotate: changeAnnotations,
    csv: file.type === "csv",
    parseWorkbook,
    evaluateFormula,
    dirty,
    syncLabel,
    fullscreen,
    onToggleFullscreen: toggleFullscreen,
    onBack: handleBack,
    onSave: () => save(),
    onRename: handleRename,
    onToggleFavorite: handleToggleFavorite,
    onOpenHistory: () => setHistory(true),
    onOpenCompare: () => setConflict(true),
    onExport: handleExport,
    onDuplicate: handleDuplicate,
    onTrash: handleTrash,
    inspectorOpen,
    assistantOpen,
    onOpenInspector: openInspector,
    onCloseInspector: closeInspector,
    onToggleAssistant: toggleAssistant,
    onAskMax: toggleAssistant,
  };

  return (
    <div
      className={`pw-studio-shell${isVideo ? " pw-editor-video" : ""}${
        isDocsStudio ? " pw-editor-studio" : ""
      }${fullscreen ? " is-fullscreen focus" : ""}`}
    >
      {!fullscreen && openDocs.length > 1 && (
        <div
          className="pw-studio-tabs pw-doc-tabs"
          role="group"
          aria-label="Open documents"
        >
          {openDocs.map((docId) => {
            const doc = data.files.find((f) => f.id === docId);
            if (!doc) return null;
            const isDirty =
              (drafts[docId] !== undefined && drafts[docId] !== doc.content) ||
              annotationDrafts[docId] !== undefined;
            return (
              <div
                className={`pw-studio-tab ${docId === id ? "active" : ""}`}
                key={docId}
              >
                <button
                  type="button"
                  className="pw-doc-tab-open"
                  aria-current={docId === id ? "page" : undefined}
                  title={doc.name}
                  onClick={() => navigate("/workspace/editor/" + docId)}
                >
                  <span className="pw-doc-tab-name">{doc.name}</span>
                  <small>{String(doc.type || "note").toUpperCase()}</small>
                  {isDirty && (
                    <span
                      className="pw-doc-tab-dirty"
                      role="img"
                      aria-label="Unsaved changes"
                    />
                  )}
                </button>
                <IconButton
                  type="button"
                  className="pw-studio-tab-close pw-doc-tab-close"
                  label={`Close ${doc.name}`}
                  onClick={() => closeDoc(docId)}
                >
                  <X size={13} />
                </IconButton>
              </div>
            );
          })}
        </div>
      )}

      {!isDocsStudio && (
        <header className="pw-studio-topbar">
          <div className="pw-studio-topbar-left">
            <IconButton label="Back to Library" onClick={handleBack}>
              <ArrowLeft size={17} />
            </IconButton>
            <span className="pw-studio-format-badge">
              {String(file.type || "note").toUpperCase()}
            </span>
            <StudioTitleInput
              key={`${file.id}:${file.name}`}
              name={file.name}
              onRename={handleRename}
            />
            <IconButton
              label={file.favorite ? "Remove favorite" : "Favorite document"}
              className={file.favorite ? "pw-star-active" : ""}
              onClick={handleToggleFavorite}
            >
              <Star size={15} fill={file.favorite ? "currentColor" : "none"} />
            </IconButton>
            <span className="pw-studio-save-pill" title={syncLabel}>
              <span
                className={`pw-studio-save-dot${dirty ? " dirty" : ""}`}
                aria-hidden="true"
              />
              <span>{dirty ? "Unsaved" : syncLabel}</span>
            </span>
          </div>

          <div className="pw-studio-topbar-right">
            <Button
              kind="primary"
              icon={Save}
              onClick={() => save()}
              disabled={!dirty}
            >
              Save
            </Button>

            <div className="pw-studio-more-wrap">
              <Button
                icon={Download}
                aria-expanded={exportMenuOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  setExportMenuOpen((v) => !v);
                  setMoreMenuOpen(false);
                }}
              >
                Export
              </Button>
              {exportMenuOpen && (
                <div
                  className="pw-studio-menu-pop"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                >
                  {(file.type === "note" || file.type === "md") && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        className="pw-studio-menu-item"
                        onClick={() => {
                          setExportMenuOpen(false);
                          handleExport("html");
                        }}
                      >
                        Export HTML (.html)
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="pw-studio-menu-item"
                        onClick={() => {
                          setExportMenuOpen(false);
                          handleExport("docx");
                        }}
                      >
                        Export DOCX (.docx)
                      </button>
                      {file.type === "md" && (
                        <button
                          type="button"
                          role="menuitem"
                          className="pw-studio-menu-item"
                          onClick={() => {
                            setExportMenuOpen(false);
                            handleExport("md");
                          }}
                        >
                          Export Markdown (.md)
                        </button>
                      )}
                    </>
                  )}
                  {!["note", "md"].includes(file.type) && (
                    <button
                      type="button"
                      role="menuitem"
                      className="pw-studio-menu-item"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExport();
                      }}
                    >
                      Download .{file.type}
                    </button>
                  )}
                  {(file.type === "pdf" || file.type === "image") && (
                    <button
                      type="button"
                      role="menuitem"
                      className="pw-studio-menu-item"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExport("annotations");
                      }}
                    >
                      Export annotations (.json)
                    </button>
                  )}
                  <hr className="pw-gdoc-menu-div" />
                  <button
                    type="button"
                    role="menuitem"
                    className="pw-studio-menu-item"
                    onClick={() => {
                      setExportMenuOpen(false);
                      handleExport("print");
                    }}
                  >
                    <span className="pw-gdoc-menu-item-left">
                      <Printer size={14} aria-hidden="true" />
                      <span>Print / PDF</span>
                    </span>
                    <kbd>⌘P</kbd>
                  </button>
                </div>
              )}
            </div>

            <div className="pw-studio-more-wrap">
              <IconButton
                label="More document options"
                aria-expanded={moreMenuOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  setMoreMenuOpen((v) => !v);
                  setExportMenuOpen(false);
                }}
              >
                <MoreHorizontal size={17} />
              </IconButton>
              {moreMenuOpen && (
                <div
                  className="pw-studio-menu-pop"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="pw-studio-menu-item"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setHistory(true);
                    }}
                  >
                    <span className="pw-gdoc-menu-item-left">
                      <Clock size={14} aria-hidden="true" />
                      <span>
                        Version history ({file.versions?.length || 0})
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pw-studio-menu-item"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setConflict(true);
                    }}
                  >
                    <span className="pw-gdoc-menu-item-left">
                      <SlidersHorizontal size={14} aria-hidden="true" />
                      <span>Compare versions</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pw-studio-menu-item"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleDuplicate();
                    }}
                  >
                    <span className="pw-gdoc-menu-item-left">
                      <Copy size={14} aria-hidden="true" />
                      <span>Duplicate</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pw-studio-menu-item"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      toggleFullscreen();
                    }}
                  >
                    <span className="pw-gdoc-menu-item-left">
                      {fullscreen ? (
                        <Minimize2 size={14} aria-hidden="true" />
                      ) : (
                        <Maximize2 size={14} aria-hidden="true" />
                      )}
                      <span>{fullscreen ? "Exit Fullscreen" : "Fullscreen"}</span>
                    </span>
                  </button>
                  <hr className="pw-gdoc-menu-div" />
                  <button
                    type="button"
                    role="menuitem"
                    className="pw-studio-menu-item danger"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleTrash();
                    }}
                  >
                    <span className="pw-gdoc-menu-item-left">
                      <Trash2 size={14} aria-hidden="true" />
                      <span>Move to Trash</span>
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div
              className="pw-studio-inspector-tabs"
              role="group"
              aria-label="Inspector and Folio AI controls"
            >
              <button
                type="button"
                className={`pw-studio-inspector-tab ${
                  inspectorOpen ? "active" : ""
                }`}
                onClick={() =>
                  inspectorOpen ? closeInspector() : openInspector()
                }
              >
                Format
              </button>
              <button
                type="button"
                className={`pw-studio-inspector-tab ${
                  assistantOpen ? "active" : ""
                }`}
                onClick={toggleAssistant}
              >
                <Sparkles size={13} />
                <span>Folio AI</span>
                <kbd className="pw-kbd">⌘J</kbd>
              </button>
            </div>
          </div>
        </header>
      )}

      {file.type === "docx" ? (
        <DocxDocsEditor key={id} {...delegatedProps} />
      ) : file.type === "xlsx" || file.type === "csv" ? (
        <XlsxSheetsEditor key={id} {...delegatedProps} />
      ) : (
        <div className="pw-studio-workspace">
          <div className="pw-studio-canvas">
            {file.type === "note" ? (
              <NoteStudio
                key={id}
                value={value}
                onChange={change}
                onReadyApi={setNoteApi}
              />
            ) : file.type === "md" ? (
              <MarkdownStudio
                key={id}
                value={value}
                onChange={change}
                onReadyApi={setMdApi}
              />
            ) : file.type === "json" ? (
              <JsonStudio
                key={id}
                value={value}
                onChange={change}
                onReadyApi={setJsonApi}
              />
            ) : ["txt", "srt", "vtt", "sub", "ass", "ssa"].includes(file.type) ? (
              <PlainTextStudio
                key={id}
                fileType={file.type}
                value={value}
                onChange={change}
                onReadyApi={setTextApi}
              />
            ) : file.type === "pdf" ? (
              <PDFStudio
                key={id}
                file={file}
                annotations={activeAnnotations}
                onAnnotate={changeAnnotations}
                serverConnected={serverConnected}
                onReadyApi={setPdfApi}
              />
            ) : file.type === "video" ? (
              <VideoPlayer
                key={id}
                file={file}
                annotations={activeAnnotations}
                onAnnotate={changeAnnotations}
                serverConnected={serverConnected}
                offline={data.settings?.offline}
                driveConnected={
                  file.annotations?.driveAccountKey
                    ? Boolean(data.connections?.[file.annotations.driveAccountKey])
                    : Boolean(data.connections?.drive)
                }
                notify={notify}
                siblingFiles={(data.files || []).filter(
                  (f) => !f.deleted && f.folder === file.folder && f.id !== file.id,
                )}
                backgroundDownloads={backgroundDownloads}
                startBackgroundFileDownload={startBackgroundFileDownload}
                cancelBackgroundDownload={cancelBackgroundDownload}
                onSubtitleSaved={(subId, text) =>
                  update("files", subId, { content: text }, "")
                }
                onNavigateVideo={(targetId) =>
                  navigate(`/workspace/editor/${targetId}`)
                }
              />
            ) : (
              <ImageStudio
                key={id}
                file={file}
                annotations={activeAnnotations}
                onAnnotate={changeAnnotations}
                serverConnected={serverConnected}
                onReadyApi={setImageApi}
              />
            )}
          </div>

          {inspectorOpen && (
            <>
              <div
                className="pw-studio-inspector-backdrop"
                onClick={closeInspector}
                aria-hidden="true"
              />
              <aside
                className="pw-studio-inspector"
                aria-label="Studio Inspector"
              >
                <div className="pw-studio-inspector-head">
                  <strong style={{ fontSize: "13px", fontWeight: 600 }}>Format</strong>
                  <IconButton label="Close inspector" onClick={closeInspector}>
                    <X size={16} />
                  </IconButton>
                </div>
                <div className="pw-studio-inspector-body">
                  <FormatInspectorBody
                    file={file}
                    value={value}
                    annotations={activeAnnotations}
                    noteApi={noteApi}
                    mdApi={mdApi}
                    jsonApi={jsonApi}
                    textApi={textApi}
                    pdfApi={pdfApi}
                    imageApi={imageApi}
                  />
                </div>
              </aside>
            </>
          )}
        </div>
      )}

      {closing && (
        <Modal title="Keep your changes?" onClose={() => setClosing(null)}>
          <p>
            This document has an unsaved draft. Choose what to keep before
            closing.
          </p>
          <div className="pw-form-actions">
            <Button onClick={() => setClosing(null)}>Cancel</Button>
            <Button
              onClick={() => closeDoc(closing, true, closingMode === "back")}
            >
              Discard draft
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                save(data.files.find((f) => f.id === closing));
                closeDoc(closing, true, closingMode === "back");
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
              <pre>{String(file.content || "").slice(0, 1500)}</pre>
            </section>
            <section>
              <h3>Current draft</h3>
              <pre>{String(value || "").slice(0, 1500)}</pre>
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
