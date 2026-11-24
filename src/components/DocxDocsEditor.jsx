import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  CheckSquare,
  AlignLeft,
  AlignCenter,
  AlignRight,
  IndentIncrease,
  IndentDecrease,
  Link2,
  ImagePlus,
  Table,
  Undo2,
  Redo2,
  Printer,
  Eraser,
  Highlighter,
  Plus,
  MoreVertical,
  FileText,
  ChevronDown,
  ChevronUp,
  Search,
  Sparkles,
  Maximize2,
  Minimize2,
  Save,
  Star,
  Clock,
  Copy,
  Download,
  Trash2,
  Eye,
  Pencil,
  Ruler,
  PanelLeftClose,
  PanelLeftOpen,
  Minus,
  Check,
  Keyboard,
  SlidersHorizontal,
} from "lucide-react";
import { Button, Field, IconButton, Modal, Select } from "./ui";

const TEXT_COLORS = [
  { label: "Default", value: "#1e2433" },
  { label: "Slate", value: "#566074" },
  { label: "Blue", value: "#3b6ef5" },
  { label: "Teal", value: "#158f84" },
  { label: "Green", value: "#16a34a" },
  { label: "Amber", value: "#d97706" },
  { label: "Red", value: "#c43245" },
  { label: "Purple", value: "#7c3aed" },
];

const HIGHLIGHT_COLORS = [
  { label: "None", value: "transparent" },
  { label: "Butter", value: "#fef08a" },
  { label: "Mint", value: "#bbf7d0" },
  { label: "Sky", value: "#bfdbfe" },
  { label: "Peach", value: "#fed7aa" },
  { label: "Rose", value: "#fecdd3" },
  { label: "Lavender", value: "#e9d5ff" },
];

const FONT_FAMILIES = [
  { label: "DM Sans", value: '"DM Sans", sans-serif' },
  { label: "Plus Jakarta", value: '"Plus Jakarta Sans", sans-serif' },
  { label: "Inter", value: '"Inter", sans-serif' },
  { label: "Manrope", value: '"Manrope", sans-serif' },
  { label: "IBM Plex Sans", value: '"IBM Plex Sans", sans-serif' },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: '"Times New Roman", serif' },
  { label: "Courier New", value: '"Courier New", monospace' },
];

function MenuDropdown({ label, open, onToggle, items, onAction }) {
  return (
    <div className="pw-gdoc-menu-wrap">
      <button
        type="button"
        className={`pw-gdoc-menu-trigger ${open ? "open" : ""}`}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
      >
        {label}
      </button>
      {open && (
        <div className="pw-gdoc-menu-pop" role="menu" onClick={(e) => e.stopPropagation()}>
          {items.map((item, idx) =>
            item.divider ? (
              <hr key={`div-${idx}`} className="pw-gdoc-menu-div" />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className="pw-gdoc-menu-item"
                onClick={() => {
                  if (item.action) onAction?.(item.action);
                  else item.onClick?.();
                  onToggle(false);
                }}
              >
                <span className="pw-gdoc-menu-item-left">
                  {item.checked !== undefined ? (
                    <span className="pw-gdoc-menu-check">
                      {item.checked ? <Check size={14} /> : null}
                    </span>
                  ) : item.icon ? (
                    <item.icon size={15} aria-hidden="true" />
                  ) : null}
                  <span>{item.label}</span>
                </span>
                {item.shortcut && <kbd>{item.shortcut}</kbd>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

export default function DocxDocsEditor({
  file,
  value,
  onChange,
  annotations = {},
  onAnnotate,
  dirty,
  syncLabel,
  fullscreen,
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
  onAskMax,
}) {
  const editorRef = useRef(null);
  const imageInputRef = useRef(null);

  const initialTabs = useMemo(() => {
    if (Array.isArray(annotations.docTabs) && annotations.docTabs.length > 0) {
      return annotations.docTabs;
    }
    return [{ id: "tab-1", title: "Tab 1", content: value || "" }];
  }, [annotations.docTabs, value]);

  const [tabs, setTabs] = useState(initialTabs);
  const [activeTabId, setActiveTabId] = useState(
    annotations.activeTabId && initialTabs.some((t) => t.id === annotations.activeTabId)
      ? annotations.activeTabId
      : initialTabs[0].id,
  );
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth > 900 : true,
  );
  const [tabMenuId, setTabMenuId] = useState(null);
  const [renamingTab, setRenamingTab] = useState(null);
  const [renameTabVal, setRenameTabVal] = useState("");
  const [docTitle, setDocTitle] = useState(file.name);

  // Google Docs chrome & layout state
  const [openMenu, setOpenMenu] = useState(null);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [showRuler, setShowRuler] = useState(annotations.showRuler ?? true);
  const [pageless, setPageless] = useState(Boolean(annotations.pageless));
  const [mode, setMode] = useState(annotations.protectedDoc ? "Viewing" : "Editing");
  const [zoom, setZoom] = useState(annotations.zoom || 100);
  const [fontFamily, setFontFamily] = useState(annotations.fontFamily || FONT_FAMILIES[0].value);
  const [fontSize, setFontSize] = useState(annotations.fontSize || 11);
  const [lineSpacing, setLineSpacing] = useState(annotations.lineSpacing || "1.5");
  const [paraAfter, setParaAfter] = useState(annotations.paraAfter ?? 8);
  const [orientation, setOrientation] = useState(annotations.orientation || "Portrait");
  const [pageSize, setPageSize] = useState(annotations.pageSize || "A4");
  const [margins, setMargins] = useState(annotations.margins || "Normal");
  const [watermark, setWatermark] = useState(annotations.watermark || "None");
  const [headerText, setHeaderText] = useState(annotations.headerText ?? "");
  const [footerText, setFooterText] = useState(annotations.footerText ?? "");
  const [showPageNumbers, setShowPageNumbers] = useState(annotations.showPageNumbers ?? true);

  // Popovers & dialogs
  const [colorPop, setColorPop] = useState(null); // "text" | "highlight" | null
  const [textColor, setTextColor] = useState("#1e2433");
  const [highlightColor, setHighlightColor] = useState("#fef08a");
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [linkModal, setLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkLabel, setLinkLabel] = useState("");
  const [pageSetupOpen, setPageSetupOpen] = useState(false);
  const [wordCountOpen, setWordCountOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const readOnly = mode === "Viewing";
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== (activeTab?.content || "")) {
      editorRef.current.innerHTML = activeTab?.content || "";
    }
  }, [activeTabId, activeTab?.content]);

  useEffect(() => {
    function closeAll() {
      setOpenMenu(null);
      setColorPop(null);
      setTabMenuId(null);
    }
    function onKey(e) {
      if (e.key === "Escape") closeAll();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") {
        e.preventDefault();
        setFindOpen((v) => !v);
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        setWordCountOpen((v) => !v);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    }
    window.addEventListener("click", closeAll);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", closeAll);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function syncMeta(patch = {}, nextTabs = tabs, nextActiveId = activeTabId) {
    onAnnotate?.({
      ...annotations,
      docTabs: nextTabs,
      activeTabId: nextActiveId,
      showRuler,
      pageless,
      protectedDoc: mode === "Viewing",
      zoom,
      fontFamily,
      fontSize,
      lineSpacing,
      paraAfter,
      orientation,
      pageSize,
      margins,
      watermark,
      headerText,
      footerText,
      showPageNumbers,
      ...patch,
    });
  }

  function updateActiveContent(html) {
    const nextTabs = tabs.map((t) => (t.id === activeTab.id ? { ...t, content: html } : t));
    setTabs(nextTabs);
    onChange(html);
    syncMeta({ docTabs: nextTabs }, nextTabs, activeTab.id);
  }

  function execCmd(cmd, arg) {
    if (readOnly || !editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(cmd, false, arg);
    updateActiveContent(editorRef.current.innerHTML);
  }

  function handleTabIndent(outdent = false) {
    if (readOnly || !editorRef.current) return;
    editorRef.current.focus();
    const sel = window.getSelection();
    const anchor = sel?.anchorNode;
    const inList =
      anchor &&
      (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest("li");
    if (outdent) {
      document.execCommand("outdent", false);
    } else if (inList) {
      document.execCommand("indent", false);
    } else {
      document.execCommand("insertHTML", false, "&nbsp;&nbsp;&nbsp;&nbsp;");
    }
    updateActiveContent(editorRef.current.innerHTML);
  }

  function applyFontSizePt(nextPt) {
    const clamped = Math.max(8, Math.min(72, Math.round(nextPt)));
    setFontSize(clamped);
    syncMeta({ fontSize: clamped });
    if (readOnly || !editorRef.current) return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && editorRef.current.contains(sel.anchorNode)) {
      editorRef.current.focus();
      document.execCommand("fontSize", false, "7");
      const fonts = editorRef.current.querySelectorAll('font[size="7"]');
      fonts.forEach((el) => {
        el.removeAttribute("size");
        el.style.fontSize = `${clamped}pt`;
      });
      updateActiveContent(editorRef.current.innerHTML);
    }
  }

  function applyFontFamily(nextFamily) {
    setFontFamily(nextFamily);
    syncMeta({ fontFamily: nextFamily });
    if (readOnly || !editorRef.current) return;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && editorRef.current.contains(sel.anchorNode)) {
      execCmd("fontName", nextFamily);
    }
  }

  function insertTable() {
    execCmd(
      "insertHTML",
      '<table style="width:100%;border-collapse:collapse;margin:12px 0;" border="1"><thead><tr><th style="padding:8px;text-align:left;">Column 1</th><th style="padding:8px;text-align:left;">Column 2</th><th style="padding:8px;text-align:left;">Column 3</th></tr></thead><tbody><tr><td style="padding:8px;">Item</td><td style="padding:8px;">Details</td><td style="padding:8px;">Notes</td></tr></tbody></table><p></p>',
    );
  }

  function insertChecklist() {
    execCmd(
      "insertHTML",
      '<ul style="list-style:none;padding-left:4px;"><li><input type="checkbox" /> Action item</li><li><input type="checkbox" /> Next step</li></ul><p></p>',
    );
  }

  function handleImageUpload(e) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked || picked.size > 4 * 1024 * 1024 || readOnly) return;
    const reader = new FileReader();
    reader.onload = () => {
      execCmd(
        "insertHTML",
        `<img src="${reader.result}" alt="${picked.name.replace(/"/g, "")}" style="max-width:100%;width:320px;border-radius:8px;margin:8px 0;" />`,
      );
    };
    reader.readAsDataURL(picked);
  }

  function addTab() {
    const id = `tab-${Date.now()}`;
    const nextTab = {
      id,
      title: `Tab ${tabs.length + 1}`,
      content: `<h2>Tab ${tabs.length + 1}</h2><p></p>`,
    };
    const nextTabs = [...tabs, nextTab];
    setTabs(nextTabs);
    setActiveTabId(id);
    onChange(nextTab.content);
    syncMeta({ docTabs: nextTabs, activeTabId: id }, nextTabs, id);
  }

  function switchTab(id) {
    const found = tabs.find((t) => t.id === id);
    if (!found) return;
    setActiveTabId(id);
    syncMeta({ activeTabId: id }, tabs, id);
  }

  function duplicateTab(tab) {
    const id = `tab-${Date.now()}`;
    const copy = { id, title: `${tab.title} copy`, content: tab.content };
    const nextTabs = [...tabs, copy];
    setTabs(nextTabs);
    setActiveTabId(id);
    onChange(copy.content);
    syncMeta({ docTabs: nextTabs, activeTabId: id }, nextTabs, id);
  }

  function deleteTab(id) {
    if (tabs.length <= 1) return;
    const nextTabs = tabs.filter((t) => t.id !== id);
    const nextActive = activeTabId === id ? nextTabs[0].id : activeTabId;
    setTabs(nextTabs);
    setActiveTabId(nextActive);
    const activeObj = nextTabs.find((t) => t.id === nextActive);
    if (activeObj) onChange(activeObj.content);
    syncMeta({ docTabs: nextTabs, activeTabId: nextActive }, nextTabs, nextActive);
  }

  function runFindReplace() {
    if (!findText || !editorRef.current || readOnly) return;
    const walker = document.createTreeWalker(editorRef.current, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue?.includes(findText)) {
        node.nodeValue = node.nodeValue.replaceAll(findText, replaceText);
      }
    }
    updateActiveContent(editorRef.current.innerHTML);
  }

  const plainText = useMemo(
    () =>
      String(activeTab?.content || "")
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    [activeTab?.content],
  );
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;
  const charCount = plainText.length;
  const totalWords = useMemo(
    () =>
      tabs.reduce((sum, t) => {
        const txt = String(t.content || "")
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        return sum + (txt ? txt.split(/\s+/).length : 0);
      }, 0),
    [tabs],
  );

  const marginPad = margins === "Narrow" ? "24px" : margins === "Wide" ? "64px" : "48px";

  function handleMenuAction(action) {
    switch (action) {
      case "save": onSave?.(); break;
      case "duplicate": onDuplicate?.(); break;
      case "export": onExport?.(); break;
      case "history": onOpenHistory?.(); break;
      case "compare": onOpenCompare?.(); break;
      case "pageSetup": setPageSetupOpen(true); break;
      case "print": window.print(); break;
      case "trash": onTrash?.(); break;
      case "undo": execCmd("undo"); break;
      case "redo": execCmd("redo"); break;
      case "selectAll": execCmd("selectAll"); break;
      case "find": setFindOpen(true); break;
      case "modeEdit": setMode("Editing"); syncMeta({ protectedDoc: false }); break;
      case "modeView": setMode("Viewing"); syncMeta({ protectedDoc: true }); break;
      case "toggleSidebar": setSidebarOpen((v) => !v); break;
      case "togglePageless": {
        const next = !pageless;
        setPageless(next);
        syncMeta({ pageless: next });
        break;
      }
      case "toggleRuler": {
        const next = !showRuler;
        setShowRuler(next);
        syncMeta({ showRuler: next });
        break;
      }
      case "fullscreen": onToggleFullscreen?.(); break;
      case "image": imageInputRef.current?.click(); break;
      case "table": insertTable(); break;
      case "checklist": insertChecklist(); break;
      case "link": setLinkModal(true); break;
      case "hr": execCmd("insertHorizontalRule"); break;
      case "pageBreak": execCmd("insertHTML", "<hr class='pw-page-break' /><p></p>"); break;
      case "bold": execCmd("bold"); break;
      case "italic": execCmd("italic"); break;
      case "underline": execCmd("underline"); break;
      case "strike": execCmd("strikeThrough"); break;
      case "alignLeft": execCmd("justifyLeft"); break;
      case "alignCenter": execCmd("justifyCenter"); break;
      case "alignRight": execCmd("justifyRight"); break;
      case "indent": handleTabIndent(false); break;
      case "outdent": handleTabIndent(true); break;
      case "bulletList": execCmd("insertUnorderedList"); break;
      case "numList": execCmd("insertOrderedList"); break;
      case "clearFmt": execCmd("removeFormat"); break;
      case "wordCount": setWordCountOpen(true); break;
      case "askMax": onAskMax?.(); break;
      case "shortcuts": setShortcutsOpen(true); break;
      default: break;
    }
  }

  const menus = {
    File: [
      { label: "Save now", icon: Save, shortcut: "Ctrl+S", action: "save", disabled: !dirty },
      { label: "Make a copy", icon: Copy, action: "duplicate" },
      { label: "Export HTML", icon: Download, action: "export" },
      { divider: true },
      { label: "Version history", icon: Clock, action: "history" },
      { label: "Compare versions", icon: SlidersHorizontal, action: "compare" },
      { divider: true },
      { label: "Page setup", icon: FileText, action: "pageSetup" },
      { label: "Print", icon: Printer, shortcut: "Ctrl+P", action: "print" },
      { divider: true },
      { label: "Move to Trash", icon: Trash2, action: "trash" },
    ],
    Edit: [
      { label: "Undo", icon: Undo2, shortcut: "Ctrl+Z", action: "undo", disabled: readOnly },
      { label: "Redo", icon: Redo2, shortcut: "Ctrl+Y", action: "redo", disabled: readOnly },
      { divider: true },
      { label: "Select all", shortcut: "Ctrl+A", action: "selectAll" },
      { label: "Find and replace", icon: Search, shortcut: "Ctrl+H", action: "find" },
    ],
    View: [
      { label: "Editing mode", checked: mode === "Editing", action: "modeEdit" },
      { label: "Viewing mode (read-only)", checked: mode === "Viewing", action: "modeView" },
      { divider: true },
      { label: "Document tabs sidebar", checked: sidebarOpen, action: "toggleSidebar" },
      { label: "Show print layout", checked: !pageless, action: "togglePageless" },
      { label: "Show ruler", checked: showRuler, action: "toggleRuler" },
      { divider: true },
      { label: fullscreen ? "Exit full screen" : "Full screen", icon: fullscreen ? Minimize2 : Maximize2, action: "fullscreen" },
    ],
    Insert: [
      { label: "Image", icon: ImagePlus, action: "image", disabled: readOnly },
      { label: "Table", icon: Table, action: "table", disabled: readOnly },
      { label: "Checklist", icon: CheckSquare, action: "checklist", disabled: readOnly },
      { label: "Link", icon: Link2, action: "link", disabled: readOnly },
      { divider: true },
      { label: "Horizontal line", icon: Minus, action: "hr", disabled: readOnly },
      { label: "Page break", icon: FileText, action: "pageBreak", disabled: readOnly },
      { divider: true },
      { label: "Headers & footers", action: "pageSetup" },
    ],
    Format: [
      { label: "Bold", icon: Bold, shortcut: "Ctrl+B", action: "bold", disabled: readOnly },
      { label: "Italic", icon: Italic, shortcut: "Ctrl+I", action: "italic", disabled: readOnly },
      { label: "Underline", icon: Underline, shortcut: "Ctrl+U", action: "underline", disabled: readOnly },
      { label: "Strikethrough", icon: Strikethrough, action: "strike", disabled: readOnly },
      { divider: true },
      { label: "Align left", icon: AlignLeft, action: "alignLeft", disabled: readOnly },
      { label: "Align center", icon: AlignCenter, action: "alignCenter", disabled: readOnly },
      { label: "Align right", icon: AlignRight, action: "alignRight", disabled: readOnly },
      { label: "Increase indent (Tab)", icon: IndentIncrease, shortcut: "Tab", action: "indent", disabled: readOnly },
      { label: "Decrease indent", icon: IndentDecrease, shortcut: "Shift+Tab", action: "outdent", disabled: readOnly },
      { divider: true },
      { label: "Bullet list", icon: List, action: "bulletList", disabled: readOnly },
      { label: "Numbered list", icon: ListOrdered, action: "numList", disabled: readOnly },
      { divider: true },
      { label: "Page setup & orientation", action: "pageSetup" },
      { label: "Clear formatting", icon: Eraser, action: "clearFmt", disabled: readOnly },
    ],
    Tools: [
      { label: "Word count", icon: FileText, shortcut: "Ctrl+Shift+C", action: "wordCount" },
      { label: "Compare versions", icon: SlidersHorizontal, action: "compare" },
      { label: "Find and replace", icon: Search, shortcut: "Ctrl+H", action: "find" },
    ],
    Max: [{ label: "Ask Max about this doc", icon: Sparkles, action: "askMax" }],
    Help: [{ label: "Keyboard shortcuts", icon: Keyboard, shortcut: "Ctrl+/", action: "shortcuts" }],
  };

  return (
    <div className={`pw-gdoc-shell ${fullscreen ? "is-fullscreen" : ""}`}>
      <input
        id={`pw-gdoc-img-${file.id}`}
        ref={imageInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handleImageUpload}
      />

      {/* Compact Google Docs Top Chrome */}
      <header className="pw-gdoc-header">
        <div className="pw-gdoc-header-row">
          <div className="pw-gdoc-title-group">
            <IconButton label="Back to workspace" onClick={onBack}>
              <ArrowLeft size={18} />
            </IconButton>
            <span className="pw-gdoc-doc-badge docx" aria-hidden="true">
              <FileText size={16} />
            </span>
            <div className="pw-gdoc-title-stack">
              <div className="pw-gdoc-title-line">
                <input
                  className="pw-gdoc-title-input"
                  aria-label="Document title"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  onBlur={() => {
                    const clean = docTitle.trim();
                    if (clean && clean !== file.name) onRename?.(clean);
                    else setDocTitle(file.name);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
                <IconButton
                  label={file.favorite ? "Remove favorite" : "Favorite document"}
                  className={`pw-gdoc-mini-icon ${file.favorite ? "pw-star-active" : ""}`}
                  onClick={onToggleFavorite}
                >
                  <Star size={15} fill={file.favorite ? "currentColor" : "none"} />
                </IconButton>
                <span className="pw-gdoc-sync-pill">{dirty ? "Unsaved" : syncLabel}</span>
              </div>
              <nav className="pw-gdoc-menubar" aria-label="Document menus">
                {Object.entries(menus).map(([name, items]) => (
                  <MenuDropdown
                    key={name}
                    label={name}
                    open={openMenu === name}
                    onToggle={(force) =>
                      setOpenMenu(force === false ? null : openMenu === name ? null : name)
                    }
                    items={items}
                    onAction={handleMenuAction}
                  />
                ))}
              </nav>
            </div>
          </div>

          <div className="pw-gdoc-head-right">
            <IconButton label="Version history" onClick={onOpenHistory}>
              <Clock size={17} />
            </IconButton>
            <IconButton label="Ask Max" onClick={onAskMax}>
              <Sparkles size={17} />
            </IconButton>
            <IconButton
              label={fullscreen ? "Exit full screen" : "Maximize full screen"}
              onClick={onToggleFullscreen}
            >
              {fullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </IconButton>
            <Button kind="primary" icon={Save} disabled={!dirty} onClick={onSave}>
              Save
            </Button>
          </div>
        </div>

        {/* Single-Row Pill Formatting Bar */}
        {!toolbarCollapsed && (
          <div className="pw-gdoc-pillbar" role="toolbar" aria-label="Formatting toolbar">
            <div className="pw-gdoc-pill-group">
              <button type="button" className="pw-gdoc-tool" title="Undo (Ctrl+Z)" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("undo")}>
                <Undo2 size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Redo (Ctrl+Y)" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("redo")}>
                <Redo2 size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Print" onClick={() => window.print()}>
                <Printer size={15} />
              </button>
            </div>

            <span className="pw-gdoc-sep" />

            <div className="pw-gdoc-pill-group">
              <select
                className="pw-gdoc-select"
                aria-label="Zoom"
                value={zoom}
                onChange={(e) => {
                  const z = Number(e.target.value);
                  setZoom(z);
                  syncMeta({ zoom: z });
                }}
              >
                {[50, 75, 90, 100, 125, 150, 200].map((z) => (
                  <option key={z} value={z}>{z}%</option>
                ))}
              </select>
            </div>

            <span className="pw-gdoc-sep" />

            <div className="pw-gdoc-pill-group">
              <select
                className="pw-gdoc-select"
                aria-label="Paragraph style"
                disabled={readOnly}
                defaultValue="p"
                onChange={(e) => execCmd("formatBlock", e.target.value)}
              >
                <option value="p">Normal text</option>
                <option value="h1">Heading 1</option>
                <option value="h2">Heading 2</option>
                <option value="h3">Heading 3</option>
                <option value="pre">Code block</option>
              </select>

              <select
                className="pw-gdoc-select"
                aria-label="Font family"
                disabled={readOnly}
                value={fontFamily}
                onChange={(e) => applyFontFamily(e.target.value)}
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f.label} value={f.value}>{f.label}</option>
                ))}
              </select>

              <div className="pw-gdoc-size-stepper" aria-label="Font size">
                <button
                  type="button"
                  className="pw-gdoc-tool"
                  title="Decrease font size"
                  disabled={readOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyFontSizePt(fontSize - 1)}
                >
                  −
                </button>
                <input
                  type="number"
                  aria-label="Font size in points"
                  min={8}
                  max={72}
                  disabled={readOnly}
                  value={fontSize}
                  onChange={(e) => applyFontSizePt(Number(e.target.value) || 11)}
                />
                <button
                  type="button"
                  className="pw-gdoc-tool"
                  title="Increase font size"
                  disabled={readOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyFontSizePt(fontSize + 1)}
                >
                  +
                </button>
              </div>
            </div>

            <span className="pw-gdoc-sep" />

            {/* Text decorations */}
            <div className="pw-gdoc-pill-group">
              <button type="button" className="pw-gdoc-tool" title="Bold (Ctrl+B)" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("bold")}>
                <Bold size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Italic (Ctrl+I)" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("italic")}>
                <Italic size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Underline (Ctrl+U)" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("underline")}>
                <Underline size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Strikethrough" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("strikeThrough")}>
                <Strikethrough size={15} />
              </button>

              {/* Text color swatch popover */}
              <div className="pw-gdoc-pop-wrap">
                <button
                  type="button"
                  className="pw-gdoc-tool pw-gdoc-color-btn"
                  title="Text color"
                  disabled={readOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setColorPop(colorPop === "text" ? null : "text");
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 13 }}>A</span>
                  <span className="pw-gdoc-color-bar" style={{ background: textColor }} />
                </button>
                {colorPop === "text" && (
                  <div className="pw-gdoc-swatch-pop" onClick={(e) => e.stopPropagation()}>
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        className="pw-gdoc-swatch"
                        title={c.label}
                        style={{ background: c.value }}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setTextColor(c.value);
                          execCmd("foreColor", c.value);
                          setColorPop(null);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Highlight swatch popover */}
              <div className="pw-gdoc-pop-wrap">
                <button
                  type="button"
                  className="pw-gdoc-tool pw-gdoc-color-btn"
                  title="Highlight color"
                  disabled={readOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setColorPop(colorPop === "highlight" ? null : "highlight");
                  }}
                >
                  <Highlighter size={14} />
                  <span className="pw-gdoc-color-bar" style={{ background: highlightColor === "transparent" ? "var(--border)" : highlightColor }} />
                </button>
                {colorPop === "highlight" && (
                  <div className="pw-gdoc-swatch-pop" onClick={(e) => e.stopPropagation()}>
                    {HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        className="pw-gdoc-swatch"
                        title={c.label}
                        style={{
                          background: c.value === "transparent" ? "var(--surface)" : c.value,
                        }}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setHighlightColor(c.value);
                          execCmd("hiliteColor", c.value);
                          setColorPop(null);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            <span className="pw-gdoc-sep" />

            {/* Insert & Alignment & Lists */}
            <div className="pw-gdoc-pill-group">
              <button type="button" className="pw-gdoc-tool" title="Insert link" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => setLinkModal(true)}>
                <Link2 size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Insert image" disabled={readOnly} onClick={() => imageInputRef.current?.click()}>
                <ImagePlus size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Insert table" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={insertTable}>
                <Table size={15} />
              </button>
            </div>

            <span className="pw-gdoc-sep" />

            <div className="pw-gdoc-pill-group">
              <button type="button" className="pw-gdoc-tool" title="Align left" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("justifyLeft")}>
                <AlignLeft size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Align center" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("justifyCenter")}>
                <AlignCenter size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Align right" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("justifyRight")}>
                <AlignRight size={15} />
              </button>
              <select
                className="pw-gdoc-select"
                aria-label="Line height"
                title="Line height"
                disabled={readOnly}
                value={lineSpacing}
                onChange={(e) => {
                  setLineSpacing(e.target.value);
                  syncMeta({ lineSpacing: e.target.value });
                }}
              >
                {[
                  ["1.0", "1.0×"],
                  ["1.15", "1.15×"],
                  ["1.5", "1.5×"],
                  ["1.75", "1.75×"],
                  ["2.0", "2.0×"],
                  ["2.5", "2.5×"],
                ].map(([val, lbl]) => (
                  <option key={val} value={val}>LH {lbl}</option>
                ))}
              </select>
              <select
                className="pw-gdoc-select"
                aria-label="Space after paragraph"
                title="Space after paragraph"
                disabled={readOnly}
                value={paraAfter}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setParaAfter(next);
                  syncMeta({ paraAfter: next });
                }}
              >
                {[0, 4, 8, 12, 16, 24].map((px) => (
                  <option key={px} value={px}>After {px}px</option>
                ))}
              </select>
              <button type="button" className="pw-gdoc-tool" title="Decrease indent (Shift+Tab)" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => handleTabIndent(true)}>
                <IndentDecrease size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Increase indent / Tab" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => handleTabIndent(false)}>
                <IndentIncrease size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Checklist" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={insertChecklist}>
                <CheckSquare size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Bullet list" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("insertUnorderedList")}>
                <List size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Numbered list" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("insertOrderedList")}>
                <ListOrdered size={15} />
              </button>
              <button type="button" className="pw-gdoc-tool" title="Clear formatting" disabled={readOnly} onMouseDown={(e) => e.preventDefault()} onClick={() => execCmd("removeFormat")}>
                <Eraser size={15} />
              </button>
            </div>

            <div className="pw-gdoc-pill-end">
              <button
                type="button"
                className="pw-gdoc-mode-btn"
                onClick={() => {
                  const next = mode === "Editing" ? "Viewing" : "Editing";
                  setMode(next);
                  syncMeta({ protectedDoc: next === "Viewing" });
                }}
              >
                {mode === "Editing" ? <Pencil size={13} /> : <Eye size={13} />}
                <span>{mode}</span>
              </button>
              <button
                type="button"
                className="pw-gdoc-tool"
                title="Hide toolbar"
                onClick={() => setToolbarCollapsed(true)}
              >
                <ChevronUp size={15} />
              </button>
            </div>
          </div>
        )}
        {toolbarCollapsed && (
          <div className="pw-gdoc-collapsed-bar">
            <button type="button" className="pw-gdoc-mode-btn" onClick={() => setToolbarCollapsed(false)}>
              <ChevronDown size={14} /> Show formatting toolbar
            </button>
          </div>
        )}
      </header>

      {/* Find & Replace inline bar */}
      {findOpen && (
        <div className="pw-gdoc-findbar">
          <input
            aria-label="Find in tab"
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
          <Button type="button" disabled={readOnly} onClick={runFindReplace}>
            Replace all
          </Button>
          <Button type="button" kind="text" onClick={() => setFindOpen(false)}>
            Close
          </Button>
        </div>
      )}

      {/* Mobile Tabs Switcher Strip */}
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
        <button type="button" className="pw-gdoc-tool" title="Add tab" onClick={addTab}>
          <Plus size={15} />
        </button>
      </div>

      {/* Main Body: Left Document Tabs Sidebar + Ruler + Page */}
      <div className={`pw-gdoc-body ${sidebarOpen ? "with-sidebar" : ""}`}>
        {sidebarOpen ? (
          <aside className="pw-gdoc-tabs-sidebar" aria-label="Document tabs">
            <div className="pw-gdoc-tabs-top">
              <IconButton label="Collapse tabs sidebar" onClick={() => setSidebarOpen(false)}>
                <PanelLeftClose size={16} />
              </IconButton>
            </div>
            <div className="pw-gdoc-tabs-head">
              <span>Document tabs</span>
              <IconButton label="Add document tab" onClick={addTab}>
                <Plus size={16} />
              </IconButton>
            </div>
            <div className="pw-gdoc-tabs-list">
              {tabs.map((tab) => (
                <div
                  key={tab.id}
                  className={`pw-gdoc-tab-item ${tab.id === activeTab.id ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="pw-gdoc-tab-btn"
                    onClick={() => switchTab(tab.id)}
                  >
                    <FileText size={15} aria-hidden="true" />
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
                      <div className="pw-gdoc-menu-pop right" onClick={(e) => e.stopPropagation()}>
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
                            duplicateTab(tab);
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
                              deleteTab(tab.id);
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
            <IconButton label="Show document tabs" onClick={() => setSidebarOpen(true)}>
              <PanelLeftOpen size={17} />
            </IconButton>
          </div>
        )}

        <div className="pw-gdoc-stage">
          {showRuler && !pageless && (
            <div className="pw-gdoc-ruler" aria-hidden="true">
              <Ruler size={12} />
              {[1, 2, 3, 4, 5, 6, 7].map((inch) => (
                <span key={inch}>{inch}</span>
              ))}
            </div>
          )}
          <div className={`pw-gdoc-ground ${pageless ? "pageless" : ""}`}>
            <article
              className={`pw-gdoc-paper ${orientation.toLowerCase()} ${pageSize.toLowerCase()} ${pageless ? "pageless" : ""}`}
              style={{
                padding: pageless ? "28px 32px" : marginPad,
                lineHeight: lineSpacing,
                "--doc-para-after": `${paraAfter}px`,
                fontFamily,
                fontSize: `${fontSize}pt`,
                transform: zoom !== 100 ? `scale(${zoom / 100})` : undefined,
                transformOrigin: "top center",
              }}
            >
              {watermark !== "None" && (
                <div className="pw-gdoc-watermark" aria-hidden="true">
                  {watermark}
                </div>
              )}
              {!pageless && headerText && (
                <header className="pw-gdoc-page-hf">{headerText}</header>
              )}
              <div
                ref={editorRef}
                className="pw-gdoc-editable"
                contentEditable={!readOnly}
                suppressContentEditableWarning
                aria-label={`${file.name} — ${activeTab?.title || "Document"}`}
                onInput={(e) => updateActiveContent(e.currentTarget.innerHTML)}
                onKeyDown={(e) => {
                  if (e.key === "Tab" && !readOnly) {
                    e.preventDefault();
                    handleTabIndent(e.shiftKey);
                  }
                }}
              />
              {!pageless && (footerText || showPageNumbers) && (
                <footer className="pw-gdoc-page-hf bottom">
                  <span>{footerText}</span>
                  {showPageNumbers && <span>{activeTab?.title}</span>}
                </footer>
              )}
            </article>
          </div>
          <div className="pw-gdoc-statusbar">
            <span>{activeTab?.title} · {wordCount} words · {charCount} chars</span>
            <span>{tabs.length} {tabs.length === 1 ? "tab" : "tabs"} · {totalWords} total words</span>
          </div>
        </div>
      </div>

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
                setTabs(nextTabs);
                syncMeta({ docTabs: nextTabs }, nextTabs, activeTabId);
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
              <Button type="button" onClick={() => setRenamingTab(null)}>Cancel</Button>
              <Button kind="primary" type="submit">Save</Button>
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
              if (safeUrl) {
                const text = (linkLabel.trim() || safeUrl).replace(/[<>]/g, "");
                execCmd("insertHTML", `<a href="${safeUrl.replace(/"/g, "")}" target="_blank" rel="noreferrer">${text}</a>`);
              }
              setLinkModal(false);
              setLinkUrl("https://");
              setLinkLabel("");
            }}
          >
            <Field label="Text" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder="Display text" />
            <Field label="URL" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} required autoFocus />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setLinkModal(false)}>Cancel</Button>
              <Button kind="primary" type="submit">Insert</Button>
            </div>
          </form>
        </Modal>
      )}

      {pageSetupOpen && (
        <Modal title="Page setup" onClose={() => setPageSetupOpen(false)}>
          <div className="pw-form">
            <div className="pw-form-grid">
              <Select
                label="Orientation"
                value={orientation}
                options={["Portrait", "Landscape"]}
                onChange={(e) => {
                  setOrientation(e.target.value);
                  syncMeta({ orientation: e.target.value });
                }}
              />
              <Select
                label="Page size"
                value={pageSize}
                options={["A4", "Letter", "Legal"]}
                onChange={(e) => {
                  setPageSize(e.target.value);
                  syncMeta({ pageSize: e.target.value });
                }}
              />
              <Select
                label="Margins"
                value={margins}
                options={["Narrow", "Normal", "Wide"]}
                onChange={(e) => {
                  setMargins(e.target.value);
                  syncMeta({ margins: e.target.value });
                }}
              />
              <Select
                label="Line spacing"
                value={lineSpacing}
                options={["1.15", "1.5", "2.0"]}
                onChange={(e) => {
                  setLineSpacing(e.target.value);
                  syncMeta({ lineSpacing: e.target.value });
                }}
              />
            </div>
            <Select
              label="Watermark"
              value={watermark}
              options={["None", "DRAFT", "CONFIDENTIAL", "FINAL"]}
              onChange={(e) => {
                setWatermark(e.target.value);
                syncMeta({ watermark: e.target.value });
              }}
            />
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
            <label className="pw-checkbox">
              <input
                type="checkbox"
                checked={showPageNumbers}
                onChange={(e) => {
                  setShowPageNumbers(e.target.checked);
                  syncMeta({ showPageNumbers: e.target.checked });
                }}
              />{" "}
              Show tab footer label
            </label>
            <div className="pw-form-actions">
              <Button kind="primary" type="button" onClick={() => setPageSetupOpen(false)}>Done</Button>
            </div>
          </div>
        </Modal>
      )}

      {wordCountOpen && (
        <Modal title="Word count" onClose={() => setWordCountOpen(false)}>
          <div className="pw-form">
            <p><strong>Current tab ({activeTab?.title}):</strong> {wordCount} words · {charCount} characters</p>
            <p><strong>All tabs ({tabs.length}):</strong> {totalWords} words</p>
            <div className="pw-form-actions">
              <Button kind="primary" type="button" onClick={() => setWordCountOpen(false)}>Close</Button>
            </div>
          </div>
        </Modal>
      )}

      {shortcutsOpen && (
        <Modal title="Keyboard shortcuts" onClose={() => setShortcutsOpen(false)}>
          <div className="pw-form">
            <p><kbd>Ctrl+S</kbd> Save document</p>
            <p><kbd>Ctrl+B / I / U</kbd> Bold / Italic / Underline</p>
            <p><kbd>Ctrl+Z / Y</kbd> Undo / Redo</p>
            <p><kbd>Ctrl+H</kbd> Find and replace</p>
            <p><kbd>Ctrl+Shift+C</kbd> Word count</p>
            <div className="pw-form-actions">
              <Button kind="primary" type="button" onClick={() => setShortcutsOpen(false)}>Close</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
