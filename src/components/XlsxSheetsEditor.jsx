import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowRightToLine,
  PaintBucket,
  Printer,
  Eraser,
  Plus,
  MoreVertical,
  Table,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Maximize2,
  Minimize2,
  Save,
  Star,
  Clock,
  Copy,
  Download,
  Trash2,
  Calculator,
  Check,
  Keyboard,
  SlidersHorizontal,
} from "lucide-react";
import { Button, Field, IconButton, Modal } from "./ui";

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

const FILL_COLORS = [
  { label: "None", value: "transparent" },
  { label: "Soft Blue", value: "#eef3ff" },
  { label: "Soft Teal", value: "#e6f6f3" },
  { label: "Butter", value: "#fef9c3" },
  { label: "Peach", value: "#ffedd5" },
  { label: "Rose", value: "#ffe4e6" },
  { label: "Lavender", value: "#f3e8ff" },
];

const FONT_FAMILIES = [
  { label: "DM Sans", value: '"DM Sans", sans-serif' },
  { label: "Plus Jakarta", value: '"Plus Jakarta Sans", sans-serif' },
  { label: "Inter", value: '"Inter", sans-serif' },
  { label: "Manrope", value: '"Manrope", sans-serif' },
  { label: "IBM Plex Sans", value: '"IBM Plex Sans", sans-serif' },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Courier New", value: '"Courier New", monospace' },
];

function MenuDropdown({ label, open, onToggle, items }) {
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
                  item.onClick?.();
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

function parseRichWorkbook(value, parseWorkbook) {
  const base = parseWorkbook(value, false);
  let styles = {};
  let colWidth = 120;
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      if (parsed.styles) styles = parsed.styles;
      if (Number(parsed.colWidth) >= 60) colWidth = Number(parsed.colWidth);
    }
  } catch {
    // plain 2D array fallback
  }
  return { ...base, styles, colWidth };
}

function formatCellDisplay(rawVal, st = {}) {
  if (rawVal === "" || rawVal === null || rawVal === undefined) return "";
  const num = Number(rawVal);
  if (Number.isNaN(num) || String(rawVal).trim() === "") return rawVal;
  const decimals = typeof st.decimals === "number" ? st.decimals : null;
  if (st.numFmt === "currency") {
    return num.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: decimals ?? 2,
      maximumFractionDigits: decimals ?? 2,
    });
  }
  if (st.numFmt === "percent") {
    return `${(num * 100).toFixed(decimals ?? 0)}%`;
  }
  if (decimals !== null) {
    return num.toFixed(decimals);
  }
  return rawVal;
}

export default function XlsxSheetsEditor({
  file,
  value,
  onChange,
  parseWorkbook,
  evaluateFormula,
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
  const wb = useMemo(() => parseRichWorkbook(value, parseWorkbook), [value, parseWorkbook]);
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
  const sheetStyles = wb.styles?.[activeSheetName] || {};

  const [active, setActive] = useState([
    Math.min(1, rows.length - 1),
    Math.min(1, (rows[0]?.length || 1) - 1),
  ]);
  const [r, c] = active;
  const cell = rows[r]?.[c] || "";
  const cellKey = `${r}:${c}`;
  const activeCellStyle = sheetStyles[cellKey] || {};

  const [docTitle, setDocTitle] = useState(file.name);
  const [openMenu, setOpenMenu] = useState(null);
  const [colorPop, setColorPop] = useState(null);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [showFormulaBar, setShowFormulaBar] = useState(true);
  const [freeze, setFreeze] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [colWidth, setColWidth] = useState(wb.colWidth || 120);
  const [filter, setFilter] = useState("");
  const [sheetMenu, setSheetMenu] = useState(null);
  const [renamingSheet, setRenamingSheet] = useState(null);
  const [renameSheetVal, setRenameSheetVal] = useState("");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    function closeAll() {
      setOpenMenu(null);
      setColorPop(null);
      setSheetMenu(null);
    }
    window.addEventListener("click", closeAll);
    return () => window.removeEventListener("click", closeAll);
  }, []);

  function serialize(
    nextRows,
    targetSheet = activeSheetName,
    nextSheetsMap = wb.sheets,
    nextStylesMap = wb.styles,
    nextColWidth = colWidth,
  ) {
    const updatedSheets = { ...nextSheetsMap, [targetSheet]: nextRows };
    const names = Object.keys(updatedSheets);
    const hasStyles = Object.values(nextStylesMap || {}).some(
      (m) => m && Object.keys(m).length > 0,
    );
    if (names.length === 1 && names[0] === "Sheet 1" && !hasStyles && nextColWidth === 120) {
      onChange(JSON.stringify(nextRows));
    } else {
      onChange(
        JSON.stringify({
          sheets: updatedSheets,
          activeSheet: targetSheet,
          styles: nextStylesMap || {},
          colWidth: nextColWidth,
        }),
      );
    }
  }

  function setCell(row, col, text) {
    const next = rows.map((x) => [...x]);
    while (next.length <= row) next.push(Array(rows[0]?.length || 3).fill(""));
    next[row][col] = text;
    serialize(next);
  }

  function updateCellStyle(patch) {
    const nextSheetStyles = {
      ...sheetStyles,
      [cellKey]: { ...activeCellStyle, ...patch },
    };
    const nextStylesMap = { ...wb.styles, [activeSheetName]: nextSheetStyles };
    serialize(rows, activeSheetName, wb.sheets, nextStylesMap);
  }

  function clearCellFormatting() {
    const nextSheetStyles = { ...sheetStyles };
    delete nextSheetStyles[cellKey];
    const nextStylesMap = { ...wb.styles, [activeSheetName]: nextSheetStyles };
    serialize(rows, activeSheetName, wb.sheets, nextStylesMap);
  }

  function switchSheet(nextName) {
    setSheet(nextName);
    setActive([0, 0]);
  }

  function addSheet() {
    let idx = sheets.length + 1;
    while (wb.sheets[`Sheet ${idx}`]) idx++;
    const nextName = `Sheet ${idx}`;
    const initialRows = [
      ["Column A", "Column B", "Column C"],
      ["", "", ""],
    ];
    serialize(initialRows, nextName, { ...wb.sheets, [nextName]: initialRows });
    switchSheet(nextName);
  }

  function duplicateSheet(name) {
    const copyName = `${name} copy`;
    const copiedRows = (wb.sheets[name] || []).map((row) => [...row]);
    const nextStyles = {
      ...wb.styles,
      [copyName]: structuredClone(wb.styles?.[name] || {}),
    };
    serialize(copiedRows, copyName, { ...wb.sheets, [copyName]: copiedRows }, nextStyles);
    switchSheet(copyName);
  }

  function deleteSheet(name) {
    if (sheets.length <= 1) return;
    const nextSheets = { ...wb.sheets };
    delete nextSheets[name];
    const nextStyles = { ...wb.styles };
    delete nextStyles[name];
    const nextActive = Object.keys(nextSheets)[0];
    serialize(nextSheets[nextActive], nextActive, nextSheets, nextStyles);
    switchSheet(nextActive);
  }

  function applyFormula(fn) {
    if (!fn) return;
    const colChar = String.fromCharCode(65 + c);
    const endRow = Math.max(2, r);
    const tpl =
      fn === "IF"
        ? `=IF(${colChar}2>0, "Yes", "No")`
        : `=${fn}(${colChar}2:${colChar}${endRow})`;
    setCell(r, c, tpl);
  }

  const sheetStats = useMemo(() => {
    const nums = [];
    rows.slice(1).forEach((row) =>
      row.forEach((raw) => {
        const v = evaluateFormula(raw, rows);
        if (v !== "" && v !== null && !Number.isNaN(Number(v))) nums.push(Number(v));
      }),
    );
    const sum = nums.reduce((a, b) => a + b, 0);
    return {
      count: nums.length,
      sum: Math.round(sum * 100) / 100,
      avg: nums.length ? Math.round((sum / nums.length) * 100) / 100 : 0,
      min: nums.length ? Math.min(...nums) : 0,
      max: nums.length ? Math.max(...nums) : 0,
    };
  }, [rows, evaluateFormula]);

  const currentFontSize = activeCellStyle.fontSize || 11;
  const currentFontFamily = activeCellStyle.fontFamily || FONT_FAMILIES[0].value;

  const menus = {
    File: [
      { label: "Save now", icon: Save, shortcut: "Ctrl+S", onClick: onSave, disabled: !dirty },
      { label: "Make a copy", icon: Copy, onClick: onDuplicate },
      { label: "Export CSV", icon: Download, onClick: onExport },
      { divider: true },
      { label: "Version history", icon: Clock, onClick: onOpenHistory },
      { label: "Compare versions", icon: SlidersHorizontal, onClick: onOpenCompare },
      { divider: true },
      { label: "Print", icon: Printer, onClick: () => window.print() },
      { label: "Move to Trash", icon: Trash2, onClick: onTrash },
    ],
    Edit: [
      { label: "Clear cell value", onClick: () => setCell(r, c, "") },
      { label: "Clear cell formatting", icon: Eraser, onClick: clearCellFormatting },
      { divider: true },
      {
        label: "Delete active row",
        disabled: rows.length < 2,
        onClick: () => serialize(rows.filter((_, i) => i !== r)),
      },
      {
        label: "Delete active column",
        disabled: (rows[0]?.length || 0) < 2,
        onClick: () => serialize(rows.map((row) => row.filter((_, j) => j !== c))),
      },
    ],
    View: [
      { label: "Freeze header row", checked: freeze, onClick: () => setFreeze((v) => !v) },
      { label: "Formula bar", checked: showFormulaBar, onClick: () => setShowFormulaBar((v) => !v) },
      { divider: true },
      {
        label: fullscreen ? "Exit full screen" : "Full screen",
        icon: fullscreen ? Minimize2 : Maximize2,
        onClick: onToggleFullscreen,
      },
    ],
    Insert: [
      {
        label: "Row below",
        onClick: () => serialize([...rows, Array(rows[0]?.length || 3).fill("")]),
      },
      {
        label: "Column right",
        onClick: () => serialize(rows.map((row) => [...row, ""])),
      },
      { label: "New sheet tab", icon: Plus, onClick: addSheet },
      { divider: true },
      { label: "Function: SUM", onClick: () => applyFormula("SUM") },
      { label: "Function: AVERAGE", onClick: () => applyFormula("AVERAGE") },
      { label: "Function: COUNT", onClick: () => applyFormula("COUNT") },
      { label: "Function: IF", onClick: () => applyFormula("IF") },
    ],
    Format: [
      { label: "Bold", icon: Bold, checked: Boolean(activeCellStyle.bold), onClick: () => updateCellStyle({ bold: !activeCellStyle.bold }) },
      { label: "Italic", icon: Italic, checked: Boolean(activeCellStyle.italic), onClick: () => updateCellStyle({ italic: !activeCellStyle.italic }) },
      { label: "Underline", icon: Underline, checked: Boolean(activeCellStyle.underline), onClick: () => updateCellStyle({ underline: !activeCellStyle.underline }) },
      { label: "Strikethrough", icon: Strikethrough, checked: Boolean(activeCellStyle.strike), onClick: () => updateCellStyle({ strike: !activeCellStyle.strike }) },
      { divider: true },
      { label: "Align left", icon: AlignLeft, onClick: () => updateCellStyle({ align: "left" }) },
      { label: "Align center", icon: AlignCenter, onClick: () => updateCellStyle({ align: "center" }) },
      { label: "Align right", icon: AlignRight, onClick: () => updateCellStyle({ align: "right" }) },
      { divider: true },
      { label: "Clear formatting", icon: Eraser, onClick: clearCellFormatting },
    ],
    Data: [
      {
        label: "Sort column A–Z",
        onClick: () =>
          serialize([
            rows[0],
            ...rows.slice(1).sort((a, b) => String(a[c] || "").localeCompare(String(b[c] || ""))),
          ]),
      },
      {
        label: "Sort column Z–A",
        onClick: () =>
          serialize([
            rows[0],
            ...rows.slice(1).sort((a, b) => String(b[c] || "").localeCompare(String(a[c] || ""))),
          ]),
      },
      {
        label: "Remove duplicate rows",
        onClick: () => {
          const seen = new Set();
          const deduped = rows.filter((row, idx) => {
            if (idx === 0) return true;
            const key = JSON.stringify(row);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
          serialize(deduped);
        },
      },
    ],
    Tools: [
      { label: "Auto-sum column", icon: Calculator, onClick: () => applyFormula("SUM") },
      { label: "Widen columns (+20px)", onClick: () => { const w = Math.min(400, colWidth + 20); setColWidth(w); serialize(rows, activeSheetName, wb.sheets, wb.styles, w); } },
      { label: "Narrow columns (−20px)", onClick: () => { const w = Math.max(60, colWidth - 20); setColWidth(w); serialize(rows, activeSheetName, wb.sheets, wb.styles, w); } },
    ],
    Max: [{ label: "Analyze workbook with Max", icon: Sparkles, onClick: onAskMax }],
    Help: [
      { label: "Shortcuts & formulas", icon: Keyboard, onClick: () => setShortcutsOpen(true) },
    ],
  };

  return (
    <div className={`pw-gdoc-shell pw-gsheet-shell ${fullscreen ? "is-fullscreen" : ""}`}>
      <header className="pw-gdoc-header">
        <div className="pw-gdoc-header-row">
          <div className="pw-gdoc-title-group">
            <IconButton label="Back to workspace" onClick={onBack}>
              <ArrowLeft size={18} />
            </IconButton>
            <span className="pw-gdoc-doc-badge xlsx" aria-hidden="true">
              <Table size={16} />
            </span>
            <div className="pw-gdoc-title-stack">
              <div className="pw-gdoc-title-line">
                <input
                  className="pw-gdoc-title-input"
                  aria-label="Workbook title"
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
                  label={file.favorite ? "Remove favorite" : "Favorite workbook"}
                  className={`pw-gdoc-mini-icon ${file.favorite ? "pw-star-active" : ""}`}
                  onClick={onToggleFavorite}
                >
                  <Star size={15} fill={file.favorite ? "currentColor" : "none"} />
                </IconButton>
                <span className="pw-gdoc-sync-pill">{dirty ? "Unsaved" : syncLabel}</span>
              </div>
              <nav className="pw-gdoc-menubar" aria-label="Spreadsheet menus">
                {Object.entries(menus).map(([name, items]) => (
                  <MenuDropdown
                    key={name}
                    label={name}
                    open={openMenu === name}
                    onToggle={(force) =>
                      setOpenMenu(force === false ? null : openMenu === name ? null : name)
                    }
                    items={items}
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

        {/* Single-Row Pill Toolbar */}
        {!toolbarCollapsed ? (
          <div className="pw-gdoc-pillbar" role="toolbar" aria-label="Spreadsheet toolbar">
            <div className="pw-gdoc-pill-group">
              <button type="button" className="pw-gdoc-tool" title="Print" onClick={() => window.print()}>
                <Printer size={15} />
              </button>
              <button
                type="button"
                className="pw-gdoc-tool"
                title="Add row"
                onClick={() => serialize([...rows, Array(rows[0]?.length || 3).fill("")])}
              >
                <Plus size={15} />
              </button>
              <select
                className="pw-gdoc-select"
                aria-label="Zoom"
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
              >
                {[50, 75, 90, 100, 125, 150, 200].map((z) => (
                  <option key={z} value={z}>{z}%</option>
                ))}
              </select>
            </div>

            <span className="pw-gdoc-sep" />

            <div className="pw-gdoc-pill-group">
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.numFmt === "currency" ? "active" : ""}`}
                title="Format as currency ($)"
                onClick={() =>
                  updateCellStyle({
                    numFmt: activeCellStyle.numFmt === "currency" ? undefined : "currency",
                  })
                }
              >
                <span style={{ fontWeight: 700, fontSize: 13 }}>$</span>
              </button>
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.numFmt === "percent" ? "active" : ""}`}
                title="Format as percent (%)"
                onClick={() =>
                  updateCellStyle({
                    numFmt: activeCellStyle.numFmt === "percent" ? undefined : "percent",
                  })
                }
              >
                <span style={{ fontWeight: 700, fontSize: 13 }}>%</span>
              </button>
              <button
                type="button"
                className="pw-gdoc-tool"
                title="Decrease decimal places"
                onClick={() =>
                  updateCellStyle({
                    decimals: Math.max(0, (activeCellStyle.decimals ?? 2) - 1),
                  })
                }
              >
                <span style={{ fontSize: 11, fontWeight: 700 }}>.0←</span>
              </button>
              <button
                type="button"
                className="pw-gdoc-tool"
                title="Increase decimal places"
                onClick={() =>
                  updateCellStyle({
                    decimals: Math.min(6, (activeCellStyle.decimals ?? 1) + 1),
                  })
                }
              >
                <span style={{ fontSize: 11, fontWeight: 700 }}>.00→</span>
              </button>
            </div>

            <span className="pw-gdoc-sep" />

            <div className="pw-gdoc-pill-group">
              <select
                className="pw-gdoc-select"
                aria-label="Cell font family"
                value={currentFontFamily}
                onChange={(e) => updateCellStyle({ fontFamily: e.target.value })}
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f.label} value={f.value}>{f.label}</option>
                ))}
              </select>

              <div className="pw-gdoc-size-stepper" aria-label="Cell font size">
                <button
                  type="button"
                  className="pw-gdoc-tool"
                  title="Decrease font size"
                  onClick={() => updateCellStyle({ fontSize: Math.max(8, currentFontSize - 1) })}
                >
                  −
                </button>
                <input
                  type="number"
                  aria-label="Cell font size in points"
                  min={8}
                  max={36}
                  value={currentFontSize}
                  onChange={(e) =>
                    updateCellStyle({
                      fontSize: Math.max(8, Math.min(36, Number(e.target.value) || 11)),
                    })
                  }
                />
                <button
                  type="button"
                  className="pw-gdoc-tool"
                  title="Increase font size"
                  onClick={() => updateCellStyle({ fontSize: Math.min(36, currentFontSize + 1) })}
                >
                  +
                </button>
              </div>
            </div>

            <span className="pw-gdoc-sep" />

            <div className="pw-gdoc-pill-group">
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.bold ? "active" : ""}`}
                title="Bold"
                onClick={() => updateCellStyle({ bold: !activeCellStyle.bold })}
              >
                <Bold size={15} />
              </button>
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.italic ? "active" : ""}`}
                title="Italic"
                onClick={() => updateCellStyle({ italic: !activeCellStyle.italic })}
              >
                <Italic size={15} />
              </button>
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.underline ? "active" : ""}`}
                title="Underline"
                onClick={() => updateCellStyle({ underline: !activeCellStyle.underline })}
              >
                <Underline size={15} />
              </button>
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.strike ? "active" : ""}`}
                title="Strikethrough"
                onClick={() => updateCellStyle({ strike: !activeCellStyle.strike })}
              >
                <Strikethrough size={15} />
              </button>

              <div className="pw-gdoc-pop-wrap">
                <button
                  type="button"
                  className="pw-gdoc-tool pw-gdoc-color-btn"
                  title="Text color"
                  onClick={(e) => {
                    e.stopPropagation();
                    setColorPop(colorPop === "text" ? null : "text");
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 13 }}>A</span>
                  <span className="pw-gdoc-color-bar" style={{ background: activeCellStyle.color || "#1e2433" }} />
                </button>
                {colorPop === "text" && (
                  <div className="pw-gdoc-swatch-pop" onClick={(e) => e.stopPropagation()}>
                    {TEXT_COLORS.map((col) => (
                      <button
                        key={col.value}
                        type="button"
                        className="pw-gdoc-swatch"
                        title={col.label}
                        style={{ background: col.value }}
                        onClick={() => {
                          updateCellStyle({ color: col.value });
                          setColorPop(null);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="pw-gdoc-pop-wrap">
                <button
                  type="button"
                  className="pw-gdoc-tool pw-gdoc-color-btn"
                  title="Fill color"
                  onClick={(e) => {
                    e.stopPropagation();
                    setColorPop(colorPop === "fill" ? null : "fill");
                  }}
                >
                  <PaintBucket size={14} />
                  <span className="pw-gdoc-color-bar" style={{ background: activeCellStyle.bg && activeCellStyle.bg !== "transparent" ? activeCellStyle.bg : "var(--border)" }} />
                </button>
                {colorPop === "fill" && (
                  <div className="pw-gdoc-swatch-pop" onClick={(e) => e.stopPropagation()}>
                    {FILL_COLORS.map((col) => (
                      <button
                        key={col.label}
                        type="button"
                        className="pw-gdoc-swatch"
                        title={col.label}
                        style={{ background: col.value === "transparent" ? "var(--surface)" : col.value }}
                        onClick={() => {
                          updateCellStyle({ bg: col.value });
                          setColorPop(null);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            <span className="pw-gdoc-sep" />

            <div className="pw-gdoc-pill-group">
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.align === "left" ? "active" : ""}`}
                title="Align left"
                onClick={() => updateCellStyle({ align: "left" })}
              >
                <AlignLeft size={15} />
              </button>
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.align === "center" ? "active" : ""}`}
                title="Align center"
                onClick={() => updateCellStyle({ align: "center" })}
              >
                <AlignCenter size={15} />
              </button>
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.align === "right" ? "active" : ""}`}
                title="Align right"
                onClick={() => updateCellStyle({ align: "right" })}
              >
                <AlignRight size={15} />
              </button>
              <button
                type="button"
                className={`pw-gdoc-tool ${activeCellStyle.border ? "active" : ""}`}
                title="Toggle cell borders"
                onClick={() => updateCellStyle({ border: !activeCellStyle.border })}
              >
                <Table size={14} />
              </button>
              <button
                type="button"
                className="pw-gdoc-tool"
                title="Clear cell formatting"
                onClick={clearCellFormatting}
              >
                <Eraser size={15} />
              </button>
            </div>

            <span className="pw-gdoc-sep" />

            <div className="pw-gdoc-pill-group">
              <select
                className="pw-gdoc-select"
                aria-label="Insert formula function"
                value=""
                onChange={(e) => applyFormula(e.target.value)}
              >
                <option value="">fx Function…</option>
                <option value="SUM">SUM</option>
                <option value="AVERAGE">AVERAGE</option>
                <option value="MIN">MIN</option>
                <option value="MAX">MAX</option>
                <option value="COUNT">COUNT</option>
                <option value="MEDIAN">MEDIAN</option>
                <option value="IF">IF</option>
              </select>

              <input
                className="pw-gdoc-filter-input"
                aria-label="Filter table rows"
                placeholder="Filter rows…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>

            <div className="pw-gdoc-pill-end">
              <button type="button" className="pw-gdoc-tool" title="Hide toolbar" onClick={() => setToolbarCollapsed(true)}>
                <ChevronUp size={15} />
              </button>
            </div>
          </div>
        ) : (
          <div className="pw-gdoc-collapsed-bar">
            <button type="button" className="pw-gdoc-mode-btn" onClick={() => setToolbarCollapsed(false)}>
              <ChevronDown size={14} /> Show formatting toolbar
            </button>
          </div>
        )}
      </header>

      {/* Formula Bar */}
      {showFormulaBar && (
        <div className="pw-formula-bar pw-gsheet-formula">
          <span>
            {String.fromCharCode(65 + c)}
            {r + 1}
          </span>
          <strong>fx</strong>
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
                .querySelector(`.pw-gsheet-grid input[data-cell="${nextRow}-${nextCol}"]`)
                ?.focus();
            }}
          >
            <ArrowRightToLine size={15} />
          </button>
        </div>
      )}

      {/* Grid */}
      <div className={`pw-spreadsheet-scroll pw-gsheet-grid ${freeze ? "freeze" : ""}`}>
        <table
          className="pw-spreadsheet"
          style={{
            transform: zoom !== 100 ? `scale(${zoom / 100})` : undefined,
            transformOrigin: "top left",
          }}
        >
          <thead>
            <tr>
              <th />
              {Array.from(
                { length: Math.max(...rows.map((x) => x.length), 5) },
                (_, i) => (
                  <th key={i} style={{ minWidth: colWidth, width: colWidth }}>
                    {String.fromCharCode(65 + i)}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) =>
              filter &&
              i > 0 &&
              !row.join(" ").toLowerCase().includes(filter.toLowerCase()) ? null : (
                <tr key={i}>
                  <th>{i + 1}</th>
                  {row.map((v, j) => {
                    const st = sheetStyles[`${i}:${j}`] || {};
                    const decoration = [
                      st.underline ? "underline" : "",
                      st.strike ? "line-through" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <td
                        key={j}
                        className={i === r && j === c ? "active" : ""}
                        style={{
                          minWidth: colWidth,
                          width: colWidth,
                          background: st.bg && st.bg !== "transparent" ? st.bg : undefined,
                          boxShadow: st.border ? "inset 0 0 0 1.5px var(--ink)" : undefined,
                        }}
                      >
                        <input
                          aria-label={`Cell ${String.fromCharCode(65 + j)}${i + 1}`}
                          data-cell={`${i}-${j}`}
                          value={
                            i === r && j === c
                              ? v
                              : formatCellDisplay(evaluateFormula(v, rows), st)
                          }
                          style={{
                            fontWeight: st.bold ? 700 : undefined,
                            fontStyle: st.italic ? "italic" : undefined,
                            textDecoration: decoration || undefined,
                            fontSize: st.fontSize ? `${st.fontSize}pt` : undefined,
                            fontFamily: st.fontFamily || undefined,
                            color: st.color || undefined,
                            textAlign: st.align || undefined,
                            background: "transparent",
                          }}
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
                            e.currentTarget
                              .closest("table")
                              ?.querySelector(`input[data-cell="${nextRow}-${nextCol}"]`)
                              ?.focus();
                          }}
                        />
                      </td>
                    );
                  })}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Sheet Tabs Bar */}
      <div className="pw-gsheet-tabsbar">
        <div className="pw-gsheet-tabs-left">
          <IconButton label="Add worksheet" onClick={addSheet}>
            <Plus size={16} />
          </IconButton>
          {sheets.map((s) => (
            <div key={s} className={`pw-gsheet-tab ${activeSheetName === s ? "active" : ""}`}>
              <button type="button" className="pw-gsheet-tab-name" onClick={() => switchSheet(s)}>
                {s}
              </button>
              <div className="pw-gdoc-pop-wrap">
                <button
                  type="button"
                  className="pw-gdoc-tab-more"
                  aria-label={`Options for ${s}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSheetMenu(sheetMenu === s ? null : s);
                  }}
                >
                  <MoreVertical size={13} />
                </button>
                {sheetMenu === s && (
                  <div className="pw-gdoc-menu-pop up" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="pw-gdoc-menu-item"
                      onClick={() => {
                        setRenamingSheet(s);
                        setRenameSheetVal(s);
                        setSheetMenu(null);
                      }}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="pw-gdoc-menu-item"
                      onClick={() => {
                        duplicateSheet(s);
                        setSheetMenu(null);
                      }}
                    >
                      Duplicate
                    </button>
                    {sheets.length > 1 && (
                      <button
                        type="button"
                        className="pw-gdoc-menu-item danger"
                        onClick={() => {
                          deleteSheet(s);
                          setSheetMenu(null);
                        }}
                      >
                        Delete sheet
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="pw-gsheet-stats">
          {sheetStats.count > 0 && (
            <span>
              <Calculator size={13} /> Sum: {sheetStats.sum} · Avg: {sheetStats.avg} · Count: {sheetStats.count}
            </span>
          )}
        </div>
      </div>

      {renamingSheet && (
        <Modal title="Rename sheet" onClose={() => setRenamingSheet(null)}>
          <form
            className="pw-form"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = renameSheetVal.trim();
              if (clean && clean !== renamingSheet && !wb.sheets[clean]) {
                const nextSheets = {};
                const nextStyles = {};
                for (const key of Object.keys(wb.sheets)) {
                  const targetKey = key === renamingSheet ? clean : key;
                  nextSheets[targetKey] = wb.sheets[key];
                  if (wb.styles?.[key]) nextStyles[targetKey] = wb.styles[key];
                }
                const nextActive = activeSheetName === renamingSheet ? clean : activeSheetName;
                serialize(nextSheets[nextActive], nextActive, nextSheets, nextStyles);
                setSheet(nextActive);
              }
              setRenamingSheet(null);
            }}
          >
            <Field
              label="Sheet name"
              value={renameSheetVal}
              onChange={(e) => setRenameSheetVal(e.target.value)}
              required
              autoFocus
              maxLength={40}
            />
            <div className="pw-form-actions">
              <Button type="button" onClick={() => setRenamingSheet(null)}>Cancel</Button>
              <Button kind="primary" type="submit">Save</Button>
            </div>
          </form>
        </Modal>
      )}

      {shortcutsOpen && (
        <Modal title="Shortcuts & formulas" onClose={() => setShortcutsOpen(false)}>
          <div className="pw-form">
            <p><kbd>Ctrl+S</kbd> Save workbook</p>
            <p><kbd>Enter / ↑ / ↓</kbd> Move between rows</p>
            <p><strong>Supported formulas:</strong> SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, MEDIAN, PRODUCT, IF, ROUND, CONCAT, and basic cell arithmetic.</p>
            <div className="pw-form-actions">
              <Button kind="primary" type="button" onClick={() => setShortcutsOpen(false)}>Close</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
