import { strToU8, zipSync } from "fflate";
import { exportDocxBuffer } from "./editors/docxCodec.js";
import { exportXlsxBuffer, parseWorkbook } from "./editors/xlsxCodec.js";
import { evaluateFormula } from "./editors/formulaEngine.js";

const MIME_TO_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/svg+xml": ".svg",
  "application/pdf": ".pdf",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "video/mp4": ".mp4",
  "text/markdown": ".md",
  "text/csv": ".csv",
  "application/json": ".json",
  "text/plain": ".txt",
};

export function sanitizeZipSegment(name, fallback = "file") {
  const cleaned = String(name || "")
    .replace(/[\\:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

export function getExportFilename(file) {
  const baseName = sanitizeZipSegment(file?.name || "Untitled", "Untitled");
  const type = String(file?.type || "txt").toLowerCase();
  const mime = String(file?.mimeType || file?.mime_type || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  let ext = "";
  if (type === "docx") ext = ".docx";
  else if (type === "xlsx") ext = ".xlsx";
  else if (type === "note") ext = ".txt";
  else if (type === "image" || type === "pdf" || type === "audio" || type === "video") {
    ext = MIME_TO_EXT[mime] || (type === "pdf" ? ".pdf" : type === "image" ? ".png" : "");
  } else if (/^[a-z0-9]{1,8}$/.test(type)) {
    ext = `.${type}`;
  }

  if (!ext) return baseName;
  return baseName.toLowerCase().endsWith(ext.toLowerCase())
    ? baseName
    : `${baseName}${ext}`;
}

function decodeBase64ToBytes(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(clean, "base64"));
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function buildFileExportPayload(file, contentOverride = undefined) {
  const raw = contentOverride !== undefined ? contentOverride : (file?.content ?? "");
  const type = String(file?.type || "txt").toLowerCase();
  const filename = getExportFilename(file);

  if (type === "docx") {
    const pageSetup = {
      ...(file?.annotations?.pageSetup || {}),
      ...(file?.annotations || {}),
    };
    const bytes = exportDocxBuffer({
      html: String(raw),
      title: file?.name || "Document",
      pageSetup,
    });
    return {
      filename,
      bytes,
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }

  if (type === "xlsx") {
    const wb = parseWorkbook(String(raw), false);
    const bytes = exportXlsxBuffer(wb, evaluateFormula);
    return {
      filename,
      bytes,
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    };
  }

  const str = String(raw);
  const dataUrlMatch = /^data:([^;,]+);base64,(.+)$/s.exec(str);
  if (dataUrlMatch) {
    const mime = dataUrlMatch[1].trim() || file?.mimeType || file?.mime_type || "application/octet-stream";
    const bytes = decodeBase64ToBytes(dataUrlMatch[2]);
    return { filename, bytes, mime };
  }

  return {
    filename,
    bytes: strToU8(str),
    mime: file?.mimeType || file?.mime_type || "text/plain; charset=utf-8",
  };
}

function dedupeZipPath(rawPath, usedPaths) {
  const normalized = rawPath
    .split("/")
    .map((seg) => sanitizeZipSegment(seg, "item"))
    .filter(Boolean)
    .join("/");
  if (!usedPaths.has(normalized.toLowerCase())) {
    usedPaths.add(normalized.toLowerCase());
    return normalized;
  }
  const slashIdx = normalized.lastIndexOf("/");
  const dir = slashIdx >= 0 ? normalized.slice(0, slashIdx + 1) : "";
  const filePart = slashIdx >= 0 ? normalized.slice(slashIdx + 1) : normalized;
  const dotIdx = filePart.lastIndexOf(".");
  const stem = dotIdx > 0 ? filePart.slice(0, dotIdx) : filePart;
  const ext = dotIdx > 0 ? filePart.slice(dotIdx) : "";
  let n = 2;
  while (true) {
    const candidate = `${dir}${stem} (${n})${ext}`;
    if (!usedPaths.has(candidate.toLowerCase())) {
      usedPaths.add(candidate.toLowerCase());
      return candidate;
    }
    n += 1;
  }
}

export function buildZipBundle(
  files = [],
  {
    rootFolder = "",
    preserveFolders = true,
    drafts = {},
    zipName = "",
  } = {},
) {
  const bundle = {};
  const usedPaths = new Set();
  let skippedCount = 0;

  const cleanRoot = String(rootFolder || "").trim().replace(/^\/+|\/+$/g, "");
  const rootLeaf = cleanRoot ? cleanRoot.split("/").pop() : "";

  for (const file of files) {
    if (!file || file.deleted) continue;
    if (
      file.temporary &&
      ["docx", "xlsx", "pdf", "image", "video"].includes(file.type)
    ) {
      skippedCount += 1;
      continue;
    }
    if (file.annotations?.driveFileId) {
      skippedCount += 1;
      continue;
    }

    const payload = buildFileExportPayload(
      file,
      drafts && file.id in drafts ? drafts[file.id] : undefined,
    );
    const fileFolder = String(file.folder ?? file.folder_name ?? "")
      .trim()
      .replace(/^\/+|\/+$/g, "");

    let entryPath = payload.filename;
    if (cleanRoot) {
      let relSub = "";
      if (fileFolder.toLowerCase() === cleanRoot.toLowerCase()) {
        relSub = "";
      } else if (
        fileFolder.toLowerCase().startsWith(`${cleanRoot.toLowerCase()}/`)
      ) {
        relSub = fileFolder.slice(cleanRoot.length + 1);
      } else if (fileFolder) {
        relSub = fileFolder;
      }
      entryPath = relSub
        ? `${rootLeaf}/${relSub}/${payload.filename}`
        : `${rootLeaf}/${payload.filename}`;
    } else if (preserveFolders && fileFolder) {
      entryPath = `${fileFolder}/${payload.filename}`;
    }

    const uniquePath = dedupeZipPath(entryPath, usedPaths);
    bundle[uniquePath] = payload.bytes;
  }

  const count = Object.keys(bundle).length;
  const todayStamp = new Date().toISOString().slice(0, 10);
  const defaultZipName = rootLeaf
    ? `${sanitizeZipSegment(rootLeaf, "folder")}.zip`
    : `folio-download-${todayStamp}.zip`;
  const finalZipName = zipName
    ? zipName.toLowerCase().endsWith(".zip")
      ? zipName
      : `${zipName}.zip`
    : defaultZipName;

  return {
    bytes: count > 0 ? zipSync(bundle) : new Uint8Array(),
    count,
    skippedCount,
    zipFilename: finalZipName,
  };
}
