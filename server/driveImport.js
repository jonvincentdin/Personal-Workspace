import crypto from "node:crypto";
import { withTransaction } from "../db/pool.js";
import { openGoogleDrive } from "./googleIntegration.js";
import { mapFileRow } from "./workspaceRepository.js";

const COPIED_TEXT = new Set([
  "txt",
  "md",
  "csv",
  "json",
  "srt",
  "vtt",
  "sub",
  "ass",
  "ssa",
]);
const ENTRY_LIMIT = 500;
const FILE_LIMIT = 512 * 1024;
const TEXT_LIMIT = 5 * 1024 * 1024;
const defaultFolders = ["Personal", "Projects", "Travel"];

function importError(message, status = 422) {
  return Object.assign(new Error(message), { code: "DRIVE_IMPORT_ERROR", status });
}

function folderSegment(name) {
  const clean = Array.from(name, (character) =>
    character.charCodeAt(0) < 32 || character === "/" || character === "\\" ? " " : character,
  ).join("");
  return clean.trim().slice(0, 160) || "Untitled folder";
}

function availableName(name, used) {
  let candidate = name;
  for (let i = 2; used.has(candidate); i += 1) candidate = `${name} (${i})`;
  used.add(candidate);
  return candidate;
}

async function textContent(drive, item) {
  if (!COPIED_TEXT.has(item.type) || !item.canDownload || item.sizeBytes > FILE_LIMIT ||
      item.mimeType.startsWith("application/vnd.google-apps.")) return null;
  const response = await drive.bytes(item.id);
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let content = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > FILE_LIMIT) return null;
      content += decoder.decode(value, { stream: true });
    }
    content += decoder.decode();
    return content.includes("\u0000") ? null : content;
  } catch (error) {
    if (error instanceof TypeError && bytes > 0) return null;
    throw error;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function collectDriveImport(drive, id) {
  const root = await drive.item(id);
  if (root.trashed) throw importError("This Drive item is in the trash.", 404);
  const folders = [];
  const files = [];
  const visited = new Set();
  let entries = 0;
  let textBytes = 0;
  async function visit(item, path, depth) {
    if (++entries > ENTRY_LIMIT || depth > 32) {
      throw importError("This folder is too large to copy at once. Copy a subfolder instead.");
    }
    if (item.type !== "folder") {
      const text = textBytes < TEXT_LIMIT ? await textContent(drive, item) : null;
      const length = text === null ? 0 : Buffer.byteLength(text);
      const content = textBytes + length <= TEXT_LIMIT ? text : null;
      if (content !== null) textBytes += length;
      files.push({ item, path, content });
      return;
    }
    if (visited.has(item.id)) throw importError("This Drive folder could not be copied safely.");
    visited.add(item.id);
    folders.push(path);
    const names = new Set();
    const tokens = new Set();
    let token;
    do {
      const page = await drive.list(item.id, token);
      for (const child of page.entries) {
        const next = child.type === "folder"
          ? [...path, availableName(folderSegment(child.name), names)]
          : path;
        await visit(child, next, depth + 1);
      }
      token = page.nextPageToken;
      if (token && tokens.has(token)) throw importError("Google Drive returned an incomplete folder. Try again.");
      if (token) tokens.add(token);
    } while (token);
  }
  await visit(root, [], 0);
  return { root, folders, files };
}

export async function copyGoogleDriveItem(userId, account, id, requestId) {
  const operation = crypto.createHash("sha256").update(JSON.stringify([userId, account, id, requestId])).digest("hex");
  const rootRecord = `drive-import-${operation}`;
  const plan = await collectDriveImport(await openGoogleDrive(userId, account), id);

  return withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [userId]);
    const prior = await client.query(
      "SELECT name FROM folders WHERE user_id = $1 AND id = $2 AND deleted_at IS NULL",
      [userId, rootRecord],
    );
    const occupied = await client.query(
      "SELECT name FROM folders WHERE user_id = $1 UNION SELECT folder_name AS name FROM files WHERE user_id = $1",
      [userId],
    );
    const folder = plan.root.type === "folder"
      ? prior.rows[0]?.name || availableName(folderSegment(plan.root.name), new Set([
        ...defaultFolders,
        ...occupied.rows.map((row) => row.name.split("/")[0]),
      ]))
      : "";
    const paths = plan.folders.map((path) => [folder, ...path].join("/"));
    if (!prior.rowCount) {
      for (const [index, name] of paths.entries()) {
        await client.query(
          "INSERT INTO folders (id, user_id, name, source) VALUES ($1,$2,$3,'google-drive-import') ON CONFLICT (id) DO NOTHING",
          [index === 0 ? rootRecord : `${rootRecord}-folder-${index}`, userId, name],
        );
      }
      for (const [index, { item, path, content }] of plan.files.entries()) {
        const linked = content === null;
        const annotations = linked ? {
          driveFileId: item.id,
          driveAccountKey: account,
          cloudUrl: item.webViewLink,
        } : {};
        await client.query(
          `INSERT INTO files (id,user_id,folder_name,name,original_name,type,mime_type,source,content,size_bytes,annotations,modified_date)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
          [
            `${rootRecord}-file-${index}`, userId, [folder, ...path].join("/"),
            linked ? item.name : item.name.replace(/\.[^.]+$/, "") || item.name,
            item.name, linked && item.type !== "video" ? "drive-link" : item.type, item.mimeType,
            linked ? "Google Drive link" : "Google Drive text copy", content ?? "",
            linked ? item.sizeBytes : Buffer.byteLength(content), JSON.stringify(annotations),
            item.modified || new Date().toISOString().slice(0, 10),
          ],
        );
      }
    }
    const inserted = await client.query(
      "SELECT * FROM files WHERE user_id = $1 AND starts_with(id, $2)",
      [userId, `${rootRecord}-file-`],
    );
    const saved = paths.length ? await client.query(
      `SELECT name FROM folders WHERE user_id = $1 AND deleted_at IS NULL
       AND (id = $2 OR starts_with(id, $3)) ORDER BY name`,
      [userId, rootRecord, `${rootRecord}-folder-`],
    ) : { rows: [] };
    return { folder, folders: saved.rows.map((row) => row.name), files: inserted.rows.map(mapFileRow) };
  });
}
