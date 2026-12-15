export const PAPER_SIZES = {
  A4: {
    id: "A4",
    label: "A4 (210 × 297 mm)",
    widthPx: 794,
    heightPx: 1123,
    cssSize: "210mm 297mm",
    twipsW: 11906,
    twipsH: 16838,
  },
  Letter: {
    id: "Letter",
    label: "Letter (8.5 × 11 in)",
    widthPx: 816,
    heightPx: 1056,
    cssSize: "8.5in 11in",
    twipsW: 12240,
    twipsH: 15840,
  },
  Legal: {
    id: "Legal",
    label: "Legal (8.5 × 14 in)",
    widthPx: 816,
    heightPx: 1344,
    cssSize: "8.5in 14in",
    twipsW: 12240,
    twipsH: 20160,
  },
  A5: {
    id: "A5",
    label: "A5 (148 × 210 mm)",
    widthPx: 559,
    heightPx: 794,
    cssSize: "148mm 210mm",
    twipsW: 8391,
    twipsH: 11906,
  },
};

export const MARGIN_PRESETS = {
  Normal: { top: 72, right: 72, bottom: 72, left: 72 },
  Narrow: { top: 36, right: 36, bottom: 36, left: 36 },
  Wide: { top: 72, right: 96, bottom: 72, left: 96 },
};

export const PAGE_GAP_PX = 24;

function clampMargin(val, fallback = 72) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(16, Math.min(192, Math.round(num)));
}

export function resolveMargins(margins = "Normal", customMargins = null) {
  if (margins && typeof margins === "object") {
    return {
      top: clampMargin(margins.top, 72),
      right: clampMargin(margins.right, 72),
      bottom: clampMargin(margins.bottom, 72),
      left: clampMargin(margins.left, 72),
    };
  }
  if (margins === "Custom" && customMargins && typeof customMargins === "object") {
    return {
      top: clampMargin(customMargins.top, 72),
      right: clampMargin(customMargins.right, 72),
      bottom: clampMargin(customMargins.bottom, 72),
      left: clampMargin(customMargins.left, 72),
    };
  }
  const key =
    Object.keys(MARGIN_PRESETS).find(
      (k) => k.toLowerCase() === String(margins || "").toLowerCase(),
    ) || "Normal";
  const preset = MARGIN_PRESETS[key];
  return { ...preset };
}

export function getPageDimensions({
  pageSize = "A4",
  orientation = "Portrait",
  margins = "Normal",
  customMargins = null,
  headerHeight = 36,
  footerHeight = 36,
} = {}) {
  const sizeKey =
    Object.keys(PAPER_SIZES).find(
      (k) => k.toLowerCase() === String(pageSize || "").toLowerCase(),
    ) || "A4";
  const paper = PAPER_SIZES[sizeKey];
  const isLandscape = String(orientation || "").toLowerCase() === "landscape";
  const normalizedOrientation = isLandscape ? "Landscape" : "Portrait";

  const widthPx = isLandscape ? paper.heightPx : paper.widthPx;
  const heightPx = isLandscape ? paper.widthPx : paper.heightPx;
  const twipsW = isLandscape ? paper.twipsH : paper.twipsW;
  const twipsH = isLandscape ? paper.twipsW : paper.twipsH;
  const cssPageSize = isLandscape ? `${paper.cssSize} landscape` : paper.cssSize;

  const resolvedMargins = resolveMargins(margins, customMargins);
  const safeHeaderHeight = Math.max(0, Number(headerHeight) || 0);
  const safeFooterHeight = Math.max(0, Number(footerHeight) || 0);

  const contentWidthPx = Math.max(
    100,
    widthPx - resolvedMargins.left - resolvedMargins.right,
  );
  const contentHeightPx = Math.max(
    100,
    heightPx -
      resolvedMargins.top -
      resolvedMargins.bottom -
      safeHeaderHeight -
      safeFooterHeight,
  );

  return {
    pageSize: sizeKey,
    orientation: normalizedOrientation,
    widthPx,
    heightPx,
    marginTop: resolvedMargins.top,
    marginRight: resolvedMargins.right,
    marginBottom: resolvedMargins.bottom,
    marginLeft: resolvedMargins.left,
    headerHeight: safeHeaderHeight,
    footerHeight: safeFooterHeight,
    contentWidthPx,
    contentHeightPx,
    twipsW,
    twipsH,
    cssPageSize,
  };
}

export function paginateBlocks(blocks = [], contentHeightPx = 900) {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return {
      pages: [{ indices: [], usedHeight: 0 }],
      breakBeforeIndices: [],
    };
  }

  const maxH = Math.max(1, Number(contentHeightPx) || 900);
  const pages = [];
  const breakBeforeIndices = [];
  let current = { indices: [], usedHeight: 0 };
  let forceBreakBeforeNext = false;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i] || {};
    const h = Math.max(0, Number(block.height) || 0);
    const isBreak = Boolean(block.isPageBreak);

    if (isBreak) {
      if (forceBreakBeforeNext && current.indices.length > 0) {
        pages.push(current);
        breakBeforeIndices.push(i);
        current = { indices: [], usedHeight: 0 };
      }
      current.indices.push(i);
      current.usedHeight += h;
      forceBreakBeforeNext = true;
      continue;
    }

    if (forceBreakBeforeNext) {
      if (current.indices.length > 0) {
        pages.push(current);
        breakBeforeIndices.push(i);
        current = { indices: [], usedHeight: 0 };
      }
      forceBreakBeforeNext = false;
    } else if (current.indices.length > 0 && current.usedHeight + h > maxH) {
      pages.push(current);
      breakBeforeIndices.push(i);
      current = { indices: [], usedHeight: 0 };
    }

    current.indices.push(i);
    current.usedHeight += h;
  }

  if (current.indices.length > 0 || pages.length === 0) {
    pages.push(current);
  }

  return { pages, breakBeforeIndices };
}
