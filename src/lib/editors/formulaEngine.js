import { TODAY } from "../../data/fixtures.js";

const ERROR_VALUES = new Set([
  "#DIV/0!",
  "#CIRC!",
  "#NAME?",
  "#REF!",
  "#N/A",
  "#VALUE!",
  "#ERROR",
  "#UNSUPPORTED",
]);

export function isFormulaError(val) {
  return typeof val === "string" && ERROR_VALUES.has(val);
}

export function colIndexToLabel(idx) {
  let n = Number(idx);
  if (!Number.isInteger(n) || n < 0) return "";
  let label = "";
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

export function labelToColIndex(label) {
  const clean = String(label ?? "").trim().toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(clean)) return -1;
  let idx = 0;
  for (let i = 0; i < clean.length; i++) {
    idx = idx * 26 + (clean.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function parseCellRef(token) {
  const m = /^(\$?)([A-Za-z]{1,2})(\$?)(\d+)$/.exec(String(token ?? "").trim());
  if (!m) return null;
  const col = labelToColIndex(m[2]);
  const rowNum = Number(m[4]);
  if (col < 0 || !Number.isInteger(rowNum) || rowNum < 1) return null;
  return {
    col,
    row: rowNum - 1,
    absCol: m[1] === "$",
    absRow: m[3] === "$",
  };
}

export function formatCellRef({ col, row, absCol = false, absRow = false }) {
  const colLabel = colIndexToLabel(col);
  if (!colLabel || !Number.isInteger(row) || row < 0) return "#REF!";
  return `${absCol ? "$" : ""}${colLabel}${absRow ? "$" : ""}${row + 1}`;
}

export function expandRange(startToken, endToken) {
  const a = typeof startToken === "string" ? parseCellRef(startToken) : startToken;
  const b = typeof endToken === "string" ? parseCellRef(endToken) : endToken;
  if (!a || !b) return [];
  const r1 = Math.min(a.row, b.row);
  const r2 = Math.max(a.row, b.row);
  const c1 = Math.min(a.col, b.col);
  const c2 = Math.max(a.col, b.col);
  const cells = [];
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      cells.push({ row: r, col: c });
    }
  }
  return cells;
}

function stripStringLiteralsWithPositions(formula) {
  // Replace string literal contents with spaces so regex scanning ignores them
  let out = "";
  let inQuote = null;
  for (let i = 0; i < formula.length; i++) {
    const ch = formula[i];
    if (inQuote) {
      if (ch === inQuote && formula[i + 1] === inQuote) {
        out += "  ";
        i++;
      } else if (ch === inQuote) {
        inQuote = null;
        out += '"';
      } else {
        out += " ";
      }
    } else if (ch === '"' || ch === "'") {
      inQuote = ch;
      out += ch;
    } else {
      out += ch;
    }
  }
  return out;
}

export function extractFormulaRefs(formula) {
  const cells = [];
  const ranges = [];
  if (typeof formula !== "string" || !formula.startsWith("=")) {
    return { cells, ranges };
  }
  const masked = stripStringLiteralsWithPositions(formula);
  const seenCells = new Set();
  const seenRanges = new Set();

  // First extract ranges (with optional sheet prefix ignored for local grid highlight)
  const rangeRe = /(?:(?:'[^']+'|[A-Za-z0-9_]+)!)?(\$?[A-Za-z]{1,2}\$?\d+)\s*:\s*(\$?[A-Za-z]{1,2}\$?\d+)/g;
  const rangeSpans = [];
  let m;
  while ((m = rangeRe.exec(masked))) {
    const a = parseCellRef(m[1]);
    const b = parseCellRef(m[2]);
    if (a && b) {
      const r1 = Math.min(a.row, b.row);
      const r2 = Math.max(a.row, b.row);
      const c1 = Math.min(a.col, b.col);
      const c2 = Math.max(a.col, b.col);
      const key = `${r1}:${c1}:${r2}:${c2}`;
      if (!seenRanges.has(key)) {
        seenRanges.add(key);
        ranges.push({ r1, c1, r2, c2 });
      }
      rangeSpans.push([m.index, m.index + m[0].length]);
    }
  }

  // Extract standalone cell references not inside a range and not a function call
  const cellRe = /(?:(?:'[^']+'|[A-Za-z0-9_]+)!)?(\$?[A-Za-z]{1,2}\$?\d+)(?!\s*\()/g;
  while ((m = cellRe.exec(masked))) {
    const start = m.index;
    const end = start + m[0].length;
    const insideRange = rangeSpans.some(([rs, re]) => start >= rs && end <= re);
    if (insideRange) continue;
    // Ensure not part of a longer identifier (like LOG10)
    const prev = start > 0 ? masked[start - 1] : "";
    const next = end < masked.length ? masked[end] : "";
    if (/[A-Za-z0-9_]/.test(prev) || /[A-Za-z0-9_]/.test(next)) continue;
    const ref = parseCellRef(m[1]);
    if (ref) {
      const key = `${ref.row}:${ref.col}`;
      if (!seenCells.has(key)) {
        seenCells.add(key);
        cells.push({ row: ref.row, col: ref.col });
      }
    }
  }

  return { cells, ranges };
}

export function shiftFormulaReferences(rawValue, dRow = 0, dCol = 0) {
  if (typeof rawValue !== "string" || !rawValue.startsWith("=")) {
    return rawValue;
  }
  const deltaR = Number(dRow) || 0;
  const deltaC = Number(dCol) || 0;
  if (deltaR === 0 && deltaC === 0) return rawValue;

  let out = "";
  let i = 0;
  let outOfBounds = false;

  while (i < rawValue.length) {
    const ch = rawValue[i];

    // Preserve string literals untouched
    if (ch === '"') {
      let j = i + 1;
      while (j < rawValue.length) {
        if (rawValue[j] === '"' && rawValue[j + 1] === '"') {
          j += 2;
        } else if (rawValue[j] === '"') {
          j++;
          break;
        } else {
          j++;
        }
      }
      out += rawValue.slice(i, j);
      i = j;
      continue;
    }

    // Preserve quoted sheet names untouched up to !
    if (ch === "'") {
      let j = i + 1;
      while (j < rawValue.length && rawValue[j] !== "'") j++;
      if (j < rawValue.length) j++;
      out += rawValue.slice(i, j);
      i = j;
      continue;
    }

    const prevChar = i > 0 ? rawValue[i - 1] : "";
    if (!/[A-Za-z0-9_]/.test(prevChar)) {
      const slice = rawValue.slice(i);
      const refMatch = /^(\$?[A-Za-z]{1,2}\$?\d+)(?![A-Za-z0-9_(])/.exec(slice);
      if (refMatch) {
        const parsed = parseCellRef(refMatch[1]);
        if (parsed) {
          const nextRow = parsed.absRow ? parsed.row : parsed.row + deltaR;
          const nextCol = parsed.absCol ? parsed.col : parsed.col + deltaC;
          if (nextRow < 0 || nextCol < 0) {
            outOfBounds = true;
            break;
          }
          out += formatCellRef({
            col: nextCol,
            row: nextRow,
            absCol: parsed.absCol,
            absRow: parsed.absRow,
          });
          i += refMatch[1].length;
          continue;
        }
      }
    }

    out += ch;
    i++;
  }

  return outOfBounds ? "#REF!" : out;
}

export function computeFillSeries(sourceValues = [], offsetFromEnd = 1, options = {}) {
  if (!Array.isArray(sourceValues) || sourceValues.length === 0) return "";
  const stepOffset = Math.max(1, Number(offsetFromEnd) || 1);
  const len = sourceValues.length;
  const direction = options.direction === "horizontal" ? "horizontal" : "vertical";
  const last = sourceValues[len - 1];

  // Formula drag-to-fill
  if (typeof last === "string" && last.startsWith("=")) {
    const idx = (stepOffset - 1) % len;
    const cycle = Math.floor((stepOffset - 1) / len) + 1;
    const shiftAmount = cycle * len;
    const src = sourceValues[idx];
    if (typeof src === "string" && src.startsWith("=")) {
      return direction === "horizontal"
        ? shiftFormulaReferences(src, 0, shiftAmount)
        : shiftFormulaReferences(src, shiftAmount, 0);
    }
    return String(src ?? "");
  }

  // Arithmetic progression for 2+ numeric values
  const nums = sourceValues.map((v) => {
    const s = String(v ?? "").trim();
    if (!s) return NaN;
    return Number(s);
  });
  if (len >= 2 && nums.every((n) => Number.isFinite(n))) {
    const step = nums[1] - nums[0];
    let isArithmetic = true;
    for (let i = 2; i < nums.length; i++) {
      if (Math.abs(nums[i] - nums[i - 1] - step) > 1e-9) {
        isArithmetic = false;
        break;
      }
    }
    if (isArithmetic) {
      const nextVal = nums[len - 1] + step * stepOffset;
      const clean = Math.round(nextVal * 1e10) / 1e10;
      return String(clean);
    }
    return String(sourceValues[(stepOffset - 1) % len] ?? "");
  }

  // Single numeric value -> copy
  if (len === 1 && Number.isFinite(nums[0])) {
    return String(last);
  }

  // Text with trailing integer: e.g. "Item 1" -> "Item 2"
  const trailingMatch = /^(.*?)(\d+)$/.exec(String(last ?? ""));
  if (trailingMatch) {
    const prefix = trailingMatch[1];
    const baseNum = Number(trailingMatch[2]);
    let step = 1;
    if (len >= 2) {
      const prevMatches = sourceValues.map((v) => /^(.*?)(\d+)$/.exec(String(v ?? "")));
      if (prevMatches.every((pm) => pm && pm[1] === prefix)) {
        const seq = prevMatches.map((pm) => Number(pm[2]));
        const diff = seq[1] - seq[0];
        const uniform = seq.every((n, i) => i === 0 || n - seq[i - 1] === diff);
        if (uniform) step = diff;
        else return String(sourceValues[(stepOffset - 1) % len] ?? "");
      } else {
        return String(sourceValues[(stepOffset - 1) % len] ?? "");
      }
    }
    const nextInt = Math.max(0, baseNum + step * stepOffset);
    return `${prefix}${nextInt}`;
  }

  return String(sourceValues[(stepOffset - 1) % len] ?? "");
}

export const FORMULA_CATALOG = [
  { name: "SUM", signature: "SUM(range, ...)", description: "Adds all numeric values in a range or list.", example: "=SUM(B2:B10)" },
  { name: "AVERAGE", signature: "AVERAGE(range, ...)", description: "Returns the arithmetic mean (rounded to 2 decimals).", example: "=AVERAGE(B2:B10)" },
  { name: "MIN", signature: "MIN(range, ...)", description: "Returns the smallest numeric value.", example: "=MIN(C2:C10)" },
  { name: "MAX", signature: "MAX(range, ...)", description: "Returns the largest numeric value.", example: "=MAX(C2:C10)" },
  { name: "COUNT", signature: "COUNT(range, ...)", description: "Counts cells containing numbers.", example: "=COUNT(B2:C10)" },
  { name: "COUNTA", signature: "COUNTA(range, ...)", description: "Counts non-empty cells.", example: "=COUNTA(A2:A10)" },
  { name: "MEDIAN", signature: "MEDIAN(range, ...)", description: "Returns the median of numeric values.", example: "=MEDIAN(B2:B10)" },
  { name: "PRODUCT", signature: "PRODUCT(range, ...)", description: "Multiplies all numeric values.", example: "=PRODUCT(B2:B5)" },
  { name: "IF", signature: "IF(condition, true_val, false_val)", description: "Returns one value if condition is true, another if false.", example: '=IF(B2>C2, "Under", "Over")' },
  { name: "SUMIF", signature: "SUMIF(range, criteria, [sum_range])", description: "Sums cells matching a criteria.", example: '=SUMIF(A2:A10, "Travel", B2:B10)' },
  { name: "COUNTIF", signature: "COUNTIF(range, criteria)", description: "Counts cells matching a criteria.", example: '=COUNTIF(B2:B10, ">100")' },
  { name: "VLOOKUP", signature: "VLOOKUP(key, range, col_idx, [approx])", description: "Looks up a value in the first column of a range.", example: "=VLOOKUP(A2, D2:F10, 2, FALSE)" },
  { name: "ROUND", signature: "ROUND(number, [digits])", description: "Rounds a number to a given number of decimal places.", example: "=ROUND(B2/C2, 2)" },
  { name: "ABS", signature: "ABS(number)", description: "Returns the absolute value of a number.", example: "=ABS(B2-C2)" },
  { name: "CONCAT", signature: "CONCAT(val1, val2, ...)", description: "Joins text values together.", example: '=CONCAT(A2, " ", B2)' },
  { name: "UPPER", signature: "UPPER(text)", description: "Converts text to uppercase.", example: "=UPPER(A2)" },
  { name: "LOWER", signature: "LOWER(text)", description: "Converts text to lowercase.", example: "=LOWER(A2)" },
  { name: "LEN", signature: "LEN(text)", description: "Returns the character length of text.", example: "=LEN(A2)" },
  { name: "TRIM", signature: "TRIM(text)", description: "Removes leading and trailing spaces.", example: "=TRIM(A2)" },
  { name: "LEFT", signature: "LEFT(text, [num_chars])", description: "Extracts leftmost characters from text.", example: "=LEFT(A2, 3)" },
  { name: "RIGHT", signature: "RIGHT(text, [num_chars])", description: "Extracts rightmost characters from text.", example: "=RIGHT(A2, 3)" },
  { name: "TODAY", signature: "TODAY()", description: "Returns today's date (YYYY-MM-DD).", example: "=TODAY()" },
  { name: "NOW", signature: "NOW()", description: "Returns the current date and time.", example: "=NOW()" },
];

// Tokenizer for recursive-descent formula evaluation (zero eval)
function tokenizeFormula(expr) {
  const tokens = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // String literal "..."
    if (ch === '"') {
      let str = "";
      i++;
      let closed = false;
      while (i < expr.length) {
        if (expr[i] === '"' && expr[i + 1] === '"') {
          str += '"';
          i += 2;
        } else if (expr[i] === '"') {
          i++;
          closed = true;
          break;
        } else {
          str += expr[i++];
        }
      }
      if (!closed) return { error: "#VALUE!" };
      tokens.push({ type: "STRING", value: str });
      continue;
    }

    // Quoted sheet ref `'Sheet Name'!A1` or single-quoted string literal
    if (ch === "'") {
      let name = "";
      i++;
      let closed = false;
      while (i < expr.length) {
        if (expr[i] === "'" && expr[i + 1] === "'") {
          name += "'";
          i += 2;
        } else if (expr[i] === "'") {
          i++;
          closed = true;
          break;
        } else {
          name += expr[i++];
        }
      }
      if (!closed) return { error: "#VALUE!" };
      if (expr[i] === "!") {
        i++;
        const refM = /^(\$?[A-Za-z]{1,2}\$?\d+)/.exec(expr.slice(i));
        if (!refM) return { error: "#REF!" };
        i += refM[1].length;
        tokens.push({ type: "CELL", sheet: name, ref: refM[1] });
      } else {
        tokens.push({ type: "STRING", value: name });
      }
      continue;
    }

    // Two-char operators
    const two = expr.slice(i, i + 2);
    if (two === ">=" || two === "<=" || two === "<>" || two === "!=") {
      tokens.push({ type: "OP", value: two });
      i += 2;
      continue;
    }

    // Single-char operators & punctuation
    if ("+-*/^%&=><".includes(ch)) {
      tokens.push({ type: "OP", value: ch });
      i++;
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ type: "PAREN", value: ch });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "COMMA", value: "," });
      i++;
      continue;
    }
    if (ch === ":") {
      tokens.push({ type: "COLON", value: ":" });
      i++;
      continue;
    }

    // Error literal e.g. #DIV/0!, #REF!, #N/A, #NAME?, #VALUE!, #CIRC!
    if (ch === "#") {
      const errM = /^#[A-Za-z0-9/]+[!?]?/.exec(expr.slice(i));
      if (errM) {
        tokens.push({ type: "ERROR", value: errM[0].toUpperCase() });
        i += errM[0].length;
        continue;
      }
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(expr[i + 1] || ""))) {
      const numM = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(expr.slice(i));
      if (!numM) return { error: "#VALUE!" };
      tokens.push({ type: "NUMBER", value: Number(numM[0]) });
      i += numM[0].length;
      continue;
    }

    // Sheet!Cell or Cell or Function/Identifier
    if (/[A-Za-z_$]/.test(ch)) {
      // Check unquoted Sheet!Cell first
      const sheetCellM = /^([A-Za-z0-9_]+)!(\$?[A-Za-z]{1,2}\$?\d+)/.exec(expr.slice(i));
      if (sheetCellM) {
        tokens.push({ type: "CELL", sheet: sheetCellM[1], ref: sheetCellM[2] });
        i += sheetCellM[0].length;
        continue;
      }

      // Check cell ref (not followed by `(`)
      const cellM = /^(\$?[A-Za-z]{1,2}\$?\d+)(?![A-Za-z0-9_(])/.exec(expr.slice(i));
      if (cellM && parseCellRef(cellM[1])) {
        tokens.push({ type: "CELL", sheet: null, ref: cellM[1] });
        i += cellM[1].length;
        continue;
      }

      // General identifier (function name or TRUE/FALSE or invalid ref like ZZZ1)
      const idM = /^[$A-Za-z_][A-Za-z0-9_.]*/.exec(expr.slice(i));
      if (!idM) return { error: "#VALUE!" };
      const word = idM[0];
      i += word.length;
      const upper = word.toUpperCase();
      if (upper === "TRUE") {
        tokens.push({ type: "BOOL", value: true });
      } else if (upper === "FALSE") {
        tokens.push({ type: "BOOL", value: false });
      } else {
        tokens.push({ type: "IDENT", value: upper });
      }
      continue;
    }

    return { error: "#VALUE!" };
  }

  return { tokens };
}

function toNumberStrict(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
  if (typeof val === "boolean") return val ? 1 : 0;
  if (val === "" || val === null || val === undefined) return 0;
  const s = String(val).trim();
  if (!s) return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function isNumericValue(val) {
  if (typeof val === "number") return Number.isFinite(val);
  if (val === "" || val === null || val === undefined || typeof val === "boolean") return false;
  const s = String(val).trim();
  if (!s) return false;
  return Number.isFinite(Number(s));
}

function compareValues(left, right) {
  const lEmpty = left === "" || left === null || left === undefined;
  const rEmpty = right === "" || right === null || right === undefined;
  if (lEmpty && rEmpty) return 0;

  const lNum = isNumericValue(left) ? Number(left) : typeof left === "boolean" ? (left ? 1 : 0) : NaN;
  const rNum = isNumericValue(right) ? Number(right) : typeof right === "boolean" ? (right ? 1 : 0) : NaN;
  if (!Number.isNaN(lNum) && !Number.isNaN(rNum)) {
    return lNum < rNum ? -1 : lNum > rNum ? 1 : 0;
  }

  const ls = String(left ?? "").toLowerCase();
  const rs = String(right ?? "").toLowerCase();
  if (ls < rs) return -1;
  if (ls > rs) return 1;
  return 0;
}

function matchesCriteria(cellVal, criteria) {
  const rawCrit = String(criteria ?? "").trim();
  const opMatch = /^(>=|<=|<>|!=|=|>|<)\s*(.*)$/.exec(rawCrit);
  const isEmpty = cellVal === "" || cellVal === null || cellVal === undefined;

  if (opMatch) {
    const op = opMatch[1];
    const rhsRaw = opMatch[2].trim();
    if (rhsRaw === "") {
      if (op === "=") return isEmpty;
      if (op === "<>" || op === "!=") return !isEmpty;
    }
    const rhsNum = isNumericValue(rhsRaw) ? Number(rhsRaw) : NaN;
    if (!Number.isNaN(rhsNum)) {
      if (isEmpty || !isNumericValue(cellVal)) {
        return op === "<>" || op === "!=";
      }
      const lhsNum = Number(cellVal);
      if (op === ">") return lhsNum > rhsNum;
      if (op === "<") return lhsNum < rhsNum;
      if (op === ">=") return lhsNum >= rhsNum;
      if (op === "<=") return lhsNum <= rhsNum;
      if (op === "=") return lhsNum === rhsNum;
      return lhsNum !== rhsNum;
    }
    const lhsStr = String(cellVal ?? "").toLowerCase();
    const rhsStr = rhsRaw.replace(/^["']|["']$/g, "").toLowerCase();
    if (op === "=") return lhsStr === rhsStr;
    if (op === "<>" || op === "!=") return lhsStr !== rhsStr;
    if (op === ">") return lhsStr > rhsStr;
    if (op === "<") return lhsStr < rhsStr;
    if (op === ">=") return lhsStr >= rhsStr;
    if (op === "<=") return lhsStr <= rhsStr;
    return false;
  }

  if (rawCrit === "") return isEmpty;
  if (isNumericValue(rawCrit)) {
    if (isEmpty || !isNumericValue(cellVal)) return false;
    return Number(cellVal) === Number(rawCrit);
  }
  if (isEmpty) return false;
  return String(cellVal).toLowerCase() === rawCrit.toLowerCase();
}

function toBool(val) {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const s = String(val ?? "").trim().toUpperCase();
  if (!s || s === "FALSE" || s === "0") return false;
  return true;
}

class FormulaError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function evaluateFormula(value, rows = [], options = {}) {
  if (typeof value !== "string" || !value.startsWith("=")) return value;
  const expr = value.trim().slice(1).trim();
  if (!expr) return "";

  const visited = options.visited ? new Set(options.visited) : new Set();
  const selfKey =
    options.currentKey ||
    (Number.isInteger(options.row) && Number.isInteger(options.col)
      ? `${options.row}:${options.col}`
      : null);
  if (selfKey) {
    if (visited.has(selfKey)) return "#CIRC!";
    visited.add(selfKey);
  }

  const tokenized = tokenizeFormula(expr);
  if (tokenized.error) return tokenized.error;
  const tokens = tokenized.tokens;
  if (!tokens.length) return "";

  let pos = 0;
  const peek = (offset = 0) => tokens[pos + offset] || null;
  const consume = () => tokens[pos++];

  function resolveCell(sheetName, refToken) {
    const parsed = parseCellRef(refToken);
    if (!parsed) throw new FormulaError("#REF!");
    let targetRows = rows;
    if (sheetName) {
      if (!options.sheets || !options.sheets[sheetName]) {
        throw new FormulaError("#REF!");
      }
      targetRows = options.sheets[sheetName];
    }
    const cellKey = `${sheetName ? `${sheetName}!` : ""}${parsed.row}:${parsed.col}`;
    if (visited.has(cellKey)) {
      throw new FormulaError("#CIRC!");
    }
    const raw = targetRows?.[parsed.row]?.[parsed.col] ?? "";
    if (typeof raw === "string" && raw.startsWith("=")) {
      const nextVisited = new Set(visited);
      const result = evaluateFormula(raw, targetRows, {
        ...options,
        visited: nextVisited,
        currentKey: cellKey,
        row: parsed.row,
        col: parsed.col,
      });
      if (isFormulaError(result)) throw new FormulaError(result);
      return result;
    }
    if (isFormulaError(raw)) throw new FormulaError(raw);
    return raw;
  }

  function resolveRangeMatrix(startCellTok, endCellTok) {
    const sheetName = startCellTok.sheet || endCellTok.sheet || null;
    if (startCellTok.sheet && endCellTok.sheet && startCellTok.sheet !== endCellTok.sheet) {
      throw new FormulaError("#REF!");
    }
    const a = parseCellRef(startCellTok.ref);
    const b = parseCellRef(endCellTok.ref);
    if (!a || !b) throw new FormulaError("#REF!");
    let targetRows = rows;
    if (sheetName) {
      if (!options.sheets || !options.sheets[sheetName]) {
        throw new FormulaError("#REF!");
      }
      targetRows = options.sheets[sheetName];
    }
    const r1 = Math.min(a.row, b.row);
    const r2 = Math.max(a.row, b.row);
    const c1 = Math.min(a.col, b.col);
    const c2 = Math.max(a.col, b.col);
    const matrix = [];
    for (let r = r1; r <= r2; r++) {
      const rowArr = [];
      for (let c = c1; c <= c2; c++) {
        const cellKey = `${sheetName ? `${sheetName}!` : ""}${r}:${c}`;
        if (visited.has(cellKey)) throw new FormulaError("#CIRC!");
        const raw = targetRows?.[r]?.[c] ?? "";
        if (typeof raw === "string" && raw.startsWith("=")) {
          const nextVisited = new Set(visited);
          const result = evaluateFormula(raw, targetRows, {
            ...options,
            visited: nextVisited,
            currentKey: cellKey,
            row: r,
            col: c,
          });
          if (isFormulaError(result)) throw new FormulaError(result);
          rowArr.push(result);
        } else if (isFormulaError(raw)) {
          throw new FormulaError(raw);
        } else {
          rowArr.push(raw);
        }
      }
      matrix.push(rowArr);
    }
    return matrix;
  }

  // Skip an un-evaluated AST expression inside lazy IF branch
  function skipArgTokens() {
    let depth = 0;
    while (pos < tokens.length) {
      const t = peek();
      if (t.type === "PAREN" && t.value === "(") {
        depth++;
        consume();
      } else if (t.type === "PAREN" && t.value === ")") {
        if (depth === 0) break;
        depth--;
        consume();
      } else if (t.type === "COMMA" && depth === 0) {
        break;
      } else {
        consume();
      }
    }
  }

  // Parse a function argument that can be a range (A1:B4) or scalar expression
  function parseRangeOrExpr() {
    if (
      peek()?.type === "CELL" &&
      peek(1)?.type === "COLON" &&
      peek(2)?.type === "CELL"
    ) {
      const startTok = consume();
      consume(); // :
      const endTok = consume();
      // Ensure no trailing binary operator turns it into something else; if so, not a plain range
      const next = peek();
      if (!next || next.type === "COMMA" || (next.type === "PAREN" && next.value === ")")) {
        return { kind: "range", matrix: resolveRangeMatrix(startTok, endTok) };
      }
      throw new FormulaError("#VALUE!");
    }
    return { kind: "scalar", value: parseComparison() };
  }

  function flattenNumericArgs(argItems) {
    const nums = [];
    for (const item of argItems) {
      if (item.kind === "range") {
        for (const rowArr of item.matrix) {
          for (const val of rowArr) {
            if (isNumericValue(val)) nums.push(Number(val));
          }
        }
      } else if (isNumericValue(item.value)) {
        nums.push(Number(item.value));
      } else if (typeof item.value === "number" && Number.isFinite(item.value)) {
        nums.push(item.value);
      }
    }
    return nums;
  }

  function flattenAllValues(argItems) {
    const vals = [];
    for (const item of argItems) {
      if (item.kind === "range") {
        for (const rowArr of item.matrix) {
          for (const val of rowArr) vals.push(val);
        }
      } else {
        vals.push(item.value);
      }
    }
    return vals;
  }

  function expectCloseParen() {
    const t = peek();
    if (!t || t.type !== "PAREN" || t.value !== ")") {
      throw new FormulaError("#VALUE!");
    }
    consume();
  }

  function parseFunctionCall(name) {
    consume(); // '('

    // Special lazy handling for IF(cond, t, f)
    if (name === "IF") {
      if (peek()?.type === "PAREN" && peek().value === ")") {
        throw new FormulaError("#VALUE!");
      }
      const condVal = parseComparison();
      const condTrue = toBool(condVal);
      if (peek()?.type !== "COMMA") throw new FormulaError("#VALUE!");
      consume(); // ','
      let result;
      if (condTrue) {
        result = parseComparison();
        if (peek()?.type === "COMMA") {
          consume();
          skipArgTokens();
        }
      } else {
        skipArgTokens();
        if (peek()?.type === "COMMA") {
          consume();
          result = parseComparison();
        } else {
          result = false;
        }
      }
      expectCloseParen();
      return result;
    }

    // Parse argument list
    const args = [];
    if (!(peek()?.type === "PAREN" && peek().value === ")")) {
      while (true) {
        args.push(parseRangeOrExpr());
        if (peek()?.type === "COMMA") {
          consume();
        } else {
          break;
        }
      }
    }
    expectCloseParen();

    switch (name) {
      case "SUM": {
        const nums = flattenNumericArgs(args);
        return nums.reduce((a, b) => a + b, 0);
      }
      case "AVERAGE":
      case "AVG": {
        const nums = flattenNumericArgs(args);
        if (!nums.length) return "#DIV/0!";
        return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
      }
      case "MIN": {
        const nums = flattenNumericArgs(args);
        return nums.length ? Math.min(...nums) : 0;
      }
      case "MAX": {
        const nums = flattenNumericArgs(args);
        return nums.length ? Math.max(...nums) : 0;
      }
      case "COUNT": {
        return flattenNumericArgs(args).length;
      }
      case "COUNTA": {
        return flattenAllValues(args).filter((x) => String(x ?? "").trim() !== "").length;
      }
      case "PRODUCT": {
        const nums = flattenNumericArgs(args);
        return nums.length ? nums.reduce((a, b) => a * b, 1) : 0;
      }
      case "MEDIAN": {
        const nums = flattenNumericArgs(args).sort((a, b) => a - b);
        if (!nums.length) return 0;
        const mid = Math.floor(nums.length / 2);
        return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
      }
      case "SUMIF": {
        if (args.length < 2 || args.length > 3) throw new FormulaError("#VALUE!");
        const critMatrix =
          args[0].kind === "range" ? args[0].matrix : [[args[0].value]];
        const crit = args[1].kind === "scalar" ? args[1].value : args[1].matrix[0]?.[0];
        const sumMatrix =
          args[2]
            ? args[2].kind === "range"
              ? args[2].matrix
              : [[args[2].value]]
            : critMatrix;
        let total = 0;
        for (let r = 0; r < critMatrix.length; r++) {
          for (let c = 0; c < critMatrix[r].length; c++) {
            if (matchesCriteria(critMatrix[r][c], crit)) {
              const sv = sumMatrix[r]?.[c];
              if (isNumericValue(sv)) total += Number(sv);
            }
          }
        }
        return total;
      }
      case "COUNTIF": {
        if (args.length !== 2) throw new FormulaError("#VALUE!");
        const vals = flattenAllValues([args[0]]);
        const crit = args[1].kind === "scalar" ? args[1].value : args[1].matrix[0]?.[0];
        return vals.filter((v) => matchesCriteria(v, crit)).length;
      }
      case "VLOOKUP": {
        if (args.length < 3 || args.length > 4) throw new FormulaError("#VALUE!");
        const key = args[0].kind === "scalar" ? args[0].value : args[0].matrix[0]?.[0];
        if (args[1].kind !== "range") throw new FormulaError("#VALUE!");
        const table = args[1].matrix;
        const colIdxRaw = args[2].kind === "scalar" ? args[2].value : NaN;
        const colIdx = Math.trunc(toNumberStrict(colIdxRaw));
        if (!Number.isFinite(colIdx) || colIdx < 1) throw new FormulaError("#VALUE!");
        const tableWidth = table[0]?.length || 0;
        if (colIdx > tableWidth) throw new FormulaError("#REF!");
        const approxRaw = args[3]?.kind === "scalar" ? args[3].value : true;
        const isExact =
          approxRaw === false ||
          approxRaw === 0 ||
          String(approxRaw).trim().toUpperCase() === "FALSE";

        if (isExact) {
          for (const rowArr of table) {
            if (compareValues(rowArr[0], key) === 0) {
              return rowArr[colIdx - 1] ?? "";
            }
          }
          throw new FormulaError("#N/A");
        }
        // Sorted approximate match: last row where firstCol <= key
        let matchedRow = null;
        for (const rowArr of table) {
          if (rowArr[0] === "" || rowArr[0] === null || rowArr[0] === undefined) continue;
          const cmp = compareValues(rowArr[0], key);
          if (cmp <= 0) {
            matchedRow = rowArr;
          } else {
            break;
          }
        }
        if (!matchedRow) throw new FormulaError("#N/A");
        return matchedRow[colIdx - 1] ?? "";
      }
      case "ROUND": {
        if (args.length < 1 || args.length > 2) throw new FormulaError("#VALUE!");
        const num = toNumberStrict(args[0].kind === "scalar" ? args[0].value : NaN);
        const digits = args[1]
          ? Math.trunc(toNumberStrict(args[1].kind === "scalar" ? args[1].value : 0))
          : 0;
        if (Number.isNaN(num) || Number.isNaN(digits)) throw new FormulaError("#VALUE!");
        const factor = 10 ** digits;
        return Math.round(num * factor) / factor;
      }
      case "ABS": {
        if (args.length !== 1) throw new FormulaError("#VALUE!");
        const num = toNumberStrict(args[0].kind === "scalar" ? args[0].value : NaN);
        if (Number.isNaN(num)) throw new FormulaError("#VALUE!");
        return Math.abs(num);
      }
      case "CONCAT":
      case "CONCATENATE": {
        return flattenAllValues(args)
          .map((v) => (v === null || v === undefined ? "" : String(v)))
          .join("");
      }
      case "UPPER": {
        if (args.length !== 1) throw new FormulaError("#VALUE!");
        const v = args[0].kind === "scalar" ? args[0].value : "";
        return String(v ?? "").toUpperCase();
      }
      case "LOWER": {
        if (args.length !== 1) throw new FormulaError("#VALUE!");
        const v = args[0].kind === "scalar" ? args[0].value : "";
        return String(v ?? "").toLowerCase();
      }
      case "LEN": {
        if (args.length !== 1) throw new FormulaError("#VALUE!");
        const v = args[0].kind === "scalar" ? args[0].value : "";
        return String(v ?? "").length;
      }
      case "TRIM": {
        if (args.length !== 1) throw new FormulaError("#VALUE!");
        const v = args[0].kind === "scalar" ? args[0].value : "";
        return String(v ?? "").trim().replace(/\s+/g, " ");
      }
      case "LEFT": {
        if (args.length < 1 || args.length > 2) throw new FormulaError("#VALUE!");
        const txt = String(args[0].kind === "scalar" ? args[0].value ?? "" : "");
        const n = args[1]
          ? Math.trunc(toNumberStrict(args[1].kind === "scalar" ? args[1].value : 1))
          : 1;
        if (Number.isNaN(n) || n < 0) throw new FormulaError("#VALUE!");
        return txt.slice(0, n);
      }
      case "RIGHT": {
        if (args.length < 1 || args.length > 2) throw new FormulaError("#VALUE!");
        const txt = String(args[0].kind === "scalar" ? args[0].value ?? "" : "");
        const n = args[1]
          ? Math.trunc(toNumberStrict(args[1].kind === "scalar" ? args[1].value : 1))
          : 1;
        if (Number.isNaN(n) || n < 0) throw new FormulaError("#VALUE!");
        return n === 0 ? "" : txt.slice(-n);
      }
      case "TODAY": {
        if (args.length !== 0) throw new FormulaError("#VALUE!");
        return options.today || TODAY;
      }
      case "NOW": {
        if (args.length !== 0) throw new FormulaError("#VALUE!");
        return new Date().toISOString().slice(0, 16).replace("T", " ");
      }
      default:
        throw new FormulaError("#NAME?");
    }
  }

  function parseComparison() {
    let left = parseConcat();
    while (
      peek()?.type === "OP" &&
      ["=", "<>", "!=", ">", "<", ">=", "<="].includes(peek().value)
    ) {
      const op = consume().value;
      const right = parseConcat();
      const cmp = compareValues(left, right);
      if (op === "=") left = cmp === 0;
      else if (op === "<>" || op === "!=") left = cmp !== 0;
      else if (op === ">") left = cmp > 0;
      else if (op === "<") left = cmp < 0;
      else if (op === ">=") left = cmp >= 0;
      else left = cmp <= 0;
    }
    return left;
  }

  function parseConcat() {
    let left = parseAddSub();
    while (peek()?.type === "OP" && peek().value === "&") {
      consume();
      const right = parseAddSub();
      left = `${left ?? ""}${right ?? ""}`;
    }
    return left;
  }

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek()?.type === "OP" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseMulDiv();
      const lNum = toNumberStrict(left);
      const rNum = toNumberStrict(right);
      if (Number.isNaN(lNum) || Number.isNaN(rNum)) throw new FormulaError("#VALUE!");
      const res = op === "+" ? lNum + rNum : lNum - rNum;
      left = Math.round(res * 10000) / 10000;
    }
    return left;
  }

  function parseMulDiv() {
    let left = parsePower();
    while (peek()?.type === "OP" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value;
      const right = parsePower();
      const lNum = toNumberStrict(left);
      const rNum = toNumberStrict(right);
      if (Number.isNaN(lNum) || Number.isNaN(rNum)) throw new FormulaError("#VALUE!");
      if (op === "/") {
        if (rNum === 0) throw new FormulaError("#DIV/0!");
        left = Math.round((lNum / rNum) * 10000) / 10000;
      } else {
        left = Math.round(lNum * rNum * 10000) / 10000;
      }
    }
    return left;
  }

  function parsePower() {
    const left = parsePostfix();
    if (peek()?.type === "OP" && peek().value === "^") {
      consume();
      const right = parsePower();
      const lNum = toNumberStrict(left);
      const rNum = toNumberStrict(right);
      if (Number.isNaN(lNum) || Number.isNaN(rNum)) throw new FormulaError("#VALUE!");
      const res = lNum ** rNum;
      if (!Number.isFinite(res)) throw new FormulaError("#DIV/0!");
      return Math.round(res * 10000) / 10000;
    }
    return left;
  }

  function parsePostfix() {
    let val = parseUnary();
    while (peek()?.type === "OP" && peek().value === "%") {
      consume();
      const num = toNumberStrict(val);
      if (Number.isNaN(num)) throw new FormulaError("#VALUE!");
      val = Math.round((num / 100) * 10000) / 10000;
    }
    return val;
  }

  function parseUnary() {
    if (peek()?.type === "OP" && (peek().value === "-" || peek().value === "+")) {
      const op = consume().value;
      const inner = parseUnary();
      const num = toNumberStrict(inner);
      if (Number.isNaN(num)) throw new FormulaError("#VALUE!");
      return op === "-" ? -num : num;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new FormulaError("#VALUE!");

    if (t.type === "ERROR") {
      consume();
      throw new FormulaError(t.value);
    }
    if (t.type === "NUMBER" || t.type === "STRING" || t.type === "BOOL") {
      consume();
      return t.value;
    }
    if (t.type === "CELL") {
      consume();
      if (peek()?.type === "COLON") {
        // Standalone range outside aggregate function is invalid scalar
        throw new FormulaError("#VALUE!");
      }
      return resolveCell(t.sheet, t.ref);
    }
    if (t.type === "IDENT") {
      consume();
      if (peek()?.type === "PAREN" && peek().value === "(") {
        return parseFunctionCall(t.value);
      }
      throw new FormulaError("#NAME?");
    }
    if (t.type === "PAREN" && t.value === "(") {
      consume();
      const inner = parseComparison();
      expectCloseParen();
      return inner;
    }

    throw new FormulaError("#VALUE!");
  }

  try {
    const result = parseComparison();
    if (pos < tokens.length) {
      return "#VALUE!";
    }
    return result;
  } catch (err) {
    if (err instanceof FormulaError) return err.code;
    return "#VALUE!";
  }
}
