import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { MARGIN_PRESETS, PAPER_SIZES, getPageDimensions } from "./pageMetrics.js";

export const DEFAULT_PAGE_SETUP = {
  pageless: false,
  pageSize: "A4",
  orientation: "Portrait",
  margins: "Normal",
  customMargins: { top: 72, right: 72, bottom: 72, left: 72 },
  headerText: "",
  footerText: "",
  showPageNumbers: true,
  watermark: "None",
  lineSpacing: "1.5",
  paraAfter: 8,
  fontFamily: "var(--font-body)",
  fontSize: 11,
};

const FONT_TOKEN_MAP = {
  "var(--font-body)": "Inter",
  "var(--font-display)": "SF Pro Text",
  "var(--font-mono)": "SF Mono",
  "var(--font-sans)": "Inter",
  "var(--font-serif)": "Georgia",
};

export function mapCssFontToOoxml(fontFamily) {
  const raw = String(fontFamily ?? "").trim();
  if (!raw) return "Inter";
  const lower = raw.toLowerCase();
  for (const [token, mapped] of Object.entries(FONT_TOKEN_MAP)) {
    if (lower.includes(token)) return mapped;
  }
  const firstPart = raw.split(",")[0].trim().replace(/^["']|["']$/g, "");
  if (!firstPart || firstPart.startsWith("-apple-system") || firstPart === "BlinkMacSystemFont") {
    return "SF Pro Text";
  }
  if (firstPart === "system-ui" || firstPart === "sans-serif") return "Inter";
  if (firstPart === "serif") return "Georgia";
  if (firstPart === "monospace") return "SF Mono";
  return firstPart;
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function unescapeEntities(str) {
  return String(str ?? "")
    .replace(/&nbsp;/gi, " ")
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
    attrs[m[1]] = unescapeEntities(m[2] ?? m[3] ?? "");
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
      parent.children.push({ tag: "#text", text: unescapeEntities(m[5]) });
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

function getXmlAttr(node, name) {
  if (!node?.attrs) return undefined;
  if (node.attrs[name] !== undefined) return node.attrs[name];
  if (node.attrs[`w:${name}`] !== undefined) return node.attrs[`w:${name}`];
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

function parseNumberingFormats(numberingXml) {
  const numIdToFmt = new Map();
  if (!numberingXml) return numIdToFmt;
  const tree = parseXmlTree(numberingXml);
  const absMap = new Map();
  const findAll = (n, target, acc = []) => {
    for (const ch of n.children || []) {
      if (localTagName(ch.tag) === target) acc.push(ch);
      findAll(ch, target, acc);
    }
    return acc;
  };
  for (const abs of findAll(tree, "abstractNum")) {
    const absId = getXmlAttr(abs, "abstractNumId");
    const lvl = findChild(abs, "lvl");
    const numFmt = findChild(lvl, "numFmt");
    const val = getXmlAttr(numFmt, "val");
    if (absId && val) absMap.set(absId, val);
  }
  for (const num of findAll(tree, "num")) {
    const numId = getXmlAttr(num, "numId");
    const absRef = findChild(num, "abstractNumId");
    const absId = getXmlAttr(absRef, "val");
    if (numId && absId && absMap.has(absId)) {
      numIdToFmt.set(numId, absMap.get(absId));
    }
  }
  return numIdToFmt;
}

function detectPageSetupFromSectPr(sectPr) {
  const setup = { ...DEFAULT_PAGE_SETUP };
  if (!sectPr) return setup;

  const pgSz = findChild(sectPr, "pgSz");
  if (pgSz) {
    const w = Number(getXmlAttr(pgSz, "w"));
    const h = Number(getXmlAttr(pgSz, "h"));
    const orient = String(getXmlAttr(pgSz, "orient") || "").toLowerCase();
    const isLandscape = orient === "landscape" || (Number.isFinite(w) && Number.isFinite(h) && w > h);
    setup.orientation = isLandscape ? "Landscape" : "Portrait";
    if (Number.isFinite(w) && Number.isFinite(h)) {
      const shortSide = Math.min(w, h);
      const longSide = Math.max(w, h);
      let matched = "A4";
      let bestDiff = Infinity;
      for (const [id, spec] of Object.entries(PAPER_SIZES)) {
        const diff = Math.abs(spec.twipsW - shortSide) + Math.abs(spec.twipsH - longSide);
        if (diff < bestDiff) {
          bestDiff = diff;
          matched = id;
        }
      }
      setup.pageSize = matched;
    }
  }

  const pgMar = findChild(sectPr, "pgMar");
  if (pgMar) {
    const twipsToPx = (val, fallback) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(16, Math.min(192, Math.round((n / 1440) * 96)));
    };
    const top = twipsToPx(getXmlAttr(pgMar, "top"), 72);
    const right = twipsToPx(getXmlAttr(pgMar, "right"), 72);
    const bottom = twipsToPx(getXmlAttr(pgMar, "bottom"), 72);
    const left = twipsToPx(getXmlAttr(pgMar, "left"), 72);
    setup.customMargins = { top, right, bottom, left };

    let matchedPreset = "Custom";
    for (const [presetName, p] of Object.entries(MARGIN_PRESETS)) {
      if (
        Math.abs(p.top - top) <= 4 &&
        Math.abs(p.right - right) <= 4 &&
        Math.abs(p.bottom - bottom) <= 4 &&
        Math.abs(p.left - left) <= 4
      ) {
        matchedPreset = presetName;
        break;
      }
    }
    setup.margins = matchedPreset;
  }

  return setup;
}

function renderRunXml(rNode) {
  let out = "";
  let hasPageBreak = false;
  const rPr = findChild(rNode, "rPr");
  const isBold = Boolean(findChild(rPr, "b")) && getXmlAttr(findChild(rPr, "b"), "val") !== "0";
  const isItalic = Boolean(findChild(rPr, "i")) && getXmlAttr(findChild(rPr, "i"), "val") !== "0";
  const uNode = findChild(rPr, "u");
  const isUnderline = Boolean(uNode) && getXmlAttr(uNode, "val") !== "none";
  const isStrike = Boolean(findChild(rPr, "strike")) && getXmlAttr(findChild(rPr, "strike"), "val") !== "0";
  const colorVal = getXmlAttr(findChild(rPr, "color"), "val");
  const hlVal = getXmlAttr(findChild(rPr, "highlight"), "val");

  for (const ch of rNode.children || []) {
    const ln = localTagName(ch.tag);
    if (ln === "t") {
      out += escapeHtml(collectText(ch));
    } else if (ln === "tab") {
      out += "    ";
    } else if (ln === "br") {
      if (getXmlAttr(ch, "type") === "page") {
        hasPageBreak = true;
      } else {
        out += "<br />";
      }
    }
  }

  if (out) {
    const styles = [];
    if (colorVal && /^[0-9a-fA-F]{6}$/.test(colorVal) && colorVal.toLowerCase() !== "000000") {
      styles.push(`color:#${colorVal}`);
    }
    if (styles.length) out = `<span style="${styles.join(";")}">${out}</span>`;
    if (hlVal && hlVal !== "none") out = `<mark>${out}</mark>`;
    if (isStrike) out = `<s>${out}</s>`;
    if (isUnderline) out = `<u>${out}</u>`;
    if (isItalic) out = `<em>${out}</em>`;
    if (isBold) out = `<strong>${out}</strong>`;
  }

  return { html: out, hasPageBreak };
}

function paragraphToHtml(pNode, numIdToFmt) {
  const pPr = findChild(pNode, "pPr");
  const pStyle = getXmlAttr(findChild(pPr, "pStyle"), "val") || "";
  const jc = getXmlAttr(findChild(pPr, "jc"), "val") || "";
  const numPr = findChild(pPr, "numPr");

  let inlineHtml = "";
  let hasPageBreak = false;

  for (const ch of pNode.children || []) {
    const ln = localTagName(ch.tag);
    if (ln === "r") {
      const r = renderRunXml(ch);
      inlineHtml += r.html;
      if (r.hasPageBreak) hasPageBreak = true;
    } else if (ln === "hyperlink") {
      let linkText = "";
      for (const rChild of findChildren(ch, "r")) {
        linkText += renderRunXml(rChild).html;
      }
      inlineHtml += linkText;
    }
  }

  if (hasPageBreak && !inlineHtml.trim()) {
    return { kind: "pageBreak", html: '<hr data-page-break="true" />', plain: "" };
  }

  let tag = "p";
  if (/^(Heading1|Title)$/i.test(pStyle) || pStyle === "1") tag = "h1";
  else if (/^Heading2$/i.test(pStyle) || pStyle === "2") tag = "h2";
  else if (/^Heading3$/i.test(pStyle) || pStyle === "3") tag = "h3";

  const plain = inlineHtml.replace(/<[^>]*>/g, "");

  if (numPr) {
    const numId = getXmlAttr(findChild(numPr, "numId"), "val") || "1";
    const fmt = numIdToFmt.get(numId) || "bullet";
    const listTag = fmt === "decimal" || fmt === "lowerLetter" || fmt === "upperRoman" ? "ol" : "ul";
    return {
      kind: "listItem",
      listTag,
      numId,
      html: `<li>${inlineHtml}</li>`,
      plain,
      hasPageBreak,
    };
  }

  const alignStyle =
    jc && ["left", "center", "right", "justify"].includes(jc.toLowerCase())
      ? ` style="text-align:${jc.toLowerCase()}"`
      : "";

  const blockHtml = `<${tag}${alignStyle}>${inlineHtml}</${tag}>`;
  return {
    kind: "block",
    html: hasPageBreak ? `${blockHtml}\n<hr data-page-break="true" />` : blockHtml,
    plain,
  };
}

function tableToHtml(tblNode, numIdToFmt) {
  const rowsHtml = [];
  const plainLines = [];
  for (const tr of findChildren(tblNode, "tr")) {
    const cells = [];
    const cellPlain = [];
    const trPr = findChild(tr, "trPr");
    const isHeaderRow = Boolean(findChild(trPr, "tblHeader"));
    const cellTag = isHeaderRow ? "th" : "td";
    for (const tc of findChildren(tr, "tc")) {
      const innerParts = [];
      const innerPlain = [];
      for (const p of findChildren(tc, "p")) {
        const res = paragraphToHtml(p, numIdToFmt);
        innerParts.push(res.html);
        if (res.plain) innerPlain.push(res.plain);
      }
      cells.push(`<${cellTag}>${innerParts.join("") || "<p></p>"}</${cellTag}>`);
      cellPlain.push(innerPlain.join(" "));
    }
    rowsHtml.push(`<tr>${cells.join("")}</tr>`);
    plainLines.push(cellPlain.join("\t"));
  }
  return {
    html: `<table><tbody>${rowsHtml.join("")}</tbody></table>`,
    plain: plainLines.join("\n"),
  };
}

function extractHeaderFooterText(xml) {
  if (!xml) return { text: "", hasPageField: false };
  const tree = parseXmlTree(xml);
  let hasPageField = false;
  let inField = false;
  const parts = [];
  const walk = (node) => {
    const ln = localTagName(node.tag);
    if (ln === "fldChar") {
      const fType = getXmlAttr(node, "fldCharType");
      if (fType === "begin") inField = true;
      else if (fType === "end") inField = false;
      return;
    }
    if (ln === "instrText") {
      const txt = collectText(node);
      if (/\bPAGE\b/i.test(txt)) hasPageField = true;
      return;
    }
    if (ln === "fldSimple") {
      if (/\bPAGE\b/i.test(getXmlAttr(node, "instr") || "")) hasPageField = true;
      return;
    }
    if (ln === "t") {
      if (!inField) parts.push(collectText(node));
      return;
    }
    for (const ch of node.children || []) walk(ch);
  };
  walk(tree);
  const text = parts
    .join("")
    .replace(/\s*·?\s*Page\s+of\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return { text, hasPageField };
}

export function importDocxBuffer(arrayBufferOrUint8Array) {
  const bytes =
    arrayBufferOrUint8Array instanceof Uint8Array
      ? arrayBufferOrUint8Array
      : new Uint8Array(arrayBufferOrUint8Array);
  const files = unzipSync(bytes);
  const docEntry = files["word/document.xml"];
  if (!docEntry) {
    throw new Error("Invalid DOCX archive: missing word/document.xml");
  }

  const docXml = strFromU8(docEntry);
  const numXml = files["word/numbering.xml"] ? strFromU8(files["word/numbering.xml"]) : "";
  const numIdToFmt = parseNumberingFormats(numXml);

  const tree = parseXmlTree(docXml);
  const docEl = findChild(tree, "document") || tree;
  const bodyEl = findChild(docEl, "body") || docEl;

  const sectPr = findChild(bodyEl, "sectPr");
  const pageSetup = detectPageSetupFromSectPr(sectPr);

  const headerKey = Object.keys(files).filter((k) => /^word\/header\d*\.xml$/i.test(k)).sort()[0];
  const footerKey = Object.keys(files).filter((k) => /^word\/footer\d*\.xml$/i.test(k)).sort()[0];
  if (headerKey) {
    const hInfo = extractHeaderFooterText(strFromU8(files[headerKey]));
    if (hInfo.text) pageSetup.headerText = hInfo.text;
  }
  if (footerKey) {
    const fInfo = extractHeaderFooterText(strFromU8(files[footerKey]));
    if (fInfo.text) pageSetup.footerText = fInfo.text;
    pageSetup.showPageNumbers = fInfo.hasPageField;
  }

  const htmlBlocks = [];
  const plainBlocks = [];
  let openList = null;

  const flushList = () => {
    if (!openList) return;
    htmlBlocks.push(`<${openList.tag}>${openList.items.join("")}</${openList.tag}>`);
    openList = null;
  };

  for (const ch of bodyEl.children || []) {
    const ln = localTagName(ch.tag);
    if (ln === "p") {
      const parsed = paragraphToHtml(ch, numIdToFmt);
      if (parsed.kind === "listItem") {
        if (!openList || openList.tag !== parsed.listTag) {
          flushList();
          openList = { tag: parsed.listTag, items: [] };
        }
        openList.items.push(parsed.html);
        if (parsed.plain) plainBlocks.push(parsed.plain);
      } else {
        flushList();
        htmlBlocks.push(parsed.html);
        if (parsed.plain) plainBlocks.push(parsed.plain);
      }
    } else if (ln === "tbl") {
      flushList();
      const tbl = tableToHtml(ch, numIdToFmt);
      htmlBlocks.push(tbl.html);
      if (tbl.plain) plainBlocks.push(tbl.plain);
    }
  }
  flushList();

  return {
    html: htmlBlocks.join("\n"),
    pageSetup,
    plainText: plainBlocks.join("\n").trim(),
  };
}

// HTML -> OOXML export helpers (zero DOM dependency)
const VOID_HTML_TAGS = new Set(["br", "hr", "img", "input", "meta", "link"]);

function parseHtmlAttrs(attrString) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(attrString))) {
    attrs[m[1].toLowerCase()] = unescapeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

function parseHtmlTree(html) {
  const root = { type: "root", children: [] };
  const stack = [root];
  const re = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    const cur = stack[stack.length - 1];
    if (m[4] !== undefined) {
      cur.children.push({ type: "text", text: unescapeEntities(m[4]) });
      continue;
    }
    const isClose = m[1] === "/";
    const tag = m[2].toLowerCase();
    const attrStr = m[3] || "";
    const selfClosing = /\/\s*$/.test(attrStr) || VOID_HTML_TAGS.has(tag);
    if (isClose) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const node = {
      type: "element",
      tag,
      attrs: parseHtmlAttrs(attrStr.replace(/\/\s*$/, "")),
      children: [],
    };
    cur.children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root;
}

function cssColorToHex(color) {
  const c = String(color || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.slice(1).toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    return `${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`.toUpperCase();
  }
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(c);
  if (rgb) {
    return [rgb[1], rgb[2], rgb[3]]
      .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }
  return null;
}

function parseStyleProp(styleStr, propName) {
  if (!styleStr) return null;
  const re = new RegExp(`(?:^|;)\\s*${propName}\\s*:\\s*([^;]+)`, "i");
  const m = re.exec(styleStr);
  return m ? m[1].trim() : null;
}

function collectRunsXml(nodes, fmt = {}) {
  let out = "";
  for (const node of nodes || []) {
    if (node.type === "text") {
      const txt = node.text;
      if (!txt) continue;
      const rPrParts = [];
      if (fmt.font) {
        const f = escapeXml(mapCssFontToOoxml(fmt.font));
        rPrParts.push(`<w:rFonts w:ascii="${f}" w:hAnsi="${f}"/>`);
      }
      if (fmt.bold) rPrParts.push("<w:b/>");
      if (fmt.italic) rPrParts.push("<w:i/>");
      if (fmt.underline) rPrParts.push('<w:u w:val="single"/>');
      if (fmt.strike) rPrParts.push("<w:strike/>");
      if (fmt.color) rPrParts.push(`<w:color w:val="${fmt.color}"/>`);
      if (fmt.highlight) rPrParts.push(`<w:highlight w:val="yellow"/>`);
      if (fmt.sz) rPrParts.push(`<w:sz w:val="${fmt.sz}"/>`);
      const rPr = rPrParts.length ? `<w:rPr>${rPrParts.join("")}</w:rPr>` : "";
      out += `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(txt)}</w:t></w:r>`;
      continue;
    }

    if (node.tag === "br") {
      out += "<w:r><w:br/></w:r>";
      continue;
    }
    if (node.tag === "label" || node.tag === "input") {
      continue;
    }

    const nextFmt = { ...fmt };
    if (node.tag === "strong" || node.tag === "b") nextFmt.bold = true;
    else if (node.tag === "em" || node.tag === "i") nextFmt.italic = true;
    else if (node.tag === "u") nextFmt.underline = true;
    else if (node.tag === "s" || node.tag === "del" || node.tag === "strike") nextFmt.strike = true;
    else if (node.tag === "mark") nextFmt.highlight = true;
    else if (node.tag === "code") nextFmt.font = "SF Mono";

    const style = node.attrs?.style || "";
    const color = cssColorToHex(parseStyleProp(style, "color"));
    if (color) nextFmt.color = color;
    const ff = parseStyleProp(style, "font-family");
    if (ff) nextFmt.font = ff;
    const fs = parseStyleProp(style, "font-size");
    if (fs) {
      const pt = Number.parseFloat(fs);
      if (Number.isFinite(pt) && pt > 0) nextFmt.sz = Math.round(pt * 2);
    }

    out += collectRunsXml(node.children, nextFmt);
  }
  return out;
}

function buildParagraphXml(innerNodes, opts = {}) {
  const pPrParts = [];
  if (opts.style) pPrParts.push(`<w:pStyle w:val="${escapeXml(opts.style)}"/>`);
  if (opts.numId) {
    pPrParts.push(`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${opts.numId}"/></w:numPr>`);
  }
  if (opts.align && ["left", "center", "right", "justify"].includes(opts.align)) {
    pPrParts.push(`<w:jc w:val="${opts.align}"/>`);
  }
  if (opts.quote) {
    pPrParts.push('<w:ind w:left="720"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="CBD5E1"/></w:pBdr>');
  }
  const pPr = pPrParts.length ? `<w:pPr>${pPrParts.join("")}</w:pPr>` : "";
  const runs = collectRunsXml(innerNodes, opts.baseFmt || {});
  return `<w:p>${pPr}${runs}</w:p>`;
}

function htmlBlockToOoxml(node, baseFmt) {
  if (!node) return "";
  if (node.type === "text") {
    const t = node.text.trim();
    return t ? buildParagraphXml([node], { baseFmt }) : "";
  }

  const align = parseStyleProp(node.attrs?.style || "", "text-align")?.toLowerCase();

  switch (node.tag) {
    case "h1":
      return buildParagraphXml(node.children, { style: "Heading1", align, baseFmt });
    case "h2":
      return buildParagraphXml(node.children, { style: "Heading2", align, baseFmt });
    case "h3":
    case "h4":
    case "h5":
    case "h6":
      return buildParagraphXml(node.children, { style: "Heading3", align, baseFmt });
    case "p":
      return buildParagraphXml(node.children, { align, baseFmt });
    case "hr": {
      const isPageBreak =
        node.attrs["data-page-break"] === "true" ||
        (node.attrs.class || "").includes("pw-page-break");
      if (isPageBreak) {
        return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      }
      return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CBD5E1"/></w:pBdr></w:pPr></w:p>';
    }
    case "blockquote": {
      const childBlocks = (node.children || []).filter((c) => c.type === "element");
      if (childBlocks.length) {
        return childBlocks
          .map((c) => buildParagraphXml(c.children || [c], { quote: true, baseFmt }))
          .join("");
      }
      return buildParagraphXml(node.children, { quote: true, baseFmt });
    }
    case "pre": {
      const text = (function getText(n) {
        if (n.type === "text") return n.text;
        return (n.children || []).map(getText).join("");
      })(node);
      return text
        .split("\n")
        .map((line) =>
          buildParagraphXml([{ type: "text", text: line }], {
            baseFmt: { ...baseFmt, font: "SF Mono" },
          }),
        )
        .join("");
    }
    case "ul": {
      const isTaskList = node.attrs["data-type"] === "taskList";
      const items = (node.children || []).filter((c) => c.type === "element" && c.tag === "li");
      return items
        .map((li) => {
          const isTask = isTaskList || li.attrs["data-type"] === "taskItem";
          if (isTask) {
            const checked = li.attrs["data-checked"] === "true";
            const prefix = { type: "text", text: `${checked ? "☑" : "☐"} ` };
            return buildParagraphXml([prefix, ...li.children], { baseFmt });
          }
          return buildParagraphXml(li.children, { numId: "1", baseFmt });
        })
        .join("");
    }
    case "ol": {
      const items = (node.children || []).filter((c) => c.type === "element" && c.tag === "li");
      return items
        .map((li) => buildParagraphXml(li.children, { numId: "2", baseFmt }))
        .join("");
    }
    case "table": {
      const trs = [];
      const collectTr = (n) => {
        for (const ch of n.children || []) {
          if (ch.type === "element") {
            if (ch.tag === "tr") trs.push(ch);
            else collectTr(ch);
          }
        }
      };
      collectTr(node);
      const rowsXml = trs
        .map((tr) => {
          const cells = (tr.children || []).filter(
            (c) => c.type === "element" && (c.tag === "td" || c.tag === "th"),
          );
          const cellsXml = cells
            .map((cell) => {
              const innerParas = (cell.children || []).some(
                (c) => c.type === "element" && (c.tag === "p" || c.tag.startsWith("h")),
              )
                ? cell.children.map((c) => htmlBlockToOoxml(c, baseFmt)).join("")
                : buildParagraphXml(cell.children, {
                    baseFmt: cell.tag === "th" ? { ...baseFmt, bold: true } : baseFmt,
                  });
              return `<w:tc>${innerParas || "<w:p/>"}</w:tc>`;
            })
            .join("");
          return `<w:tr>${cellsXml}</w:tr>`;
        })
        .join("");
      return `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="4" w:color="E2E8F0"/></w:tblBorders></w:tblPr>${rowsXml}</w:tbl>`;
    }
    default:
      return (node.children || []).map((c) => htmlBlockToOoxml(c, baseFmt)).join("");
  }
}

export function exportDocxBuffer({
  html = "",
  title = "Document",
  pageSetup = {},
  headerText,
  footerText,
  showPageNumbers,
} = {}) {
  const merged = {
    ...DEFAULT_PAGE_SETUP,
    ...pageSetup,
    headerText: headerText !== undefined ? headerText : pageSetup.headerText ?? "",
    footerText: footerText !== undefined ? footerText : pageSetup.footerText ?? "",
    showPageNumbers:
      showPageNumbers !== undefined
        ? showPageNumbers
        : pageSetup.showPageNumbers ?? true,
  };
  const dims = getPageDimensions(merged);
  const pxToTwips = (px) => Math.round((px / 96) * 1440);
  const ooxmlFont = mapCssFontToOoxml(merged.fontFamily);
  const baseFmt = {
    font: ooxmlFont,
    sz: Math.round((Number(merged.fontSize) || 11) * 2),
  };

  const tree = parseHtmlTree(String(html || "<p></p>"));
  const bodyBlocksXml =
    tree.children.map((n) => htmlBlockToOoxml(n, baseFmt)).join("") || "<w:p/>";

  const orientAttr = dims.orientation === "Landscape" ? ' w:orient="landscape"' : "";
  const sectPrXml = `<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId4"/><w:pgSz w:w="${dims.twipsW}" w:h="${dims.twipsH}"${orientAttr}/><w:pgMar w:top="${pxToTwips(dims.marginTop)}" w:right="${pxToTwips(dims.marginRight)}" w:bottom="${pxToTwips(dims.marginBottom)}" w:left="${pxToTwips(dims.marginLeft)}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>${bodyBlocksXml}${sectPrXml}</w:body>
</w:document>`;

  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:r><w:t xml:space="preserve">${escapeXml(merged.headerText || "")}</w:t></w:r></w:p>
</w:hdr>`;

  const footerTextRun = merged.footerText
    ? `<w:r><w:t xml:space="preserve">${escapeXml(merged.footerText)}${merged.showPageNumbers ? " · " : ""}</w:t></w:r>`
    : "";
  const pageNumRuns = merged.showPageNumbers
    ? `<w:r><w:t xml:space="preserve">Page </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t xml:space="preserve"> of </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`
    : "";
  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>${footerTextRun}${pageNumRuns}</w:p>
</w:ftr>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="${escapeXml(ooxmlFont)}" w:hAnsi="${escapeXml(ooxmlFont)}"/><w:sz w:val="${baseFmt.sz}"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
</w:styles>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum>
  <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${escapeXml(title)}</dc:title>
</cp:coreProperties>`;

  return zipSync({
    "[Content_Types].xml": strToU8(contentTypesXml),
    "_rels/.rels": strToU8(rootRelsXml),
    "docProps/core.xml": strToU8(coreXml),
    "word/_rels/document.xml.rels": strToU8(docRelsXml),
    "word/styles.xml": strToU8(stylesXml),
    "word/numbering.xml": strToU8(numberingXml),
    "word/header1.xml": strToU8(headerXml),
    "word/footer1.xml": strToU8(footerXml),
    "word/document.xml": strToU8(documentXml),
  });
}

export function exportHtmlDocument({
  html = "",
  title = "Document",
  pageSetup = {},
  headerText = "",
  footerText = "",
} = {}) {
  const merged = { ...DEFAULT_PAGE_SETUP, ...pageSetup };
  const dims = getPageDimensions(merged);
  const resolvedHeader = headerText || merged.headerText || "";
  const resolvedFooter = footerText || merged.footerText || "";
  const font = mapCssFontToOoxml(merged.fontFamily);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: ${dims.cssPageSize};
      margin: ${dims.marginTop}px ${dims.marginRight}px ${dims.marginBottom}px ${dims.marginLeft}px;
    }
    body {
      font-family: "${escapeHtml(font)}", -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: ${Number(merged.fontSize) || 11}pt;
      line-height: ${escapeHtml(merged.lineSpacing || "1.5")};
      color: #15171c;
      max-width: ${dims.contentWidthPx}px;
      margin: 0 auto;
      padding: 24px;
    }
    header, footer { color: #64748b; font-size: 0.85em; }
    header { margin-bottom: 16px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    footer { margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 6px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }
    hr[data-page-break="true"] { border: none; break-before: page; page-break-before: always; }
  </style>
</head>
<body>
  ${resolvedHeader ? `<header>${escapeHtml(resolvedHeader)}</header>` : ""}
  <main>${html}</main>
  ${resolvedFooter ? `<footer>${escapeHtml(resolvedFooter)}</footer>` : ""}
</body>
</html>`;
}
