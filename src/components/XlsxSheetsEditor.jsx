import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  PaintBucket,
  Printer,
  Eraser,
  Plus,
  MoreHorizontal,
  MoreVertical,
  Table,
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
  Keyboard,
  SlidersHorizontal,
  Undo2,
  Redo2,
  X,
  Search,
} from "lucide-react";
import {
  FORMULA_CATALOG,
  colIndexToLabel,
  computeFillSeries,
  evaluateFormula as defaultEvaluateFormula,
  extractFormulaRefs,
  shiftFormulaReferences,
} from "../lib/editors/formulaEngine.js";
import {
  parseWorkbook as defaultParseWorkbook,
  serializeCsv,
  serializeWorkbook,
} from "../lib/editors/xlsxCodec.js";
import {
  Button,
  Field,
  IconButton,
  InspectorSection,
  Modal,
  Select,
  Toggle,
} from "./ui";

const TEXT_COLORS = [
  { label: "Default", value: "#15171c" },
  { label: "Muted", value: "#636875" },
  { label: "Blue", value: "#007aff" },
  { label: "Teal", value: "#108a6e" },
  { label: "Green", value: "#16a34a" },
  { label: "Amber", value: "#c76b1e" },
  { label: "Red", value: "#d92d20" },
  { label: "Purple", value: "#7c3aed" },
];

const FILL_COLORS = [
  { label: "None", value: "transparent" },
  { label: "Soft Blue", value: "#eaf3ff" },
  { label: "Soft Teal", value: "#e6f6f2" },
  { label: "Butter", value: "#fef9c3" },
  { label: "Peach", value: "#ffedd5" },
  { label: "Rose", value: "#ffe4e6" },
  { label: "Lavender", value: "#f3e8ff" },
  { label: "Slate", value: "#f1f3f6" },
];

const FONT_FAMILIES = [
  { label: "System / SF Pro", value: "var(--font-body)" },
  { label: "Inter", value: '"Inter", sans-serif' },
  { label: "SF Mono", value: "var(--font-mono)" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Arial", value: "Arial, sans-serif" },
];

function formatCellDisplay(rawVal, st = {}) {
  if (rawVal === "" || rawVal === null || rawVal === undefined) return "";
  if (typeof rawVal === "boolean") return rawVal ? "TRUE" : "FALSE";
  const str = String(rawVal);
  if (str.startsWith("#")) return str;
  const num = Number(rawVal);
  if (Number.isNaN(num) || str.trim() === "") return str;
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
  return str;
}

function normalizeWorkbook(parsed) {
  const fallbackGrid = [
    ["Column A", "Column B"],
    ["", ""],
  ];
  const sheets =
    parsed?.sheets && typeof parsed.sheets === "object" && Object.keys(parsed.sheets).length > 0
      ? parsed.sheets
      : { "Sheet 1": fallbackGrid };
  const names = Object.keys(sheets);
  const activeSheet =
    parsed?.activeSheet && sheets[parsed.activeSheet] ? parsed.activeSheet : names[0];
  return {
    sheets,
    activeSheet,
    styles: parsed?.styles && typeof parsed.styles === "object" ? parsed.styles : {},
    colWidth: Number(parsed?.colWidth) >= 60 ? Number(parsed.colWidth) : 120,
    colWidths: parsed?.colWidths && typeof parsed.colWidths === "object" ? parsed.colWidths : {},
  };
}

function SheetTitleInput({ name, onRename }) {
  const [draft, setDraft] = useState(name || "");
  return (
    <input
      className="pw-studio-title-input"
      aria-label="Workbook title"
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

function getAutocompleteQuery(text) {
  if (typeof text !== "string" || !text.startsWith("=")) return null;
  const m = /(?:^|[+\-*/(,&\s=])([A-Za-z][A-Za-z0-9]*)$/.exec(text);
  if (!m) return null;
  return {
    query: m[1].toUpperCase(),
    startIdx: text.length - m[1].length,
  };
}

export default function XlsxSheetsEditor({
  file,
  value,
  onChange,
  csv = false,
  parseWorkbook = defaultParseWorkbook,
  evaluateFormula = defaultEvaluateFormula,
  dirty = false,
  syncLabel = "Saved on this device",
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
  inspectorOpen: inspectorOpenProp,
  assistantOpen = false,
  onOpenInspector,
  onCloseInspector,
  onToggleAssistant,
}) {
  const wb = useMemo(() => {
    const parser = parseWorkbook || defaultParseWorkbook;
    return normalizeWorkbook(parser(value, csv));
  }, [value, csv, parseWorkbook]);

  const sheetNames = useMemo(() => Object.keys(wb.sheets), [wb.sheets]);
  const [selectedSheet, setSelectedSheet] = useState(wb.activeSheet || sheetNames[0] || "Sheet 1");
  const activeSheetName = wb.sheets[selectedSheet]
    ? selectedSheet
    : wb.sheets[wb.activeSheet]
      ? wb.activeSheet
      : sheetNames[0] || "Sheet 1";

  const rows = useMemo(
    () =>
      wb.sheets[activeSheetName] || [
        ["Column A", "Column B"],
        ["", ""],
      ],
    [wb.sheets, activeSheetName],
  );
  const colCount = useMemo(
    () => Math.max(...rows.map((row) => (Array.isArray(row) ? row.length : 0)), 5),
    [rows],
  );
  const sheetStyles = useMemo(
    () => wb.styles?.[activeSheetName] || {},
    [wb.styles, activeSheetName],
  );
  const sheetColWidths = useMemo(
    () => wb.colWidths?.[activeSheetName] || {},
    [wb.colWidths, activeSheetName],
  );

  // Selection state: rectangular [anchor -> focus]
  const [selection, setSelection] = useState(() => ({
    anchor: [
      Math.min(1, rows.length - 1),
      Math.min(1, Math.max(0, (rows[0]?.length || 1) - 1)),
    ],
    focus: [
      Math.min(1, rows.length - 1),
      Math.min(1, Math.max(0, (rows[0]?.length || 1) - 1)),
    ],
  }));

  const clampRow = useCallback(
    (rowIdx) => Math.max(0, Math.min(rows.length - 1, rowIdx)),
    [rows.length],
  );
  const clampCol = useCallback(
    (colIdx) => Math.max(0, Math.min(colCount - 1, colIdx)),
    [colCount],
  );

  const anchorRow = clampRow(selection.anchor[0]);
  const anchorCol = clampCol(selection.anchor[1]);
  const focusRow = clampRow(selection.focus[0]);
  const focusCol = clampCol(selection.focus[1]);

  const r1 = Math.min(anchorRow, focusRow);
  const r2 = Math.max(anchorRow, focusRow);
  const c1 = Math.min(anchorCol, focusCol);
  const c2 = Math.max(anchorCol, focusCol);

  const activeCellKey = `${anchorRow}:${anchorCol}`;
  const activeCellRaw = String(rows[anchorRow]?.[anchorCol] ?? "");
  const activeCellStyle = sheetStyles[activeCellKey] || {};
  const isMultiRange = r1 !== r2 || c1 !== c2;
  const selectionRefLabel = isMultiRange
    ? `${colIndexToLabel(c1)}${r1 + 1}:${colIndexToLabel(c2)}${r2 + 1}`
    : `${colIndexToLabel(c1)}${r1 + 1}`;

  // Fallback local inspector state when rendered standalone in unit tests
  const [localInspectorOpen, setLocalInspectorOpen] = useState(false);
  const inspectorControlled = inspectorOpenProp !== undefined;
  const inspectorOpen = inspectorControlled ? inspectorOpenProp : localInspectorOpen;

  const openInspector = useCallback(() => {
    if (onOpenInspector) onOpenInspector();
    else setLocalInspectorOpen(true);
  }, [onOpenInspector]);

  const closeInspector = useCallback(() => {
    if (onCloseInspector) onCloseInspector();
    else setLocalInspectorOpen(false);
  }, [onCloseInspector]);

  // Undo / Redo stacks
  const [historyStacks, setHistoryStacks] = useState({ undo: [], redo: [] });
  const latestValueRef = useRef(value);
  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  // UI chrome state
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [colorPop, setColorPop] = useState(null); // "text" | "fill" | null
  const [freeze, setFreeze] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [filter, setFilter] = useState("");
  const [sheetMenu, setSheetMenu] = useState(null);
  const [renamingSheet, setRenamingSheet] = useState(null);
  const [renameSheetVal, setRenameSheetVal] = useState("");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Formula bar & autocomplete state
  const [formulaFocused, setFormulaFocused] = useState(false);
  const [cellEditingFocused, setCellEditingFocused] = useState(false);
  const [autocompleteIdx, setAutocompleteIdx] = useState(0);
  const formulaInputRef = useRef(null);
  const gridContainerRef = useRef(null);
  const internalClipboardRef = useRef("");

  // Mouse range selection & drag-to-fill state
  const draggingRangeRef = useRef(false);
  const fillDragRef = useRef(null); // { base: { r1, r2, c1, c2 }, targetRow, targetCol }
  const [fillPreview, setFillPreview] = useState(null); // { r1, r2, c1, c2 } | null

  // Close menus on outside click
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const closeMenus = () => {
      setExportMenuOpen(false);
      setMoreMenuOpen(false);
      setColorPop(null);
      setSheetMenu(null);
    };
    window.addEventListener("click", closeMenus);
    return () => window.removeEventListener("click", closeMenus);
  }, []);

  const commitWorkbook = useCallback(
    (nextWb, { recordUndo = true } = {}) => {
      const normalized = normalizeWorkbook(nextWb);
      const serialized = csv
        ? serializeCsv(normalized.sheets[normalized.activeSheet] || [])
        : serializeWorkbook(normalized);

      if (recordUndo) {
        const prevSerialized = latestValueRef.current;
        if (serialized !== prevSerialized) {
          setHistoryStacks((prev) => ({
            undo: [...prev.undo.slice(-49), prevSerialized],
            redo: [],
          }));
        }
      }
      onChange?.(serialized);
    },
    [csv, onChange],
  );

  const handleUndo = useCallback(() => {
    setHistoryStacks((prev) => {
      if (prev.undo.length === 0) return prev;
      const previous = prev.undo[prev.undo.length - 1];
      const nextUndo = prev.undo.slice(0, -1);
      const nextRedo = [...prev.redo.slice(-49), latestValueRef.current];
      onChange?.(previous);
      return { undo: nextUndo, redo: nextRedo };
    });
  }, [onChange]);

  const handleRedo = useCallback(() => {
    setHistoryStacks((prev) => {
      if (prev.redo.length === 0) return prev;
      const next = prev.redo[prev.redo.length - 1];
      const nextRedo = prev.redo.slice(0, -1);
      const nextUndo = [...prev.undo.slice(-49), latestValueRef.current];
      onChange?.(next);
      return { undo: nextUndo, redo: nextRedo };
    });
  }, [onChange]);

  const focusCellInput = useCallback((rowIdx, colIdx) => {
    if (typeof document === "undefined") return;
    const target = gridContainerRef.current?.querySelector(
      `input[data-cell="${rowIdx}-${colIdx}"]`,
    );
    target?.focus?.();
  }, []);

  const selectCell = useCallback(
    (rowIdx, colIdx, shouldFocus = true) => {
      const nr = Math.max(0, rowIdx);
      const nc = Math.max(0, colIdx);
      setSelection({ anchor: [nr, nc], focus: [nr, nc] });
      if (shouldFocus) {
        requestAnimationFrame(() => focusCellInput(nr, nc));
      }
    },
    [focusCellInput],
  );

  const setCell = useCallback(
    (rowIdx, colIdx, nextVal) => {
      const targetCols = Math.max(colCount, colIdx + 1);
      const nextRows = rows.map((row) => {
        const copy = Array.isArray(row) ? [...row] : [];
        while (copy.length < targetCols) copy.push("");
        return copy;
      });
      while (nextRows.length <= rowIdx) {
        nextRows.push(Array(targetCols).fill(""));
      }
      nextRows[rowIdx][colIdx] = nextVal;
      commitWorkbook({
        ...wb,
        sheets: { ...wb.sheets, [activeSheetName]: nextRows },
        activeSheet: activeSheetName,
      });
    },
    [rows, colCount, wb, activeSheetName, commitWorkbook],
  );

  const clearRange = useCallback(
    (sr1 = r1, sc1 = c1, sr2 = r2, sc2 = c2) => {
      const nextRows = rows.map((row) => (Array.isArray(row) ? [...row] : []));
      let changed = false;
      for (let rr = sr1; rr <= sr2 && rr < nextRows.length; rr++) {
        for (let cc = sc1; cc <= sc2; cc++) {
          if (cc < nextRows[rr].length && nextRows[rr][cc] !== "") {
            nextRows[rr][cc] = "";
            changed = true;
          }
        }
      }
      if (changed) {
        commitWorkbook({
          ...wb,
          sheets: { ...wb.sheets, [activeSheetName]: nextRows },
          activeSheet: activeSheetName,
        });
      }
    },
    [r1, c1, r2, c2, rows, wb, activeSheetName, commitWorkbook],
  );

  const updateRangeStyle = useCallback(
    (patch) => {
      const nextSheetStyles = { ...sheetStyles };
      for (let rr = r1; rr <= r2; rr++) {
        for (let cc = c1; cc <= c2; cc++) {
          const key = `${rr}:${cc}`;
          nextSheetStyles[key] = { ...(nextSheetStyles[key] || {}), ...patch };
        }
      }
      commitWorkbook({
        ...wb,
        activeSheet: activeSheetName,
        styles: { ...wb.styles, [activeSheetName]: nextSheetStyles },
      });
    },
    [sheetStyles, r1, r2, c1, c2, wb, activeSheetName, commitWorkbook],
  );

  const clearRangeFormatting = useCallback(() => {
    const nextSheetStyles = { ...sheetStyles };
    for (let rr = r1; rr <= r2; rr++) {
      for (let cc = c1; cc <= c2; cc++) {
        delete nextSheetStyles[`${rr}:${cc}`];
      }
    }
    commitWorkbook({
      ...wb,
      activeSheet: activeSheetName,
      styles: { ...wb.styles, [activeSheetName]: nextSheetStyles },
    });
  }, [sheetStyles, r1, r2, c1, c2, wb, activeSheetName, commitWorkbook]);

  const applyColumnWidth = useCallback(
    (nextPx) => {
      const clamped = Math.max(60, Math.min(400, Number(nextPx) || 120));
      const nextColWidths = {
        ...wb.colWidths,
        [activeSheetName]: {
          ...sheetColWidths,
          [anchorCol]: clamped,
        },
      };
      commitWorkbook({
        ...wb,
        activeSheet: activeSheetName,
        colWidths: nextColWidths,
      });
    },
    [wb, activeSheetName, sheetColWidths, anchorCol, commitWorkbook],
  );

  // Drag-to-fill computation & mouseup completion
  const computePreviewBounds = useCallback((base, hoverR, hoverC) => {
    const dDown = hoverR - base.r2;
    const dUp = base.r1 - hoverR;
    const dRight = hoverC - base.c2;
    const dLeft = base.c1 - hoverC;
    const maxV = Math.max(dDown, dUp, 0);
    const maxH = Math.max(dRight, dLeft, 0);

    if (maxV === 0 && maxH === 0) return null;
    if (maxV >= maxH) {
      if (dDown >= dUp) {
        return { r1: base.r1, r2: hoverR, c1: base.c1, c2: base.c2, dir: "down" };
      }
      return { r1: hoverR, r2: base.r2, c1: base.c1, c2: base.c2, dir: "up" };
    }
    if (dRight >= dLeft) {
      return { r1: base.r1, r2: base.r2, c1: base.c1, c2: hoverC, dir: "right" };
    }
    return { r1: base.r1, r2: base.r2, c1: hoverC, c2: base.c2, dir: "left" };
  }, []);

  const applyDragFill = useCallback(
    (base, preview) => {
      if (!preview) return;
      const maxCols = Math.max(colCount, preview.c2 + 1);
      const maxRows = Math.max(rows.length, preview.r2 + 1);
      const nextRows = Array.from({ length: maxRows }, (_, ri) => {
        const src = Array.isArray(rows[ri]) ? [...rows[ri]] : [];
        while (src.length < maxCols) src.push("");
        return src;
      });

      if (preview.dir === "down") {
        for (let col = base.c1; col <= base.c2; col++) {
          const srcVals = [];
          for (let row = base.r1; row <= base.r2; row++) {
            srcVals.push(String(nextRows[row]?.[col] ?? ""));
          }
          for (let row = base.r2 + 1; row <= preview.r2; row++) {
            const offset = row - base.r2;
            nextRows[row][col] = computeFillSeries(srcVals, offset, { direction: "vertical" });
          }
        }
      } else if (preview.dir === "up") {
        const height = base.r2 - base.r1 + 1;
        for (let col = base.c1; col <= base.c2; col++) {
          for (let row = base.r1 - 1; row >= preview.r1; row--) {
            const dist = base.r1 - row;
            const srcOffset = ((base.r1 - row - 1) % height + height) % height;
            const srcRow = base.r2 - srcOffset;
            const srcVal = String(nextRows[srcRow]?.[col] ?? "");
            if (srcVal.startsWith("=")) {
              nextRows[row][col] = shiftFormulaReferences(srcVal, row - srcRow, 0);
            } else if (/^-?\d+(?:\.\d+)?$/.test(srcVal.trim()) && height >= 2) {
              const step =
                Number(nextRows[base.r1 + 1]?.[col]) - Number(nextRows[base.r1]?.[col]);
              if (Number.isFinite(step)) {
                nextRows[row][col] = String(
                  Math.round((Number(nextRows[base.r1]?.[col]) - step * dist) * 1e10) / 1e10,
                );
              } else {
                nextRows[row][col] = srcVal;
              }
            } else {
              nextRows[row][col] = srcVal;
            }
          }
        }
      } else if (preview.dir === "right") {
        for (let row = base.r1; row <= base.r2; row++) {
          const srcVals = [];
          for (let col = base.c1; col <= base.c2; col++) {
            srcVals.push(String(nextRows[row]?.[col] ?? ""));
          }
          for (let col = base.c2 + 1; col <= preview.c2; col++) {
            const offset = col - base.c2;
            nextRows[row][col] = computeFillSeries(srcVals, offset, { direction: "horizontal" });
          }
        }
      } else if (preview.dir === "left") {
        const width = base.c2 - base.c1 + 1;
        for (let row = base.r1; row <= base.r2; row++) {
          for (let col = base.c1 - 1; col >= preview.c1; col--) {
            const dist = base.c1 - col;
            const srcOffset = ((base.c1 - col - 1) % width + width) % width;
            const srcCol = base.c2 - srcOffset;
            const srcVal = String(nextRows[row]?.[srcCol] ?? "");
            if (srcVal.startsWith("=")) {
              nextRows[row][col] = shiftFormulaReferences(srcVal, 0, col - srcCol);
            } else if (/^-?\d+(?:\.\d+)?$/.test(srcVal.trim()) && width >= 2) {
              const step =
                Number(nextRows[row]?.[base.c1 + 1]) - Number(nextRows[row]?.[base.c1]);
              if (Number.isFinite(step)) {
                nextRows[row][col] = String(
                  Math.round((Number(nextRows[row]?.[base.c1]) - step * dist) * 1e10) / 1e10,
                );
              } else {
                nextRows[row][col] = srcVal;
              }
            } else {
              nextRows[row][col] = srcVal;
            }
          }
        }
      }

      commitWorkbook({
        ...wb,
        sheets: { ...wb.sheets, [activeSheetName]: nextRows },
        activeSheet: activeSheetName,
      });
      setSelection({
        anchor: [preview.r1, preview.c1],
        focus: [preview.r2, preview.c2],
      });
    },
    [colCount, rows, wb, activeSheetName, commitWorkbook],
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onMouseUp = () => {
      draggingRangeRef.current = false;
      if (fillDragRef.current) {
        const { base, preview } = fillDragRef.current;
        fillDragRef.current = null;
        setFillPreview(null);
        if (preview) applyDragFill(base, preview);
      }
    };
    window.addEventListener("mouseup", onMouseUp);
    return () => window.removeEventListener("mouseup", onMouseUp);
  }, [applyDragFill]);

  // Clipboard helpers (TSV multi-cell copy/cut/paste)
  const buildSelectionTsv = useCallback(() => {
    const lines = [];
    for (let rr = r1; rr <= r2; rr++) {
      const cols = [];
      for (let cc = c1; cc <= c2; cc++) {
        cols.push(String(rows[rr]?.[cc] ?? ""));
      }
      lines.push(cols.join("\t"));
    }
    return lines.join("\n");
  }, [r1, r2, c1, c2, rows]);

  const pasteTsvAtSelection = useCallback(
    (tsvText) => {
      if (typeof tsvText !== "string" || !tsvText.length) return;
      const pastedRows = tsvText
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map((line) => line.split("\t"));
      if (!pastedRows.length) return;

      const maxPasteCols = Math.max(...pastedRows.map((p) => p.length), 1);
      const neededRows = Math.max(rows.length, r1 + pastedRows.length);
      const neededCols = Math.max(colCount, c1 + maxPasteCols);
      const nextRows = Array.from({ length: neededRows }, (_, ri) => {
        const existing = Array.isArray(rows[ri]) ? [...rows[ri]] : [];
        while (existing.length < neededCols) existing.push("");
        return existing;
      });

      for (let dr = 0; dr < pastedRows.length; dr++) {
        for (let dc = 0; dc < pastedRows[dr].length; dc++) {
          nextRows[r1 + dr][c1 + dc] = pastedRows[dr][dc];
        }
      }

      commitWorkbook({
        ...wb,
        sheets: { ...wb.sheets, [activeSheetName]: nextRows },
        activeSheet: activeSheetName,
      });
      setSelection({
        anchor: [r1, c1],
        focus: [r1 + pastedRows.length - 1, c1 + maxPasteCols - 1],
      });
    },
    [rows, colCount, r1, c1, wb, activeSheetName, commitWorkbook],
  );

  const handleGridCopy = useCallback(
    (e) => {
      const target = e.target;
      const hasInputTextSelection =
        target?.tagName === "INPUT" &&
        !isMultiRange &&
        typeof target.selectionStart === "number" &&
        target.selectionStart !== target.selectionEnd;
      if (hasInputTextSelection) return;

      e.preventDefault();
      const tsv = buildSelectionTsv();
      internalClipboardRef.current = tsv;
      e.clipboardData?.setData("text/plain", tsv);
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(tsv).catch(() => {});
      }
    },
    [isMultiRange, buildSelectionTsv],
  );

  const handleGridCut = useCallback(
    (e) => {
      const target = e.target;
      const hasInputTextSelection =
        target?.tagName === "INPUT" &&
        !isMultiRange &&
        typeof target.selectionStart === "number" &&
        target.selectionStart !== target.selectionEnd;
      if (hasInputTextSelection) return;

      e.preventDefault();
      const tsv = buildSelectionTsv();
      internalClipboardRef.current = tsv;
      e.clipboardData?.setData("text/plain", tsv);
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(tsv).catch(() => {});
      }
      clearRange();
    },
    [isMultiRange, buildSelectionTsv, clearRange],
  );

  const handleGridPaste = useCallback(
    (e) => {
      const clipText = e.clipboardData?.getData("text/plain") ?? internalClipboardRef.current;
      if (!clipText) return;
      const isMultiCellPaste = clipText.includes("\t") || clipText.includes("\n");
      const target = e.target;
      if (target?.tagName === "INPUT" && !isMultiRange && !isMultiCellPaste) {
        return; // Let single-cell inline paste behave normally
      }
      e.preventDefault();
      pasteTsvAtSelection(clipText);
    },
    [isMultiRange, pasteTsvAtSelection],
  );

  // Global keyboard undo/redo within sheet editor
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === "z") {
        const tag = e.target?.tagName?.toLowerCase();
        if (
          tag === "input" &&
          e.target?.className?.includes("pw-studio-title-input")
        ) {
          return;
        }
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (key === "y" && e.ctrlKey) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleUndo, handleRedo]);

  // Formula autocomplete & live formula reference highlights
  const acInfo = useMemo(() => {
    if (!formulaFocused && !cellEditingFocused) return null;
    const parsed = getAutocompleteQuery(activeCellRaw);
    if (!parsed) return null;
    const matches = FORMULA_CATALOG.filter(
      (item) =>
        !parsed.query ||
        item.name.startsWith(parsed.query) ||
        item.name.includes(parsed.query),
    ).slice(0, 8);
    if (!matches.length) return null;
    return { ...parsed, matches };
  }, [formulaFocused, cellEditingFocused, activeCellRaw]);

  const applyAutocompleteItem = useCallback(
    (item) => {
      if (!acInfo || !item) return;
      const nextText = `${activeCellRaw.slice(0, acInfo.startIdx)}${item.name}(`;
      setCell(anchorRow, anchorCol, nextText);
      setAutocompleteIdx(0);
    },
    [acInfo, activeCellRaw, setCell, anchorRow, anchorCol],
  );

  const formulaRefs = useMemo(
    () => extractFormulaRefs(activeCellRaw),
    [activeCellRaw],
  );

  const isFormulaRefCell = useCallback(
    (ri, ci) => {
      if (formulaRefs.cells.some((pt) => pt.row === ri && pt.col === ci)) return true;
      return formulaRefs.ranges.some(
        (rng) => ri >= rng.r1 && ri <= rng.r2 && ci >= rng.c1 && ci <= rng.c2,
      );
    },
    [formulaRefs],
  );

  // Sheet manipulation helpers
  function switchSheet(nextName) {
    setSelectedSheet(nextName);
    setSelection({ anchor: [0, 0], focus: [0, 0] });
    commitWorkbook({ ...wb, activeSheet: nextName }, { recordUndo: false });
  }

  function addSheet() {
    if (csv) return;
    let idx = sheetNames.length + 1;
    while (wb.sheets[`Sheet ${idx}`]) idx++;
    const nextName = `Sheet ${idx}`;
    const initialRows = [
      ["Column A", "Column B", "Column C"],
      ["", "", ""],
    ];
    commitWorkbook({
      ...wb,
      sheets: { ...wb.sheets, [nextName]: initialRows },
      activeSheet: nextName,
    });
    setSelectedSheet(nextName);
    setSelection({ anchor: [0, 0], focus: [0, 0] });
  }

  function duplicateSheet(name) {
    if (csv) return;
    let copyName = `${name} copy`;
    let n = 2;
    while (wb.sheets[copyName]) {
      copyName = `${name} copy ${n++}`;
    }
    const copiedRows = (wb.sheets[name] || []).map((row) => [...row]);
    const nextStyles = {
      ...wb.styles,
      [copyName]: structuredClone(wb.styles?.[name] || {}),
    };
    const nextColWidths = {
      ...wb.colWidths,
      [copyName]: { ...(wb.colWidths?.[name] || {}) },
    };
    commitWorkbook({
      ...wb,
      sheets: { ...wb.sheets, [copyName]: copiedRows },
      activeSheet: copyName,
      styles: nextStyles,
      colWidths: nextColWidths,
    });
    setSelectedSheet(copyName);
    setSelection({ anchor: [0, 0], focus: [0, 0] });
  }

  function deleteSheet(name) {
    if (csv || sheetNames.length <= 1) return;
    const nextSheets = { ...wb.sheets };
    delete nextSheets[name];
    const nextStyles = { ...wb.styles };
    delete nextStyles[name];
    const nextColWidths = { ...wb.colWidths };
    delete nextColWidths[name];
    const nextActive = Object.keys(nextSheets)[0];
    commitWorkbook({
      ...wb,
      sheets: nextSheets,
      activeSheet: nextActive,
      styles: nextStyles,
      colWidths: nextColWidths,
    });
    setSelectedSheet(nextActive);
    setSelection({ anchor: [0, 0], focus: [0, 0] });
  }

  function insertRowAt(index) {
    const empty = Array(colCount).fill("");
    const nextRows = [
      ...rows.slice(0, index),
      empty,
      ...rows.slice(index),
    ];
    commitWorkbook({
      ...wb,
      sheets: { ...wb.sheets, [activeSheetName]: nextRows },
      activeSheet: activeSheetName,
    });
  }

  function deleteActiveRow() {
    if (rows.length < 2) return;
    const nextRows = rows.filter((_, i) => i !== anchorRow);
    commitWorkbook({
      ...wb,
      sheets: { ...wb.sheets, [activeSheetName]: nextRows },
      activeSheet: activeSheetName,
    });
    selectCell(Math.min(anchorRow, nextRows.length - 1), anchorCol, false);
  }

  function insertColumnAt(index) {
    const nextRows = rows.map((row) => {
      const padded = Array.isArray(row) ? [...row] : [];
      while (padded.length < colCount) padded.push("");
      return [...padded.slice(0, index), "", ...padded.slice(index)];
    });
    commitWorkbook({
      ...wb,
      sheets: { ...wb.sheets, [activeSheetName]: nextRows },
      activeSheet: activeSheetName,
    });
  }

  function deleteActiveColumn() {
    if (colCount < 2) return;
    const nextRows = rows.map((row) => {
      const padded = Array.isArray(row) ? [...row] : [];
      while (padded.length < colCount) padded.push("");
      return padded.filter((_, j) => j !== anchorCol);
    });
    commitWorkbook({
      ...wb,
      sheets: { ...wb.sheets, [activeSheetName]: nextRows },
      activeSheet: activeSheetName,
    });
    selectCell(anchorRow, Math.min(anchorCol, colCount - 2), false);
  }

  function sortColumn(dir = "asc") {
    if (rows.length < 2) return;
    const header = rows[0];
    const body = [...rows.slice(1)].sort((a, b) => {
      const av = String(a?.[anchorCol] ?? "");
      const bv = String(b?.[anchorCol] ?? "");
      const an = Number(av);
      const bn = Number(bv);
      if (av.trim() !== "" && bv.trim() !== "" && Number.isFinite(an) && Number.isFinite(bn)) {
        return dir === "asc" ? an - bn : bn - an;
      }
      return dir === "asc"
        ? av.localeCompare(bv, undefined, { numeric: true, sensitivity: "base" })
        : bv.localeCompare(av, undefined, { numeric: true, sensitivity: "base" });
    });
    commitWorkbook({
      ...wb,
      sheets: { ...wb.sheets, [activeSheetName]: [header, ...body] },
      activeSheet: activeSheetName,
    });
  }

  function removeDuplicates() {
    const seen = new Set();
    const deduped = rows.filter((row, idx) => {
      if (idx === 0) return true;
      const key = JSON.stringify(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    commitWorkbook({
      ...wb,
      sheets: { ...wb.sheets, [activeSheetName]: deduped },
      activeSheet: activeSheetName,
    });
  }

  function applyQuickFormula(fn) {
    if (!fn) return;
    const colChar = colIndexToLabel(anchorCol);
    const endRow = Math.max(2, anchorRow);
    const tpl =
      fn === "IF"
        ? `=IF(${colChar}2>0, "Yes", "No")`
        : `=${fn}(${colChar}2:${colChar}${endRow})`;
    setCell(anchorRow, anchorCol, tpl);
  }

  // Live selection summary stats (falls back to sheet stats when single non-numeric cell is selected)
  const selectionStats = useMemo(() => {
    const collectNumeric = (sr1, sc1, sr2, sc2) => {
      const nums = [];
      for (let rr = sr1; rr <= sr2; rr++) {
        const row = rows[rr];
        if (!row) continue;
        for (let cc = sc1; cc <= sc2; cc++) {
          const raw = row[cc];
          if (raw === "" || raw === null || raw === undefined) continue;
          const v = evaluateFormula(raw, rows, { row: rr, col: cc, sheets: wb.sheets });
          if (v !== "" && v !== null && typeof v !== "boolean" && !Number.isNaN(Number(v))) {
            nums.push(Number(v));
          }
        }
      }
      return nums;
    };

    let nums = isMultiRange ? collectNumeric(r1, c1, r2, c2) : [];
    let scope = isMultiRange ? "Selection" : "Sheet";
    if (!nums.length) {
      scope = "Sheet";
      nums = collectNumeric(Math.min(1, rows.length - 1), 0, rows.length - 1, colCount - 1);
    }
    if (!nums.length) return { scope, count: 0, sum: 0, avg: 0, min: 0, max: 0 };
    const sum = nums.reduce((a, b) => a + b, 0);
    return {
      scope,
      count: nums.length,
      sum: Math.round(sum * 100) / 100,
      avg: Math.round((sum / nums.length) * 100) / 100,
      min: Math.round(Math.min(...nums) * 100) / 100,
      max: Math.round(Math.max(...nums) * 100) / 100,
    };
  }, [isMultiRange, r1, c1, r2, c2, rows, colCount, evaluateFormula, wb.sheets]);

  const currentFontSize = activeCellStyle.fontSize || 12;
  const currentFontFamily = activeCellStyle.fontFamily || FONT_FAMILIES[0].value;
  const activeColWidth = Number(sheetColWidths[anchorCol]) || wb.colWidth || 120;

  return (
    <div
      className={`pw-studio-shell pw-gsheet-shell${fullscreen ? " is-fullscreen" : ""}`}
    >
      {/* Unified Slim Studio Topbar */}
      <header className="pw-studio-topbar">
        <div className="pw-studio-topbar-left">
          <IconButton label="Back to Library" onClick={onBack}>
            <ArrowLeft size={17} />
          </IconButton>
          <span className="pw-studio-format-badge sheet">
            {csv ? "CSV" : "XLSX"}
          </span>
          <SheetTitleInput
            key={`${file?.id || "sheet"}:${file?.name || "Workbook"}`}
            name={file?.name || "Untitled"}
            onRename={onRename}
          />
          <IconButton
            label={file?.favorite ? "Remove favorite" : "Favorite workbook"}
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
            label="Undo (⌘Z)"
            disabled={historyStacks.undo.length === 0}
            onClick={handleUndo}
          >
            <Undo2 size={16} />
          </IconButton>
          <IconButton
            label="Redo (⇧⌘Z)"
            disabled={historyStacks.redo.length === 0}
            onClick={handleRedo}
          >
            <Redo2 size={16} />
          </IconButton>

          <select
            className="pw-studio-select"
            aria-label="Zoom"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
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
                    onExport?.("xlsx");
                  }}
                >
                  <span>Export XLSX (.xlsx)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="pw-studio-menu-item"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExport?.("csv");
                  }}
                >
                  <span>Export CSV (.csv)</span>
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
              label="More workbook options"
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
                    <span>Version history ({file?.versions?.length || 0})</span>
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
              onClick={() => onToggleAssistant?.()}
            >
              <Sparkles size={13} />
              <span>Folio AI</span>
              <kbd className="pw-kbd">⌘J</kbd>
            </button>
          </div>
        </div>
      </header>

      {/* Studio Workspace: Sheet Canvas + Single Right-Hand Inspector */}
      <div className="pw-studio-workspace">
        <div
          className="pw-studio-canvas"
          ref={gridContainerRef}
          onCopy={handleGridCopy}
          onCut={handleGridCut}
          onPaste={handleGridPaste}
        >
          {/* Formula Bar with Autocomplete */}
          <div className="pw-sheet-formula-bar">
            <span className="pw-tabular" title="Selected cell or range">
              {selectionRefLabel}
            </span>
            <strong>fx</strong>
            <input
              ref={formulaInputRef}
              aria-label="Formula bar"
              placeholder="Enter value or =formula…"
              value={activeCellRaw}
              onFocus={() => setFormulaFocused(true)}
              onBlur={() => setTimeout(() => setFormulaFocused(false), 140)}
              onChange={(e) => {
                setAutocompleteIdx(0);
                setCell(anchorRow, anchorCol, e.target.value);
              }}
              onKeyDown={(e) => {
                if (acInfo) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setAutocompleteIdx((idx) => (idx + 1) % acInfo.matches.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setAutocompleteIdx(
                      (idx) => (idx - 1 + acInfo.matches.length) % acInfo.matches.length,
                    );
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    const picked =
                      acInfo.matches[Math.min(autocompleteIdx, acInfo.matches.length - 1)];
                    applyAutocompleteItem(picked);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setFormulaFocused(false);
                    return;
                  }
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  selectCell(Math.min(rows.length - 1, anchorRow + 1), anchorCol, true);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  focusCellInput(anchorRow, anchorCol);
                }
              }}
            />
            {acInfo && (
              <div
                className="pw-sheet-autocomplete"
                role="listbox"
                aria-label="Formula suggestions"
                onMouseDown={(e) => e.preventDefault()}
              >
                {acInfo.matches.map((item, idx) => (
                  <button
                    key={item.name}
                    type="button"
                    role="option"
                    aria-selected={idx === autocompleteIdx}
                    className={`pw-sheet-autocomplete-item ${
                      idx === autocompleteIdx ? "active" : ""
                    }`}
                    onClick={() => applyAutocompleteItem(item)}
                  >
                    <strong>{item.signature}</strong>
                    <small>{item.description}</small>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Crisp Hairline Spreadsheet Grid */}
          <div className={`pw-sheet-scroll ${freeze ? "freeze" : ""}`}>
            <table
              className="pw-sheet-table pw-tabular"
              style={{
                transform: zoom !== 100 ? `scale(${zoom / 100})` : undefined,
                transformOrigin: "top left",
              }}
            >
              <thead>
                <tr>
                  <th aria-label="Corner" />
                  {Array.from({ length: colCount }, (_, ci) => {
                    const cw = Number(sheetColWidths[ci]) || wb.colWidth || 120;
                    return (
                      <th
                        key={ci}
                        className="pw-tabular"
                        style={{ minWidth: cw, width: cw }}
                        onClick={() =>
                          setSelection({
                            anchor: [0, ci],
                            focus: [rows.length - 1, ci],
                          })
                        }
                      >
                        {colIndexToLabel(ci)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => {
                  const rowText = (Array.isArray(row) ? row : []).join(" ").toLowerCase();
                  if (filter && ri > 0 && !rowText.includes(filter.toLowerCase())) {
                    return null;
                  }
                  return (
                    <tr key={ri}>
                      <th
                        className="pw-tabular"
                        onClick={() =>
                          setSelection({
                            anchor: [ri, 0],
                            focus: [ri, colCount - 1],
                          })
                        }
                      >
                        {ri + 1}
                      </th>
                      {Array.from({ length: colCount }, (__, ci) => {
                        const rawVal = row?.[ci] ?? "";
                        const st = sheetStyles[`${ri}:${ci}`] || {};
                        const isActive = ri === anchorRow && ci === anchorCol;
                        const inSelectionRange =
                          ri >= r1 && ri <= r2 && ci >= c1 && ci <= c2;
                        const inFillPreview =
                          fillPreview &&
                          ri >= fillPreview.r1 &&
                          ri <= fillPreview.r2 &&
                          ci >= fillPreview.c1 &&
                          ci <= fillPreview.c2;
                        const isInRange = inSelectionRange || inFillPreview;
                        const isFormulaRef = !isActive && isFormulaRefCell(ri, ci);
                        const isBottomRightCorner = ri === r2 && ci === c2;

                        const cw = Number(sheetColWidths[ci]) || wb.colWidth || 120;
                        const decoration = [
                          st.underline ? "underline" : "",
                          st.strike ? "line-through" : "",
                        ]
                          .filter(Boolean)
                          .join(" ");

                        const displayVal = isActive
                          ? String(rawVal)
                          : formatCellDisplay(
                              evaluateFormula(rawVal, rows, {
                                row: ri,
                                col: ci,
                                sheets: wb.sheets,
                              }),
                              st,
                            );

                        const tdClasses = [
                          isInRange ? "is-in-range" : "",
                          isFormulaRef ? "is-formula-ref" : "",
                          isActive ? "is-active" : "",
                        ]
                          .filter(Boolean)
                          .join(" ");

                        return (
                          <td
                            key={ci}
                            className={tdClasses}
                            style={{
                              minWidth: cw,
                              width: cw,
                              background:
                                st.bg && st.bg !== "transparent" && !isInRange
                                  ? st.bg
                                  : undefined,
                              boxShadow: st.border
                                ? "inset 0 0 0 1.5px var(--ink)"
                                : undefined,
                            }}
                            onMouseDown={(e) => {
                              if (e.button !== 0) return;
                              if (e.shiftKey) {
                                e.preventDefault();
                                setSelection((prev) => ({
                                  anchor: prev.anchor,
                                  focus: [ri, ci],
                                }));
                                return;
                              }
                              draggingRangeRef.current = true;
                              setSelection({ anchor: [ri, ci], focus: [ri, ci] });
                            }}
                            onMouseEnter={() => {
                              if (fillDragRef.current) {
                                const preview = computePreviewBounds(
                                  fillDragRef.current.base,
                                  ri,
                                  ci,
                                );
                                fillDragRef.current.preview = preview;
                                setFillPreview(preview);
                                return;
                              }
                              if (draggingRangeRef.current) {
                                setSelection((prev) => ({
                                  anchor: prev.anchor,
                                  focus: [ri, ci],
                                }));
                              }
                            }}
                          >
                            <input
                              className="pw-tabular"
                              aria-label={`Cell ${colIndexToLabel(ci)}${ri + 1}`}
                              data-cell={`${ri}-${ci}`}
                              value={displayVal}
                              style={{
                                fontWeight: st.bold ? 700 : undefined,
                                fontStyle: st.italic ? "italic" : undefined,
                                textDecoration: decoration || undefined,
                                fontSize: st.fontSize ? `${st.fontSize}px` : undefined,
                                fontFamily: st.fontFamily || undefined,
                                color: st.color || undefined,
                                textAlign: st.align || undefined,
                              }}
                              onFocus={() => {
                                setCellEditingFocused(true);
                                if (!draggingRangeRef.current && !isInRange) {
                                  setSelection({ anchor: [ri, ci], focus: [ri, ci] });
                                }
                              }}
                              onBlur={() =>
                                setTimeout(() => setCellEditingFocused(false), 140)
                              }
                              onChange={(e) => {
                                setAutocompleteIdx(0);
                                setCell(ri, ci, e.target.value);
                              }}
                              onKeyDown={(e) => {
                                // Formula autocomplete navigation inside cell
                                if (acInfo && isActive) {
                                  if (e.key === "ArrowDown") {
                                    e.preventDefault();
                                    setAutocompleteIdx(
                                      (idx) => (idx + 1) % acInfo.matches.length,
                                    );
                                    return;
                                  }
                                  if (e.key === "ArrowUp") {
                                    e.preventDefault();
                                    setAutocompleteIdx(
                                      (idx) =>
                                        (idx - 1 + acInfo.matches.length) %
                                        acInfo.matches.length,
                                    );
                                    return;
                                  }
                                  if (e.key === "Enter" || e.key === "Tab") {
                                    e.preventDefault();
                                    const picked =
                                      acInfo.matches[
                                        Math.min(autocompleteIdx, acInfo.matches.length - 1)
                                      ];
                                    applyAutocompleteItem(picked);
                                    return;
                                  }
                                }

                                // Delete / Backspace clears multi-cell selection
                                if (
                                  (e.key === "Delete" || e.key === "Backspace") &&
                                  isMultiRange
                                ) {
                                  e.preventDefault();
                                  clearRange();
                                  return;
                                }
                                if (e.key === "Delete" && !isMultiRange) {
                                  const inp = e.currentTarget;
                                  if (
                                    inp.selectionStart === inp.selectionEnd &&
                                    inp.selectionEnd === inp.value.length
                                  ) {
                                    e.preventDefault();
                                    clearRange(ri, ci, ri, ci);
                                    return;
                                  }
                                }

                                // Escape collapses multi-cell range or blurs
                                if (e.key === "Escape") {
                                  e.preventDefault();
                                  if (isMultiRange) {
                                    setSelection({ anchor: [ri, ci], focus: [ri, ci] });
                                  } else {
                                    e.currentTarget.blur();
                                  }
                                  return;
                                }

                                // Shift+Arrow range extension
                                if (
                                  e.shiftKey &&
                                  ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
                                    e.key,
                                  )
                                ) {
                                  e.preventDefault();
                                  let nextFR = focusRow;
                                  let nextFC = focusCol;
                                  if (e.key === "ArrowUp") nextFR = Math.max(0, focusRow - 1);
                                  if (e.key === "ArrowDown")
                                    nextFR = Math.min(rows.length - 1, focusRow + 1);
                                  if (e.key === "ArrowLeft") nextFC = Math.max(0, focusCol - 1);
                                  if (e.key === "ArrowRight")
                                    nextFC = Math.min(colCount - 1, focusCol + 1);
                                  setSelection((prev) => ({
                                    anchor: prev.anchor,
                                    focus: [nextFR, nextFC],
                                  }));
                                  return;
                                }

                                // Navigation keys
                                if (e.key === "Tab") {
                                  e.preventDefault();
                                  let nextR = ri;
                                  let nextC;
                                  if (e.shiftKey) {
                                    nextC = ci - 1;
                                    if (nextC < 0) {
                                      nextC = colCount - 1;
                                      nextR = Math.max(0, ri - 1);
                                    }
                                  } else {
                                    nextC = ci + 1;
                                    if (nextC >= colCount) {
                                      nextC = 0;
                                      nextR = Math.min(rows.length - 1, ri + 1);
                                    }
                                  }
                                  selectCell(nextR, nextC, true);
                                  return;
                                }

                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  const nextR = e.shiftKey
                                    ? Math.max(0, ri - 1)
                                    : Math.min(rows.length - 1, ri + 1);
                                  selectCell(nextR, ci, true);
                                  return;
                                }

                                if (e.key === "ArrowDown") {
                                  e.preventDefault();
                                  selectCell(Math.min(rows.length - 1, ri + 1), ci, true);
                                  return;
                                }
                                if (e.key === "ArrowUp") {
                                  e.preventDefault();
                                  selectCell(Math.max(0, ri - 1), ci, true);
                                  return;
                                }

                                const inp = e.currentTarget;
                                if (
                                  e.key === "ArrowLeft" &&
                                  (isMultiRange ||
                                    (inp.selectionStart === 0 && inp.selectionEnd === 0))
                                ) {
                                  e.preventDefault();
                                  selectCell(ri, Math.max(0, ci - 1), true);
                                  return;
                                }
                                if (
                                  e.key === "ArrowRight" &&
                                  (isMultiRange ||
                                    (inp.selectionStart === inp.value.length &&
                                      inp.selectionEnd === inp.value.length))
                                ) {
                                  e.preventDefault();
                                  selectCell(ri, Math.min(colCount - 1, ci + 1), true);
                                }
                              }}
                            />
                            {isBottomRightCorner && (
                              <span
                                className="pw-sheet-fill-handle"
                                role="button"
                                tabIndex={-1}
                                aria-label="Drag to fill"
                                title="Drag to fill formulas or series"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  fillDragRef.current = {
                                    base: { r1, r2, c1, c2 },
                                    preview: null,
                                  };
                                }}
                              />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Bottom Sheet Tabs & Live Selection Statusbar */}
          <div className="pw-sheet-tabs">
            <div className="pw-gsheet-tabs-left">
              {!csv && (
                <IconButton label="Add sheet" onClick={addSheet}>
                  <Plus size={15} />
                </IconButton>
              )}
              {sheetNames.map((s) => (
                <div
                  key={s}
                  className={`pw-sheet-tab ${activeSheetName === s ? "active" : ""}`}
                >
                  <button
                    type="button"
                    className="pw-gsheet-tab-name"
                    onClick={() => switchSheet(s)}
                  >
                    {s}
                  </button>
                  {!csv && (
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
                        <div
                          className="pw-gdoc-menu-pop up"
                          onClick={(e) => e.stopPropagation()}
                        >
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
                          {sheetNames.length > 1 && (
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
                  )}
                </div>
              ))}
            </div>

            <div className="pw-gdoc-pill-group">
              <Search size={13} aria-hidden="true" style={{ color: "var(--muted)" }} />
              <input
                className="pw-gdoc-filter-input"
                aria-label="Filter table rows"
                placeholder="Filter rows…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>

            <div className="pw-sheet-statusbar pw-tabular">
              {selectionStats.count > 0 ? (
                <>
                  <span>
                    <Calculator size={13} aria-hidden="true" /> {selectionStats.scope}
                  </span>
                  <span>SUM: {selectionStats.sum}</span>
                  <span>AVG: {selectionStats.avg}</span>
                  <span>MIN: {selectionStats.min}</span>
                  <span>MAX: {selectionStats.max}</span>
                  <span>COUNT: {selectionStats.count}</span>
                </>
              ) : (
                <span>
                  {rows.length} rows · {colCount} cols
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Single Collapsible Right-Hand Inspector (Format | Folio AI) */}
        {inspectorOpen && (
          <>
            <div
              className="pw-studio-inspector-backdrop"
              onClick={closeInspector}
              aria-hidden="true"
            />
            <aside className="pw-studio-inspector" aria-label="Studio Inspector">
              <div className="pw-studio-inspector-head">
                <strong style={{ fontSize: "13px", fontWeight: 600 }}>Format</strong>
                <IconButton label="Close inspector" onClick={closeInspector}>
                  <X size={16} />
                </IconButton>
              </div>

              <div className="pw-studio-inspector-body">
                <>
                    <InspectorSection title={`Cell Format · ${selectionRefLabel}`}>
                      <div className="pw-row-wrap">
                        <Button
                          kind={!activeCellStyle.numFmt ? "primary" : ""}
                          onClick={() => updateRangeStyle({ numFmt: undefined })}
                        >
                          Auto
                        </Button>
                        <Button
                          kind={activeCellStyle.numFmt === "currency" ? "primary" : ""}
                          onClick={() =>
                            updateRangeStyle({
                              numFmt:
                                activeCellStyle.numFmt === "currency"
                                  ? undefined
                                  : "currency",
                            })
                          }
                        >
                          Currency $
                        </Button>
                        <Button
                          kind={activeCellStyle.numFmt === "percent" ? "primary" : ""}
                          onClick={() =>
                            updateRangeStyle({
                              numFmt:
                                activeCellStyle.numFmt === "percent"
                                  ? undefined
                                  : "percent",
                            })
                          }
                        >
                          Percent %
                        </Button>
                      </div>
                      <div className="pw-row-wrap" style={{ marginTop: 8 }}>
                        <span className="pw-muted" style={{ fontSize: 12 }}>
                          Decimals
                        </span>
                        <Button
                          onClick={() =>
                            updateRangeStyle({
                              decimals: Math.max(0, (activeCellStyle.decimals ?? 2) - 1),
                            })
                          }
                        >
                          .0←
                        </Button>
                        <Button
                          onClick={() =>
                            updateRangeStyle({
                              decimals: Math.min(6, (activeCellStyle.decimals ?? 1) + 1),
                            })
                          }
                        >
                          .00→
                        </Button>
                        <Button
                          onClick={() => updateRangeStyle({ decimals: undefined })}
                        >
                          Reset
                        </Button>
                      </div>
                    </InspectorSection>

                    <InspectorSection title="Typography & Style">
                      <div className="pw-row-wrap">
                        <select
                          className="pw-studio-select"
                          aria-label="Cell font family"
                          value={currentFontFamily}
                          onChange={(e) =>
                            updateRangeStyle({ fontFamily: e.target.value })
                          }
                        >
                          {FONT_FAMILIES.map((f) => (
                            <option key={f.label} value={f.value}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                        <div
                          className="pw-gdoc-size-stepper"
                          aria-label="Cell font size"
                        >
                          <button
                            type="button"
                            className="pw-studio-tool"
                            title="Decrease font size"
                            onClick={() =>
                              updateRangeStyle({
                                fontSize: Math.max(8, currentFontSize - 1),
                              })
                            }
                          >
                            −
                          </button>
                          <input
                            type="number"
                            aria-label="Cell font size in px"
                            min={8}
                            max={36}
                            value={currentFontSize}
                            onChange={(e) =>
                              updateRangeStyle({
                                fontSize: Math.max(
                                  8,
                                  Math.min(36, Number(e.target.value) || 12),
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="pw-studio-tool"
                            title="Increase font size"
                            onClick={() =>
                              updateRangeStyle({
                                fontSize: Math.min(36, currentFontSize + 1),
                              })
                            }
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <div className="pw-row-wrap" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className={`pw-studio-tool ${activeCellStyle.bold ? "active" : ""}`}
                          title="Bold"
                          onClick={() =>
                            updateRangeStyle({ bold: !activeCellStyle.bold })
                          }
                        >
                          <Bold size={15} />
                        </button>
                        <button
                          type="button"
                          className={`pw-studio-tool ${activeCellStyle.italic ? "active" : ""}`}
                          title="Italic"
                          onClick={() =>
                            updateRangeStyle({ italic: !activeCellStyle.italic })
                          }
                        >
                          <Italic size={15} />
                        </button>
                        <button
                          type="button"
                          className={`pw-studio-tool ${activeCellStyle.underline ? "active" : ""}`}
                          title="Underline"
                          onClick={() =>
                            updateRangeStyle({ underline: !activeCellStyle.underline })
                          }
                        >
                          <Underline size={15} />
                        </button>
                        <button
                          type="button"
                          className={`pw-studio-tool ${activeCellStyle.strike ? "active" : ""}`}
                          title="Strikethrough"
                          onClick={() =>
                            updateRangeStyle({ strike: !activeCellStyle.strike })
                          }
                        >
                          <Strikethrough size={15} />
                        </button>
                        <span className="pw-studio-sep" />
                        <button
                          type="button"
                          className={`pw-studio-tool ${activeCellStyle.align === "left" ? "active" : ""}`}
                          title="Align left"
                          onClick={() => updateRangeStyle({ align: "left" })}
                        >
                          <AlignLeft size={15} />
                        </button>
                        <button
                          type="button"
                          className={`pw-studio-tool ${activeCellStyle.align === "center" ? "active" : ""}`}
                          title="Align center"
                          onClick={() => updateRangeStyle({ align: "center" })}
                        >
                          <AlignCenter size={15} />
                        </button>
                        <button
                          type="button"
                          className={`pw-studio-tool ${activeCellStyle.align === "right" ? "active" : ""}`}
                          title="Align right"
                          onClick={() => updateRangeStyle({ align: "right" })}
                        >
                          <AlignRight size={15} />
                        </button>
                      </div>

                      <div className="pw-row-wrap" style={{ marginTop: 8 }}>
                        <div className="pw-gdoc-pop-wrap">
                          <Button
                            onClick={(e) => {
                              e.stopPropagation();
                              setColorPop(colorPop === "text" ? null : "text");
                            }}
                          >
                            Text color
                          </Button>
                          {colorPop === "text" && (
                            <div
                              className="pw-studio-swatch-pop"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {TEXT_COLORS.map((col) => (
                                <button
                                  key={col.value}
                                  type="button"
                                  className="pw-studio-swatch"
                                  title={col.label}
                                  style={{ background: col.value }}
                                  onClick={() => {
                                    updateRangeStyle({ color: col.value });
                                    setColorPop(null);
                                  }}
                                />
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="pw-gdoc-pop-wrap">
                          <Button
                            icon={PaintBucket}
                            onClick={(e) => {
                              e.stopPropagation();
                              setColorPop(colorPop === "fill" ? null : "fill");
                            }}
                          >
                            Fill
                          </Button>
                          {colorPop === "fill" && (
                            <div
                              className="pw-studio-swatch-pop"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {FILL_COLORS.map((col) => (
                                <button
                                  key={col.label}
                                  type="button"
                                  className="pw-studio-swatch"
                                  title={col.label}
                                  style={{
                                    background:
                                      col.value === "transparent"
                                        ? "var(--surface)"
                                        : col.value,
                                  }}
                                  onClick={() => {
                                    updateRangeStyle({ bg: col.value });
                                    setColorPop(null);
                                  }}
                                />
                              ))}
                            </div>
                          )}
                        </div>

                        <Button
                          kind={activeCellStyle.border ? "primary" : ""}
                          icon={Table}
                          onClick={() =>
                            updateRangeStyle({ border: !activeCellStyle.border })
                          }
                        >
                          Borders
                        </Button>
                        <Button icon={Eraser} onClick={clearRangeFormatting}>
                          Clear
                        </Button>
                      </div>
                    </InspectorSection>

                    <InspectorSection title="Layout & Table Structure">
                      <Field
                        label={`Column ${colIndexToLabel(anchorCol)} width (${activeColWidth}px)`}
                      >
                        <input
                          type="range"
                          min={60}
                          max={400}
                          step={10}
                          value={activeColWidth}
                          onChange={(e) => applyColumnWidth(Number(e.target.value))}
                        />
                      </Field>

                      <div className="pw-row-wrap" style={{ marginTop: 8 }}>
                        <Button onClick={() => insertRowAt(anchorRow)}>
                          + Row above
                        </Button>
                        <Button onClick={() => insertRowAt(anchorRow + 1)}>
                          + Row below
                        </Button>
                        <Button
                          disabled={rows.length < 2}
                          onClick={deleteActiveRow}
                        >
                          Delete row
                        </Button>
                      </div>

                      <div className="pw-row-wrap" style={{ marginTop: 8 }}>
                        <Button onClick={() => insertColumnAt(anchorCol)}>
                          + Col left
                        </Button>
                        <Button onClick={() => insertColumnAt(anchorCol + 1)}>
                          + Col right
                        </Button>
                        <Button
                          disabled={colCount < 2}
                          onClick={deleteActiveColumn}
                        >
                          Delete col
                        </Button>
                      </div>

                      <div style={{ marginTop: 8 }}>
                        <Toggle
                          label="Freeze header row"
                          checked={freeze}
                          onChange={setFreeze}
                        />
                      </div>
                    </InspectorSection>

                    <InspectorSection title="Data & Formulas">
                      <div className="pw-row-wrap">
                        <Button onClick={() => sortColumn("asc")}>Sort A–Z</Button>
                        <Button onClick={() => sortColumn("desc")}>Sort Z–A</Button>
                        <Button onClick={removeDuplicates}>
                          Remove duplicates
                        </Button>
                      </div>
                      <div style={{ marginTop: 8 }}>
                        <Select
                          label="Insert quick formula"
                          value=""
                          options={[
                            { value: "", label: "Choose function…" },
                            "SUM",
                            "AVERAGE",
                            "MIN",
                            "MAX",
                            "COUNT",
                            "MEDIAN",
                            "IF",
                          ]}
                          onChange={(e) => applyQuickFormula(e.target.value)}
                        />
                      </div>
                      <div style={{ marginTop: 8 }}>
                        <Button
                          icon={Keyboard}
                          onClick={() => setShortcutsOpen(true)}
                        >
                          Shortcuts & formulas
                        </Button>
                      </div>
                    </InspectorSection>
                </>
              </div>
            </aside>
          </>
        )}
      </div>

      {/* Rename Sheet Modal */}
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
                const nextColWidths = {};
                for (const key of Object.keys(wb.sheets)) {
                  const targetKey = key === renamingSheet ? clean : key;
                  nextSheets[targetKey] = wb.sheets[key];
                  if (wb.styles?.[key]) nextStyles[targetKey] = wb.styles[key];
                  if (wb.colWidths?.[key])
                    nextColWidths[targetKey] = wb.colWidths[key];
                }
                const nextActive =
                  activeSheetName === renamingSheet ? clean : activeSheetName;
                commitWorkbook({
                  ...wb,
                  sheets: nextSheets,
                  activeSheet: nextActive,
                  styles: nextStyles,
                  colWidths: nextColWidths,
                });
                setSelectedSheet(nextActive);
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
              <Button type="button" onClick={() => setRenamingSheet(null)}>
                Cancel
              </Button>
              <Button kind="primary" type="submit">
                Save
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Shortcuts & Formula Catalog Modal */}
      {shortcutsOpen && (
        <Modal
          title="Shortcuts & formulas"
          onClose={() => setShortcutsOpen(false)}
        >
          <div className="pw-form">
            <p>
              <kbd>⌘S</kbd> Save workbook · <kbd>⌘Z</kbd> / <kbd>⇧⌘Z</kbd> Undo / Redo
            </p>
            <p>
              <kbd>⌘C</kbd> / <kbd>⌘X</kbd> / <kbd>⌘V</kbd> Multi-cell TSV copy, cut &amp; paste
            </p>
            <p>
              <kbd>Shift + Arrows</kbd> Select range · <kbd>Delete</kbd> Clear range
            </p>
            <p>
              <strong>Drag-to-Fill:</strong> Drag the blue corner handle to copy formulas or extend series.
            </p>
            <p>
              <strong>Functions:</strong> SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, MEDIAN, PRODUCT, IF, SUMIF, COUNTIF, VLOOKUP, ROUND, ABS, CONCAT, UPPER, LOWER, LEN, TRIM, LEFT, RIGHT, TODAY, NOW.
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
