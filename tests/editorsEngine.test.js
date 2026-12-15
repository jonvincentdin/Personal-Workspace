import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  MARGIN_PRESETS,
  PAGE_GAP_PX,
  PAPER_SIZES,
  getPageDimensions,
  paginateBlocks,
  resolveMargins,
} from "../src/lib/editors/pageMetrics.js";
import {
  FORMULA_CATALOG,
  colIndexToLabel,
  computeFillSeries,
  evaluateFormula,
  expandRange,
  extractFormulaRefs,
  formatCellRef,
  labelToColIndex,
  parseCellRef,
  shiftFormulaReferences,
} from "../src/lib/editors/formulaEngine.js";
import {
  DEFAULT_PAGE_SETUP,
  exportDocxBuffer,
  exportHtmlDocument,
  importDocxBuffer,
  mapCssFontToOoxml,
} from "../src/lib/editors/docxCodec.js";
import {
  exportXlsxBuffer,
  importXlsxBuffer,
  parseCsv,
  parseWorkbook,
  serializeCsv,
  serializeWorkbook,
} from "../src/lib/editors/xlsxCodec.js";
import {
  htmlToMarkdown,
  markdownToHtml,
} from "../src/lib/editors/markdownCodec.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("Phase 5 M1 — Page Metrics Engine", () => {
  it("exposes A4, Letter, Legal, and A5 Portrait & Landscape dimensions and twips", () => {
    expect(PAGE_GAP_PX).toBe(24);
    expect(PAPER_SIZES.A4).toMatchObject({
      widthPx: 794,
      heightPx: 1123,
      twipsW: 11906,
      twipsH: 16838,
    });
    expect(PAPER_SIZES.Letter).toMatchObject({
      widthPx: 816,
      heightPx: 1056,
      twipsW: 12240,
      twipsH: 15840,
    });
    expect(PAPER_SIZES.Legal).toMatchObject({
      widthPx: 816,
      heightPx: 1344,
      twipsW: 12240,
      twipsH: 20160,
    });
    expect(PAPER_SIZES.A5).toMatchObject({
      widthPx: 559,
      heightPx: 794,
      twipsW: 8391,
      twipsH: 11906,
    });

    const portrait = getPageDimensions({ pageSize: "A4", orientation: "Portrait", margins: "Normal" });
    expect(portrait.widthPx).toBe(794);
    expect(portrait.heightPx).toBe(1123);
    expect(portrait.contentWidthPx).toBe(794 - 144);
    expect(portrait.contentHeightPx).toBe(1123 - 144 - 72);
    expect(portrait.cssPageSize).toBe("210mm 297mm");

    const landscape = getPageDimensions({ pageSize: "Letter", orientation: "Landscape", margins: "Wide" });
    expect(landscape.widthPx).toBe(1056);
    expect(landscape.heightPx).toBe(816);
    expect(landscape.twipsW).toBe(15840);
    expect(landscape.twipsH).toBe(12240);
    expect(landscape.marginLeft).toBe(96);
    expect(landscape.marginTop).toBe(72);
    expect(landscape.cssPageSize).toBe("8.5in 11in landscape");
  });

  it("resolves Normal, Narrow, Wide, and clamped Custom margins", () => {
    expect(resolveMargins("Normal")).toEqual(MARGIN_PRESETS.Normal);
    expect(resolveMargins("Narrow")).toEqual(MARGIN_PRESETS.Narrow);
    expect(resolveMargins("Wide")).toEqual(MARGIN_PRESETS.Wide);
    expect(resolveMargins("Custom", { top: 4, right: 300, bottom: 80, left: 40 })).toEqual({
      top: 16,
      right: 192,
      bottom: 80,
      left: 40,
    });
  });

  it("paginates blocks with overflow, explicit page breaks, no trailing empty page, and oversized blocks", () => {
    const empty = paginateBlocks([], 500);
    expect(empty.pages).toHaveLength(1);
    expect(empty.breakBeforeIndices).toEqual([]);

    const overflow = paginateBlocks(
      [{ height: 300 }, { height: 250 }, { height: 200 }],
      500,
    );
    expect(overflow.pages).toEqual([
      { indices: [0], usedHeight: 300 },
      { indices: [1, 2], usedHeight: 450 },
    ]);
    expect(overflow.breakBeforeIndices).toEqual([1]);

    const manual = paginateBlocks(
      [{ height: 100 }, { height: 0, isPageBreak: true }, { height: 120 }],
      800,
    );
    expect(manual.pages).toHaveLength(2);
    expect(manual.pages[0].indices).toEqual([0, 1]);
    expect(manual.pages[1].indices).toEqual([2]);
    expect(manual.breakBeforeIndices).toEqual([2]);

    const trailingBreak = paginateBlocks(
      [{ height: 100 }, { height: 0, isPageBreak: true }],
      800,
    );
    expect(trailingBreak.pages).toHaveLength(1);
    expect(trailingBreak.breakBeforeIndices).toEqual([]);

    const oversized = paginateBlocks(
      [{ height: 1400 }, { height: 100 }],
      800,
    );
    expect(oversized.pages).toEqual([
      { indices: [0], usedHeight: 1400 },
      { indices: [1], usedHeight: 100 },
    ]);
    expect(oversized.breakBeforeIndices).toEqual([1]);
  });
});

describe("Phase 5 M1 — Pure Formula Engine", () => {
  const sampleRows = [
    ["Item", "Budget", "Actual", "Category", "Code"],
    ["Flights", "20000", "18500", "Travel", "TRV-01"],
    ["Hotel", "15000", "15000", "Travel", "TRV-02"],
    ["Food", "8000", "7500", "Meals", "MEL-01"],
  ];

  it("contains zero eval() or new Function() calls in source", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../src/lib/editors/formulaEngine.js"),
      "utf8",
    );
    expect(src).not.toMatch(/\beval\s*\(/);
    expect(src).not.toMatch(/\bnew\s+Function\b/);
    expect(src).not.toMatch(/\bFunction\s*\(/);
  });

  it("preserves exact baseline formula contracts and rounding rules", () => {
    expect(evaluateFormula("=SUM(B2:B4)", sampleRows)).toBe(43000);
    expect(evaluateFormula("=AVERAGE(B2:B4)", sampleRows)).toBe(14333.33);
    expect(evaluateFormula("=AVG(B2:B4)", sampleRows)).toBe(14333.33);
    expect(evaluateFormula("=MIN(C2:C4)", sampleRows)).toBe(7500);
    expect(evaluateFormula("=MAX(C2:C4)", sampleRows)).toBe(18500);
    expect(evaluateFormula("=COUNT(B2:C4)", sampleRows)).toBe(6);
    expect(evaluateFormula("=COUNTA(A2:C4)", sampleRows)).toBe(9);
    expect(evaluateFormula("=MEDIAN(B2:B4)", sampleRows)).toBe(15000);
    expect(evaluateFormula("=PRODUCT(B4, 2)", sampleRows)).toBe(16000);
    expect(evaluateFormula("=B2-C2", sampleRows)).toBe(1500);
    expect(evaluateFormula("=10/3", sampleRows)).toBe(3.3333);
    expect(evaluateFormula('=IF(B2>C2, "Under budget", "Over")', sampleRows)).toBe("Under budget");
    expect(evaluateFormula("=CONCAT(A2, A3)", sampleRows)).toBe("FlightsHotel");
    expect(evaluateFormula("=B2/0", sampleRows)).toBe("#DIV/0!");
  });

  it("evaluates conditionals, SUMIF, COUNTIF, VLOOKUP, text, math, dates, and nested expressions", () => {
    expect(evaluateFormula('=IF(A2="Flights", 1, 0)', sampleRows)).toBe(1);
    expect(evaluateFormula('=IF(A2<>"Hotel", "Diff", "Same")', sampleRows)).toBe("Diff");
    expect(evaluateFormula("=IF(C4=0, 0, B4/0)", [[10, 0]])).toBe("#DIV/0!");
    expect(evaluateFormula("=IF(B1=0, 0, A1/B1)", [[10, 0]])).toBe(0);

    expect(evaluateFormula('=SUMIF(D2:D4, "travel", B2:B4)', sampleRows)).toBe(35000);
    expect(evaluateFormula('=SUMIF(B2:B4, ">=15000")', sampleRows)).toBe(35000);
    expect(evaluateFormula('=COUNTIF(B2:B4, ">10000")', sampleRows)).toBe(2);
    expect(evaluateFormula('=COUNTIF(D2:D4, "Meals")', sampleRows)).toBe(1);

    const lookupRows = [
      ["ID", "Tier", "Discount"],
      ["10", "Bronze", "0.05"],
      ["50", "Silver", "0.10"],
      ["100", "Gold", "0.20"],
    ];
    expect(evaluateFormula("=VLOOKUP(50, A2:C4, 2, FALSE)", lookupRows)).toBe("Silver");
    expect(evaluateFormula("=VLOOKUP(75, A2:C4, 3, TRUE)", lookupRows)).toBe("0.10");
    expect(evaluateFormula("=VLOOKUP(75, A2:C4, 2)", lookupRows)).toBe("Silver");
    expect(evaluateFormula("=VLOOKUP(999, A2:C4, 2, FALSE)", lookupRows)).toBe("#N/A");
    expect(evaluateFormula("=VLOOKUP(50, A2:C4, 5, FALSE)", lookupRows)).toBe("#REF!");
    expect(evaluateFormula("=VLOOKUP(50, A2:C4, 0, FALSE)", lookupRows)).toBe("#VALUE!");

    expect(evaluateFormula("=ROUND(3.14159, 3)", sampleRows)).toBe(3.142);
    expect(evaluateFormula("=ABS(C2-B2)", sampleRows)).toBe(1500);
    expect(evaluateFormula("=UPPER(A2)", sampleRows)).toBe("FLIGHTS");
    expect(evaluateFormula("=LOWER(A2)", sampleRows)).toBe("flights");
    expect(evaluateFormula("=LEN(A2)", sampleRows)).toBe(7);
    expect(evaluateFormula('=TRIM("  hello   world  ")', sampleRows)).toBe("hello world");
    expect(evaluateFormula("=LEFT(E2, 3)", sampleRows)).toBe("TRV");
    expect(evaluateFormula("=RIGHT(E2, 2)", sampleRows)).toBe("01");
    expect(evaluateFormula("=TODAY()", sampleRows, { today: "2026-12-15" })).toBe("2026-12-15");
    expect(evaluateFormula("=NOW()", sampleRows)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(evaluateFormula('=A2 & " - " & B2', sampleRows)).toBe("Flights - 20000");
    expect(evaluateFormula("=2^3 + 50%", sampleRows)).toBe(8.5);

    // Nested formulas
    expect(evaluateFormula("=ROUND(AVERAGE(B2:B4)/2, 1)", sampleRows)).toBe(7166.7);
    expect(
      evaluateFormula('=IF(SUM(B2:B4)>40000, CONCAT("Top:", UPPER(A2)), "Low")', sampleRows),
    ).toBe("Top:FLIGHTS");
    expect(FORMULA_CATALOG.length).toBeGreaterThanOrEqual(20);
  });

  it("handles cycle detection (#CIRC!), #NAME?, #REF!, #VALUE!, and cross-sheet references", () => {
    expect(evaluateFormula("=A1+1", [["=A1+1"]], { row: 0, col: 0 })).toBe("#CIRC!");
    expect(evaluateFormula("=B1+1", [["=B1+1", "=A1+1"]], { row: 0, col: 0 })).toBe("#CIRC!");
    expect(evaluateFormula("=NOPE(A1)", sampleRows)).toBe("#NAME?");
    expect(evaluateFormula("=A1+", sampleRows)).toBe("#VALUE!");
    expect(evaluateFormula("='Missing'!A1", sampleRows, { sheets: { "Sheet 1": sampleRows } })).toBe("#REF!");
    expect(
      evaluateFormula("='Sheet 2'!A1 + B2", sampleRows, {
        sheets: { "Sheet 1": sampleRows, "Sheet 2": [["500"]] },
      }),
    ).toBe(20500);
  });

  it("parses cell refs, expands ranges, extracts formula refs, shifts references, and computes fill series", () => {
    expect(colIndexToLabel(0)).toBe("A");
    expect(colIndexToLabel(26)).toBe("AA");
    expect(labelToColIndex("AA")).toBe(26);
    expect(labelToColIndex("ZZ")).toBe(701);

    const parsed = parseCellRef("$B$12");
    expect(parsed).toEqual({ col: 1, row: 11, absCol: true, absRow: true });
    expect(formatCellRef(parsed)).toBe("$B$12");
    expect(expandRange("A1", "B2")).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
    ]);

    expect(extractFormulaRefs("=SUM(B2:B4) + $C$5")).toEqual({
      cells: [{ row: 4, col: 2 }],
      ranges: [{ r1: 1, c1: 1, r2: 3, c2: 1 }],
    });

    expect(shiftFormulaReferences('=SUM($A$1:B2) + IF(C3>0, "B2", 0)', 2, 1)).toBe(
      '=SUM($A$1:C4) + IF(D5>0, "B2", 0)',
    );
    expect(shiftFormulaReferences("=A1+1", -1, 0)).toBe("#REF!");

    expect(computeFillSeries(["=B2+C2"], 2)).toBe("=B4+C4");
    expect(computeFillSeries(["10", "20", "30"], 2)).toBe("50");
    expect(computeFillSeries(["42"], 3)).toBe("42");
    expect(computeFillSeries(["Item 1"], 2)).toBe("Item 3");
  });
});

describe("Phase 5 M1 — DOCX Codec", () => {
  it("maps CSS font tokens and stacks to clean OOXML font names", () => {
    expect(mapCssFontToOoxml("var(--font-body)")).toBe("Inter");
    expect(mapCssFontToOoxml("var(--font-display)")).toBe("SF Pro Text");
    expect(mapCssFontToOoxml("var(--font-mono)")).toBe("SF Mono");
    expect(mapCssFontToOoxml('"Georgia", serif')).toBe("Georgia");
    expect(mapCssFontToOoxml('"DM Sans", sans-serif')).toBe("DM Sans");
  });

  it("round-trips exportDocxBuffer -> importDocxBuffer preserving rich blocks and pageSetup", () => {
    const html = [
      "<h1>Project Brief</h1>",
      "<p><strong>Bold</strong>, <em>italic</em>, <u>underlined</u>, and <s>struck</s> &amp; safe &lt;tag&gt;.</p>",
      "<ul><li>Alpha</li><li>Beta</li></ul>",
      "<ol><li>First</li><li>Second</li></ol>",
      "<table><tbody><tr><td>Cell A</td><td>Cell B</td></tr></tbody></table>",
      '<hr data-page-break="true" />',
      "<h2>Section Two</h2>",
      "<p>After break.</p>",
    ].join("\n");

    const buf = exportDocxBuffer({
      html,
      title: "Project Brief",
      pageSetup: {
        ...DEFAULT_PAGE_SETUP,
        pageSize: "Letter",
        orientation: "Landscape",
        margins: "Wide",
        fontFamily: "var(--font-display)",
      },
      headerText: "Folio Header",
      footerText: "Confidential",
      showPageNumbers: true,
    });

    expect(buf).toBeInstanceOf(Uint8Array);
    const unzipped = unzipSync(buf);
    expect(unzipped["word/document.xml"]).toBeTruthy();
    expect(strFromU8(unzipped["word/document.xml"])).toContain('w:ascii="SF Pro Text"');

    const imported = importDocxBuffer(buf);
    expect(imported.html).toContain("<h1>Project Brief</h1>");
    expect(imported.html).toContain("<strong>Bold</strong>");
    expect(imported.html).toContain("<em>italic</em>");
    expect(imported.html).toContain("<u>underlined</u>");
    expect(imported.html).toContain("<s>struck</s>");
    expect(imported.html).toContain("&lt;tag&gt;");
    expect(imported.html).toContain("<ul><li>Alpha</li><li>Beta</li></ul>");
    expect(imported.html).toContain("<ol><li>First</li><li>Second</li></ol>");
    expect(imported.html).toContain("<table>");
    expect(imported.html).toContain('<hr data-page-break="true" />');
    expect(imported.html).toContain("<h2>Section Two</h2>");
    expect(imported.plainText).toContain("Project Brief");
    expect(imported.pageSetup.pageSize).toBe("Letter");
    expect(imported.pageSetup.orientation).toBe("Landscape");
    expect(imported.pageSetup.margins).toBe("Wide");
    expect(imported.pageSetup.headerText).toBe("Folio Header");
    expect(imported.pageSetup.footerText).toBe("Confidential");
    expect(imported.pageSetup.showPageNumbers).toBe(true);
  });

  it("generates standalone print-ready HTML via exportHtmlDocument", () => {
    const doc = exportHtmlDocument({
      html: "<h1>Hello</h1><p>World</p>",
      title: "Test & Print",
      pageSetup: { pageSize: "A4", orientation: "Portrait", margins: "Narrow" },
      headerText: "Top",
      footerText: "Bottom",
    });
    expect(doc).toContain("<title>Test &amp; Print</title>");
    expect(doc).toContain("size: 210mm 297mm;");
    expect(doc).toContain("margin: 36px 36px 36px 36px;");
    expect(doc).toContain("<header>Top</header>");
    expect(doc).toContain("<footer>Bottom</footer>");
  });
});

describe("Phase 5 M1 — XLSX & CSV Codec", () => {
  it("parses and serializes RFC-4180 CSV with quotes, commas, escaped quotes, and CRLF", () => {
    const csv = 'Name,Note,Amount\r\n"Doe, Jane","Said ""Hello""",1200\r\nBob,"Line1\nLine2",500';
    const rows = parseCsv(csv);
    expect(rows).toEqual([
      ["Name", "Note", "Amount"],
      ["Doe, Jane", 'Said "Hello"', "1200"],
      ["Bob", "Line1\nLine2", "500"],
    ]);
    const serialized = serializeCsv(rows);
    expect(parseCsv(serialized)).toEqual(rows);
  });

  it("preserves legacy 2D JSON array compatibility and multi-sheet serialization", () => {
    const legacyRows = [
      ["Item", "Cost"],
      ["Rent", "1200"],
    ];
    const compact = serializeWorkbook({
      sheets: { "Sheet 1": legacyRows },
      activeSheet: "Sheet 1",
      styles: {},
      colWidth: 120,
      colWidths: {},
    });
    expect(JSON.parse(compact)).toEqual(legacyRows);

    const parsedCompact = parseWorkbook(compact, false);
    expect(parsedCompact.sheets["Sheet 1"]).toEqual(legacyRows);
    expect(parsedCompact.activeSheet).toBe("Sheet 1");

    const rich = serializeWorkbook({
      sheets: { "Sheet 1": legacyRows, Summary: [["Total", "=Sheet 1!B2"]] },
      activeSheet: "Summary",
      styles: { Summary: { "0:0": { bold: true } } },
      colWidth: 140,
      colWidths: { Summary: { 0: 180 } },
    });
    const parsedRich = parseWorkbook(rich, false);
    expect(Object.keys(parsedRich.sheets)).toEqual(["Sheet 1", "Summary"]);
    expect(parsedRich.activeSheet).toBe("Summary");
    expect(parsedRich.colWidth).toBe(140);
    expect(parsedRich.colWidths.Summary["0"]).toBe(180);
  });

  it("round-trips exportXlsxBuffer -> importXlsxBuffer preserving sheets, formulas, string formula types, and sequential <c>", () => {
    const wb = {
      sheets: {
        Budget: [
          ["Item", "Budget", "Actual", "Status"],
          ["Flights", "20000", "18500", '=IF(B2>C2, "Under", "Over")'],
          ["Hotel", "15000", "15000", '=CONCAT(A2, "-", A3)'],
          ["Total", "=SUM(B2:B3)", "=SUM(C2:C3)", ""],
        ],
        Notes: [["Owner", "Jon"]],
      },
      activeSheet: "Budget",
    };

    const buf = exportXlsxBuffer(wb, evaluateFormula);
    expect(buf).toBeInstanceOf(Uint8Array);
    const unzipped = unzipSync(buf);
    const sheet1Xml = strFromU8(unzipped["xl/worksheets/sheet1.xml"]);
    expect(sheet1Xml).toContain("<f>SUM(B2:B3)</f>");
    expect(sheet1Xml).not.toContain("<f>=SUM");
    expect(sheet1Xml).toContain('t="str"><f>IF(B2&gt;C2, &quot;Under&quot;, &quot;Over&quot;)</f><v>Under</v>');

    const imported = importXlsxBuffer(buf);
    expect(Object.keys(imported.sheets)).toEqual(["Budget", "Notes"]);
    expect(imported.sheets.Budget[0]).toEqual(["Item", "Budget", "Actual", "Status"]);
    expect(imported.sheets.Budget[1][3]).toBe('=IF(B2>C2, "Under", "Over")');
    expect(imported.sheets.Budget[3][1]).toBe("=SUM(B2:B3)");
    expect(imported.sheets.Notes).toEqual([["Owner", "Jon"]]);

    // Verify sequential <c> fallback when r attribute is omitted
    const seqArchive = zipSync({
      "[Content_Types].xml": unzipped["[Content_Types].xml"],
      "_rels/.rels": unzipped["_rels/.rels"],
      "xl/workbook.xml": strToU8(
        '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Seq" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      "xl/_rels/workbook.xml.rels": strToU8(
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      "xl/worksheets/sheet1.xml": strToU8(
        '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row><c t="inlineStr"><is><t>Alpha</t></is></c><c><v>42</v></c><c t="b"><v>1</v></c></row></sheetData></worksheet>',
      ),
    });
    const seqImported = importXlsxBuffer(seqArchive);
    expect(seqImported.sheets.Seq).toEqual([["Alpha", "42", "TRUE"]]);
  });
});

describe("Phase 5 M1 — Markdown Codec", () => {
  it("converts Markdown -> HTML -> Markdown across headings, inline styles, lists, tasks, code, quotes, hr, and tables", () => {
    const md = [
      "# Main Title",
      "",
      "## Subheading",
      "",
      "### Section",
      "",
      "Paragraph with **bold**, *italic*, ~~strike~~, `inline()`, and [Folio](https://example.com).",
      "",
      "> Quoted wisdom",
      "",
      "```js",
      "const x = 1 + 2;",
      "```",
      "",
      "- Bullet one",
      "- Bullet two",
      "",
      "1. First step",
      "2. Second step",
      "",
      "- [ ] Open item",
      "- [x] Done item",
      "",
      "---",
      "",
      "| Col A | Col B |",
      "| --- | --- |",
      "| Val 1 | Val 2 |",
    ].join("\n");

    const html = markdownToHtml(md);
    expect(html).toContain("<h1>Main Title</h1>");
    expect(html).toContain("<h2>Subheading</h2>");
    expect(html).toContain("<h3>Section</h3>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain("<s>strike</s>");
    expect(html).toContain("<code>inline()</code>");
    expect(html).toContain('<a href="https://example.com">Folio</a>');
    expect(html).toContain("<blockquote>");
    expect(html).toContain('<pre><code class="language-js">const x = 1 + 2;</code></pre>');
    expect(html).toContain('<ul data-type="taskList">');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain("<hr />");
    expect(html).toContain("<table><thead>");

    const back = htmlToMarkdown(html);
    expect(back).toContain("# Main Title");
    expect(back).toContain("## Subheading");
    expect(back).toContain("### Section");
    expect(back).toContain("**bold**");
    expect(back).toContain("*italic*");
    expect(back).toContain("~~strike~~");
    expect(back).toContain("`inline()`");
    expect(back).toContain("[Folio](https://example.com)");
    expect(back).toContain("> Quoted wisdom");
    expect(back).toContain("```js\nconst x = 1 + 2;\n```");
    expect(back).toContain("- Bullet one");
    expect(back).toContain("1. First step");
    expect(back).toContain("- [ ] Open item");
    expect(back).toContain("- [x] Done item");
    expect(back).toContain("---");
    expect(back).toContain("| Col A | Col B |");
    expect(back).toContain("| Val 1 | Val 2 |");
  });

  it("neutralizes unsafe javascript: URLs in Markdown links", () => {
    const html = markdownToHtml("[Click](javascript:alert(1))");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="#"');
  });
});
