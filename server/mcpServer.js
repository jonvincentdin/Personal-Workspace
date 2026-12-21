import crypto from "node:crypto";
import { query, withTransaction } from "../db/pool.js";
import { evaluateAchievements } from "./workspaceRepository.js";
import {
  DEFAULT_BOARD_COLUMNS,
  findTargetProject,
  normalizeBoardColumns,
  normalizeChecklistItems,
  reconcileProjectColumns,
  reconcileProjectTasks,
} from "./projectBoardSync.js";
import {
  exportFileToGoogleDrive,
  fetchGmailMessagesForUser,
  fetchGoogleDriveFilesForUser,
} from "./googleIntegration.js";
import { copyGoogleDriveItem } from "./driveImport.js";
import { getExportFilename, sanitizeZipSegment } from "../src/lib/fileDownload.js";

function getDownloadSigningSecret() {
  return (
    process.env.SESSION_SECRET ||
    process.env.VAULT_ENCRYPTION_KEY ||
    process.env.DATABASE_URL ||
    "folio-mcp-download-signing-secret"
  );
}

export function signDownloadToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getDownloadSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyDownloadToken(token) {
  const raw = String(token || "").trim();
  const dot = raw.indexOf(".");
  if (dot <= 0) return null;
  const encoded = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = crypto
    .createHmac("sha256", getDownloadSigningSecret())
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.exp || Date.now() > Number(parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_INFO = {
  name: "folio-workspace-mcp",
  version: "1.0.0",
};

const VALID_DOC_TYPES = new Set([
  "note",
  "docx",
  "xlsx",
  "md",
  "txt",
  "csv",
  "json",
]);

const DOC_MIME_BY_TYPE = {
  note: "text/html",
  docx: "text/html",
  xlsx: "application/json",
  md: "text/markdown",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
};

const VALID_PRIORITIES = new Set(["None", "Low", "Medium", "High", "Urgent"]);

const NAMED_PROJECT_COLORS = {
  blue: "#007AFF",
  cobalt: "#007AFF",
  green: "#108A6E",
  teal: "#108A6E",
  emerald: "#108A6E",
  orange: "#C76B1E",
  amber: "#C76B1E",
  yellow: "#D97706",
  purple: "#7C3AED",
  violet: "#7C3AED",
  indigo: "#6366F1",
  pink: "#E11D48",
  rose: "#E11D48",
  red: "#D92D20",
  cyan: "#0EA5E9",
  sky: "#0EA5E9",
  gray: "#636875",
  grey: "#636875",
  slate: "#636875",
};

export function resolveProjectColor(input, fallback = "#007AFF") {
  const raw = String(input || "").trim();
  if (!raw) return fallback;
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return raw;
  const named = NAMED_PROJECT_COLORS[raw.toLowerCase()];
  return named || fallback;
}

let mcpTableReady = false;

export async function ensureMcpTokensTable() {
  if (mcpTableReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS mcp_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      token_prefix TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      scope TEXT NOT NULL DEFAULT 'read_write',
      last_used_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(
    "CREATE INDEX IF NOT EXISTS idx_mcp_tokens_user_id ON mcp_tokens(user_id)",
  );
  await query(
    "CREATE INDEX IF NOT EXISTS idx_mcp_tokens_hash ON mcp_tokens(token_hash)",
  );
  mcpTableReady = true;
}

export function hashMcpToken(rawToken) {
  return crypto
    .createHash("sha256")
    .update(String(rawToken || ""))
    .digest("hex");
}

function getTodayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export async function createMcpToken(userId, { name = "External AI", scope = "read_write" } = {}) {
  await ensureMcpTokensTable();
  const cleanName = String(name || "External AI").trim().slice(0, 64) || "External AI";
  const cleanScope = scope === "read" ? "read" : "read_write";
  const rawSecret = `flio_mcp_${crypto.randomBytes(24).toString("base64url")}`;
  const prefix = `${rawSecret.slice(0, 15)}…`;
  const id = crypto.randomUUID();
  const tokenHash = hashMcpToken(rawSecret);

  const res = await query(
    `INSERT INTO mcp_tokens (id, user_id, name, token_prefix, token_hash, scope)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, name, token_prefix, scope, last_used_at, created_at`,
    [id, userId, cleanName, prefix, tokenHash, cleanScope],
  );
  const row = res.rows[0];
  return {
    token: rawSecret,
    record: {
      id: row.id,
      name: row.name,
      tokenPrefix: row.token_prefix,
      scope: row.scope,
      lastUsedAt: row.last_used_at,
      createdAt: row.created_at,
    },
  };
}

export async function listMcpTokensAndActivity(userId) {
  await ensureMcpTokensTable();
  const tokensRes = await query(
    `SELECT id, name, token_prefix, scope, last_used_at, created_at
     FROM mcp_tokens
     WHERE user_id = $1 AND revoked_at IS NULL
     ORDER BY created_at DESC`,
    [userId],
  );
  const auditRes = await query(
    `SELECT id, entity_type, entity_id, action, title, detail, path, metadata, created_at
     FROM audit_events
     WHERE user_id = $1 AND source = 'mcp'
     ORDER BY created_at DESC
     LIMIT 12`,
    [userId],
  );
  return {
    tokens: tokensRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      tokenPrefix: r.token_prefix,
      scope: r.scope,
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
    })),
    recentActivity: auditRes.rows.map((a) => ({
      id: a.id,
      entityType: a.entity_type,
      entityId: a.entity_id,
      action: a.action,
      title: a.title,
      detail: a.detail,
      path: a.path,
      metadata: a.metadata || {},
      createdAt: a.created_at,
    })),
  };
}

export async function revokeMcpToken(userId, tokenId) {
  await ensureMcpTokensTable();
  const res = await query(
    `UPDATE mcp_tokens
     SET revoked_at = NOW()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
     RETURNING id`,
    [tokenId, userId],
  );
  return res.rowCount > 0;
}

export async function authenticateMcpToken(rawToken) {
  const clean = String(rawToken || "").trim();
  if (!clean || !clean.startsWith("flio_mcp_")) return null;
  await ensureMcpTokensTable();
  const tokenHash = hashMcpToken(clean);
  const res = await query(
    `SELECT id, user_id, name, scope
     FROM mcp_tokens
     WHERE token_hash = $1 AND revoked_at IS NULL
     LIMIT 1`,
    [tokenHash],
  );
  if (!res.rowCount) return null;
  const row = res.rows[0];
  query("UPDATE mcp_tokens SET last_used_at = NOW() WHERE id = $1", [
    row.id,
  ]).catch(() => {});
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    scope: row.scope === "read" ? "read" : "read_write",
  };
}

export function extractBearerToken(authHeader) {
  const raw = String(authHeader || "").trim();
  if (!raw) return "";
  const match = /^Bearer\s+(.+)$/i.exec(raw);
  return match ? match[1].trim() : "";
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function inlineMarkdownToHtml(line) {
  return escapeHtml(line)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

export function markdownToHtml(raw = "", fallbackTitle = "") {
  const text = String(raw || "").trim();
  if (!text) {
    return fallbackTitle
      ? `<h1>${escapeHtml(fallbackTitle)}</h1><p></p>`
      : "<p></p>";
  }
  if (/^\s*<(?:h[1-6]|p|div|ul|ol|table|blockquote|section|article)\b/i.test(text)) {
    return text;
  }
  const lines = text.split(/\r?\n/);
  const html = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      html.push("</ul>");
      inUl = false;
    }
    if (inOl) {
      html.push("</ol>");
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeLists();
      continue;
    }
    const h3 = /^###\s+(.+)$/.exec(line);
    if (h3) {
      closeLists();
      html.push(`<h3>${inlineMarkdownToHtml(h3[1])}</h3>`);
      continue;
    }
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2) {
      closeLists();
      html.push(`<h2>${inlineMarkdownToHtml(h2[1])}</h2>`);
      continue;
    }
    const h1 = /^#\s+(.+)$/.exec(line);
    if (h1) {
      closeLists();
      html.push(`<h1>${inlineMarkdownToHtml(h1[1])}</h1>`);
      continue;
    }
    const ul = /^[-*•]\s+(.+)$/.exec(line);
    if (ul) {
      if (inOl) {
        html.push("</ol>");
        inOl = false;
      }
      if (!inUl) {
        html.push("<ul>");
        inUl = true;
      }
      html.push(`<li>${inlineMarkdownToHtml(ul[1])}</li>`);
      continue;
    }
    const ol = /^\d+[.)]\s+(.+)$/.exec(line);
    if (ol) {
      if (inUl) {
        html.push("</ul>");
        inUl = false;
      }
      if (!inOl) {
        html.push("<ol>");
        inOl = true;
      }
      html.push(`<li>${inlineMarkdownToHtml(ol[1])}</li>`);
      continue;
    }
    closeLists();
    html.push(`<p>${inlineMarkdownToHtml(line)}</p>`);
  }
  closeLists();
  return html.join("");
}

function normalizeXlsxContent({ content, sheets, activeSheet, colWidth }) {
  if (sheets && typeof sheets === "object" && !Array.isArray(sheets)) {
    const sheetNames = Object.keys(sheets);
    if (sheetNames.length > 0) {
      const normalizedSheets = {};
      for (const name of sheetNames) {
        const rows = Array.isArray(sheets[name]) ? sheets[name] : [];
        normalizedSheets[name] = rows.map((row) =>
          Array.isArray(row) ? row.map((cell) => (cell === null || cell === undefined ? "" : String(cell))) : [String(row ?? "")],
        );
      }
      return JSON.stringify({
        sheets: normalizedSheets,
        activeSheet:
          activeSheet && normalizedSheets[activeSheet]
            ? activeSheet
            : sheetNames[0],
        styles: {},
        colWidth: Math.max(60, Math.min(400, Number(colWidth) || 120)),
      });
    }
  }
  if (typeof content === "string" && content.trim()) {
    try {
      const parsed = JSON.parse(content);
      if (parsed?.sheets && typeof parsed.sheets === "object") {
        return JSON.stringify(parsed);
      }
      if (Array.isArray(parsed)) {
        return JSON.stringify({
          sheets: { "Sheet 1": parsed },
          activeSheet: "Sheet 1",
          styles: {},
          colWidth: 120,
        });
      }
    } catch {
      // Treat CSV-like text as rows
      const rows = content
        .trim()
        .split(/\r?\n/)
        .map((line) => line.split(",").map((c) => c.trim()));
      return JSON.stringify({
        sheets: { "Sheet 1": rows },
        activeSheet: "Sheet 1",
        styles: {},
        colWidth: 120,
      });
    }
  }
  return JSON.stringify({
    sheets: {
      "Sheet 1": [
        ["Column A", "Column B", "Column C"],
        ["", "", ""],
      ],
    },
    activeSheet: "Sheet 1",
    styles: {},
    colWidth: 120,
  });
}

function formatDocumentContent(docType, { name, content, sheets, activeSheet, colWidth }) {
  if (docType === "xlsx") {
    return normalizeXlsxContent({ content, sheets, activeSheet, colWidth });
  }
  if (docType === "note" || docType === "docx") {
    return markdownToHtml(content, name);
  }
  if (docType === "json") {
    if (content && typeof content === "object") {
      return JSON.stringify(content, null, 2);
    }
    return String(content || "{\n  \n}");
  }
  return String(content || "");
}

function normalizePriority(val, fallback = "None") {
  if (val === undefined || val === null || val === "") return fallback;
  const clean = String(val).trim();
  const match = [...VALID_PRIORITIES].find(
    (p) => p.toLowerCase() === clean.toLowerCase(),
  );
  return match || fallback;
}

async function logMcpAudit(
  runner,
  { userId, tokenName, toolName, entityType, entityId = null, action, title, detail = "", path = null },
) {
  await runner.query(
    `INSERT INTO audit_events (id, user_id, entity_type, entity_id, action, source, title, detail, path, metadata)
     VALUES ($1,$2,$3,$4,$5,'mcp',$6,$7,$8,$9)`,
    [
      crypto.randomUUID(),
      userId,
      entityType,
      entityId,
      action,
      title,
      detail,
      path,
      JSON.stringify({ tokenName, toolName }),
    ],
  );
}

// ============================================================================
// MCP Tool Definitions (22 Tools — Private Vault Permanently Excluded)
// ============================================================================

export const MCP_TOOLS = [
  {
    name: "get_workspace_summary",
    description:
      "Get a concise live summary of the user's Folio workspace: today's tasks, overdue count, active Kanban projects with progress, active goals, and recent lifestyle activity.",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "list_tasks",
    description:
      "List Folio Personal tasks (Plan > Tasks) with optional filters. Excludes Kanban project board cards by default (pass includeProjectTasks: true or projectId/project to inspect project cards, or use get_project_board).",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", description: "Filter by status (To do, In progress, Blocked, Completed, Skipped)" },
        projectId: { type: "string", description: "Filter by specific project ID" },
        project: { type: "string", description: "Filter by project name (defaults to personal tasks only)" },
        includeProjectTasks: { type: "boolean", description: "Include Kanban project board tasks alongside personal tasks (default false)" },
        date: { type: "string", description: "Filter by YYYY-MM-DD scheduled date" },
        overdueOnly: { type: "boolean", description: "Return only open tasks scheduled before today" },
        includeCompleted: { type: "boolean", description: "Include completed tasks (default false)" },
        search: { type: "string", description: "Substring search on title and notes" },
        limit: { type: "number", description: "Max tasks to return (default 50, max 150)" },
      },
    },
  },
  {
    name: "create_task",
    description:
      "Create a new task in Folio Plan > Tasks (and optionally place it inside a Kanban project column). Blank date/time/priority/linkedNoteId remain genuinely unset. Protected against rapid duplicate retries within 30s unless allowDuplicate: true.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["title"],
      properties: {
        title: { type: "string", description: "Task title" },
        notes: { type: "string", description: "Optional description / notes" },
        date: { type: "string", description: "Optional YYYY-MM-DD scheduled date (leave empty for unscheduled)" },
        time: { type: "string", description: "Optional HH:MM time (leave empty for unset)" },
        duration: { type: "number", description: "Duration in minutes (default 30)" },
        priority: { type: "string", enum: ["None", "Low", "Medium", "High", "Urgent"], description: "Priority (default None)" },
        projectId: { type: "string", description: "Optional target project ID" },
        project: { type: "string", description: "Optional target project title (defaults to Personal)" },
        columnId: { type: "string", description: "Optional Kanban column ID or title" },
        checklist: {
          type: "array",
          description: "Optional subtasks (array of strings or { title, done })",
          items: { anyOf: [{ type: "string" }, { type: "object", properties: { title: { type: "string" }, done: { type: "boolean" } } }] },
        },
        linkedNoteId: { type: "string", description: "Optional Library document ID to link" },
        major: { type: "boolean", description: "Mark as major milestone task" },
        allowDuplicate: { type: "boolean", description: "Bypass 30s duplicate-retry protection (default false)" },
      },
    },
  },
  {
    name: "create_tasks_batch",
    description:
      "Create multiple tasks in one atomic transaction, each with optional description, subtasks, project, column, date, time, and priority.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["items"],
      properties: {
        items: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["title"],
            properties: {
              title: { type: "string" },
              notes: { type: "string" },
              date: { type: "string" },
              time: { type: "string" },
              duration: { type: "number" },
              priority: { type: "string" },
              projectId: { type: "string" },
              project: { type: "string" },
              columnId: { type: "string" },
              checklist: { type: "array", items: { anyOf: [{ type: "string" }, { type: "object" }] } },
              linkedNoteId: { type: "string" },
            },
          },
        },
      },
    },
  },
  {
    name: "update_task",
    description:
      "Update an existing Folio task by taskId (title, notes, status, priority, date, time, columnId, checklist, linkedNoteId).",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["taskId"],
      properties: {
        taskId: { type: "string" },
        title: { type: "string" },
        notes: { type: "string" },
        status: { type: "string", enum: ["To do", "In progress", "Blocked", "Completed", "Skipped"] },
        priority: { type: "string", enum: ["None", "Low", "Medium", "High", "Urgent"] },
        date: { type: "string" },
        time: { type: "string" },
        duration: { type: "number" },
        projectId: { type: "string" },
        columnId: { type: "string" },
        checklist: { type: "array", items: { anyOf: [{ type: "string" }, { type: "object" }] } },
        linkedNoteId: { type: "string" },
      },
    },
  },
  {
    name: "complete_task",
    description:
      "Mark a Folio task completed by taskId (or exact title match), syncing it to the project's Done column if inside a project.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "Task ID" },
        title: { type: "string", description: "Fallback case-insensitive task title match" },
      },
    },
  },
  {
    name: "delete_task",
    description:
      "Soft-delete a task by taskId. Pass dryRun: true to preview which task would be removed without modifying data.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      required: ["taskId"],
      properties: {
        taskId: { type: "string" },
        dryRun: { type: "boolean", description: "Preview deletion without applying" },
      },
    },
  },
  {
    name: "list_projects",
    description:
      "List all active Kanban projects in Folio with their ordered columns and live task completion counts.",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_project_board",
    description:
      "Inspect a full Kanban project board by projectId or projectTitle, returning ordered columns and all tasks grouped by column with descriptions and subtasks.",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        projectTitle: { type: "string" },
      },
    },
  },
  {
    name: "create_project",
    description:
      "Create a new Kanban project board in Folio with custom columns and initial tasks (with descriptions, subtasks, and optional blank date/time/priority). Idempotent by title: if an active project with the same title already exists (e.g., from a client retry), merges safely into it without creating a duplicate unless allowDuplicate: true is passed.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["title"],
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        color: {
          type: "string",
          description:
            "Accent color hex (e.g. #7C3AED) or color name (blue, green, emerald, orange, purple, pink, red, cyan, gray). Default #007AFF.",
        },
        targetDate: { type: "string", description: "Optional YYYY-MM-DD target date" },
        linkedNoteId: { type: "string", description: "Optional Library document ID to link as the project's Brief document" },
        linkedNoteName: { type: "string", description: "Optional Library document name to link as the project's Brief document (if linkedNoteId not provided)" },
        allowDuplicate: {
          type: "boolean",
          description:
            "Set true only if you intentionally want a second active project with the exact same title (default false).",
        },
        columns: {
          type: "array",
          items: { anyOf: [{ type: "string" }, { type: "object", properties: { title: { type: "string" }, done: { type: "boolean" } } }] },
        },
        tasks: {
          type: "array",
          items: {
            type: "object",
            required: ["title"],
            properties: {
              column: { type: "string" },
              title: { type: "string" },
              notes: { type: "string" },
              checklist: { type: "array", items: { anyOf: [{ type: "string" }, { type: "object" }] } },
              date: { type: "string" },
              time: { type: "string" },
              priority: { type: "string" },
              linkedNote: { type: "string" },
            },
          },
        },
      },
    },
  },
  {
    name: "update_project_board",
    description:
      "Safely update an existing Kanban project board in-place (Safe Merge & Smart Dedup): change project title, description, accent color (hex or color name like 'purple', 'green', 'blue', 'red'), targetDate, archive status, reassign or unlink the project Brief document (linkedNoteId / linkedNoteName / unlinkBrief), add/insert/rename/remove columns, update existing tasks by ID or title without duplicates, and add new tasks per column. Supports dryRun: true to preview the exact diff.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string", description: "Existing project ID" },
        projectTitle: { type: "string", description: "Existing project title (if projectId not provided)" },
        newTitle: { type: "string", description: "Optional new title for the project" },
        description: { type: "string" },
        color: { type: "string", description: "Accent color as #RRGGBB hex or color name (blue, green, teal, orange, purple, pink, red, cyan, gray)" },
        targetDate: { type: "string", description: "Optional YYYY-MM-DD target date" },
        linkedNoteId: { type: "string", description: "Library document ID to assign as the project's Brief document (pass empty string '' to unlink)" },
        linkedNoteName: { type: "string", description: "Library document name to assign as the project's Brief document (if linkedNoteId not provided)" },
        unlinkBrief: { type: "boolean", description: "Set true to unlink the project's Brief document" },
        archived: { type: "boolean", description: "Set true to archive or false to restore the project" },
        columns: {
          type: "array",
          description: "Columns to keep/update/add/remove (supports insertBefore, insertAfter, remove)",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              done: { type: "boolean" },
              insertBefore: { type: "string" },
              insertAfter: { type: "string" },
              remove: { type: "boolean" },
            },
          },
        },
        tasks: {
          type: "array",
          description: "Tasks to upsert or delete on this board",
          items: {
            type: "object",
            properties: {
              action: { type: "string", enum: ["upsert", "delete"] },
              taskId: { type: "string" },
              column: { type: "string" },
              columnId: { type: "string" },
              title: { type: "string" },
              notes: { type: "string" },
              checklist: { type: "array", items: { anyOf: [{ type: "string" }, { type: "object" }] } },
              date: { type: "string" },
              time: { type: "string" },
              priority: { type: "string" },
              linkedNote: { type: "string" },
            },
          },
        },
        dryRun: { type: "boolean", description: "Preview exact column/task diff without saving" },
      },
    },
  },
  {
    name: "delete_project",
    description:
      "Permanently delete a Kanban project by projectId or projectTitle. By default also soft-deletes its project cards so they don't clutter Personal Tasks (pass deleteTasks: false to detach them to Personal instead). Supports dryRun: true to preview first.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string", description: "Existing project ID" },
        projectTitle: { type: "string", description: "Existing project title (if projectId not provided)" },
        deleteTasks: { type: "boolean", description: "If true (default), soft-delete cards belonging to this project; pass false to move them to Personal Tasks" },
        dryRun: { type: "boolean", description: "Preview deletion without applying" },
      },
    },
  },
  {
    name: "list_goals",
    description: "List active Folio goals with milestones, linked project ID, target date, and status.",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["Planned", "In progress", "Completed"] },
        category: { type: "string" },
      },
    },
  },
  {
    name: "create_goal",
    description:
      "Create a new long-term Goal in Folio with optional milestones, target date, category, and linked project. Idempotent by title: if an active goal with the same title already exists, merges safely without duplicating unless allowDuplicate: true.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["title"],
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        category: { type: "string", description: "Personal, Career, Health, Travel, Creative, Finance, Learning, or custom" },
        date: { type: "string", description: "Optional YYYY-MM-DD target date" },
        status: { type: "string", enum: ["Planned", "In progress", "Completed"] },
        projectId: { type: "string", description: "Optional linked Plan project ID" },
        milestones: {
          type: "array",
          items: { anyOf: [{ type: "string" }, { type: "object", properties: { title: { type: "string" }, done: { type: "boolean" }, dueDate: { type: "string" } } }] },
        },
        allowDuplicate: { type: "boolean", description: "Set true only if you intentionally want a second active goal with the same title (default false)" },
      },
    },
  },
  {
    name: "update_goal",
    description: "Update an existing Folio goal's status, milestones, linked project, or completion memory note.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["goalId"],
      properties: {
        goalId: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        category: { type: "string" },
        date: { type: "string" },
        status: { type: "string", enum: ["Planned", "In progress", "Completed"] },
        projectId: { type: "string" },
        memory: { type: "string" },
        milestones: { type: "array", items: { anyOf: [{ type: "string" }, { type: "object" }] } },
      },
    },
  },
  {
    name: "list_files",
    description: "List non-deleted documents, spreadsheets, notes, and folders in Folio Library.",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        folder: { type: "string" },
        type: { type: "string", description: "note, docx, xlsx, md, txt, csv, json, pdf, image" },
        search: { type: "string" },
      },
    },
  },
  {
    name: "read_file",
    description: "Read the text/HTML/JSON/CSV/workbook content of a Library document by fileId or name (binary/base64 media omitted).",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        fileId: { type: "string" },
        name: { type: "string" },
      },
    },
  },
  {
    name: "create_document",
    description:
      "Create a new native document directly in Folio Library across all 7 formats: note, docx (Word doc — accepts HTML or Markdown), xlsx (Excel workbook — accepts structured sheets object with formulas), md, txt, csv, or json. Auto-creates new folders and can link directly to a project or task. Protected against duplicate retries within 60s unless allowDuplicate: true.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", description: "Document name" },
        type: {
          type: "string",
          enum: ["note", "docx", "xlsx", "md", "txt", "csv", "json"],
          description: "Document format (default note)",
        },
        folder: { type: "string", description: "Folder name (default Personal; auto-created if new)" },
        content: { type: "string", description: "Markdown/HTML/text/CSV/JSON content" },
        sheets: {
          type: "object",
          description: "For xlsx workbooks: map of sheet name -> 2D array of cell strings/numbers/formulas (e.g. { 'Sheet 1': [['Item','Cost'],['App',0],['Total','=SUM(B2:B2)']] })",
        },
        activeSheet: { type: "string", description: "Active sheet name for xlsx" },
        favorite: { type: "boolean" },
        linkToProjectId: { type: "string", description: "Optional Project ID to set linked_note_id on" },
        linkToTaskId: { type: "string", description: "Optional Task ID to set linked_note_id on" },
        allowDuplicate: { type: "boolean", description: "Bypass 60s duplicate-retry protection (default false)" },
      },
    },
  },
  {
    name: "update_document",
    description:
      "Update an existing Library document by fileId or name (name, folder, content, xlsx sheets, favorite), automatically saving a version snapshot first.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        fileId: { type: "string" },
        name: { type: "string", description: "Lookup name if fileId omitted" },
        newName: { type: "string", description: "Optional rename" },
        folder: { type: "string" },
        content: { type: "string" },
        sheets: { type: "object", description: "For xlsx workbooks: updated sheets object" },
        activeSheet: { type: "string" },
        favorite: { type: "boolean" },
      },
    },
  },
  {
    name: "delete_document",
    description:
      "Move a Library document to Trash (soft-delete) by fileId or name. Supports dryRun: true.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        fileId: { type: "string" },
        name: { type: "string" },
        dryRun: { type: "boolean" },
      },
    },
  },
  {
    name: "get_lifestyle_summary",
    description:
      "Get recent Lifestyle summary: workout sessions, distinct training days, today's meals/calories/protein, and latest body measurements.",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "log_meal",
    description: "Log a nutrition meal entry in Folio Lifestyle > Nutrition.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["food"],
      properties: {
        food: { type: "string" },
        mealType: { type: "string", enum: ["Breakfast", "Lunch", "Dinner", "Snack"] },
        portion: { type: "string" },
        calories: { type: "number" },
        protein: { type: "number" },
        date: { type: "string", description: "YYYY-MM-DD (default today)" },
        notes: { type: "string" },
      },
    },
  },
  {
    name: "log_workout_or_measurement",
    description:
      "Log either a completed workout session (kind: 'workout') or a body measurement check-in (kind: 'measurement') in Folio Lifestyle.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["kind"],
      properties: {
        kind: { type: "string", enum: ["workout", "measurement"] },
        title: { type: "string", description: "Workout title (when kind='workout')" },
        minutes: { type: "number", description: "Workout duration in minutes" },
        setsLogged: { type: "number", description: "Optional total sets logged" },
        weight: { type: "number", description: "Weight in kg (when kind='measurement')" },
        height: { type: "number", description: "Height in cm (when kind='measurement')" },
        date: { type: "string", description: "YYYY-MM-DD (default today)" },
        notes: { type: "string" },
      },
    },
  },
  {
    name: "update_subtask",
    description:
      "Surgically toggle, add, remove, or rename a single subtask inside a task's checklist without replacing the entire checklist.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        taskId: { type: "string", description: "Target task ID" },
        taskTitle: { type: "string", description: "Target task title (if taskId not provided)" },
        action: {
          type: "string",
          enum: ["toggle", "add", "remove", "rename"],
          description: "Checklist mutation action",
        },
        index: { type: "number", description: "0-based subtask index (optional if text is provided)" },
        text: { type: "string", description: "Subtask text to add, or existing subtask text to match for toggle/remove/rename" },
        newText: { type: "string", description: "New subtask text when action='rename'" },
        done: { type: "boolean", description: "Optional explicit completion state for toggle/add" },
      },
    },
  },
  {
    name: "delete_goal",
    description:
      "Soft-delete a Goal by goalId or goalTitle. Supports dryRun: true to preview first.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        goalId: { type: "string" },
        goalTitle: { type: "string" },
        dryRun: { type: "boolean" },
      },
    },
  },
  {
    name: "promote_goal_to_project",
    description:
      "Convert a Goal and its milestones into a live Kanban project board (To Do, Doing, Done) and link the goal to that project. Idempotent if the goal is already linked to an active project.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        goalId: { type: "string" },
        goalTitle: { type: "string" },
        color: {
          type: "string",
          description: "Optional accent color hex or name (blue, green, purple, orange, pink, red, cyan, gray)",
        },
      },
    },
  },
  {
    name: "manage_folders",
    description:
      "List, create, rename, or delete folders in Folio Library. Default folders (Personal, Projects, Travel) cannot be renamed or deleted; deleting a custom folder moves its files to Personal.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["list", "create", "rename", "delete"] },
        name: { type: "string", description: "Folder name for create/rename/delete" },
        newName: { type: "string", description: "New folder name when action='rename'" },
      },
    },
  },
  {
    name: "restore_document",
    description:
      "Restore a soft-deleted Library document from Trash by fileId or name.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        fileId: { type: "string" },
        name: { type: "string" },
      },
    },
  },
  {
    name: "manage_lifestyle_entry",
    description:
      "Edit a logged meal or delete an incorrect meal, workout session, or body measurement entry by entryId. Supports dryRun: true for deletes.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      required: ["action", "entryId"],
      properties: {
        action: {
          type: "string",
          enum: ["update_meal", "delete_meal", "delete_workout", "delete_measurement"],
        },
        entryId: { type: "string", description: "ID of the meal, workout session, or measurement entry" },
        food: { type: "string" },
        mealType: { type: "string", enum: ["Breakfast", "Lunch", "Dinner", "Snack"] },
        portion: { type: "string" },
        calories: { type: "number" },
        protein: { type: "number" },
        date: { type: "string", description: "YYYY-MM-DD" },
        notes: { type: "string" },
        dryRun: { type: "boolean" },
      },
    },
  },
  {
    name: "list_gmail_messages",
    description:
      "Read-only inbox lookup across Google accounts connected in Folio Settings > Connected Apps. Filter optionally by query string.",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Optional case-insensitive filter across subject, sender, and snippet" },
        limit: { type: "number", description: "Max messages to return (default 15, max 30)" },
      },
    },
  },
  {
    name: "list_google_drive_files",
    description:
      "Browse files and folders from the user's connected Google Drive account in Folio (read-only).",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        accountKey: { type: "string", description: "Optional connected Google account key (auto-selects primary Drive account if omitted)" },
        folder: { type: "string", description: "Google Drive folder ID (default 'root')" },
        query: { type: "string", description: "Optional case-insensitive name filter" },
        pageToken: { type: "string", description: "Optional pagination token" },
      },
    },
  },
  {
    name: "import_from_google_drive",
    description:
      "Import a file or folder from connected Google Drive into Folio Library by Drive item ID.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      required: ["driveItemId"],
      properties: {
        driveItemId: { type: "string", description: "Google Drive file or folder ID (from list_google_drive_files)" },
        accountKey: { type: "string", description: "Optional connected Google account key" },
      },
    },
  },
  {
    name: "export_document_to_drive",
    description:
      "Export an existing Folio Library document (by fileId or name) to the user's connected Google Drive.",
    readOnly: false,
    annotations: { readOnlyHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        fileId: { type: "string", description: "Folio Library file ID" },
        name: { type: "string", description: "Folio Library file name (if fileId not provided)" },
        accountKey: { type: "string", description: "Optional connected Google account key" },
      },
    },
  },
  {
    name: "download_library_files",
    description:
      "Generate a short-lived signed download link (15 min) for Folio Library items. Downloads a single file directly (proper .docx, .xlsx, image, PDF, or text), or automatically zips a folder (including nested subfolders) or multiple selected files into a .zip archive like Google Drive.",
    readOnly: true,
    annotations: { readOnlyHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        fileId: { type: "string", description: "Single Library file ID to download directly" },
        name: { type: "string", description: "Single Library file name to download directly" },
        fileIds: {
          type: "array",
          items: { type: "string" },
          description: "Multiple Library file IDs to bundle into a .zip",
        },
        names: {
          type: "array",
          items: { type: "string" },
          description: "Multiple Library file names to bundle into a .zip",
        },
        folder: {
          type: "string",
          description: "Folder path in Library to download as <FolderName>.zip (includes nested subfolders)",
        },
      },
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: "folio://workspace/summary",
    name: "Folio Workspace Summary",
    description: "Live overview of today's tasks, overdue items, active projects, goals, and lifestyle.",
    mimeType: "application/json",
  },
  {
    uri: "folio://projects",
    name: "Folio Kanban Projects",
    description: "All active Kanban projects with column layouts and task progress.",
    mimeType: "application/json",
  },
  {
    uri: "folio://goals",
    name: "Folio Goals & Milestones",
    description: "Active and achieved goals with milestone completion status.",
    mimeType: "application/json",
  },
];

// ============================================================================
// Tool Execution Implementation (Strictly User-Scoped, Sequential PG Queries)
// ============================================================================

async function resolveProjectForUser(userId, { projectId = "", projectTitle = "" } = {}) {
  const res = await query(
    "SELECT * FROM projects WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at ASC",
    [userId],
  );
  return findTargetProject(res.rows, { projectId, projectTitle });
}

const DEFAULT_LIBRARY_FOLDERS = new Set(["personal", "projects", "travel"]);

async function resolveLibraryDocumentForUser(
  userId,
  { fileId = "", name = "" } = {},
  client = null,
) {
  const run = client ? (sql, params) => client.query(sql, params) : query;
  const cleanId = String(fileId || "").trim();
  const cleanName = String(name || "").trim();
  if (cleanId) {
    const res = await run(
      "SELECT id, name, type, folder_name FROM files WHERE id = $1 AND user_id = $2 AND deleted = FALSE AND deleted_at IS NULL",
      [cleanId, userId],
    );
    return res.rows[0] || null;
  }
  if (cleanName) {
    const res = await run(
      "SELECT id, name, type, folder_name FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL AND LOWER(TRIM(name)) = LOWER(TRIM($2)) ORDER BY updated_at DESC LIMIT 1",
      [userId, cleanName],
    );
    return res.rows[0] || null;
  }
  return null;
}

async function resolveBriefLinkUpdate(
  userId,
  args,
  currentLinkedNoteId = "",
  client = null,
) {
  const hasExplicitUnlink =
    args.unlinkBrief === true ||
    (args.linkedNoteId !== undefined && String(args.linkedNoteId || "").trim() === "");
  if (hasExplicitUnlink) {
    return { linkedNoteId: "", linkedNoteName: "" };
  }
  const hasId =
    args.linkedNoteId !== undefined && String(args.linkedNoteId || "").trim() !== "";
  const hasName =
    args.linkedNoteName !== undefined && String(args.linkedNoteName || "").trim() !== "";
  if (hasId || hasName) {
    const doc = await resolveLibraryDocumentForUser(
      userId,
      { fileId: args.linkedNoteId, name: args.linkedNoteName },
      client,
    );
    if (!doc) {
      throw new Error(
        `Linked brief document not found (${args.linkedNoteId || args.linkedNoteName})`,
      );
    }
    return { linkedNoteId: doc.id, linkedNoteName: doc.name };
  }
  const existingId = String(currentLinkedNoteId || "").trim();
  if (!existingId) return { linkedNoteId: "", linkedNoteName: "" };
  const existingDoc = await resolveLibraryDocumentForUser(
    userId,
    { fileId: existingId },
    client,
  );
  return {
    linkedNoteId: existingId,
    linkedNoteName: existingDoc?.name || "",
  };
}

async function resolveDriveAccountKeyForUser(userId, accountKey = "") {
  const cleanKey = String(accountKey || "").trim();
  if (cleanKey) return cleanKey;
  const connRes = await query(
    `SELECT account_key FROM connected_accounts
     WHERE user_id = $1 AND provider IN ('google_drive', 'gmail') AND status = 'connected'
     ORDER BY CASE WHEN provider = 'google_drive' THEN 0 ELSE 1 END, updated_at DESC
     LIMIT 1`,
    [userId],
  );
  if (!connRes.rowCount) {
    throw new Error(
      "Google Drive is not connected. Connect Google in Folio Settings > Connected Apps first.",
    );
  }
  return connRes.rows[0].account_key;
}

async function getWorkspaceSummaryData(userId) {
  const today = getTodayIso();
  const tasksRes = await query(
    "SELECT id, title, status, priority, project_id, project_name, scheduled_date, scheduled_time FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE",
    [userId],
  );
  const projectsRes = await query(
    "SELECT id, title, color, columns, target_date FROM projects WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at ASC",
    [userId],
  );
  const goalsRes = await query(
    "SELECT id, title, category, status, target_date, milestones FROM goals WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE ORDER BY created_at ASC",
    [userId],
  );
  const filesRes = await query(
    "SELECT COUNT(*)::int AS total FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL",
    [userId],
  );
  const mealsRes = await query(
    "SELECT calories, protein_g FROM nutrition_entries WHERE user_id = $1 AND entry_date = $2",
    [userId, today],
  );

  const openTasks = tasksRes.rows.filter(
    (t) => !["Completed", "Skipped"].includes(t.status),
  );
  const openPersonalTasks = openTasks.filter((t) => !t.project_id);
  const todayTasks = openTasks.filter((t) => t.scheduled_date === today);
  const overdueTasks = openTasks.filter(
    (t) => t.scheduled_date && t.scheduled_date < today,
  );

  return {
    today,
    tasks: {
      openCount: openPersonalTasks.length,
      openPersonalCount: openPersonalTasks.length,
      openProjectTasksCount: openTasks.length - openPersonalTasks.length,
      todayCount: todayTasks.length,
      overdueCount: overdueTasks.length,
      todayItems: todayTasks.slice(0, 15).map((t) => ({
        id: t.id,
        title: t.title,
        time: t.scheduled_time || "",
        priority: t.priority,
        project: t.project_name,
      })),
    },
    projects: projectsRes.rows.map((p) => {
      const pTasks = tasksRes.rows.filter((t) => t.project_id === p.id);
      const done = pTasks.filter((t) => t.status === "Completed").length;
      return {
        id: p.id,
        title: p.title,
        columns: normalizeBoardColumns(p.columns).map((c) => c.title),
        doneTasks: done,
        totalTasks: pTasks.length,
        targetDate: p.target_date || "",
      };
    }),
    goals: goalsRes.rows.map((g) => {
      const ms = Array.isArray(g.milestones) ? g.milestones : [];
      return {
        id: g.id,
        title: g.title,
        category: g.category,
        status: g.status,
        targetDate: g.target_date || "",
        milestonesDone: ms.filter((m) => m?.done).length,
        milestonesTotal: ms.length,
      };
    }),
    libraryFilesCount: filesRes.rows[0]?.total ?? 0,
    todayNutrition: {
      mealsLogged: mealsRes.rowCount,
      calories: mealsRes.rows.reduce((s, r) => s + Number(r.calories || 0), 0),
      proteinGrams: mealsRes.rows.reduce((s, r) => s + Number(r.protein_g || 0), 0),
    },
  };
}

async function executeMcpTool(toolName, args = {}, auth) {
  const { userId, name: tokenName } = auth;
  const today = getTodayIso();

  switch (toolName) {
    case "get_workspace_summary":
      return getWorkspaceSummaryData(userId);

    case "list_tasks": {
      const limit = Math.max(1, Math.min(150, Number(args.limit) || 50));
      const res = await query(
        `SELECT id, title, notes, status, priority, project_id, project_name, column_id, sort_order,
                scheduled_date, scheduled_time, duration_minutes, checklist, linked_note_id, major
         FROM tasks
         WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE
         ORDER BY sort_order ASC, created_at DESC`,
        [userId],
      );
      let rows = res.rows;
      if (!args.includeCompleted && !args.status) {
        rows = rows.filter((t) => !["Completed", "Skipped"].includes(t.status));
      }
      if (args.status) {
        const st = String(args.status).toLowerCase();
        rows = rows.filter((t) => String(t.status || "").toLowerCase() === st);
      }
      if (args.projectId) {
        rows = rows.filter((t) => t.project_id === args.projectId);
      } else if (args.project) {
        const pn = String(args.project).trim().toLowerCase();
        if (pn === "personal") {
          rows = rows.filter((t) => !t.project_id);
        } else {
          rows = rows.filter(
            (t) => String(t.project_name || "").toLowerCase() === pn,
          );
        }
      } else if (!args.includeProjectTasks) {
        // Plan > Tasks is personal-only by default; project cards live in Projects
        rows = rows.filter((t) => !t.project_id);
      }
      if (args.date) {
        rows = rows.filter((t) => t.scheduled_date === String(args.date));
      }
      if (args.overdueOnly) {
        rows = rows.filter(
          (t) =>
            t.scheduled_date &&
            t.scheduled_date < today &&
            !["Completed", "Skipped"].includes(t.status),
        );
      }
      if (args.search) {
        const q = String(args.search).toLowerCase();
        rows = rows.filter((t) =>
          `${t.title} ${t.notes}`.toLowerCase().includes(q),
        );
      }
      return {
        count: rows.length,
        tasks: rows.slice(0, limit).map((t) => ({
          id: t.id,
          title: t.title,
          notes: t.notes || "",
          status: t.status,
          priority: t.priority,
          projectId: t.project_id || null,
          project: t.project_name,
          columnId: t.column_id || "",
          date: t.scheduled_date || "",
          time: t.scheduled_time || "",
          duration: Number(t.duration_minutes || 30),
          checklist: Array.isArray(t.checklist) ? t.checklist : [],
          linkedNoteId: t.linked_note_id || "",
          major: Boolean(t.major),
        })),
      };
    }

    case "create_task": {
      const title = String(args.title || "").trim();
      if (!title) throw new Error("title is required");
      const allowDuplicate = Boolean(args.allowDuplicate);

      const proj =
        args.projectId || args.project
          ? await resolveProjectForUser(userId, {
              projectId: args.projectId,
              projectTitle: args.project,
            })
          : null;
      const cols = proj ? normalizeBoardColumns(proj.columns) : [];
      const colRef = String(args.columnId || "").trim().toLowerCase();
      const matchedCol = proj
        ? cols.find(
            (c) =>
              c.id.toLowerCase() === colRef ||
              c.title.toLowerCase() === colRef,
          ) || cols[0]
        : null;

      const checklist = normalizeChecklistItems(args.checklist);
      const priority = normalizePriority(args.priority, "None");
      const status = matchedCol?.done ? "Completed" : "To do";
      const targetProjectId = proj ? proj.id : null;
      const targetProjectName = proj
        ? proj.title
        : String(args.project || "Personal").trim() || "Personal";
      const targetColumnId = matchedCol ? matchedCol.id : "";

      return await withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `folio:mcp:create_task:${userId}`,
        ]);

        if (!allowDuplicate) {
          const dupRes = await client.query(
            `SELECT * FROM tasks
             WHERE user_id = $1
               AND deleted_at IS NULL
               AND LOWER(TRIM(title)) = LOWER(TRIM($2))
               AND COALESCE(project_id, '') = COALESCE($3, '')
               AND column_id = $4
               AND created_at >= NOW() - INTERVAL '30 seconds'
             ORDER BY created_at DESC
             LIMIT 1`,
            [userId, title, targetProjectId || "", targetColumnId],
          );
          if (dupRes.rowCount > 0) {
            const existing = dupRes.rows[0];
            return {
              created: false,
              deduplicated: true,
              task: {
                id: existing.id,
                title: existing.title,
                notes: existing.notes || "",
                projectId: existing.project_id || null,
                project: existing.project_name || "Personal",
                columnId: existing.column_id || "",
                date: existing.scheduled_date || "",
                time: existing.scheduled_time || "",
                priority: existing.priority || "None",
                checklist: Array.isArray(existing.checklist) ? existing.checklist : [],
                status: existing.status || "To do",
              },
            };
          }
        }

        const taskId = crypto.randomUUID();
        await client.query(
          `INSERT INTO tasks (
            id, user_id, project_name, project_id, column_id, sort_order,
            title, notes, status, priority, scheduled_date, scheduled_time,
            duration_minutes, repeat_rule, reminder, linked_note_id, checklist, major, completed_at
          ) VALUES (
            $1,$2,$3,$4,$5,0,$6,$7,$8,$9,$10,$11,$12,'Never','None',$13,$14,$15,
            CASE WHEN $8 = 'Completed' THEN NOW() ELSE NULL END
          )`,
          [
            taskId,
            userId,
            targetProjectName,
            targetProjectId,
            targetColumnId,
            title,
            String(args.notes || "").trim(),
            status,
            priority,
            String(args.date || "").trim(),
            String(args.time || "").trim(),
            Number(args.duration || 30),
            String(args.linkedNoteId || "").trim(),
            JSON.stringify(checklist),
            Boolean(args.major),
          ],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "task",
          entityId: taskId,
          action: "create",
          title: `Created task "${title}"`,
          detail: proj ? `Project: ${proj.title}` : "",
          path: "/plan/tasks",
        });

        return {
          created: true,
          deduplicated: false,
          task: {
            id: taskId,
            title,
            notes: String(args.notes || "").trim(),
            projectId: targetProjectId,
            project: targetProjectName,
            columnId: targetColumnId,
            date: String(args.date || "").trim(),
            time: String(args.time || "").trim(),
            priority,
            checklist,
            status,
          },
        };
      });
    }

    case "create_tasks_batch": {
      const items = Array.isArray(args.items) ? args.items.filter((i) => i?.title?.trim()) : [];
      if (!items.length) throw new Error("items must contain at least one task with a title");
      const projectsRes = await query(
        "SELECT * FROM projects WHERE user_id = $1 AND archived_at IS NULL",
        [userId],
      );
      const created = [];
      await withTransaction(async (client) => {
        for (let idx = 0; idx < items.length; idx += 1) {
          const item = items[idx];
          const proj =
            item.projectId || item.project
              ? findTargetProject(projectsRes.rows, {
                  projectId: item.projectId,
                  projectTitle: item.project,
                })
              : null;
          const cols = proj ? normalizeBoardColumns(proj.columns) : [];
          const colRef = String(item.columnId || "").trim().toLowerCase();
          const matchedCol = proj
            ? cols.find(
                (c) =>
                  c.id.toLowerCase() === colRef ||
                  c.title.toLowerCase() === colRef,
              ) || cols[0]
            : null;
          const taskId = crypto.randomUUID();
          const checklist = normalizeChecklistItems(item.checklist);
          const priority = normalizePriority(item.priority, "None");
          const status = matchedCol?.done ? "Completed" : "To do";

          await client.query(
            `INSERT INTO tasks (
              id, user_id, project_name, project_id, column_id, sort_order,
              title, notes, status, priority, scheduled_date, scheduled_time,
              duration_minutes, repeat_rule, reminder, linked_note_id, checklist
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Never','None',$14,$15)`,
            [
              taskId,
              userId,
              proj ? proj.title : String(item.project || "Personal"),
              proj ? proj.id : null,
              matchedCol ? matchedCol.id : "",
              idx,
              String(item.title).trim(),
              String(item.notes || "").trim(),
              status,
              priority,
              String(item.date || "").trim(),
              String(item.time || "").trim(),
              Number(item.duration || 30),
              String(item.linkedNoteId || "").trim(),
              JSON.stringify(checklist),
            ],
          );
          created.push({ id: taskId, title: String(item.title).trim() });
        }
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "task",
          action: "batch_create",
          title: `Created ${created.length} tasks`,
          path: "/plan/tasks",
        });
      });
      return { createdCount: created.length, tasks: created };
    }

    case "update_task": {
      const taskId = String(args.taskId || "").trim();
      if (!taskId) throw new Error("taskId is required");
      const existingRes = await query(
        "SELECT * FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
        [taskId, userId],
      );
      if (!existingRes.rowCount) throw new Error(`Task ${taskId} not found`);
      const prev = existingRes.rows[0];

      const nextTitle =
        args.title !== undefined ? String(args.title).trim() || prev.title : prev.title;
      const nextNotes =
        args.notes !== undefined ? String(args.notes) : prev.notes;
      const nextStatus =
        args.status !== undefined ? String(args.status) : prev.status;
      const nextPriority =
        args.priority !== undefined
          ? normalizePriority(args.priority, prev.priority)
          : prev.priority;
      const nextDate =
        args.date !== undefined ? String(args.date || "").trim() : prev.scheduled_date;
      const nextTime =
        args.time !== undefined ? String(args.time || "").trim() : prev.scheduled_time;
      const nextDuration =
        args.duration !== undefined ? Number(args.duration || 30) : prev.duration_minutes;
      const nextCol =
        args.columnId !== undefined ? String(args.columnId || "") : prev.column_id;
      const nextChecklist =
        args.checklist !== undefined
          ? normalizeChecklistItems(args.checklist)
          : Array.isArray(prev.checklist)
            ? prev.checklist
            : [];
      const nextLinkedNote =
        args.linkedNoteId !== undefined
          ? String(args.linkedNoteId || "").trim()
          : prev.linked_note_id;

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE tasks
           SET title = $3, notes = $4, status = $5, priority = $6,
               scheduled_date = $7, scheduled_time = $8, duration_minutes = $9,
               column_id = $10, checklist = $11, linked_note_id = $12,
               completed_at = CASE WHEN $5 = 'Completed' THEN COALESCE(completed_at, NOW()) ELSE NULL END,
               version = version + 1, updated_at = NOW()
           WHERE id = $1 AND user_id = $2`,
          [
            taskId,
            userId,
            nextTitle,
            nextNotes,
            nextStatus,
            nextPriority,
            nextDate,
            nextTime,
            nextDuration,
            nextCol,
            JSON.stringify(nextChecklist),
            nextLinkedNote,
          ],
        );
        await evaluateAchievements(client, userId);
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "task",
          entityId: taskId,
          action: "update",
          title: `Updated task "${nextTitle}"`,
          path: "/plan/tasks",
        });
      });

      return { updated: true, taskId, title: nextTitle, status: nextStatus };
    }

    case "complete_task": {
      let target = null;
      if (args.taskId) {
        const res = await query(
          "SELECT * FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
          [String(args.taskId), userId],
        );
        target = res.rows[0] || null;
      } else if (args.title) {
        const res = await query(
          "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(title) = LOWER($2) LIMIT 1",
          [userId, String(args.title).trim()],
        );
        target = res.rows[0] || null;
      }
      if (!target) throw new Error("Matching task not found");

      let doneColId = target.column_id || "";
      if (target.project_id) {
        const projRes = await query(
          "SELECT columns FROM projects WHERE id = $1 AND user_id = $2",
          [target.project_id, userId],
        );
        if (projRes.rowCount) {
          const cols = normalizeBoardColumns(projRes.rows[0].columns);
          const doneCol = cols.find((c) => c.done) || cols[cols.length - 1];
          if (doneCol) doneColId = doneCol.id;
        }
      }

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE tasks
           SET status = 'Completed', column_id = $3, completed_at = NOW(), version = version + 1, updated_at = NOW()
           WHERE id = $1 AND user_id = $2`,
          [target.id, userId, doneColId],
        );
        await evaluateAchievements(client, userId);
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "task",
          entityId: target.id,
          action: "complete",
          title: `Completed task "${target.title}"`,
          path: "/plan/tasks",
        });
      });

      return { completed: true, taskId: target.id, title: target.title };
    }

    case "delete_task": {
      const taskId = String(args.taskId || "").trim();
      if (!taskId) throw new Error("taskId is required");
      const res = await query(
        "SELECT id, title, project_name, status FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
        [taskId, userId],
      );
      if (!res.rowCount) throw new Error(`Task ${taskId} not found`);
      const target = res.rows[0];
      if (args.dryRun) {
        return {
          dryRun: true,
          wouldDelete: { id: target.id, title: target.title, project: target.project_name },
        };
      }
      await withTransaction(async (client) => {
        await client.query(
          "UPDATE tasks SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND user_id = $2",
          [taskId, userId],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "task",
          entityId: taskId,
          action: "delete",
          title: `Deleted task "${target.title}"`,
          path: "/plan/tasks",
        });
      });
      return { deleted: true, taskId, title: target.title };
    }

    case "list_projects": {
      const projectsRes = await query(
        "SELECT id, title, description, color, columns, target_date, linked_note_id FROM projects WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at ASC",
        [userId],
      );
      const tasksRes = await query(
        "SELECT id, project_id, status FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE AND project_id IS NOT NULL",
        [userId],
      );
      const noteIds = Array.from(
        new Set(
          projectsRes.rows.map((p) => String(p.linked_note_id || "").trim()).filter(Boolean),
        ),
      );
      const noteNameById = new Map();
      if (noteIds.length) {
        const filesRes = await query(
          "SELECT id, name FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL AND id = ANY($2::text[])",
          [userId, noteIds],
        );
        for (const f of filesRes.rows) noteNameById.set(f.id, f.name);
      }
      return {
        projects: projectsRes.rows.map((p) => {
          const pTasks = tasksRes.rows.filter((t) => t.project_id === p.id);
          const done = pTasks.filter((t) => t.status === "Completed").length;
          const linkedNoteId = p.linked_note_id || "";
          return {
            id: p.id,
            title: p.title,
            description: p.description || "",
            color: p.color,
            targetDate: p.target_date || "",
            linkedNoteId,
            linkedNoteName: noteNameById.get(linkedNoteId) || "",
            columns: normalizeBoardColumns(p.columns),
            doneTasks: done,
            totalTasks: pTasks.length,
          };
        }),
      };
    }

    case "get_project_board": {
      const proj = await resolveProjectForUser(userId, {
        projectId: args.projectId,
        projectTitle: args.projectTitle,
      });
      if (!proj) throw new Error("Project not found");
      const cols = normalizeBoardColumns(proj.columns);
      const tasksRes = await query(
        `SELECT id, title, notes, status, priority, column_id, sort_order, scheduled_date, scheduled_time, checklist, linked_note_id
         FROM tasks
         WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE
           AND (project_id = $2 OR LOWER(project_name) = LOWER($3))
         ORDER BY sort_order ASC, created_at ASC`,
        [userId, proj.id, proj.title],
      );
      const briefDoc = proj.linked_note_id
        ? await resolveLibraryDocumentForUser(userId, { fileId: proj.linked_note_id })
        : null;
      return {
        project: {
          id: proj.id,
          title: proj.title,
          description: proj.description || "",
          color: proj.color,
          targetDate: proj.target_date || "",
          linkedNoteId: proj.linked_note_id || "",
          linkedNoteName: briefDoc?.name || "",
        },
        columns: cols.map((col) => ({
          ...col,
          tasks: tasksRes.rows
            .filter((t) => (t.column_id || cols[0].id) === col.id)
            .map((t) => ({
              id: t.id,
              title: t.title,
              notes: t.notes || "",
              status: t.status,
              priority: t.priority,
              date: t.scheduled_date || "",
              time: t.scheduled_time || "",
              checklist: Array.isArray(t.checklist) ? t.checklist : [],
              linkedNoteId: t.linked_note_id || "",
            })),
        })),
      };
    }

    case "create_project": {
      const title = String(args.title || "").trim();
      if (!title) throw new Error("title is required");
      const allowDuplicate = Boolean(args.allowDuplicate);

      return await withTransaction(async (client) => {
        // Serialize per-user create_project calls to prevent concurrent MCP retries creating duplicates
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `folio:mcp:create_project:${userId}`,
        ]);

        if (!allowDuplicate) {
          const dupRes = await client.query(
            `SELECT * FROM projects
             WHERE user_id = $1 AND archived_at IS NULL AND LOWER(TRIM(title)) = LOWER(TRIM($2))
             ORDER BY created_at ASC
             LIMIT 1`,
            [userId, title],
          );

          if (dupRes.rowCount > 0) {
            const existingProj = dupRes.rows[0];
            const existingTasksRes = await client.query(
              "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND (project_id = $2 OR LOWER(project_name) = LOWER($3))",
              [userId, existingProj.id, existingProj.title],
            );
            const colRes = reconcileProjectColumns(
              existingProj.columns,
              Array.isArray(args.columns) ? args.columns : [],
            );
            const taskRes = reconcileProjectTasks(
              existingTasksRes.rows,
              Array.isArray(args.tasks) ? args.tasks : [],
              colRes.columns,
            );
            const nextDescription =
              args.description !== undefined && String(args.description).trim()
                ? String(args.description).trim()
                : existingProj.description || "";
            const nextColor =
              args.color !== undefined && String(args.color).trim()
                ? resolveProjectColor(args.color, existingProj.color || "#007AFF")
                : existingProj.color || "#007AFF";
            const nextTargetDate =
              args.targetDate !== undefined && String(args.targetDate).trim()
                ? String(args.targetDate).trim()
                : existingProj.target_date || "";
            const nextBrief = await resolveBriefLinkUpdate(
              userId,
              args,
              existingProj.linked_note_id || "",
              client,
            );

            await client.query(
              `UPDATE projects
               SET description = $3, color = $4, columns = $5, target_date = $6, linked_note_id = $7, version = version + 1, updated_at = NOW()
               WHERE id = $1 AND user_id = $2`,
              [
                existingProj.id,
                userId,
                nextDescription,
                nextColor,
                JSON.stringify(taskRes.columns),
                nextTargetDate,
                nextBrief.linkedNoteId,
              ],
            );

            let createdTasksCount = 0;
            let updatedTasksCount = 0;
            for (const item of taskRes.tasks) {
              if (item.mode === "update" && item.taskId) {
                updatedTasksCount += 1;
                await client.query(
                  `UPDATE tasks
                   SET project_id = $3, project_name = $4, column_id = $5, sort_order = $6,
                       title = $7, notes = $8, status = $9, priority = $10,
                       scheduled_date = $11, scheduled_time = $12, linked_note_id = $13,
                       checklist = $14, version = version + 1, updated_at = NOW()
                   WHERE id = $1 AND user_id = $2`,
                  [
                    item.taskId,
                    userId,
                    existingProj.id,
                    existingProj.title,
                    item.columnId,
                    item.sortOrder,
                    item.title,
                    item.notes,
                    item.status,
                    item.priority,
                    item.date,
                    item.time,
                    item.linkedNote,
                    JSON.stringify(item.checklist || []),
                  ],
                );
              } else if (item.mode === "create") {
                createdTasksCount += 1;
                await client.query(
                  `INSERT INTO tasks (
                    id, user_id, project_name, project_id, column_id, sort_order,
                    title, notes, status, priority, scheduled_date, scheduled_time,
                    duration_minutes, repeat_rule, reminder, linked_note_id, checklist
                  ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,30,'Never','None',$13,$14)`,
                  [
                    crypto.randomUUID(),
                    userId,
                    existingProj.title,
                    existingProj.id,
                    item.columnId,
                    item.sortOrder,
                    item.title,
                    item.notes,
                    item.status,
                    item.priority,
                    item.date,
                    item.time,
                    item.linkedNote,
                    JSON.stringify(item.checklist || []),
                  ],
                );
              }
            }

            return {
              created: false,
              deduplicated: true,
              projectId: existingProj.id,
              title: existingProj.title,
              color: nextColor,
              linkedNoteId: nextBrief.linkedNoteId,
              linkedNoteName: nextBrief.linkedNoteName,
              columns: taskRes.columns,
              createdTasksCount,
              updatedTasksCount,
            };
          }
        }

        const colRes = reconcileProjectColumns(
          DEFAULT_BOARD_COLUMNS,
          Array.isArray(args.columns) ? args.columns : [],
        );
        const taskRes = reconcileProjectTasks(
          [],
          Array.isArray(args.tasks) ? args.tasks : [],
          colRes.columns,
        );
        const projectId = crypto.randomUUID();
        const projectColor = resolveProjectColor(args.color, "#007AFF");
        const brief = await resolveBriefLinkUpdate(userId, args, "", client);

        await client.query(
          `INSERT INTO projects (id, user_id, title, description, color, status, columns, target_date, linked_note_id)
           VALUES ($1,$2,$3,$4,$5,'active',$6,$7,$8)`,
          [
            projectId,
            userId,
            title,
            String(args.description || "").trim(),
            projectColor,
            JSON.stringify(taskRes.columns),
            String(args.targetDate || "").trim(),
            brief.linkedNoteId,
          ],
        );
        for (const item of taskRes.tasks) {
          await client.query(
            `INSERT INTO tasks (
              id, user_id, project_name, project_id, column_id, sort_order,
              title, notes, status, priority, scheduled_date, scheduled_time,
              duration_minutes, repeat_rule, reminder, linked_note_id, checklist
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,30,'Never','None',$13,$14)`,
            [
              crypto.randomUUID(),
              userId,
              title,
              projectId,
              item.columnId,
              item.sortOrder,
              item.title,
              item.notes,
              item.status,
              item.priority,
              item.date,
              item.time,
              item.linkedNote,
              JSON.stringify(item.checklist || []),
            ],
          );
        }
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "project",
          entityId: projectId,
          action: "create",
          title: `Created project "${title}"`,
          detail: `${taskRes.columns.length} columns, ${taskRes.tasks.length} tasks`,
          path: `/plan/projects?project=${projectId}`,
        });

        return {
          created: true,
          deduplicated: false,
          projectId,
          title,
          color: projectColor,
          linkedNoteId: brief.linkedNoteId,
          linkedNoteName: brief.linkedNoteName,
          columns: taskRes.columns,
          createdTasksCount: taskRes.tasks.length,
        };
      });
    }

    case "update_project_board": {
      const proj = await resolveProjectForUser(userId, {
        projectId: args.projectId,
        projectTitle: args.projectTitle,
      });
      if (!proj) throw new Error("Target project not found");

      const existingTasksRes = await query(
        "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND (project_id = $2 OR LOWER(project_name) = LOWER($3))",
        [userId, proj.id, proj.title],
      );
      const colRes = reconcileProjectColumns(
        proj.columns,
        Array.isArray(args.columns) ? args.columns : [],
      );
      const taskRes = reconcileProjectTasks(
        existingTasksRes.rows,
        Array.isArray(args.tasks) ? args.tasks : [],
        colRes.columns,
      );
      const addedColumns = [
        ...colRes.addedColumns,
        ...taskRes.extraAddedColumns,
      ];
      const nextTitle =
        args.newTitle !== undefined && String(args.newTitle).trim()
          ? String(args.newTitle).trim()
          : proj.title;
      const summary = {
        addedColumnsCount: addedColumns.length,
        updatedTasksCount: taskRes.summary.updatedTasksCount,
        createdTasksCount: taskRes.summary.createdTasksCount,
        deletedTasksCount: taskRes.summary.deletedTasksCount,
      };

      const nextColor =
        args.color !== undefined
          ? resolveProjectColor(args.color, proj.color || "#007AFF")
          : proj.color || "#007AFF";
      const nextTargetDate =
        args.targetDate !== undefined
          ? String(args.targetDate || "").trim()
          : proj.target_date || "";
      const nextArchivedAt =
        args.archived !== undefined
          ? args.archived
            ? new Date().toISOString()
            : null
          : proj.archived_at;
      const nextBrief = await resolveBriefLinkUpdate(
        userId,
        args,
        proj.linked_note_id || "",
      );

      if (args.dryRun) {
        return {
          dryRun: true,
          projectId: proj.id,
          projectTitle: nextTitle,
          color: nextColor,
          targetDate: nextTargetDate,
          linkedNoteId: nextBrief.linkedNoteId,
          linkedNoteName: nextBrief.linkedNoteName,
          archived: Boolean(nextArchivedAt),
          columns: taskRes.columns,
          addedColumns,
          summary,
          plannedTasks: taskRes.tasks.map((t) => ({
            mode: t.mode,
            taskId: t.taskId || null,
            column: t.columnTitle,
            title: t.title,
            subtasksCount: (t.checklist || []).length,
          })),
        };
      }

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE projects
           SET title = $3, description = $4, color = $5, columns = $6,
               target_date = $7, archived_at = $8, linked_note_id = $9, version = version + 1, updated_at = NOW()
           WHERE id = $1 AND user_id = $2`,
          [
            proj.id,
            userId,
            nextTitle,
            args.description !== undefined ? String(args.description) : proj.description,
            nextColor,
            JSON.stringify(taskRes.columns),
            nextTargetDate,
            nextArchivedAt,
            nextBrief.linkedNoteId,
          ],
        );

        for (const item of taskRes.tasks) {
          if (item.mode === "delete" && item.taskId) {
            await client.query(
              "UPDATE tasks SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND user_id = $2",
              [item.taskId, userId],
            );
          } else if (item.mode === "update" && item.taskId) {
            await client.query(
              `UPDATE tasks
               SET title = $3, notes = $4, project_id = $5, project_name = $6,
                   column_id = $7, sort_order = $8, checklist = $9,
                   scheduled_date = $10, scheduled_time = $11, priority = $12,
                   linked_note_id = $13, status = $14,
                   completed_at = CASE WHEN $14 = 'Completed' THEN COALESCE(completed_at, NOW()) ELSE NULL END,
                   version = version + 1, updated_at = NOW()
               WHERE id = $1 AND user_id = $2`,
              [
                item.taskId,
                userId,
                item.title,
                item.notes,
                proj.id,
                nextTitle,
                item.columnId,
                item.sortOrder,
                JSON.stringify(item.checklist || []),
                item.date,
                item.time,
                item.priority,
                item.linkedNote,
                item.status,
              ],
            );
          } else if (item.mode === "create") {
            await client.query(
              `INSERT INTO tasks (
                id, user_id, project_name, project_id, column_id, sort_order,
                title, notes, status, priority, scheduled_date, scheduled_time,
                duration_minutes, repeat_rule, reminder, linked_note_id, checklist, completed_at
              ) VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,30,'Never','None',$13,$14,
                CASE WHEN $9 = 'Completed' THEN NOW() ELSE NULL END
              )`,
              [
                crypto.randomUUID(),
                userId,
                nextTitle,
                proj.id,
                item.columnId,
                item.sortOrder,
                item.title,
                item.notes,
                item.status,
                item.priority,
                item.date,
                item.time,
                item.linkedNote,
                JSON.stringify(item.checklist || []),
              ],
            );
          }
        }
        await evaluateAchievements(client, userId);
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "project",
          entityId: proj.id,
          action: "update_board",
          title: `Updated "${nextTitle}" board`,
          detail: `+${summary.addedColumnsCount} cols, ~${summary.updatedTasksCount} updated, +${summary.createdTasksCount} new`,
          path: `/plan/projects?project=${proj.id}`,
        });
      });

      return {
        updated: true,
        projectId: proj.id,
        projectTitle: nextTitle,
        color: nextColor,
        targetDate: nextTargetDate,
        linkedNoteId: nextBrief.linkedNoteId,
        linkedNoteName: nextBrief.linkedNoteName,
        archived: Boolean(nextArchivedAt),
        columns: taskRes.columns,
        summary,
      };
    }

    case "delete_project": {
      const allProjRes = await query(
        "SELECT * FROM projects WHERE user_id = $1 ORDER BY created_at ASC",
        [userId],
      );
      const proj =
        (args.projectId
          ? allProjRes.rows.find((p) => p.id === String(args.projectId).trim())
          : null) ||
        (args.projectTitle
          ? allProjRes.rows.find(
              (p) =>
                String(p.title || "").trim().toLowerCase() ===
                String(args.projectTitle).trim().toLowerCase(),
            )
          : null);
      if (!proj) throw new Error("Project not found");

      const linkedTasksRes = await query(
        "SELECT id, title FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND (project_id = $2 OR LOWER(project_name) = LOWER($3))",
        [userId, proj.id, proj.title],
      );
      const deleteTasks =
        args.deleteTasks !== undefined ? Boolean(args.deleteTasks) : true;

      if (args.dryRun) {
        return {
          dryRun: true,
          wouldDeleteProject: { id: proj.id, title: proj.title, color: proj.color },
          affectedTasksCount: linkedTasksRes.rowCount,
          tasksAction: deleteTasks ? "soft_delete" : "detach_to_personal",
        };
      }

      await withTransaction(async (client) => {
        if (deleteTasks) {
          await client.query(
            "UPDATE tasks SET deleted_at = NOW(), updated_at = NOW() WHERE user_id = $1 AND deleted_at IS NULL AND (project_id = $2 OR LOWER(project_name) = LOWER($3))",
            [userId, proj.id, proj.title],
          );
        } else {
          await client.query(
            "UPDATE tasks SET project_id = NULL, project_name = 'Personal', column_id = '', updated_at = NOW() WHERE user_id = $1 AND (project_id = $2 OR LOWER(project_name) = LOWER($3))",
            [userId, proj.id, proj.title],
          );
        }
        await client.query(
          "UPDATE goals SET linked_project_id = '', updated_at = NOW() WHERE user_id = $1 AND linked_project_id = $2",
          [userId, proj.id],
        );
        await client.query(
          "DELETE FROM projects WHERE id = $1 AND user_id = $2",
          [proj.id, userId],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "project",
          entityId: proj.id,
          action: "delete",
          title: `Deleted project "${proj.title}"`,
          detail: deleteTasks
            ? `${linkedTasksRes.rowCount} tasks soft-deleted`
            : `${linkedTasksRes.rowCount} tasks moved to Personal`,
          path: "/plan/projects",
        });
      });

      return {
        deleted: true,
        projectId: proj.id,
        title: proj.title,
        affectedTasksCount: linkedTasksRes.rowCount,
        tasksAction: deleteTasks ? "soft_delete" : "detach_to_personal",
      };
    }

    case "list_goals": {
      const res = await query(
        "SELECT id, title, category, description, target_date, status, favorite, linked_project_id, milestones, memory_note FROM goals WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE ORDER BY created_at ASC",
        [userId],
      );
      let rows = res.rows;
      if (args.status) {
        const st = String(args.status).toLowerCase();
        rows = rows.filter((g) => String(g.status || "").toLowerCase() === st);
      }
      if (args.category) {
        const cat = String(args.category).toLowerCase();
        rows = rows.filter((g) => String(g.category || "").toLowerCase() === cat);
      }
      return {
        goals: rows.map((g) => ({
          id: g.id,
          title: g.title,
          category: g.category,
          description: g.description || "",
          date: g.target_date || "",
          status: g.status,
          favorite: Boolean(g.favorite),
          projectId: g.linked_project_id || "",
          milestones: Array.isArray(g.milestones) ? g.milestones : [],
          memory: g.memory_note || "",
        })),
      };
    }

    case "create_goal": {
      const title = String(args.title || "").trim();
      if (!title) throw new Error("title is required");
      const allowDuplicate = Boolean(args.allowDuplicate);
      const milestones = (Array.isArray(args.milestones) ? args.milestones : [])
        .map((m) =>
          typeof m === "string"
            ? { id: crypto.randomUUID(), title: m.trim(), done: false, dueDate: "" }
            : {
                id: String(m?.id || crypto.randomUUID()),
                title: String(m?.title || "").trim(),
                done: Boolean(m?.done),
                dueDate: String(m?.dueDate || ""),
              },
        )
        .filter((m) => m.title);
      const status = ["Planned", "In progress", "Completed"].includes(args.status)
        ? args.status
        : "Planned";

      return await withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `folio:mcp:create_goal:${userId}`,
        ]);

        if (!allowDuplicate) {
          const dupRes = await client.query(
            `SELECT * FROM goals
             WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE
               AND LOWER(TRIM(title)) = LOWER(TRIM($2))
             ORDER BY created_at ASC
             LIMIT 1`,
            [userId, title],
          );
          if (dupRes.rowCount > 0) {
            const existing = dupRes.rows[0];
            const prevMilestones = Array.isArray(existing.milestones)
              ? existing.milestones
              : [];
            const seenTitles = new Set(
              prevMilestones.map((m) => String(m?.title || "").trim().toLowerCase()),
            );
            const mergedMilestones = [...prevMilestones];
            for (const m of milestones) {
              const key = m.title.toLowerCase();
              if (!seenTitles.has(key)) {
                seenTitles.add(key);
                mergedMilestones.push(m);
              }
            }
            const nextDesc =
              args.description !== undefined && String(args.description).trim()
                ? String(args.description).trim()
                : existing.description || "";
            const nextProjId =
              args.projectId !== undefined && String(args.projectId).trim()
                ? String(args.projectId).trim()
                : existing.linked_project_id || "";
            await client.query(
              `UPDATE goals
               SET description = $3, linked_project_id = $4, milestones = $5, version = version + 1, updated_at = NOW()
               WHERE id = $1 AND user_id = $2`,
              [
                existing.id,
                userId,
                nextDesc,
                nextProjId,
                JSON.stringify(mergedMilestones),
              ],
            );
            return {
              created: false,
              deduplicated: true,
              goalId: existing.id,
              title: existing.title,
              status: existing.status,
              milestonesCount: mergedMilestones.length,
            };
          }
        }

        const goalId = crypto.randomUUID();
        await client.query(
          `INSERT INTO goals (
            id, user_id, title, category, description, target_date, status,
            linked_project_id, milestones, completed_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $7 = 'Completed' THEN NOW() ELSE NULL END)`,
          [
            goalId,
            userId,
            title,
            String(args.category || "Personal").trim() || "Personal",
            String(args.description || "").trim(),
            String(args.date || "").trim(),
            status,
            String(args.projectId || "").trim(),
            JSON.stringify(milestones),
          ],
        );
        await evaluateAchievements(client, userId);
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "goal",
          entityId: goalId,
          action: "create",
          title: `Created goal "${title}"`,
          path: `/goals/all-goals?goal=${goalId}`,
        });

        return {
          created: true,
          deduplicated: false,
          goalId,
          title,
          status,
          milestonesCount: milestones.length,
        };
      });
    }

    case "update_goal": {
      const goalId = String(args.goalId || "").trim();
      if (!goalId) throw new Error("goalId is required");
      const existingRes = await query(
        "SELECT * FROM goals WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
        [goalId, userId],
      );
      if (!existingRes.rowCount) throw new Error(`Goal ${goalId} not found`);
      const prev = existingRes.rows[0];

      const nextTitle =
        args.title !== undefined ? String(args.title).trim() || prev.title : prev.title;
      const nextStatus =
        args.status !== undefined ? String(args.status) : prev.status;
      const nextMilestones =
        args.milestones !== undefined
          ? (Array.isArray(args.milestones) ? args.milestones : [])
              .map((m) =>
                typeof m === "string"
                  ? { id: crypto.randomUUID(), title: m.trim(), done: false, dueDate: "" }
                  : {
                      id: String(m?.id || crypto.randomUUID()),
                      title: String(m?.title || "").trim(),
                      done: Boolean(m?.done),
                      dueDate: String(m?.dueDate || ""),
                    },
              )
              .filter((m) => m.title)
          : Array.isArray(prev.milestones)
            ? prev.milestones
            : [];

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE goals
           SET title = $3, description = $4, category = $5, target_date = $6,
               status = $7, linked_project_id = $8, milestones = $9, memory_note = $10,
               completed_at = CASE WHEN $7 = 'Completed' THEN COALESCE(completed_at, NOW()) ELSE NULL END,
               version = version + 1, updated_at = NOW()
           WHERE id = $1 AND user_id = $2`,
          [
            goalId,
            userId,
            nextTitle,
            args.description !== undefined ? String(args.description) : prev.description,
            args.category !== undefined ? String(args.category) : prev.category,
            args.date !== undefined ? String(args.date || "") : prev.target_date,
            nextStatus,
            args.projectId !== undefined ? String(args.projectId || "") : prev.linked_project_id,
            JSON.stringify(nextMilestones),
            args.memory !== undefined ? String(args.memory) : prev.memory_note,
          ],
        );
        await evaluateAchievements(client, userId);
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "goal",
          entityId: goalId,
          action: "update",
          title: `Updated goal "${nextTitle}"`,
          path: `/goals/all-goals?goal=${goalId}`,
        });
      });

      return { updated: true, goalId, title: nextTitle, status: nextStatus };
    }

    case "list_files": {
      const filesRes = await query(
        "SELECT id, name, type, folder_name, modified_date, favorite, size_bytes FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL ORDER BY updated_at DESC",
        [userId],
      );
      const foldersRes = await query(
        "SELECT name FROM folders WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name ASC",
        [userId],
      );
      let rows = filesRes.rows;
      if (args.folder) {
        const f = String(args.folder).toLowerCase();
        rows = rows.filter((r) => String(r.folder_name || "").toLowerCase() === f);
      }
      if (args.type) {
        const t = String(args.type).toLowerCase();
        rows = rows.filter((r) => String(r.type || "").toLowerCase() === t);
      }
      if (args.search) {
        const q = String(args.search).toLowerCase();
        rows = rows.filter((r) =>
          `${r.name} ${r.folder_name}`.toLowerCase().includes(q),
        );
      }
      return {
        folders: foldersRes.rows.map((r) => r.name),
        files: rows.slice(0, 100).map((f) => ({
          id: f.id,
          name: f.name,
          type: f.type,
          folder: f.folder_name,
          modified: f.modified_date,
          favorite: Boolean(f.favorite),
          sizeBytes: Number(f.size_bytes || 0),
        })),
      };
    }

    case "read_file": {
      let row = null;
      if (args.fileId) {
        const res = await query(
          "SELECT id, name, type, folder_name, content, modified_date, version FROM files WHERE id = $1 AND user_id = $2 AND deleted = FALSE AND deleted_at IS NULL",
          [String(args.fileId), userId],
        );
        row = res.rows[0] || null;
      } else if (args.name) {
        const res = await query(
          "SELECT id, name, type, folder_name, content, modified_date, version FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL AND LOWER(name) = LOWER($2) LIMIT 1",
          [userId, String(args.name).trim()],
        );
        row = res.rows[0] || null;
      }
      if (!row) throw new Error("Document not found");
      const rawContent = String(row.content || "");
      const isBinaryDataUrl = /^data:(?:image|video|audio|application\/pdf)/i.test(rawContent);
      return {
        id: row.id,
        name: row.name,
        type: row.type,
        folder: row.folder_name,
        modified: row.modified_date,
        version: row.version,
        content: isBinaryDataUrl
          ? `[Binary ${row.type} file stored in Library — binary payload omitted]`
          : rawContent.slice(0, 50000),
      };
    }

    case "create_document": {
      const name = String(args.name || "").trim();
      if (!name) throw new Error("name is required");
      const allowDuplicate = Boolean(args.allowDuplicate);
      const rawType = String(args.type || "note").trim().toLowerCase();
      const docType = VALID_DOC_TYPES.has(rawType) ? rawType : "note";
      const folder = String(args.folder || "Personal").trim() || "Personal";
      const content = formatDocumentContent(docType, {
        name,
        content: args.content,
        sheets: args.sheets,
        activeSheet: args.activeSheet,
      });
      const sizeBytes = Buffer.byteLength(content, "utf8");
      const checksum = crypto.createHash("sha256").update(content).digest("hex");

      return await withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `folio:mcp:create_document:${userId}`,
        ]);

        if (!allowDuplicate) {
          const dupRes = await client.query(
            `SELECT id, name, type, folder_name, size_bytes FROM files
             WHERE user_id = $1
               AND deleted = FALSE
               AND deleted_at IS NULL
               AND LOWER(TRIM(name)) = LOWER(TRIM($2))
               AND type = $3
               AND LOWER(TRIM(folder_name)) = LOWER(TRIM($4))
               AND created_at >= NOW() - INTERVAL '60 seconds'
             ORDER BY created_at DESC
             LIMIT 1`,
            [userId, name, docType, folder],
          );
          if (dupRes.rowCount > 0) {
            const existing = dupRes.rows[0];
            if (args.linkToProjectId) {
              await client.query(
                "UPDATE projects SET linked_note_id = $3, updated_at = NOW() WHERE id = $1 AND user_id = $2",
                [String(args.linkToProjectId), userId, existing.id],
              );
            }
            if (args.linkToTaskId) {
              await client.query(
                "UPDATE tasks SET linked_note_id = $3, updated_at = NOW() WHERE id = $1 AND user_id = $2",
                [String(args.linkToTaskId), userId, existing.id],
              );
            }
            return {
              created: false,
              deduplicated: true,
              file: {
                id: existing.id,
                name: existing.name,
                type: existing.type,
                folder: existing.folder_name,
                sizeBytes: Number(existing.size_bytes || 0),
                path: `/workspace/editor/${existing.id}`,
              },
            };
          }
        }

        const fileId = crypto.randomUUID();
        await client.query(
          `INSERT INTO folders (id, user_id, name, source)
           VALUES ($1, $2, $3, 'app')
           ON CONFLICT (user_id, name) DO UPDATE SET deleted_at = NULL`,
          [crypto.randomUUID(), userId, folder],
        );
        await client.query(
          `INSERT INTO files (
            id, user_id, folder_name, name, original_name, type, mime_type,
            source, content, size_bytes, checksum, favorite, modified_date, version
          ) VALUES ($1,$2,$3,$4,$4,$5,$6,'App copy',$7,$8,$9,$10,$11,1)`,
          [
            fileId,
            userId,
            folder,
            name,
            docType,
            DOC_MIME_BY_TYPE[docType] || "text/plain",
            content,
            sizeBytes,
            checksum,
            Boolean(args.favorite),
            today,
          ],
        );
        await client.query(
          `INSERT INTO document_versions (id, file_id, user_id, version_number, content, save_source, checksum)
           VALUES ($1,$2,$3,1,$4,'mcp',$5)`,
          [crypto.randomUUID(), fileId, userId, content, checksum],
        );
        if (args.linkToProjectId) {
          await client.query(
            "UPDATE projects SET linked_note_id = $3, updated_at = NOW() WHERE id = $1 AND user_id = $2",
            [String(args.linkToProjectId), userId, fileId],
          );
        }
        if (args.linkToTaskId) {
          await client.query(
            "UPDATE tasks SET linked_note_id = $3, updated_at = NOW() WHERE id = $1 AND user_id = $2",
            [String(args.linkToTaskId), userId, fileId],
          );
        }
        await evaluateAchievements(client, userId);
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "file",
          entityId: fileId,
          action: "create",
          title: `Created ${docType.toUpperCase()} "${name}"`,
          detail: `Folder: ${folder}`,
          path: `/workspace/editor/${fileId}`,
        });

        return {
          created: true,
          deduplicated: false,
          file: {
            id: fileId,
            name,
            type: docType,
            folder,
            sizeBytes,
            path: `/workspace/editor/${fileId}`,
          },
        };
      });
    }

    case "update_document": {
      let existing = null;
      if (args.fileId) {
        const res = await query(
          "SELECT * FROM files WHERE id = $1 AND user_id = $2 AND deleted = FALSE AND deleted_at IS NULL",
          [String(args.fileId), userId],
        );
        existing = res.rows[0] || null;
      } else if (args.name) {
        const res = await query(
          "SELECT * FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL AND LOWER(name) = LOWER($2) LIMIT 1",
          [userId, String(args.name).trim()],
        );
        existing = res.rows[0] || null;
      }
      if (!existing) throw new Error("Document not found");

      const nextName =
        args.newName !== undefined && String(args.newName).trim()
          ? String(args.newName).trim()
          : existing.name;
      const nextFolder =
        args.folder !== undefined && String(args.folder).trim()
          ? String(args.folder).trim()
          : existing.folder_name;
      const hasContentChange =
        args.content !== undefined || args.sheets !== undefined;
      const nextContent = hasContentChange
        ? formatDocumentContent(existing.type, {
            name: nextName,
            content: args.content,
            sheets: args.sheets,
            activeSheet: args.activeSheet,
          })
        : existing.content;
      const nextFavorite =
        args.favorite !== undefined ? Boolean(args.favorite) : existing.favorite;
      const nextVersion = Number(existing.version || 1) + 1;
      const sizeBytes = Buffer.byteLength(String(nextContent || ""), "utf8");
      const checksum = crypto
        .createHash("sha256")
        .update(String(nextContent || ""))
        .digest("hex");

      await withTransaction(async (client) => {
        if (nextFolder !== existing.folder_name) {
          await client.query(
            `INSERT INTO folders (id, user_id, name, source)
             VALUES ($1, $2, $3, 'app')
             ON CONFLICT (user_id, name) DO UPDATE SET deleted_at = NULL`,
            [crypto.randomUUID(), userId, nextFolder],
          );
        }
        await client.query(
          `UPDATE files
           SET name = $3, folder_name = $4, content = $5, size_bytes = $6,
               checksum = $7, favorite = $8, modified_date = $9,
               version = $10, updated_at = NOW()
           WHERE id = $1 AND user_id = $2`,
          [
            existing.id,
            userId,
            nextName,
            nextFolder,
            nextContent,
            sizeBytes,
            checksum,
            nextFavorite,
            today,
            nextVersion,
          ],
        );
        await client.query(
          `INSERT INTO document_versions (id, file_id, user_id, version_number, content, save_source, checksum)
           VALUES ($1,$2,$3,$4,$5,'mcp',$6)`,
          [crypto.randomUUID(), existing.id, userId, nextVersion, nextContent, checksum],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "file",
          entityId: existing.id,
          action: "update",
          title: `Updated "${nextName}" (v${nextVersion})`,
          path: `/workspace/editor/${existing.id}`,
        });
      });

      return {
        updated: true,
        fileId: existing.id,
        name: nextName,
        folder: nextFolder,
        version: nextVersion,
      };
    }

    case "delete_document": {
      let existing = null;
      if (args.fileId) {
        const res = await query(
          "SELECT id, name, type, folder_name FROM files WHERE id = $1 AND user_id = $2 AND deleted = FALSE AND deleted_at IS NULL",
          [String(args.fileId), userId],
        );
        existing = res.rows[0] || null;
      } else if (args.name) {
        const res = await query(
          "SELECT id, name, type, folder_name FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL AND LOWER(name) = LOWER($2) LIMIT 1",
          [userId, String(args.name).trim()],
        );
        existing = res.rows[0] || null;
      }
      if (!existing) throw new Error("Document not found");
      if (args.dryRun) {
        return { dryRun: true, wouldMoveToTrash: existing };
      }
      await withTransaction(async (client) => {
        await client.query(
          "UPDATE files SET deleted = TRUE, deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND user_id = $2",
          [existing.id, userId],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "file",
          entityId: existing.id,
          action: "delete",
          title: `Moved "${existing.name}" to Trash`,
          path: "/workspace/trash",
        });
      });
      return { movedToTrash: true, fileId: existing.id, name: existing.name };
    }

    case "get_lifestyle_summary": {
      const sessionsRes = await query(
        "SELECT id, title, session_date, minutes, sets_logged FROM workout_sessions WHERE user_id = $1 ORDER BY session_date DESC LIMIT 12",
        [userId],
      );
      const mealsRes = await query(
        "SELECT id, entry_date, meal_type, food_name, portion, calories, protein_g FROM nutrition_entries WHERE user_id = $1 ORDER BY created_at DESC LIMIT 12",
        [userId],
      );
      const measRes = await query(
        "SELECT id, measured_on, weight_kg, height_cm, notes FROM measurements WHERE user_id = $1 ORDER BY measured_on DESC LIMIT 5",
        [userId],
      );
      const todayMeals = mealsRes.rows.filter((m) => m.entry_date === today);
      return {
        today,
        distinctWorkoutDays: new Set(sessionsRes.rows.map((s) => s.session_date)).size,
        recentWorkouts: sessionsRes.rows.slice(0, 6),
        todayCalories: todayMeals.reduce((s, m) => s + Number(m.calories || 0), 0),
        todayProteinGrams: todayMeals.reduce((s, m) => s + Number(m.protein_g || 0), 0),
        recentMeals: mealsRes.rows.slice(0, 8),
        latestMeasurements: measRes.rows,
      };
    }

    case "log_meal": {
      const food = String(args.food || "").trim();
      if (!food) throw new Error("food is required");
      const mealId = crypto.randomUUID();
      const mealType = ["Breakfast", "Lunch", "Dinner", "Snack"].includes(args.mealType)
        ? args.mealType
        : "Lunch";
      const entryDate = String(args.date || today).trim() || today;

      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO nutrition_entries (id, user_id, entry_date, meal_type, food_name, portion, calories, protein_g, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            mealId,
            userId,
            entryDate,
            mealType,
            food,
            String(args.portion || "1 serving"),
            Math.max(0, Math.round(Number(args.calories || 0))),
            Math.max(0, Math.round(Number(args.protein || 0))),
            String(args.notes || ""),
          ],
        );
        await evaluateAchievements(client, userId);
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "nutrition_entry",
          entityId: mealId,
          action: "create",
          title: `Logged meal "${food}"`,
          path: "/lifestyle/nutrition",
        });
      });

      return { logged: true, mealId, food, mealType, date: entryDate };
    }

    case "log_workout_or_measurement": {
      const kind = String(args.kind || "").toLowerCase();
      const date = String(args.date || today).trim() || today;
      if (kind === "workout") {
        const title = String(args.title || "Workout Session").trim();
        const sessionId = crypto.randomUUID();
        const minutes = Math.max(1, Number(args.minutes || 30));
        await withTransaction(async (client) => {
          await client.query(
            `INSERT INTO workout_sessions (id, user_id, title, session_date, minutes, sets_logged, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              sessionId,
              userId,
              title,
              date,
              minutes,
              args.setsLogged !== undefined ? Number(args.setsLogged) : null,
              String(args.notes || ""),
            ],
          );
          await evaluateAchievements(client, userId);
          await logMcpAudit(client, {
            userId,
            tokenName,
            toolName,
            entityType: "workout_session",
            entityId: sessionId,
            action: "create",
            title: `Logged workout "${title}" (${minutes}m)`,
            path: "/lifestyle/workouts",
          });
        });
        return { logged: true, kind: "workout", sessionId, title, minutes, date };
      }

      if (kind === "measurement") {
        const weight = Number(args.weight);
        const height = Number(args.height);
        if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(height) || height <= 0) {
          throw new Error("Positive weight (kg) and height (cm) are required for measurement");
        }
        const measId = crypto.randomUUID();
        await withTransaction(async (client) => {
          await client.query(
            `INSERT INTO measurements (id, user_id, measured_on, weight_kg, height_cm, notes)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [measId, userId, date, weight, height, String(args.notes || "")],
          );
          await logMcpAudit(client, {
            userId,
            tokenName,
            toolName,
            entityType: "measurement",
            entityId: measId,
            action: "create",
            title: `Logged body check-in (${weight}kg, ${height}cm)`,
            path: "/lifestyle/measurements",
          });
        });
        return { logged: true, kind: "measurement", measurementId: measId, weight, height, date };
      }

      throw new Error("kind must be 'workout' or 'measurement'");
    }

    case "update_subtask": {
      const action = String(args.action || "").trim().toLowerCase();
      if (!["toggle", "add", "remove", "rename"].includes(action)) {
        throw new Error("action must be 'toggle', 'add', 'remove', or 'rename'");
      }
      let taskRow = null;
      if (args.taskId) {
        const res = await query(
          "SELECT * FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
          [String(args.taskId).trim(), userId],
        );
        taskRow = res.rows[0] || null;
      } else if (args.taskTitle) {
        const res = await query(
          "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(TRIM(title)) = LOWER(TRIM($2)) ORDER BY updated_at DESC LIMIT 1",
          [userId, String(args.taskTitle).trim()],
        );
        taskRow = res.rows[0] || null;
      }
      if (!taskRow) throw new Error("Matching task not found");

      const list = (Array.isArray(taskRow.checklist) ? taskRow.checklist : []).map(
        (item) => ({
          id: String(item?.id || crypto.randomUUID()),
          text: String(item?.text || item?.title || "").trim(),
          done: Boolean(item?.done),
        }),
      );

      const findSubtaskIndex = () => {
        if (args.index !== undefined && Number.isInteger(Number(args.index))) {
          const i = Number(args.index);
          if (i >= 0 && i < list.length) return i;
        }
        const matchText = String(args.text || "").trim().toLowerCase();
        if (matchText) {
          const exact = list.findIndex((s) => s.text.toLowerCase() === matchText);
          if (exact >= 0) return exact;
          const partial = list.findIndex((s) => s.text.toLowerCase().includes(matchText));
          if (partial >= 0) return partial;
        }
        return -1;
      };

      if (action === "add") {
        const text = String(args.text || "").trim();
        if (!text) throw new Error("text is required when action='add'");
        if (!list.some((s) => s.text.toLowerCase() === text.toLowerCase())) {
          list.push({ id: crypto.randomUUID(), text, done: Boolean(args.done) });
        }
      } else if (action === "toggle") {
        const idx = findSubtaskIndex();
        if (idx < 0) throw new Error("Matching subtask not found");
        list[idx] = {
          ...list[idx],
          done: args.done !== undefined ? Boolean(args.done) : !list[idx].done,
        };
      } else if (action === "remove") {
        const idx = findSubtaskIndex();
        if (idx < 0) throw new Error("Matching subtask not found");
        list.splice(idx, 1);
      } else if (action === "rename") {
        const idx = findSubtaskIndex();
        if (idx < 0) throw new Error("Matching subtask not found");
        const nextText = String(args.newText || "").trim();
        if (!nextText) throw new Error("newText is required when action='rename'");
        list[idx] = { ...list[idx], text: nextText };
      }

      await withTransaction(async (client) => {
        await client.query(
          "UPDATE tasks SET checklist = $3, version = version + 1, updated_at = NOW() WHERE id = $1 AND user_id = $2",
          [taskRow.id, userId, JSON.stringify(list)],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "task",
          entityId: taskRow.id,
          action: `subtask_${action}`,
          title: `Updated subtasks on "${taskRow.title}"`,
          path: "/plan/tasks",
        });
      });

      return {
        updated: true,
        taskId: taskRow.id,
        title: taskRow.title,
        checklist: list,
      };
    }

    case "delete_goal": {
      let goalRow = null;
      if (args.goalId) {
        const res = await query(
          "SELECT * FROM goals WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
          [String(args.goalId).trim(), userId],
        );
        goalRow = res.rows[0] || null;
      } else if (args.goalTitle) {
        const res = await query(
          "SELECT * FROM goals WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(TRIM(title)) = LOWER(TRIM($2)) ORDER BY created_at ASC LIMIT 1",
          [userId, String(args.goalTitle).trim()],
        );
        goalRow = res.rows[0] || null;
      }
      if (!goalRow) throw new Error("Goal not found");

      if (args.dryRun) {
        return {
          dryRun: true,
          wouldDeleteGoal: {
            id: goalRow.id,
            title: goalRow.title,
            category: goalRow.category,
            status: goalRow.status,
          },
        };
      }

      await withTransaction(async (client) => {
        await client.query(
          "UPDATE goals SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND user_id = $2",
          [goalRow.id, userId],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "goal",
          entityId: goalRow.id,
          action: "delete",
          title: `Deleted goal "${goalRow.title}"`,
          path: "/goals/all-goals",
        });
      });

      return { deleted: true, goalId: goalRow.id, title: goalRow.title };
    }

    case "promote_goal_to_project": {
      let goalRow = null;
      if (args.goalId) {
        const res = await query(
          "SELECT * FROM goals WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
          [String(args.goalId).trim(), userId],
        );
        goalRow = res.rows[0] || null;
      } else if (args.goalTitle) {
        const res = await query(
          "SELECT * FROM goals WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(TRIM(title)) = LOWER(TRIM($2)) ORDER BY created_at ASC LIMIT 1",
          [userId, String(args.goalTitle).trim()],
        );
        goalRow = res.rows[0] || null;
      }
      if (!goalRow) throw new Error("Goal not found");

      return await withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `folio:mcp:promote_goal:${userId}:${goalRow.id}`,
        ]);

        if (goalRow.linked_project_id) {
          const existingProj = await client.query(
            "SELECT id, title, color FROM projects WHERE id = $1 AND user_id = $2",
            [goalRow.linked_project_id, userId],
          );
          if (existingProj.rowCount > 0) {
            return {
              promoted: false,
              alreadyLinked: true,
              goalId: goalRow.id,
              projectId: existingProj.rows[0].id,
              projectTitle: existingProj.rows[0].title,
            };
          }
        }

        const projectId = crypto.randomUUID();
        const projectColor = resolveProjectColor(args.color, "#007AFF");
        const columns = DEFAULT_BOARD_COLUMNS.map((c) => ({ ...c }));
        const milestones = Array.isArray(goalRow.milestones)
          ? goalRow.milestones
          : [];

        await client.query(
          `INSERT INTO projects (id, user_id, title, description, color, status, columns, target_date)
           VALUES ($1,$2,$3,$4,$5,'active',$6,$7)`,
          [
            projectId,
            userId,
            goalRow.title,
            goalRow.description || "",
            projectColor,
            JSON.stringify(columns),
            goalRow.target_date || "",
          ],
        );

        let createdTasksCount = 0;
        for (let idx = 0; idx < milestones.length; idx += 1) {
          const m = milestones[idx];
          const mTitle = String(m?.title || "").trim();
          if (!mTitle) continue;
          const isDone = Boolean(m?.done);
          createdTasksCount += 1;
          await client.query(
            `INSERT INTO tasks (
              id, user_id, project_name, project_id, column_id, sort_order, goal_id,
              title, notes, status, priority, scheduled_date, scheduled_time,
              duration_minutes, repeat_rule, reminder, linked_note_id, checklist, completed_at
            ) VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,'',$9,'None',$10,'',30,'Never','None','','[]'::jsonb,
              CASE WHEN $9 = 'Completed' THEN NOW() ELSE NULL END
            )`,
            [
              crypto.randomUUID(),
              userId,
              goalRow.title,
              projectId,
              isDone ? "done" : "todo",
              idx,
              goalRow.id,
              mTitle,
              isDone ? "Completed" : "To do",
              String(m?.dueDate || ""),
            ],
          );
        }

        await client.query(
          `UPDATE goals
           SET linked_project_id = $3,
               status = CASE WHEN status = 'Planned' THEN 'In progress' ELSE status END,
               version = version + 1,
               updated_at = NOW()
           WHERE id = $1 AND user_id = $2`,
          [goalRow.id, userId, projectId],
        );
        await evaluateAchievements(client, userId);
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "project",
          entityId: projectId,
          action: "promote_goal",
          title: `Promoted goal "${goalRow.title}" to project`,
          detail: `${createdTasksCount} milestone tasks created`,
          path: `/plan/projects?project=${projectId}`,
        });

        return {
          promoted: true,
          alreadyLinked: false,
          goalId: goalRow.id,
          projectId,
          projectTitle: goalRow.title,
          color: projectColor,
          createdTasksCount,
        };
      });
    }

    case "manage_folders": {
      const action = String(args.action || "").trim().toLowerCase();
      if (!["list", "create", "rename", "delete"].includes(action)) {
        throw new Error("action must be 'list', 'create', 'rename', or 'delete'");
      }

      if (action === "list") {
        const res = await query(
          "SELECT name, source FROM folders WHERE user_id = $1 AND deleted_at IS NULL ORDER BY name ASC",
          [userId],
        );
        return { folders: res.rows.map((r) => ({ name: r.name, source: r.source || "app" })) };
      }

      const name = String(args.name || "").trim();
      if (!name) throw new Error("name is required");

      if (action === "create") {
        await withTransaction(async (client) => {
          await client.query(
            `INSERT INTO folders (id, user_id, name, source, deleted_at)
             VALUES ($1, $2, $3, 'app', NULL)
             ON CONFLICT (user_id, name) DO UPDATE SET deleted_at = NULL`,
            [crypto.randomUUID(), userId, name],
          );
          await logMcpAudit(client, {
            userId,
            tokenName,
            toolName,
            entityType: "folder",
            action: "create",
            title: `Created folder "${name}"`,
            path: "/workspace/documents",
          });
        });
        return { created: true, name };
      }

      if (DEFAULT_LIBRARY_FOLDERS.has(name.toLowerCase())) {
        throw new Error(`Default folder "${name}" cannot be renamed or deleted`);
      }

      if (action === "rename") {
        const newName = String(args.newName || "").trim();
        if (!newName) throw new Error("newName is required when action='rename'");
        await withTransaction(async (client) => {
          const existing = await client.query(
            "SELECT id, name FROM folders WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(name) = LOWER($2) LIMIT 1",
            [userId, name],
          );
          if (!existing.rowCount) throw new Error(`Folder "${name}" not found`);
          const oldName = existing.rows[0].name;
          const activeConflict = await client.query(
            "SELECT id FROM folders WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(name) = LOWER($2) AND id <> $3 LIMIT 1",
            [userId, newName, existing.rows[0].id],
          );
          if (activeConflict.rowCount) {
            throw new Error(`Folder "${newName}" already exists`);
          }
          // Purge any soft-deleted tombstone with the target name so UNIQUE(user_id, name) never collides
          await client.query(
            "DELETE FROM folders WHERE user_id = $1 AND deleted_at IS NOT NULL AND LOWER(name) = LOWER($2)",
            [userId, newName],
          );
          await client.query(
            "UPDATE folders SET name = $3 WHERE id = $1 AND user_id = $2",
            [existing.rows[0].id, userId, newName],
          );
          await client.query(
            "UPDATE files SET folder_name = $3, updated_at = NOW() WHERE user_id = $1 AND LOWER(folder_name) = LOWER($2)",
            [userId, oldName, newName],
          );
          await logMcpAudit(client, {
            userId,
            tokenName,
            toolName,
            entityType: "folder",
            action: "rename",
            title: `Renamed folder "${oldName}" to "${newName}"`,
            path: "/workspace/documents",
          });
        });
        return { renamed: true, oldName: name, newName };
      }

      // action === "delete"
      let movedFilesCount = 0;
      await withTransaction(async (client) => {
        const existing = await client.query(
          "SELECT id, name FROM folders WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(name) = LOWER($2) LIMIT 1",
          [userId, name],
        );
        if (!existing.rowCount) throw new Error(`Folder "${name}" not found`);
        const oldName = existing.rows[0].name;
        const moved = await client.query(
          "UPDATE files SET folder_name = 'Personal', updated_at = NOW() WHERE user_id = $1 AND LOWER(folder_name) = LOWER($2)",
          [userId, oldName],
        );
        movedFilesCount = moved.rowCount || 0;
        await client.query(
          "UPDATE folders SET deleted_at = NOW() WHERE id = $1 AND user_id = $2",
          [existing.rows[0].id, userId],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "folder",
          action: "delete",
          title: `Deleted folder "${oldName}"`,
          detail: `${movedFilesCount} files moved to Personal`,
          path: "/workspace/documents",
        });
      });
      return { deleted: true, name, movedFilesCount, fallbackFolder: "Personal" };
    }

    case "restore_document": {
      let trashed = null;
      if (args.fileId) {
        const res = await query(
          "SELECT id, name, type, folder_name FROM files WHERE id = $1 AND user_id = $2 AND (deleted = TRUE OR deleted_at IS NOT NULL)",
          [String(args.fileId).trim(), userId],
        );
        trashed = res.rows[0] || null;
      } else if (args.name) {
        const res = await query(
          "SELECT id, name, type, folder_name FROM files WHERE user_id = $1 AND (deleted = TRUE OR deleted_at IS NOT NULL) AND LOWER(TRIM(name)) = LOWER(TRIM($2)) ORDER BY updated_at DESC LIMIT 1",
          [userId, String(args.name).trim()],
        );
        trashed = res.rows[0] || null;
      }
      if (!trashed) throw new Error("Trashed document not found");
      const folder = String(trashed.folder_name || "Personal").trim() || "Personal";

      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO folders (id, user_id, name, source, deleted_at)
           VALUES ($1, $2, $3, 'app', NULL)
           ON CONFLICT (user_id, name) DO UPDATE SET deleted_at = NULL`,
          [crypto.randomUUID(), userId, folder],
        );
        await client.query(
          "UPDATE files SET deleted = FALSE, deleted_at = NULL, updated_at = NOW() WHERE id = $1 AND user_id = $2",
          [trashed.id, userId],
        );
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "file",
          entityId: trashed.id,
          action: "restore",
          title: `Restored "${trashed.name}" from Trash`,
          path: `/workspace/editor/${trashed.id}`,
        });
      });

      return {
        restored: true,
        fileId: trashed.id,
        name: trashed.name,
        type: trashed.type,
        folder,
      };
    }

    case "manage_lifestyle_entry": {
      const action = String(args.action || "").trim().toLowerCase();
      const entryId = String(args.entryId || "").trim();
      if (!entryId) throw new Error("entryId is required");

      if (action === "update_meal") {
        const res = await query(
          "SELECT * FROM nutrition_entries WHERE id = $1 AND user_id = $2",
          [entryId, userId],
        );
        if (!res.rowCount) throw new Error("Meal entry not found");
        const prev = res.rows[0];
        const nextFood =
          args.food !== undefined && String(args.food).trim()
            ? String(args.food).trim()
            : prev.food_name;
        const nextMealType =
          args.mealType !== undefined &&
          ["Breakfast", "Lunch", "Dinner", "Snack"].includes(args.mealType)
            ? args.mealType
            : prev.meal_type;
        const nextPortion =
          args.portion !== undefined ? String(args.portion) : prev.portion;
        const nextCalories =
          args.calories !== undefined
            ? Math.max(0, Math.round(Number(args.calories || 0)))
            : Number(prev.calories || 0);
        const nextProtein =
          args.protein !== undefined
            ? Math.max(0, Math.round(Number(args.protein || 0)))
            : Number(prev.protein_g || 0);
        const nextDate =
          args.date !== undefined && String(args.date).trim()
            ? String(args.date).trim()
            : prev.entry_date;
        const nextNotes =
          args.notes !== undefined ? String(args.notes) : prev.notes;

        await withTransaction(async (client) => {
          await client.query(
            `UPDATE nutrition_entries
             SET entry_date = $3, meal_type = $4, food_name = $5, portion = $6,
                 calories = $7, protein_g = $8, notes = $9
             WHERE id = $1 AND user_id = $2`,
            [
              entryId,
              userId,
              nextDate,
              nextMealType,
              nextFood,
              nextPortion,
              nextCalories,
              nextProtein,
              nextNotes,
            ],
          );
          await logMcpAudit(client, {
            userId,
            tokenName,
            toolName,
            entityType: "nutrition_entry",
            entityId: entryId,
            action: "update",
            title: `Updated meal "${nextFood}"`,
            path: "/lifestyle/nutrition",
          });
        });
        return {
          updated: true,
          entryId,
          food: nextFood,
          mealType: nextMealType,
          calories: nextCalories,
          protein: nextProtein,
          date: nextDate,
        };
      }

      if (action === "delete_meal") {
        const res = await query(
          "SELECT id, food_name, entry_date, calories FROM nutrition_entries WHERE id = $1 AND user_id = $2",
          [entryId, userId],
        );
        if (!res.rowCount) throw new Error("Meal entry not found");
        if (args.dryRun) return { dryRun: true, wouldDeleteMeal: res.rows[0] };
        await withTransaction(async (client) => {
          await client.query(
            "DELETE FROM nutrition_entries WHERE id = $1 AND user_id = $2",
            [entryId, userId],
          );
          await logMcpAudit(client, {
            userId,
            tokenName,
            toolName,
            entityType: "nutrition_entry",
            entityId: entryId,
            action: "delete",
            title: `Deleted meal "${res.rows[0].food_name}"`,
            path: "/lifestyle/nutrition",
          });
        });
        return { deleted: true, kind: "meal", entryId };
      }

      if (action === "delete_workout") {
        const res = await query(
          "SELECT id, title, session_date, minutes FROM workout_sessions WHERE id = $1 AND user_id = $2",
          [entryId, userId],
        );
        if (!res.rowCount) throw new Error("Workout session not found");
        if (args.dryRun) return { dryRun: true, wouldDeleteWorkout: res.rows[0] };
        await withTransaction(async (client) => {
          await client.query(
            "DELETE FROM workout_sessions WHERE id = $1 AND user_id = $2",
            [entryId, userId],
          );
          await logMcpAudit(client, {
            userId,
            tokenName,
            toolName,
            entityType: "workout_session",
            entityId: entryId,
            action: "delete",
            title: `Deleted workout "${res.rows[0].title}"`,
            path: "/lifestyle/workouts",
          });
        });
        return { deleted: true, kind: "workout", entryId };
      }

      if (action === "delete_measurement") {
        const res = await query(
          "SELECT id, measured_on, weight_kg, height_cm FROM measurements WHERE id = $1 AND user_id = $2",
          [entryId, userId],
        );
        if (!res.rowCount) throw new Error("Measurement entry not found");
        if (args.dryRun) return { dryRun: true, wouldDeleteMeasurement: res.rows[0] };
        await withTransaction(async (client) => {
          await client.query(
            "DELETE FROM measurements WHERE id = $1 AND user_id = $2",
            [entryId, userId],
          );
          await logMcpAudit(client, {
            userId,
            tokenName,
            toolName,
            entityType: "measurement",
            entityId: entryId,
            action: "delete",
            title: `Deleted body check-in (${res.rows[0].measured_on})`,
            path: "/lifestyle/measurements",
          });
        });
        return { deleted: true, kind: "measurement", entryId };
      }

      throw new Error(
        "action must be 'update_meal', 'delete_meal', 'delete_workout', or 'delete_measurement'",
      );
    }

    case "list_gmail_messages": {
      const result = await fetchGmailMessagesForUser(userId);
      let msgs = Array.isArray(result?.messages) ? result.messages : [];
      const q = String(args.query || "").trim().toLowerCase();
      if (q) {
        msgs = msgs.filter((m) =>
          `${m.subject || ""} ${m.from || ""} ${m.snippet || ""} ${m.accountEmail || ""}`
            .toLowerCase()
            .includes(q),
        );
      }
      const limit = Math.min(30, Math.max(1, Number(args.limit || 15)));
      return {
        connectedAccounts: result?.connectedAccounts || 0,
        accountErrors: result?.accountErrors || [],
        totalMatched: msgs.length,
        messages: msgs.slice(0, limit).map((m) => ({
          id: m.id,
          subject: m.subject || "(No subject)",
          from: m.from || "",
          date: m.date || "",
          snippet: m.snippet || "",
          unread: Boolean(m.unread),
          accountEmail: m.accountEmail || "",
        })),
      };
    }

    case "list_google_drive_files": {
      const accountKey = await resolveDriveAccountKeyForUser(
        userId,
        args.accountKey,
      );
      const listing = await fetchGoogleDriveFilesForUser(userId, accountKey, {
        folder: String(args.folder || "root").trim() || "root",
        pageToken: args.pageToken ? String(args.pageToken) : undefined,
      });
      let items = Array.isArray(listing?.items)
        ? listing.items
        : Array.isArray(listing?.files)
          ? listing.files
          : [];
      const q = String(args.query || "").trim().toLowerCase();
      if (q) {
        items = items.filter((item) =>
          String(item?.name || "").toLowerCase().includes(q),
        );
      }
      return {
        accountKey,
        folder: listing?.folder || String(args.folder || "root"),
        path: listing?.path || [],
        nextPageToken: listing?.nextPageToken || null,
        items,
      };
    }

    case "import_from_google_drive": {
      const driveItemId = String(args.driveItemId || "").trim();
      if (!driveItemId) throw new Error("driveItemId is required");
      const accountKey = await resolveDriveAccountKeyForUser(
        userId,
        args.accountKey,
      );
      const imported = await copyGoogleDriveItem(
        userId,
        accountKey,
        driveItemId,
        `mcp-${driveItemId}`,
      );
      await withTransaction(async (client) => {
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "file",
          entityId: driveItemId,
          action: "drive_import",
          title: `Imported Google Drive item into Library`,
          detail: `${(imported?.files || []).length} file(s)`,
          path: "/workspace/documents",
        });
      });
      return {
        imported: true,
        accountKey,
        folders: imported?.folders || [],
        files: (imported?.files || []).map((f) => ({
          id: f.id,
          name: f.name,
          type: f.type,
          folder: f.folder,
        })),
      };
    }

    case "export_document_to_drive": {
      let row = null;
      if (args.fileId) {
        const res = await query(
          "SELECT * FROM files WHERE id = $1 AND user_id = $2 AND deleted = FALSE AND deleted_at IS NULL",
          [String(args.fileId).trim(), userId],
        );
        row = res.rows[0] || null;
      } else if (args.name) {
        const res = await query(
          "SELECT * FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL AND LOWER(TRIM(name)) = LOWER(TRIM($2)) ORDER BY updated_at DESC LIMIT 1",
          [userId, String(args.name).trim()],
        );
        row = res.rows[0] || null;
      }
      if (!row) throw new Error("Document not found in Folio Library");
      const accountKey = await resolveDriveAccountKeyForUser(
        userId,
        args.accountKey,
      );
      const exported = await exportFileToGoogleDrive(userId, accountKey, {
        id: row.id,
        name: row.name,
        type: row.type,
        mimeType: row.mime_type,
        content: row.content,
      });
      await withTransaction(async (client) => {
        await logMcpAudit(client, {
          userId,
          tokenName,
          toolName,
          entityType: "file",
          entityId: row.id,
          action: "drive_export",
          title: `Exported "${row.name}" to Google Drive`,
          path: `/workspace/editor/${row.id}`,
        });
      });
      return {
        exported: true,
        accountKey,
        fileId: row.id,
        name: row.name,
        driveFile: exported,
      };
    }

    case "download_library_files": {
      const folder = String(args.folder || "").trim().replace(/^\/+|\/+$/g, "");
      const reqIds = new Set();
      if (args.fileId) reqIds.add(String(args.fileId).trim());
      if (Array.isArray(args.fileIds)) {
        for (const id of args.fileIds) {
          if (String(id || "").trim()) reqIds.add(String(id).trim());
        }
      }
      const reqNames = new Set();
      if (args.name) reqNames.add(String(args.name).trim().toLowerCase());
      if (Array.isArray(args.names)) {
        for (const n of args.names) {
          if (String(n || "").trim()) reqNames.add(String(n).trim().toLowerCase());
        }
      }
      if (!folder && reqIds.size === 0 && reqNames.size === 0) {
        throw new Error("Provide fileId/name, fileIds/names, or folder to download");
      }

      const allRes = await query(
        "SELECT id, name, type, mime_type, folder_name, annotations FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL ORDER BY updated_at DESC",
        [userId],
      );
      const matched = [];
      const seen = new Set();
      for (const f of allRes.rows) {
        if (f.annotations?.driveFileId) continue;
        const folderName = String(f.folder_name || "").trim();
        const inFolder =
          folder &&
          (folderName.toLowerCase() === folder.toLowerCase() ||
            folderName.toLowerCase().startsWith(`${folder.toLowerCase()}/`));
        const byId = reqIds.has(f.id);
        const byName = reqNames.has(String(f.name || "").trim().toLowerCase());
        if ((inFolder || byId || byName) && !seen.has(f.id)) {
          seen.add(f.id);
          matched.push(f);
        }
      }

      if (!matched.length) {
        throw new Error(
          folder
            ? `No downloadable files found in folder "${folder}"`
            : "No matching downloadable files found in Library",
        );
      }

      const mode = !folder && matched.length === 1 ? "direct" : "zip";
      const folderLeaf = folder ? folder.split("/").pop() : "";
      const filename =
        mode === "direct"
          ? getExportFilename(matched[0])
          : folderLeaf
            ? `${sanitizeZipSegment(folderLeaf, "folder")}.zip`
            : `folio-download-${today}.zip`;

      const token = signDownloadToken({
        userId,
        mode,
        fileIds: matched.map((f) => f.id),
        folder,
        filename,
        exp: Date.now() + 15 * 60 * 1000,
      });
      const baseOrigin = String(auth?.publicOrigin || "").replace(/\/+$/, "");
      const pathAndQuery = `/api/v1/files/bundle-download?token=${encodeURIComponent(token)}`;
      const downloadUrl = baseOrigin ? `${baseOrigin}${pathAndQuery}` : pathAndQuery;

      return {
        mode,
        filename,
        fileCount: matched.length,
        expiresInMinutes: 15,
        downloadUrl,
        files: matched.map((f) => ({
          id: f.id,
          name: f.name,
          type: f.type,
          folder: f.folder_name || "Personal",
        })),
      };
    }

    default:
      throw new Error(`Unknown MCP tool: ${toolName}`);
  }
}

async function readMcpResource(uri, auth) {
  const { userId } = auth;
  if (uri === "folio://workspace/summary") {
    const data = await getWorkspaceSummaryData(userId);
    return [{ uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) }];
  }
  if (uri === "folio://projects") {
    const data = await executeMcpTool("list_projects", {}, auth);
    return [{ uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) }];
  }
  if (uri === "folio://goals") {
    const data = await executeMcpTool("list_goals", {}, auth);
    return [{ uri, mimeType: "application/json", text: JSON.stringify(data, null, 2) }];
  }
  throw new Error(`Unknown resource URI: ${uri}`);
}

// ============================================================================
// Stateless JSON-RPC 2.0 MCP Dispatcher
// ============================================================================

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function jsonRpcError(id, code, message, data) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}

export async function handleMcpJsonRpcMessage(message, auth) {
  if (!message || typeof message !== "object" || message.jsonrpc !== "2.0") {
    return jsonRpcError(null, -32600, "Invalid JSON-RPC 2.0 request");
  }

  const { id, method, params = {} } = message;
  const isNotification = id === undefined;

  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return null;
  }

  if (method === "initialize") {
    const requestedVersion = String(params?.protocolVersion || "").trim();
    const supported = new Set(["2025-03-26", "2024-11-05"]);
    const protocolVersion = supported.has(requestedVersion)
      ? requestedVersion
      : MCP_PROTOCOL_VERSION;
    return jsonRpcResult(id, {
      protocolVersion,
      capabilities: {
        tools: { listChanged: false },
        resources: { subscribe: false, listChanged: false },
      },
      serverInfo: MCP_SERVER_INFO,
      instructions:
        "Connected to Folio Personal Workspace (Plan, Goals, Library, Lifestyle). Private Vault is excluded. Use dryRun: true to preview update_project_board, delete_task, or delete_document when unsure.",
    });
  }

  if (method === "ping") {
    return jsonRpcResult(id, {});
  }

  if (method === "tools/list") {
    const tools = MCP_TOOLS.map(({ name, description, inputSchema, annotations }) => ({
      name,
      description,
      inputSchema,
      annotations,
    }));
    return jsonRpcResult(id, { tools });
  }

  if (method === "tools/call") {
    const toolName = String(params?.name || "").trim();
    const toolArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
    const spec = MCP_TOOLS.find((t) => t.name === toolName);
    if (!spec) {
      return isNotification
        ? null
        : jsonRpcError(id, -32602, `Unknown tool: ${toolName}`);
    }
    if (!spec.readOnly && auth.scope !== "read_write") {
      return isNotification
        ? null
        : jsonRpcError(
            id,
            -32003,
            `Forbidden: MCP token "${auth.name}" has read-only scope and cannot call "${toolName}".`,
          );
    }
    try {
      const output = await executeMcpTool(toolName, toolArgs, auth);
      if (isNotification) return null;
      return jsonRpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
        isError: false,
      });
    } catch (err) {
      if (isNotification) return null;
      return jsonRpcResult(id, {
        content: [{ type: "text", text: `Error: ${err.message || "Tool execution failed"}` }],
        isError: true,
      });
    }
  }

  if (method === "resources/list") {
    return jsonRpcResult(id, { resources: MCP_RESOURCES });
  }

  if (method === "resources/read") {
    const uri = String(params?.uri || "").trim();
    try {
      const contents = await readMcpResource(uri, auth);
      return jsonRpcResult(id, { contents });
    } catch (err) {
      return jsonRpcError(id, -32602, err.message || "Resource not found");
    }
  }

  return isNotification
    ? null
    : jsonRpcError(id, -32601, `Method not found: ${method}`);
}

export async function handleMcpJsonRpcPayload(payload, auth) {
  if (Array.isArray(payload)) {
    const responses = [];
    for (const item of payload) {
      const res = await handleMcpJsonRpcMessage(item, auth);
      if (res !== null) responses.push(res);
    }
    return responses.length ? responses : null;
  }
  return handleMcpJsonRpcMessage(payload, auth);
}
