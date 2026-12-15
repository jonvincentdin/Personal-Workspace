import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { colIndexToLabel, evaluateFormula, parseCellRef } from "./formulaEngine.js";

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function unescapeXml(str) {
  return String(str ?? "")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/gi, "&");
}

function parseXmlAttrs(attrString) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrString))) {
    attrs[m[1]] = unescapeXml(m[2] ?? m[3] ?? "");
  }
  return attrs;
}

function parseXmlTree(xml) {
  const clean = String(xml ?? "").replace(/<\?[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const re = /<(\/?)([a-zA-Z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(clean))) {
    const parent = stack[stack.length - 1];
    if (m[5] !== undefined) {
      parent.children.push({ tag: "#text", text: unescapeXml(m[5]) });
      continue;
    }
    const isClose = m[1] === "/";
    const tag = m[2];
    const attrStr = m[3] || "";
    const selfClosing = m[4] === "/";
    if (isClose) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const node = { tag, attrs: parseXmlAttrs(attrStr), children: [] };
    parent.children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root;
}

function localTagName(tag) {
  const idx = tag.indexOf(":");
  return idx >= 0 ? tag.slice(idx + 1) : tag;
}

function findChildren(node, localName) {
  return (node?.children || []).filter((ch) => localTagName(ch.tag) === localName);
}

function findChild(node, localName) {
  return (node?.children || []).find((ch) => localTagName(ch.tag) === localName) || null;
}

function findAll(node, localName, acc = []) {
  for (const ch of node?.children || []) {
    if (localTagName(ch.tag) === localName) acc.push(ch);
    findAll(ch, localName, acc);
  }
  return acc;
}

function getXmlAttr(node, name) {
  if (!node?.attrs) return undefined;
  if (node.attrs[name] !== undefined) return node.attrs[name];
  for (const [k, v] of Object.entries(node.attrs)) {
    if (localTagName(k) === name) return v;
  }
  return undefined;
}

function collectText(node) {
  if (!node) return "";
  if (node.tag === "#text") return node.text;
  return (node.children || []).map(collectText).join("");
}

export function parseCsv(text, delimiter = ",") {
  const input = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!input.length) return [];
  const delim = delimiter || ",";
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i++;
        }
      } else {
        field += ch;
        i++;
      }
      continue;
    }

    if (ch === '"' && field === "") {
      inQuotes = true;
      i++;
      continue;
    }
    if (input.startsWith(delim, i)) {
      row.push(field);
      field = "";
      i += delim.length;
      continue;
    }
    if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
      continue;
    }
    field += ch;
    i++;
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function serializeCsv(rows = [], delimiter = ",") {
  const delim = delimiter || ",";
  return (rows || [])
    .map((row) =>
      (row || [])
        .map((cell) => {
          const str = String(cell ?? "");
          if (
            str.includes(delim) ||
            str.includes('"') ||
            str.includes("\n") ||
            str.includes("\r")
          ) {
            return `"${str.replace(/"/g, '""')}"`;
          }
          return str;
        })
        .join(delim),
    )
    .join("\n");
}

const DEFAULT_GRID = [
  ["Column A", "Column B"],
  ["", ""],
];

export function parseWorkbook(value, csv = false, delimiter = ",") {
  if (csv) {
    const rows = parseCsv(String(value ?? ""), delimiter);
    return {
      sheets: {
        "Sheet 1": rows.length ? rows : DEFAULT_GRID.map((r) => [...r]),
      },
      activeSheet: "Sheet 1",
      styles: {},
      colWidth: 120,
      colWidths: {},
    };
  }

  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    if (Array.isArray(parsed)) {
      return {
        sheets: {
          "Sheet 1": parsed.length ? parsed : DEFAULT_GRID.map((r) => [...r]),
        },
        activeSheet: "Sheet 1",
        styles: {},
        colWidth: 120,
        colWidths: {},
      };
    }
    if (parsed && typeof parsed === "object" && parsed.sheets) {
      const names = Object.keys(parsed.sheets);
      const first = names[0] || "Sheet 1";
      return {
        sheets: parsed.sheets,
        activeSheet:
          parsed.activeSheet && parsed.sheets[parsed.activeSheet]
            ? parsed.activeSheet
            : first,
        styles: parsed.styles && typeof parsed.styles === "object" ? parsed.styles : {},
        colWidth: Number(parsed.colWidth) >= 60 ? Number(parsed.colWidth) : 120,
        colWidths:
          parsed.colWidths && typeof parsed.colWidths === "object" ? parsed.colWidths : {},
      };
    }
  } catch {
    // Fallback below
  }

  return {
    sheets: {
      "Sheet 1": DEFAULT_GRID.map((r) => [...r]),
    },
    activeSheet: "Sheet 1",
    styles: {},
    colWidth: 120,
    colWidths: {},
  };
}

export function serializeWorkbook(wb) {
  const sheets = wb?.sheets || { "Sheet 1": DEFAULT_GRID.map((r) => [...r]) };
  const names = Object.keys(sheets);
  const activeSheet = wb?.activeSheet && sheets[wb.activeSheet] ? wb.activeSheet : names[0] || "Sheet 1";
  const styles = wb?.styles || {};
  const colWidth = Number(wb?.colWidth) >= 60 ? Number(wb.colWidth) : 120;
  const colWidths = wb?.colWidths || {};

  const hasStyles = Object.values(styles).some((m) => m && Object.keys(m).length > 0);
  const hasCustomColWidths = Object.values(colWidths).some(
    (m) => m && Object.keys(m).length > 0,
  );

  if (
    names.length === 1 &&
    names[0] === "Sheet 1" &&
    !hasStyles &&
    !hasCustomColWidths &&
    colWidth === 120
  ) {
    return JSON.stringify(sheets["Sheet 1"]);
  }

  return JSON.stringify({
    sheets,
    activeSheet,
    styles,
    colWidth,
    colWidths,
  });
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const tree = parseXmlTree(xml);
  return findAll(tree, "si").map((si) => {
    const tNodes = findAll(si, "t");
    return tNodes.map(collectText).join("");
  });
}

function normalizeTargetPath(target) {
  const clean = String(target || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (clean.startsWith("xl/")) return clean;
  return `xl/${clean}`;
}

export function importXlsxBuffer(arrayBufferOrUint8Array) {
  const bytes =
    arrayBufferOrUint8Array instanceof Uint8Array
      ? arrayBufferOrUint8Array
      : new Uint8Array(arrayBufferOrUint8Array);
  const files = unzipSync(bytes);
  if (!files["xl/workbook.xml"]) {
    throw new Error("Invalid XLSX archive: missing xl/workbook.xml");
  }

  const sharedStrings = files["xl/sharedStrings.xml"]
    ? parseSharedStrings(strFromU8(files["xl/sharedStrings.xml"]))
    : [];

  const relMap = new Map();
  if (files["xl/_rels/workbook.xml.rels"]) {
    const relTree = parseXmlTree(strFromU8(files["xl/_rels/workbook.xml.rels"]));
    for (const rel of findAll(relTree, "Relationship")) {
      const id = getXmlAttr(rel, "Id");
      const target = getXmlAttr(rel, "Target");
      if (id && target) relMap.set(id, normalizeTargetPath(target));
    }
  }

  const wbTree = parseXmlTree(strFromU8(files["xl/workbook.xml"]));
  const sheetEntries = findAll(wbTree, "sheet").map((s, idx) => {
    const name = getXmlAttr(s, "name") || `Sheet ${idx + 1}`;
    const rId = getXmlAttr(s, "id");
    const targetPath = (rId && relMap.get(rId)) || `xl/worksheets/sheet${idx + 1}.xml`;
    return { name, targetPath };
  });

  if (sheetEntries.length === 0) {
    const fallbackSheets = Object.keys(files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort();
    fallbackSheets.forEach((p, idx) => {
      sheetEntries.push({ name: `Sheet ${idx + 1}`, targetPath: p });
    });
  }

  const sheets = {};
  for (const entry of sheetEntries) {
    const sheetBytes = files[entry.targetPath];
    if (!sheetBytes) continue;
    const wsTree = parseXmlTree(strFromU8(sheetBytes));
    const rowNodes = findAll(wsTree, "row");
    const sparseCells = new Map();
    let maxRow = 0;
    let maxCol = 0;
    let nextSeqRow = 0;

    for (const rowNode of rowNodes) {
      const rAttr = Number(getXmlAttr(rowNode, "r"));
      const rowIdx = Number.isInteger(rAttr) && rAttr >= 1 ? rAttr - 1 : nextSeqRow;
      nextSeqRow = rowIdx + 1;
      let nextSeqCol = 0;

      for (const cNode of findChildren(rowNode, "c")) {
        const refAttr = getXmlAttr(cNode, "r");
        let cellRow = rowIdx;
        let cellCol = nextSeqCol;
        if (refAttr) {
          const parsedRef = parseCellRef(refAttr);
          if (parsedRef) {
            cellRow = parsedRef.row;
            cellCol = parsedRef.col;
          }
        }
        nextSeqCol = cellCol + 1;
        maxRow = Math.max(maxRow, cellRow);
        maxCol = Math.max(maxCol, cellCol);

        const cellType = getXmlAttr(cNode, "t") || "";
        const fNode = findChild(cNode, "f");
        const vNode = findChild(cNode, "v");
        const isNode = findChild(cNode, "is");

        let cellValue = "";
        if (fNode) {
          const fText = collectText(fNode).trim();
          cellValue = fText.startsWith("=") ? fText : `=${fText}`;
        } else if (cellType === "s") {
          const idx = Number(collectText(vNode));
          cellValue = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : "";
        } else if (cellType === "inlineStr") {
          cellValue = findAll(isNode, "t").map(collectText).join("");
        } else if (cellType === "b") {
          const raw = collectText(vNode).trim().toLowerCase();
          cellValue = raw === "1" || raw === "true" ? "TRUE" : "FALSE";
        } else if (vNode) {
          cellValue = collectText(vNode);
        }

        sparseCells.set(`${cellRow}:${cellCol}`, String(cellValue ?? ""));
      }
    }

    const rowCount = Math.max(maxRow + 1, 1);
    const colCount = Math.max(maxCol + 1, 1);
    const grid = Array.from({ length: rowCount }, (_, r) =>
      Array.from({ length: colCount }, (_, c) => sparseCells.get(`${r}:${c}`) ?? ""),
    );
    sheets[entry.name] = grid;
  }

  const names = Object.keys(sheets);
  if (names.length === 0) {
    sheets["Sheet 1"] = DEFAULT_GRID.map((r) => [...r]);
  }
  const activeSheet = Object.keys(sheets)[0];
  return {
    sheets,
    activeSheet,
    styles: {},
    colWidth: 120,
    colWidths: {},
  };
}

export function exportXlsxBuffer(workbook, evaluateFn = evaluateFormula) {
  const wb =
    typeof workbook === "string" || Array.isArray(workbook)
      ? parseWorkbook(workbook, false)
      : workbook && workbook.sheets
        ? workbook
        : parseWorkbook(workbook, false);

  const sheets = wb.sheets || { "Sheet 1": DEFAULT_GRID };
  const sheetNames = Object.keys(sheets);
  const sharedStrings = [];
  const sharedStringIndex = new Map();

  const internString = (str) => {
    const s = String(str);
    if (sharedStringIndex.has(s)) return sharedStringIndex.get(s);
    const idx = sharedStrings.length;
    sharedStrings.push(s);
    sharedStringIndex.set(s, idx);
    return idx;
  };

  const sheetFiles = {};
  const sheetRelEntries = [];
  const wbSheetEntries = [];
  const contentTypeOverrides = [];

  sheetNames.forEach((name, idx) => {
    const sheetNum = idx + 1;
    const rows = sheets[name] || [];
    const rowsXml = [];

    for (let r = 0; r < rows.length; r++) {
      const rowArr = rows[r] || [];
      const cellsXml = [];
      for (let c = 0; c < rowArr.length; c++) {
        const raw = rowArr[c];
        if (raw === "" || raw === null || raw === undefined) continue;
        const ref = `${colIndexToLabel(c)}${r + 1}`;
        const strRaw = String(raw);

        if (strRaw.startsWith("=")) {
          const formulaBody = strRaw.slice(1);
          const evaluated = evaluateFn
            ? evaluateFn(strRaw, rows, { row: r, col: c, sheets })
            : "";
          const isNum =
            typeof evaluated === "number"
              ? Number.isFinite(evaluated)
              : evaluated !== "" &&
                evaluated !== null &&
                evaluated !== undefined &&
                typeof evaluated !== "boolean" &&
                /^-?\d+(?:\.\d+)?$/.test(String(evaluated).trim());
          if (isNum) {
            cellsXml.push(
              `<c r="${ref}"><f>${escapeXml(formulaBody)}</f><v>${Number(evaluated)}</v></c>`,
            );
          } else {
            cellsXml.push(
              `<c r="${ref}" t="str"><f>${escapeXml(formulaBody)}</f><v>${escapeXml(String(evaluated ?? ""))}</v></c>`,
            );
          }
          continue;
        }

        const isLiteralNumber =
          typeof raw === "number"
            ? Number.isFinite(raw)
            : /^-?\d+(?:\.\d+)?$/.test(strRaw.trim());
        if (isLiteralNumber) {
          cellsXml.push(`<c r="${ref}"><v>${Number(raw)}</v></c>`);
        } else {
          const ssIdx = internString(strRaw);
          cellsXml.push(`<c r="${ref}" t="s"><v>${ssIdx}</v></c>`);
        }
      }
      if (cellsXml.length > 0) {
        rowsXml.push(`<row r="${r + 1}">${cellsXml.join("")}</row>`);
      }
    }

    const wsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml.join("")}</sheetData>
</worksheet>`;

    const wsPath = `xl/worksheets/sheet${sheetNum}.xml`;
    sheetFiles[wsPath] = strToU8(wsXml);
    sheetRelEntries.push(
      `<Relationship Id="rId${sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`,
    );
    wbSheetEntries.push(
      `<sheet name="${escapeXml(name)}" sheetId="${sheetNum}" r:id="rId${sheetNum}"/>`,
    );
    contentTypeOverrides.push(
      `<Override PartName="/${wsPath}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    );
  });

  const ssXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">
  ${sharedStrings.map((s) => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`).join("")}
</sst>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Inter"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>
</styleSheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${wbSheetEntries.join("")}</sheets>
</workbook>`;

  const stylesRelId = `rId${sheetNames.length + 1}`;
  const ssRelId = `rId${sheetNames.length + 2}`;
  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheetRelEntries.join("")}
  <Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="${ssRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  ${contentTypeOverrides.join("")}
</Types>`;

  return zipSync({
    "[Content_Types].xml": strToU8(contentTypesXml),
    "_rels/.rels": strToU8(rootRelsXml),
    "xl/workbook.xml": strToU8(workbookXml),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRelsXml),
    "xl/styles.xml": strToU8(stylesXml),
    "xl/sharedStrings.xml": strToU8(ssXml),
    ...sheetFiles,
  });
}
