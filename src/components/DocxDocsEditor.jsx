import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, Extension, Node, useEditor } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style/text-style";
import Color from "@tiptap/extension-text-style/color";
import FontFamily from "@tiptap/extension-text-style/font-family";
import FontSize from "@tiptap/extension-text-style/font-size";
import LineHeight from "@tiptap/extension-text-style/line-height";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import {
  Table as TiptapTable,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions/placeholder";
import { CharacterCount } from "@tiptap/extensions/character-count";
import Typography from "@tiptap/extension-typography";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  CheckSquare,
  ChevronDown,
  Clock,
  Code,
  Copy,
  Download,
  Eraser,
  FilePlus2,
  FileText,
  Highlighter,
  ImagePlus,
  Italic,
  Keyboard,
  Link2,
  List,
  ListOrdered,
  Lock,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  MoreVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Printer,
  Quote,
  Redo2,
  Ruler,
  Save,
  Search,
  SeparatorHorizontal,
  SlidersHorizontal,
  Sparkles,
  Star,
  Strikethrough,
  Table,
  Trash2,
  Underline,
  Undo2,
  Unlock,
  X,
} from "lucide-react";
import {
  Button,
  Field,
  IconButton,
  InspectorSection,
  Modal,
  Segments,
  Select,
  Toggle,
} from "./ui";
import {
  PAGE_GAP_PX,
  getPageDimensions,
  paginateBlocks,
  resolveMargins,
} from "../lib/editors/pageMetrics.js";
import { DEFAULT_PAGE_SETUP } from "../lib/editors/docxCodec.js";

const TEXT_COLORS = [
  { label: "Default", value: "" },
  { label: "Ink", value: "#15171c" },
  { label: "Slate", value: "#566074" },
  { label: "Blue", value: "#007aff" },
  { label: "Teal", value: "#108a6e" },
  { label: "Amber", value: "#c76b1e" },
  { label: "Red", value: "#d92d20" },
  { label: "Purple", value: "#7c3aed" },
];

const HIGHLIGHT_COLORS = [
  { label: "None", value: "" },
  { label: "Butter", value: "#fef08a" },
  { label: "Mint", value: "#bbf7d0" },
  { label: "Sky", value: "#bfdbfe" },
  { label: "Peach", value: "#fed7aa" },
  { label: "Rose", value: "#fecdd3" },
  { label: "Lavender", value: "#e9d5ff" },
];

const FONT_FAMILIES = [
  { label: "System Body", value: "var(--font-body)" },
  { label: "SF Pro / Inter", value: '"Inter", -apple-system, sans-serif' },
  { label: "DM Sans", value: '"DM Sans", sans-serif' },
  { label: "Plus Jakarta", value: '"Plus Jakarta Sans", sans-serif' },
  { label: "Manrope", value: '"Manrope", sans-serif' },
  { label: "IBM Plex Sans", value: '"IBM Plex Sans", sans-serif' },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Monospace", value: "var(--font-mono)" },
];

const paginationPluginKey = new PluginKey("pwDocPagination");

const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  priority: 1000,

  parseHTML() {
    return [
      { tag: 'hr[data-page-break="true"]' },
      { tag: "hr.pw-doc-page-break" },
      { tag: "hr.pw-page-break" },
    ];
  },

  renderHTML() {
    return ["hr", { "data-page-break": "true", class: "pw-doc-page-break" }];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ chain }) =>
          chain()
            .insertContent([{ type: "pageBreak" }, { type: "paragraph" }])
            .run(),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () => this.editor.commands.insertPageBreak(),
    };
  },
});

const PaginationExtension = Extension.create({
  name: "pwDocPagination",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: paginationPluginKey,
        state: {
          init: () => ({
            breaks: [],
            pageless: false,
            signature: "",
          }),
          apply(tr, prev) {
            const meta = tr.getMeta(paginationPluginKey);
            if (meta) return meta;
            return prev;
          },
        },
        props: {
          decorations(state) {
            const pluginState = paginationPluginKey.getState(state);
            if (!pluginState || pluginState.pageless || !pluginState.breaks.length) {
              return DecorationSet.empty;
            }
            const breakMap = new Map();
            for (const item of pluginState.breaks) {
              breakMap.set(item.index, item.spacerHeight);
            }
            const decorations = [];
            state.doc.forEach((node, offset, index) => {
              const spacerHeight = breakMap.get(index);
              if (spacerHeight === undefined) return;
              decorations.push(
                Decoration.widget(
                  offset,
                  () => {
                    const el = document.createElement("div");
                    el.className = "pw-pm-page-spacer";
                    el.setAttribute("data-pm-spacer", "true");
                    el.setAttribute("aria-hidden", "true");
                    el.style.height = `${spacerHeight}px`;
                    el.style.marginTop = "0";
                    el.style.marginBottom = "0";
                    return el;
                  },
                  {
                    side: -1,
                    key: `pw-spacer-${index}-${spacerHeight}`,
                    ignoreMutation: () => true,
                  },
                ),
              );
              decorations.push(
                Decoration.node(offset, offset + node.nodeSize, {
                  "data-print-break": "true",
                }),
              );
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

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

function SelectionBubble({ editor, readOnly, onOpenLink }) {
  if (!editor || readOnly || typeof window === "undefined") return null;
  const { from, to, empty } = editor.state.selection;
  if (empty || from === to) return null;

  let left;
  let top;
  try {
    const start = editor.view.coordsAtPos(from);
    const end = editor.view.coordsAtPos(to);
    left = Math.max(
      150,
      Math.min(window.innerWidth - 150, (start.left + end.left) / 2),
    );
    top = Math.max(58, Math.min(start.top, end.top));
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

function countWordsInHtml(html) {
  const plain = String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain ? plain.split(/\s+/).length : 0;
}

function collectTextMatches(doc, query) {
  if (!doc || !query) return [];
  const matches = [];
  const needle = query;
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    let idx = node.text.indexOf(needle);
    while (idx !== -1) {
      matches.push({ from: pos + idx, to: pos + idx + needle.length });
      idx = node.text.indexOf(needle, idx + Math.max(1, needle.length));
    }
  });
  return matches;
}

export default function DocxDocsEditor({
  file,
  value,
  onChange,
  annotations = {},
  onAnnotate,
  dirty = false,
  syncLabel = "Saved",
  fullscreen = false,
  onToggleFullscreen,
  onBack,
  onSave,
  onRename,
  onToggleFavorite,
  onOpenHistory,
  onOpenCompare,
  onExport,
  onDuplicate,
  onTrash,
  inspectorOpen = false,
  assistantOpen = false,
  onOpenInspector,
  onCloseInspector,
  onToggleAssistant,
}) {
  const imageInputRef = useRef(null);
  const pagesWrapRef = useRef(null);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth > 960 : false,
  );
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [tabMenuId, setTabMenuId] = useState(null);
  const [renamingTab, setRenamingTab] = useState(null);
  const [renameTabVal, setRenameTabVal] = useState("");
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [linkModal, setLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkLabel, setLinkLabel] = useState("");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pageCount, setPageCount] = useState(1);
  const [, setSelectionTick] = useState(0);

  // Derived page setup & settings from annotations
  const pageless = Boolean(annotations?.pageless);
  const pageSize = annotations?.pageSize || DEFAULT_PAGE_SETUP.pageSize;
  const orientation = annotations?.orientation || DEFAULT_PAGE_SETUP.orientation;
  const margins = annotations?.margins || DEFAULT_PAGE_SETUP.margins;
  const customMargins = annotations?.customMargins || DEFAULT_PAGE_SETUP.customMargins;
  const resolvedMargins = useMemo(
    () => resolveMargins(margins, customMargins),
    [margins, customMargins],
  );
  const headerText = annotations?.headerText ?? DEFAULT_PAGE_SETUP.headerText;
  const footerText = annotations?.footerText ?? DEFAULT_PAGE_SETUP.footerText;
  const showPageNumbers = annotations?.showPageNumbers ?? DEFAULT_PAGE_SETUP.showPageNumbers;
  const watermark = annotations?.watermark || DEFAULT_PAGE_SETUP.watermark;
  const showRuler = annotations?.showRuler ?? true;
  const readOnly = Boolean(annotations?.protectedDoc);
  const zoom = Number(annotations?.zoom) || 100;
  const fontFamily = annotations?.fontFamily || DEFAULT_PAGE_SETUP.fontFamily;
  const fontSize = Number(annotations?.fontSize) || DEFAULT_PAGE_SETUP.fontSize;
  const lineSpacing = String(annotations?.lineSpacing || DEFAULT_PAGE_SETUP.lineSpacing);
  const paraAfter = Number.isFinite(Number(annotations?.paraAfter))
    ? Number(annotations.paraAfter)
    : DEFAULT_PAGE_SETUP.paraAfter;

  const dims = useMemo(
    () =>
      getPageDimensions({
        pageSize,
        orientation,
        margins,
        customMargins,
        headerHeight: 36,
        footerHeight: 36,
      }),
    [pageSize, orientation, margins, customMargins],
  );

  // Derived document tabs (zero duplicate tab state / zero setState in useEffect)
  const rawDocTabs = annotations?.docTabs;
  const rawActiveTabId = annotations?.activeTabId;
  const tabs = useMemo(() => {
    if (Array.isArray(rawDocTabs) && rawDocTabs.length > 0) {
      return rawDocTabs.map((t, idx) => ({
        id: t.id || `tab-${idx + 1}`,
        title: t.title || `Tab ${idx + 1}`,
        content: typeof t.content === "string" ? t.content : "",
      }));
    }
    return [{ id: "tab-1", title: "Tab 1", content: value || "" }];
  }, [rawDocTabs, value]);

  const activeTabId = useMemo(() => {
    if (rawActiveTabId && tabs.some((t) => t.id === rawActiveTabId)) {
      return rawActiveTabId;
    }
    return tabs[0]?.id || "tab-1";
  }, [rawActiveTabId, tabs]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId],
  );

  // Refs to keep Tiptap callbacks fresh and guard external value/tab sync
  const tabsRef = useRef(tabs);
  const activeTabIdRef = useRef(activeTabId);
  const annotationsRef = useRef(annotations);
  const onChangeRef = useRef(onChange);
  const onAnnotateRef = useRef(onAnnotate);
  const dimsRef = useRef(dims);
  const pagelessRef = useRef(pageless);
  const lastEmittedHtmlRef = useRef(activeTab?.content || value || "");
  const lastSyncedTabIdRef = useRef(activeTabId);
  const lastValuePropRef = useRef(value);
  const paginationSigRef = useRef("");

  useEffect(() => {
    tabsRef.current = tabs;
    activeTabIdRef.current = activeTabId;
    annotationsRef.current = annotations;
    onChangeRef.current = onChange;
    onAnnotateRef.current = onAnnotate;
    dimsRef.current = dims;
    pagelessRef.current = pageless;
  }, [tabs, activeTabId, annotations, onChange, onAnnotate, dims, pageless]);

  const updateMeta = useCallback(
    (patch) => {
      onAnnotateRef.current?.({
        ...annotationsRef.current,
        docTabs: tabsRef.current,
        activeTabId: activeTabIdRef.current,
        ...patch,
      });
    },
    [],
  );

  const measureAndPaginate = useCallback((ed) => {
    if (!ed || !ed.view || typeof window === "undefined") return;
    const currentDims = dimsRef.current;
    const isPageless = pagelessRef.current;

    if (isPageless) {
      const sig = "pageless";
      if (paginationSigRef.current !== sig) {
        paginationSigRef.current = sig;
        const tr = ed.state.tr.setMeta(paginationPluginKey, {
          breaks: [],
          pageless: true,
          signature: sig,
        });
        ed.view.dispatch(tr);
      }
      setPageCount((prev) => (prev === 1 ? prev : 1));
      return;
    }

    const dom = ed.view.dom;
    if (!dom) return;

    const blocks = [];
    const blockChildren = Array.from(dom.children).filter(
      (el) => !el.hasAttribute("data-pm-spacer"),
    );

    const docChildCount = ed.state.doc.childCount;
    for (let i = 0; i < docChildCount; i++) {
      const node = ed.state.doc.child(i);
      const el = blockChildren[i];
      let height = 24;
      let marginTop = 0;
      if (el) {
        const rect = el.getBoundingClientRect();
        const cs = window.getComputedStyle(el);
        marginTop = Number.parseFloat(cs.marginTop) || 0;
        const marginBottom = Number.parseFloat(cs.marginBottom) || 0;
        const zoomFactor =
          el.closest(".pw-doc-pages-wrap")?.dataset?.zoomFactor
            ? Number(el.closest(".pw-doc-pages-wrap").dataset.zoomFactor) || 1
            : 1;
        height = rect.height / zoomFactor + marginTop + marginBottom;
      }
      blocks.push({
        height,
        marginTop,
        isPageBreak: node.type.name === "pageBreak",
      });
    }

    const { pages, breakBeforeIndices } = paginateBlocks(
      blocks,
      currentDims.contentHeightPx,
    );
    const nextPageCount = Math.max(1, pages.length);

    const gapHeight =
      currentDims.marginBottom +
      currentDims.footerHeight +
      PAGE_GAP_PX +
      currentDims.headerHeight +
      currentDims.marginTop;

    const breaks = [];
    for (let p = 0; p < pages.length - 1; p++) {
      const nextPageFirstIdx = pages[p + 1]?.indices?.[0];
      if (nextPageFirstIdx === undefined || !breakBeforeIndices.includes(nextPageFirstIdx)) {
        continue;
      }
      const prevUsed = pages[p].usedHeight || 0;
      const remaining = Math.max(0, currentDims.contentHeightPx - prevUsed);
      const nextBlockMarginTop = blocks[nextPageFirstIdx]?.marginTop || 0;
      const spacerHeight = Math.max(
        Math.round(gapHeight),
        Math.round(remaining + gapHeight - nextBlockMarginTop),
      );
      breaks.push({ index: nextPageFirstIdx, spacerHeight });
    }

    const sig = `paged:${nextPageCount}:${breaks.map((b) => `${b.index}=${b.spacerHeight}`).join(",")}`;
    if (paginationSigRef.current !== sig) {
      paginationSigRef.current = sig;
      const tr = ed.state.tr.setMeta(paginationPluginKey, {
        breaks,
        pageless: false,
        signature: sig,
      });
      ed.view.dispatch(tr);
    }
    setPageCount((prev) => (prev === nextPageCount ? prev : nextPageCount));
  }, []);

  const measureRef = useRef(measureAndPaginate);
  useEffect(() => {
    measureRef.current = measureAndPaginate;
  }, [measureAndPaginate]);

  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false },
      }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      LineHeight,
      TextAlign.configure({ types: ["heading", "paragraph", "blockquote"] }),
      Highlight.configure({ multicolor: true }),
      Image.configure({ allowBase64: true }),
      TiptapTable.configure({ resizable: false }),
      TableRow,
      TableCell,
      TableHeader,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: "Start writing your document…",
      }),
      CharacterCount,
      Typography,
      PageBreak,
      PaginationExtension,
    ],
    content: activeTab?.content || value || "",
    onUpdate({ editor: ed }) {
      const html = ed.getHTML();
      lastEmittedHtmlRef.current = html;
      onChangeRef.current?.(html);
      const nextTabs = tabsRef.current.map((t) =>
        t.id === activeTabIdRef.current ? { ...t, content: html } : t,
      );
      onAnnotateRef.current?.({
        ...annotationsRef.current,
        docTabs: nextTabs,
        activeTabId: activeTabIdRef.current,
      });
      if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(() => measureRef.current(ed));
      }
    },
    onSelectionUpdate() {
      setSelectionTick((n) => n + 1);
    },
    onBlur() {
      setTimeout(() => setSelectionTick((n) => n + 1), 120);
    },
  });

  // Keep editable synced with readOnly lock without recreating editor
  useEffect(() => {
    if (!editor) return;
    if (editor.isEditable !== !readOnly) {
      editor.setEditable(!readOnly);
    }
  }, [editor, readOnly]);

  // Sync external content changes (switching activeTabId or Version History restore)
  useEffect(() => {
    if (!editor) return;
    const valueChangedExternally =
      value !== lastValuePropRef.current && value !== lastEmittedHtmlRef.current;
    lastValuePropRef.current = value;

    const targetHtml =
      valueChangedExternally && activeTab?.content === lastEmittedHtmlRef.current
        ? value || ""
        : activeTab?.content ?? value ?? "";

    const tabSwitched = activeTabId !== lastSyncedTabIdRef.current;
    if (tabSwitched || targetHtml !== lastEmittedHtmlRef.current) {
      lastSyncedTabIdRef.current = activeTabId;
      lastEmittedHtmlRef.current = targetHtml;
      editor.commands.setContent(targetHtml, { emitUpdate: false });
      if (typeof requestAnimationFrame !== "undefined") {
        requestAnimationFrame(() => measureRef.current(editor));
      }
    }
  }, [editor, activeTabId, activeTab?.content, value]);

  // Observe editor DOM block heights & page setup changes for auto-pagination
  useEffect(() => {
    if (!editor || typeof window === "undefined") return undefined;
    const dom = editor.view?.dom;
    if (!dom) return undefined;

    const rafId = requestAnimationFrame(() => measureAndPaginate(editor));

    if (typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(rafId);
    }

    let pendingRaf = 0;
    const ro = new ResizeObserver(() => {
      if (pendingRaf) cancelAnimationFrame(pendingRaf);
      pendingRaf = requestAnimationFrame(() => measureAndPaginate(editor));
    });
    ro.observe(dom);

    return () => {
      cancelAnimationFrame(rafId);
      if (pendingRaf) cancelAnimationFrame(pendingRaf);
      ro.disconnect();
    };
  }, [editor, dims, pageless, zoom, fontSize, fontFamily, lineSpacing, paraAfter, measureAndPaginate]);

  // Global keyboard shortcuts & click-outside popovers
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    function closeMenus() {
      setExportMenuOpen(false);
      setMoreMenuOpen(false);
      setTabMenuId(null);
    }
    function onKeyDown(e) {
      if (e.key === "Escape") {
        closeMenus();
        setFindOpen(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") {
        e.preventDefault();
        setFindOpen((v) => !v);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    }
    window.addEventListener("click", closeMenus);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", closeMenus);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // Tab operations (writing cleanly via onAnnotate + onChange)
  function addDocTab() {
    const id = `tab-${Date.now()}`;
    const nextTab = {
      id,
      title: `Tab ${tabs.length + 1}`,
      content: `<h2>Tab ${tabs.length + 1}</h2><p></p>`,
    };
    const nextTabs = [...tabs, nextTab];
    onChange?.(nextTab.content);
    onAnnotate?.({ ...annotations, docTabs: nextTabs, activeTabId: id });
  }

  function switchDocTab(id) {
    const found = tabs.find((t) => t.id === id);
    if (!found) return;
    onChange?.(found.content || "");
    onAnnotate?.({ ...annotations, docTabs: tabs, activeTabId: id });
  }

  function duplicateDocTab(tab) {
    const id = `tab-${Date.now()}`;
    const copy = { id, title: `${tab.title} copy`, content: tab.content };
    const nextTabs = [...tabs, copy];
    onChange?.(copy.content);
    onAnnotate?.({ ...annotations, docTabs: nextTabs, activeTabId: id });
  }

  function deleteDocTab(id) {
    if (tabs.length <= 1) return;
    const nextTabs = tabs.filter((t) => t.id !== id);
    const nextActiveId = activeTabId === id ? nextTabs[0].id : activeTabId;
    const nextActive = nextTabs.find((t) => t.id === nextActiveId);
    if (nextActive) onChange?.(nextActive.content);
    onAnnotate?.({ ...annotations, docTabs: nextTabs, activeTabId: nextActiveId });
  }

  function handleImagePicked(e) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked || picked.size > 4 * 1024 * 1024 || readOnly || !editor) return;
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

  const findMatches = useMemo(() => {
    if (!editor || !findText) return [];
    return collectTextMatches(editor.state.doc, findText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, findText, activeTab?.content, value]);

  function runReplaceNext() {
    if (!editor || readOnly || !findText) return;
    const matches = collectTextMatches(editor.state.doc, findText);
    if (!matches.length) return;
    const first = matches[0];
    editor
      .chain()
      .focus()
      .insertContentAt({ from: first.from, to: first.to }, replaceText)
      .run();
  }

  function runReplaceAll() {
    if (!editor || readOnly || !findText) return;
    const matches = collectTextMatches(editor.state.doc, findText);
    if (!matches.length) return;
    const tr = editor.state.tr;
    for (let i = matches.length - 1; i >= 0; i--) {
      const m = matches[i];
      tr.insertText(replaceText, m.from, m.to);
    }
    editor.view.dispatch(tr);
  }

  const wordCount = editor
    ? editor.storage.characterCount.words()
    : countWordsInHtml(activeTab?.content || value);
  const charCount = editor
    ? editor.storage.characterCount.characters()
    : String(activeTab?.content || value || "").replace(/<[^>]*>/g, "").length;
  const totalWords = useMemo(
    () => tabs.reduce((sum, t) => sum + countWordsInHtml(t.content), 0),
    [tabs],
  );

  const zoomFactor = zoom / 100;
  const totalPagesHeight =
    pageCount * dims.heightPx + Math.max(0, pageCount - 1) * PAGE_GAP_PX;
  const inTable = Boolean(editor?.isActive("table"));

  const currentBlockStyle = editor?.isActive("heading", { level: 1 })
    ? "h1"
    : editor?.isActive("heading", { level: 2 })
      ? "h2"
      : editor?.isActive("heading", { level: 3 })
        ? "h3"
        : "p";

  const activeTextStyle = editor?.getAttributes("textStyle") || {};
  const activeColor = activeTextStyle.color || "";
  const activeHighlight = editor?.getAttributes("highlight")?.color || "";

  return (
    <div className={`pw-studio-shell pw-doc-studio${fullscreen ? " is-fullscreen" : ""}`}>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handleImagePicked}
      />

      {/* Unified Slim Studio Topbar */}
      <header className="pw-studio-topbar">
        <div className="pw-studio-topbar-left">
          <IconButton label="Back to Library" onClick={onBack}>
            <ArrowLeft size={17} />
          </IconButton>
          <span className="pw-studio-format-badge">DOCX</span>
          <StudioTitleInput
            key={`${file?.id || "doc"}:${file?.name || ""}`}
            name={file?.name || "Untitled Document"}
            onRename={onRename}
          />
          <IconButton
            label={file?.favorite ? "Remove favorite" : "Favorite document"}
            className={file?.favorite ? "pw-star-active" : ""}
            onClick={onToggleFavorite}
          >
            <Star size={15} fill={file?.favorite ? "currentColor" : "none"} />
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
          <IconButton
            label="Undo"
            disabled={readOnly || !editor?.can().undo()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().undo().run()}
          >
            <Undo2 size={15} />
          </IconButton>
          <IconButton
            label="Redo"
            disabled={readOnly || !editor?.can().redo()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor?.chain().focus().redo().run()}
          >
            <Redo2 size={15} />
          </IconButton>

          <select
            className="pw-studio-select pw-tabular"
            aria-label="Zoom"
            value={zoom}
            onChange={(e) => updateMeta({ zoom: Number(e.target.value) })}
          >
            {[50, 75, 90, 100, 125, 150, 200].map((z) => (
              <option key={z} value={z}>
                {z}%
              </option>
            ))}
          </select>

          <Button
            kind="primary"
            icon={Save}
            disabled={!dirty}
            onClick={onSave}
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
                <button
                  type="button"
                  role="menuitem"
                  className="pw-studio-menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExport?.("docx");
                  }}
                >
                  <span>Export DOCX (.docx)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="pw-studio-menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExport?.("html");
                  }}
                >
                  <span>Export HTML (.html)</span>
                </button>
                <hr className="pw-gdoc-menu-div" />
                <button
                  type="button"
                  role="menuitem"
                  className="pw-studio-menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    if (onExport) onExport("print");
                    else if (typeof window !== "undefined") window.print();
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
                    onOpenHistory?.();
                  }}
                >
                  <span className="pw-gdoc-menu-item-left">
                    <Clock size={14} aria-hidden="true" />
                    <span className="pw-tabular">
                      Version history ({file?.versions?.length || 0})
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="pw-studio-menu-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenCompare?.();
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
                    onDuplicate?.();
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
                    setFindOpen((v) => !v);
                  }}
                >
                  <span className="pw-gdoc-menu-item-left">
                    <Search size={14} aria-hidden="true" />
                    <span>Find & Replace</span>
                  </span>
                  <kbd>⌘H</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="pw-studio-menu-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onToggleFullscreen?.();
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
                <button
                  type="button"
                  role="menuitem"
                  className="pw-studio-menu-item"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setShortcutsOpen(true);
                  }}
                >
                  <span className="pw-gdoc-menu-item-left">
                    <Keyboard size={14} aria-hidden="true" />
                    <span>Keyboard shortcuts</span>
                  </span>
                  <kbd>⌘/</kbd>
                </button>
                <hr className="pw-gdoc-menu-div" />
                <button
                  type="button"
                  role="menuitem"
                  className="pw-studio-menu-item danger"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onTrash?.();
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
                inspectorOpen ? onCloseInspector?.() : onOpenInspector?.()
              }
            >
              Format
            </button>
            <button
              type="button"
              className={`pw-studio-inspector-tab ${
                assistantOpen ? "active" : ""
              }`}
              onClick={() => onToggleAssistant?.()}
            >
              <Sparkles size={13} />
              <span>Folio AI</span>
              <kbd className="pw-kbd">⌘J</kbd>
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace: Tabs Rail + Paper Canvas + Single Right Inspector */}
      <div className="pw-studio-workspace">
        {sidebarOpen ? (
          <aside className="pw-doc-tabs-sidebar" aria-label="Document tabs">
            <div className="pw-gdoc-tabs-top">
              <IconButton
                label="Collapse tabs sidebar"
                onClick={() => setSidebarOpen(false)}
              >
                <PanelLeftClose size={16} />
              </IconButton>
            </div>
            <div className="pw-doc-tabs-head">
              <span>Document tabs</span>
              <IconButton label="Add document tab" onClick={addDocTab}>
                <Plus size={15} />
              </IconButton>
            </div>
            <div className="pw-doc-tabs-list">
              {tabs.map((tab) => (
                <div
                  key={tab.id}
                  className={`pw-doc-tab-item ${
                    tab.id === activeTab?.id ? "active" : ""
                  }`}
                >
                  <button
                    type="button"
                    className="pw-gdoc-tab-btn"
                    onClick={() => switchDocTab(tab.id)}
                  >
                    <FileText size={14} aria-hidden="true" />
                    <span>{tab.title}</span>
                  </button>
                  <div className="pw-gdoc-pop-wrap">
                    <button
                      type="button"
                      className="pw-gdoc-tab-more"
                      aria-label={`Options for ${tab.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setTabMenuId(tabMenuId === tab.id ? null : tab.id);
                      }}
                    >
                      <MoreVertical size={14} />
                    </button>
                    {tabMenuId === tab.id && (
                      <div
                        className="pw-gdoc-menu-pop right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="pw-gdoc-menu-item"
                          onClick={() => {
                            setRenamingTab(tab);
                            setRenameTabVal(tab.title);
                            setTabMenuId(null);
                          }}
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          className="pw-gdoc-menu-item"
                          onClick={() => {
                            duplicateDocTab(tab);
                            setTabMenuId(null);
                          }}
                        >
                          Duplicate
                        </button>
                        {tabs.length > 1 && (
                          <button
                            type="button"
                            className="pw-gdoc-menu-item danger"
                            onClick={() => {
                              deleteDocTab(tab.id);
                              setTabMenuId(null);
                            }}
                          >
                            Delete tab
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        ) : (
          <div className="pw-gdoc-sidebar-rail">
            <IconButton
              label="Show document tabs"
              onClick={() => setSidebarOpen(true)}
            >
              <PanelLeftOpen size={16} />
            </IconButton>
          </div>
        )}

        {/* Document Stage */}
        <div className="pw-studio-canvas">
          <div className="pw-doc-stage">
            {/* Mobile Tabs Bar */}
            <div className="pw-gdoc-mobile-tabs">
              <button
                type="button"
                className="pw-gdoc-mobile-tab-toggle"
                onClick={() => setSidebarOpen((v) => !v)}
              >
                <FileText size={14} />
                <span>{activeTab?.title || "Tab 1"}</span>
                <ChevronDown size={14} />
              </button>
              <IconButton label="Add document tab" onClick={addDocTab}>
                <Plus size={15} />
              </IconButton>
            </div>

            {showRuler && !pageless && (
              <div className="pw-doc-ruler pw-tabular" aria-hidden="true">
                <Ruler size={12} />
                {[1, 2, 3, 4, 5, 6, 7].map((inch) => (
                  <span key={inch}>{inch}</span>
                ))}
              </div>
            )}

            {findOpen && (
              <div className="pw-doc-find-bar">
                <input
                  aria-label="Find in document"
                  placeholder="Find…"
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                />
                <input
                  aria-label="Replace with"
                  placeholder="Replace with…"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                />
                <span className="pw-muted pw-tabular" style={{ fontSize: 12 }}>
                  {findText ? `${findMatches.length} matches` : ""}
                </span>
                <Button
                  type="button"
                  disabled={readOnly || !findMatches.length}
                  onClick={runReplaceNext}
                >
                  Replace
                </Button>
                <Button
                  type="button"
                  disabled={readOnly || !findMatches.length}
                  onClick={runReplaceAll}
                >
                  Replace all
                </Button>
                <IconButton
                  label="Close find bar"
                  onClick={() => setFindOpen(false)}
                >
                  <X size={15} />
                </IconButton>
              </div>
            )}

            <div className={`pw-doc-ground ${pageless ? "pageless" : ""}`}>
              {pageless ? (
                <div
                  className="pw-doc-pageless"
                  style={{
                    width: "min(920px, 100%)",
                    margin: "0 auto",
                    padding: "32px 44px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border)",
                    boxShadow: "var(--shadow-sm)",
                    fontFamily,
                    fontSize: `${fontSize}pt`,
                    lineHeight: lineSpacing,
                    "--doc-para-after": `${paraAfter}px`,
                    transform: zoom !== 100 ? `scale(${zoomFactor})` : undefined,
                    transformOrigin: "top center",
                  }}
                >
                  <EditorContent editor={editor} className="pw-tiptap-editor" />
                </div>
              ) : (
                <div
                  style={{
                    width: dims.widthPx * zoomFactor,
                    minHeight: totalPagesHeight * zoomFactor,
                    flexShrink: 0,
                  }}
                >
                  <div
                    ref={pagesWrapRef}
                    data-zoom-factor={zoomFactor}
                    className="pw-doc-pages-wrap"
                    style={{
                      width: dims.widthPx,
                      minHeight: totalPagesHeight,
                      transform: zoom !== 100 ? `scale(${zoomFactor})` : undefined,
                      transformOrigin: "top left",
                    }}
                  >
                    {/* Synchronized Physical Paper Backdrop Sheets */}
                    {Array.from({ length: pageCount }, (_, pageIdx) => (
                      <div
                        key={pageIdx}
                        className="pw-doc-page-sheet"
                        style={{
                          top: pageIdx * (dims.heightPx + PAGE_GAP_PX),
                          height: dims.heightPx,
                          paddingTop: dims.marginTop,
                          paddingRight: dims.marginRight,
                          paddingBottom: dims.marginBottom,
                          paddingLeft: dims.marginLeft,
                        }}
                      >
                        {watermark !== "None" && (
                          <div className="pw-doc-watermark" aria-hidden="true">
                            {watermark}
                          </div>
                        )}
                        <div
                          className="pw-doc-page-hf"
                          style={{ height: dims.headerHeight }}
                        >
                          <input
                            type="text"
                            aria-label={`Page ${pageIdx + 1} header`}
                            placeholder={pageIdx === 0 ? "Header…" : ""}
                            value={headerText}
                            readOnly={readOnly}
                            onChange={(e) =>
                              updateMeta({ headerText: e.target.value })
                            }
                          />
                        </div>
                        <div
                          className="pw-doc-page-hf"
                          style={{ height: dims.footerHeight }}
                        >
                          <input
                            type="text"
                            aria-label={`Page ${pageIdx + 1} footer`}
                            placeholder={pageIdx === 0 ? "Footer…" : ""}
                            value={footerText}
                            readOnly={readOnly}
                            onChange={(e) =>
                              updateMeta({ footerText: e.target.value })
                            }
                          />
                          {showPageNumbers && (
                            <span className="pw-tabular" style={{ flexShrink: 0 }}>
                              Page {pageIdx + 1} of {pageCount}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}

                    {/* Single Live Tiptap Flow Over Sheets */}
                    <div
                      style={{
                        position: "relative",
                        zIndex: 1,
                        paddingTop: dims.marginTop + dims.headerHeight,
                        paddingRight: dims.marginRight,
                        paddingBottom: dims.marginBottom + dims.footerHeight,
                        paddingLeft: dims.marginLeft,
                        fontFamily,
                        fontSize: `${fontSize}pt`,
                        lineHeight: lineSpacing,
                        "--doc-para-after": `${paraAfter}px`,
                      }}
                    >
                      <EditorContent editor={editor} className="pw-tiptap-editor" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="pw-doc-statusbar pw-tabular">
              <span>
                {activeTab?.title} · {wordCount} words · {charCount} chars
              </span>
              <span>
                {pageless
                  ? "Pageless"
                  : `${pageSize} ${orientation} · ${pageCount} ${
                      pageCount === 1 ? "page" : "pages"
                    }`}{" "}
                · {tabs.length} {tabs.length === 1 ? "tab" : "tabs"} · {totalWords} total
                words
              </span>
            </div>
          </div>
        </div>

        {/* Single Collapsible Right-Hand Inspector (Format | Folio AI) */}
        {inspectorOpen && (
          <>
            <div
              className="pw-studio-inspector-backdrop"
              onClick={onCloseInspector}
              aria-hidden="true"
            />
            <aside className="pw-studio-inspector" aria-label="Studio Inspector">
              <div className="pw-studio-inspector-head">
                <strong style={{ fontSize: "13px", fontWeight: 600 }}>Format</strong>
                <IconButton label="Close inspector" onClick={onCloseInspector}>
                  <X size={16} />
                </IconButton>
              </div>

              <div className="pw-studio-inspector-body">
                <>
                    {/* Typography */}
                    <InspectorSection title="Typography">
                      <Select
                        label="Style"
                        disabled={readOnly}
                        value={currentBlockStyle}
                        options={[
                          { value: "p", label: "Body" },
                          { value: "h1", label: "Heading 1" },
                          { value: "h2", label: "Heading 2" },
                          { value: "h3", label: "Heading 3" },
                        ]}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (!editor) return;
                          if (v === "p") editor.chain().focus().setParagraph().run();
                          else
                            editor
                              .chain()
                              .focus()
                              .toggleHeading({ level: Number(v.slice(1)) })
                              .run();
                        }}
                      />
                      <Select
                        label="Font"
                        disabled={readOnly}
                        value={fontFamily}
                        options={FONT_FAMILIES.map((f) => ({
                          value: f.value,
                          label: f.label,
                        }))}
                        onChange={(e) => {
                          const next = e.target.value;
                          updateMeta({ fontFamily: next });
                          editor?.chain().focus().setFontFamily(next).run();
                        }}
                      />
                      <div className="pw-row-between" style={{ gap: 8 }}>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          Size (pt)
                        </span>
                        <div className="pw-gdoc-size-stepper">
                          <button
                            type="button"
                            className="pw-studio-tool"
                            title="Decrease font size"
                            disabled={readOnly}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              const next = Math.max(8, fontSize - 1);
                              updateMeta({ fontSize: next });
                              editor?.chain().focus().setFontSize(`${next}pt`).run();
                            }}
                          >
                            −
                          </button>
                          <input
                            type="number"
                            aria-label="Font size in points"
                            className="pw-tabular"
                            min={8}
                            max={72}
                            disabled={readOnly}
                            value={fontSize}
                            onChange={(e) => {
                              const next = Math.max(
                                8,
                                Math.min(72, Number(e.target.value) || 11),
                              );
                              updateMeta({ fontSize: next });
                              editor?.chain().focus().setFontSize(`${next}pt`).run();
                            }}
                          />
                          <button
                            type="button"
                            className="pw-studio-tool"
                            title="Increase font size"
                            disabled={readOnly}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              const next = Math.min(72, fontSize + 1);
                              updateMeta({ fontSize: next });
                              editor?.chain().focus().setFontSize(`${next}pt`).run();
                            }}
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="pw-row-wrap" style={{ gap: 4 }}>
                        <IconButton
                          label="Bold"
                          disabled={readOnly}
                          className={editor?.isActive("bold") ? "pw-brand" : ""}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => editor?.chain().focus().toggleBold().run()}
                        >
                          <Bold size={15} />
                        </IconButton>
                        <IconButton
                          label="Italic"
                          disabled={readOnly}
                          className={editor?.isActive("italic") ? "pw-brand" : ""}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => editor?.chain().focus().toggleItalic().run()}
                        >
                          <Italic size={15} />
                        </IconButton>
                        <IconButton
                          label="Underline"
                          disabled={readOnly}
                          className={editor?.isActive("underline") ? "pw-brand" : ""}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => editor?.chain().focus().toggleUnderline().run()}
                        >
                          <Underline size={15} />
                        </IconButton>
                        <IconButton
                          label="Strikethrough"
                          disabled={readOnly}
                          className={editor?.isActive("strike") ? "pw-brand" : ""}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => editor?.chain().focus().toggleStrike().run()}
                        >
                          <Strikethrough size={15} />
                        </IconButton>
                        <IconButton
                          label="Inline code"
                          disabled={readOnly}
                          className={editor?.isActive("code") ? "pw-brand" : ""}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => editor?.chain().focus().toggleCode().run()}
                        >
                          <Code size={15} />
                        </IconButton>
                        <IconButton
                          label="Clear formatting"
                          disabled={readOnly}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            editor?.chain().focus().unsetAllMarks().clearNodes().run()
                          }
                        >
                          <Eraser size={15} />
                        </IconButton>
                      </div>

                      <div style={{ display: "grid", gap: 6 }}>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          Text color
                        </span>
                        <div className="pw-row-wrap" style={{ gap: 6 }}>
                          {TEXT_COLORS.map((c) => (
                            <button
                              key={c.label}
                              type="button"
                              title={c.label}
                              disabled={readOnly}
                              className="pw-studio-swatch"
                              style={{
                                background: c.value || "var(--surface)",
                                outline:
                                  activeColor === c.value && c.value
                                    ? "2px solid var(--brand)"
                                    : undefined,
                              }}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                if (!editor) return;
                                if (!c.value) editor.chain().focus().unsetColor().run();
                                else editor.chain().focus().setColor(c.value).run();
                              }}
                            />
                          ))}
                        </div>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          Highlight
                        </span>
                        <div className="pw-row-wrap" style={{ gap: 6 }}>
                          {HIGHLIGHT_COLORS.map((c) => (
                            <button
                              key={c.label}
                              type="button"
                              title={c.label}
                              disabled={readOnly}
                              className="pw-studio-swatch"
                              style={{
                                background: c.value || "var(--surface)",
                                outline:
                                  activeHighlight === c.value && c.value
                                    ? "2px solid var(--brand)"
                                    : undefined,
                              }}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                if (!editor) return;
                                if (!c.value)
                                  editor.chain().focus().unsetHighlight().run();
                                else
                                  editor
                                    .chain()
                                    .focus()
                                    .setHighlight({ color: c.value })
                                    .run();
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    </InspectorSection>

                    {/* Alignment & Spacing */}
                    <InspectorSection title="Alignment & Spacing">
                      <div className="pw-row-wrap" style={{ gap: 4 }}>
                        <IconButton
                          label="Align left"
                          disabled={readOnly}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            editor?.chain().focus().setTextAlign("left").run()
                          }
                        >
                          <AlignLeft size={15} />
                        </IconButton>
                        <IconButton
                          label="Align center"
                          disabled={readOnly}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            editor?.chain().focus().setTextAlign("center").run()
                          }
                        >
                          <AlignCenter size={15} />
                        </IconButton>
                        <IconButton
                          label="Align right"
                          disabled={readOnly}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            editor?.chain().focus().setTextAlign("right").run()
                          }
                        >
                          <AlignRight size={15} />
                        </IconButton>
                        <IconButton
                          label="Justify"
                          disabled={readOnly}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            editor?.chain().focus().setTextAlign("justify").run()
                          }
                        >
                          <AlignJustify size={15} />
                        </IconButton>
                      </div>

                      <div className="pw-form-grid">
                        <Select
                          label="Line spacing"
                          disabled={readOnly}
                          value={lineSpacing}
                          options={["1.0", "1.15", "1.5", "1.75", "2.0", "2.5"].map(
                            (v) => ({ value: v, label: `${v}×` }),
                          )}
                          onChange={(e) => {
                            const next = e.target.value;
                            updateMeta({ lineSpacing: next });
                            editor?.chain().focus().setLineHeight(next).run();
                          }}
                        />
                        <Select
                          label="After para"
                          disabled={readOnly}
                          value={String(paraAfter)}
                          options={[0, 4, 8, 12, 16, 24].map((px) => ({
                            value: String(px),
                            label: `${px}px`,
                          }))}
                          onChange={(e) =>
                            updateMeta({ paraAfter: Number(e.target.value) })
                          }
                        />
                      </div>
                    </InspectorSection>

                    {/* Lists & Tables */}
                    <InspectorSection title="Lists & Tables">
                      <div className="pw-row-wrap">
                        <Button
                          disabled={readOnly}
                          icon={List}
                          kind={editor?.isActive("bulletList") ? "primary" : ""}
                          onClick={() =>
                            editor?.chain().focus().toggleBulletList().run()
                          }
                        >
                          Bullets
                        </Button>
                        <Button
                          disabled={readOnly}
                          icon={ListOrdered}
                          kind={editor?.isActive("orderedList") ? "primary" : ""}
                          onClick={() =>
                            editor?.chain().focus().toggleOrderedList().run()
                          }
                        >
                          Numbered
                        </Button>
                        <Button
                          disabled={readOnly}
                          icon={CheckSquare}
                          kind={editor?.isActive("taskList") ? "primary" : ""}
                          onClick={() =>
                            editor?.chain().focus().toggleTaskList().run()
                          }
                        >
                          Checklist
                        </Button>
                        <Button
                          disabled={readOnly}
                          icon={Quote}
                          kind={editor?.isActive("blockquote") ? "primary" : ""}
                          onClick={() =>
                            editor?.chain().focus().toggleBlockquote().run()
                          }
                        >
                          Quote
                        </Button>
                        <Button
                          disabled={readOnly}
                          icon={Link2}
                          onClick={() => setLinkModal(true)}
                        >
                          Link
                        </Button>
                        <Button
                          disabled={readOnly}
                          icon={ImagePlus}
                          onClick={() => imageInputRef.current?.click()}
                        >
                          Image
                        </Button>
                        <Button
                          disabled={readOnly}
                          icon={SeparatorHorizontal}
                          onClick={() =>
                            editor?.chain().focus().insertPageBreak().run()
                          }
                        >
                          Page break
                        </Button>
                        <Button
                          disabled={readOnly}
                          icon={Table}
                          onClick={() =>
                            editor
                              ?.chain()
                              .focus()
                              .insertTable({
                                rows: 3,
                                cols: 3,
                                withHeaderRow: true,
                              })
                              .run()
                          }
                        >
                          Table
                        </Button>
                      </div>

                      {inTable && (
                        <div className="pw-row-wrap" style={{ marginTop: 8 }}>
                          <Button
                            disabled={readOnly}
                            onClick={() =>
                              editor?.chain().focus().addRowAfter().run()
                            }
                          >
                            + Row
                          </Button>
                          <Button
                            disabled={readOnly}
                            onClick={() =>
                              editor?.chain().focus().addColumnAfter().run()
                            }
                          >
                            + Col
                          </Button>
                          <Button
                            disabled={readOnly}
                            onClick={() =>
                              editor?.chain().focus().deleteRow().run()
                            }
                          >
                            − Row
                          </Button>
                          <Button
                            disabled={readOnly}
                            onClick={() =>
                              editor?.chain().focus().deleteColumn().run()
                            }
                          >
                            − Col
                          </Button>
                          <Button
                            kind="danger"
                            disabled={readOnly}
                            onClick={() =>
                              editor?.chain().focus().deleteTable().run()
                            }
                          >
                            Delete table
                          </Button>
                        </div>
                      )}
                    </InspectorSection>

                    {/* Page Setup */}
                    <InspectorSection title="Page Setup">
                      <Segments
                        items={["Paged", "Pageless"]}
                        value={pageless ? "Pageless" : "Paged"}
                        onChange={(mode) =>
                          updateMeta({ pageless: mode === "Pageless" })
                        }
                      />

                      <div className="pw-form-grid">
                        <Select
                          label="Paper size"
                          value={pageSize}
                          options={["A4", "Letter", "Legal", "A5"]}
                          onChange={(e) =>
                            updateMeta({ pageSize: e.target.value })
                          }
                        />
                        <Select
                          label="Orientation"
                          value={orientation}
                          options={["Portrait", "Landscape"]}
                          onChange={(e) =>
                            updateMeta({ orientation: e.target.value })
                          }
                        />
                      </div>

                      <Select
                        label="Margins"
                        value={margins}
                        options={["Normal", "Narrow", "Wide", "Custom"]}
                        onChange={(e) => updateMeta({ margins: e.target.value })}
                      />

                      {margins === "Custom" && (
                        <div className="pw-form-grid">
                          {["top", "right", "bottom", "left"].map((side) => (
                            <Field
                              key={side}
                              label={`${side[0].toUpperCase()}${side.slice(1)} (px)`}
                              type="number"
                              min={16}
                              max={192}
                              value={resolvedMargins[side]}
                              onChange={(e) =>
                                updateMeta({
                                  margins: "Custom",
                                  customMargins: {
                                    ...resolvedMargins,
                                    [side]: Number(e.target.value) || 72,
                                  },
                                })
                              }
                            />
                          ))}
                        </div>
                      )}

                      <Field
                        label="Running header"
                        placeholder="Document header…"
                        value={headerText}
                        onChange={(e) =>
                          updateMeta({ headerText: e.target.value })
                        }
                      />
                      <Field
                        label="Running footer"
                        placeholder="Document footer…"
                        value={footerText}
                        onChange={(e) =>
                          updateMeta({ footerText: e.target.value })
                        }
                      />

                      <Select
                        label="Watermark"
                        value={watermark}
                        options={["None", "DRAFT", "CONFIDENTIAL", "FINAL"]}
                        onChange={(e) =>
                          updateMeta({ watermark: e.target.value })
                        }
                      />

                      <Toggle
                        label="Page numbers"
                        description="Show Page X of Y in footer"
                        checked={showPageNumbers}
                        onChange={(v) => updateMeta({ showPageNumbers: v })}
                      />
                      <Toggle
                        label="Show ruler"
                        checked={showRuler}
                        onChange={(v) => updateMeta({ showRuler: v })}
                      />
                      <Toggle
                        label="Read-only lock"
                        description={
                          readOnly
                            ? "Editing locked (view only)"
                            : "Document is editable"
                        }
                        checked={readOnly}
                        onChange={(v) => updateMeta({ protectedDoc: v })}
                      />
                    </InspectorSection>

                    {/* Find & Replace */}
                    <InspectorSection title="Find & Replace">
                      <Field
                        label="Find"
                        placeholder="Search text…"
                        value={findText}
                        onChange={(e) => setFindText(e.target.value)}
                      />
                      <Field
                        label="Replace with"
                        placeholder="Replacement…"
                        value={replaceText}
                        onChange={(e) => setReplaceText(e.target.value)}
                      />
                      <div className="pw-row-between">
                        <span className="pw-muted pw-tabular" style={{ fontSize: 12 }}>
                          {findText ? `${findMatches.length} matches` : "Enter search term"}
                        </span>
                        <div className="pw-row-wrap">
                          <Button
                            disabled={readOnly || !findMatches.length}
                            onClick={runReplaceNext}
                          >
                            Replace
                          </Button>
                          <Button
                            kind="primary"
                            disabled={readOnly || !findMatches.length}
                            onClick={runReplaceAll}
                          >
                            Replace all
                          </Button>
                        </div>
                      </div>
                    </InspectorSection>

                    {/* Document Info */}
                    <InspectorSection title="Document Info">
                      <p className="pw-muted pw-tabular">
                        {wordCount} words · {charCount} characters · {pageCount}{" "}
                        {pageCount === 1 ? "page" : "pages"}
                      </p>
                      <div className="pw-row-wrap" style={{ marginTop: 6 }}>
                        <Button
                          icon={readOnly ? Lock : Unlock}
                          onClick={() => updateMeta({ protectedDoc: !readOnly })}
                        >
                          {readOnly ? "Unlock editing" : "Lock document"}
                        </Button>
                        <Button icon={FilePlus2} onClick={addDocTab}>
                          New tab
                        </Button>
                      </div>
                    </InspectorSection>
                </>
              </div>
            </aside>
          </>
        )}
      </div>

      {/* Floating Selection Bubble */}
      <SelectionBubble
        editor={editor}
        readOnly={readOnly}
        onOpenLink={() => setLinkModal(true)}
      />

      {/* Modals */}
      {renamingTab && (
        <Modal title="Rename tab" onClose={() => setRenamingTab(null)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = renameTabVal.trim();
              if (clean) {
                const nextTabs = tabs.map((t) =>
                  t.id === renamingTab.id ? { ...t, title: clean } : t,
                );
                onAnnotate?.({
                  ...annotations,
                  docTabs: nextTabs,
                  activeTabId,
                });
              }
              setRenamingTab(null);
            }}
          >
            <Field
              label="Tab name"
              value={renameTabVal}
              onChange={(e) => setRenameTabVal(e.target.value)}
              required
              autoFocus
              maxLength={60}
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setRenamingTab(null)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Save
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {linkModal && (
        <Modal title="Insert link" onClose={() => setLinkModal(false)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              const safeUrl = linkUrl.trim();
              if (safeUrl && editor && !readOnly) {
                const { empty } = editor.state.selection;
                if (empty) {
                  const text = linkLabel.trim() || safeUrl;
                  editor
                    .chain()
                    .focus()
                    .insertContent({
                      type: "text",
                      text,
                      marks: [{ type: "link", attrs: { href: safeUrl } }],
                    })
                    .run();
                } else {
                  editor.chain().focus().setLink({ href: safeUrl }).run();
                }
              }
              setLinkModal(false);
              setLinkUrl("https://");
              setLinkLabel("");
            }}
          >
            <Field
              label="Text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Display text (optional when text is selected)"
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
                Insert
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {shortcutsOpen && (
        <Modal title="Keyboard shortcuts" onClose={() => setShortcutsOpen(false)}>
          <div className="pw-form pw-tabular">
            <p>
              <kbd>⌘S</kbd> Save document
            </p>
            <p>
              <kbd>⌘B / I / U</kbd> Bold / Italic / Underline
            </p>
            <p>
              <kbd>⌘↵</kbd> Insert page break
            </p>
            <p>
              <kbd>⌘Z / ⇧⌘Z</kbd> Undo / Redo
            </p>
            <p>
              <kbd>⌘H</kbd> Find and replace
            </p>
            <p>
              <kbd>⌘J</kbd> Toggle Folio AI inspector
            </p>
            <div className="pw-form-actions">
              <Button
                kind="primary"
                type="button"
                onClick={() => setShortcutsOpen(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
