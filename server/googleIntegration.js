import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { query } from "../db/pool.js";
import { encryptVaultValue, decryptVaultValue } from "./crypto.js";
import {
  findTargetProject,
  normalizeBoardColumns,
  parseStructuredProjectBoardPrompt,
} from "./projectBoardSync.js";

const __dirname = import.meta.url
  ? path.dirname(fileURLToPath(import.meta.url))
  : "";
const rootEnvPath = __dirname ? path.resolve(__dirname, "../.env") : "";
const serverEnvPath = __dirname ? path.resolve(__dirname, ".env") : "";

export function reloadEnv() {
  if (!__dirname) return;
  const prevNodeEnv = process.env.NODE_ENV;
  let rootParsed;
  let serverParsed;
  try {
    rootParsed = fs.existsSync(rootEnvPath)
      ? dotenv.parse(fs.readFileSync(rootEnvPath, "utf8"))
      : {};
    serverParsed = fs.existsSync(serverEnvPath)
      ? dotenv.parse(fs.readFileSync(serverEnvPath, "utf8"))
      : {};
  } catch {
    // Edge runtimes (Cloudflare Workers) inject secrets directly into process.env
    return;
  }

  const prevAiMode = process.env.AI_MODE;
  const allKeys = new Set([
    ...Object.keys(rootParsed),
    ...Object.keys(serverParsed),
  ]);
  for (const key of allKeys) {
    if (key === "AI_MODE" && prevAiMode) continue;
    const serverVal = (serverParsed[key] ?? "").trim();
    const rootVal = (rootParsed[key] ?? "").trim();
    const chosen = serverVal !== "" ? serverVal : rootVal;
    if (chosen !== "" || !(key in process.env)) {
      process.env[key] = chosen;
    }
  }

  if (prevNodeEnv === "test" || process.env.VITEST) {
    process.env.NODE_ENV = "test";
  }
}

export function getGoogleConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const redirectUri = (
    process.env.GOOGLE_REDIRECT_URI ||
    (process.env.VERCEL
      ? ""
      : "http://localhost:3001/api/v1/integrations/google/callback")
  ).trim();
  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(
      clientId &&
        clientSecret &&
        redirectUri &&
        !clientId.includes("<") &&
        (!process.env.VERCEL || process.env.FRONTEND_ORIGIN?.trim())
    ),
  };
}

export function getResendConfig() {
  reloadEnv();
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const from = (
    process.env.RESEND_FROM || "Folio <onboarding@resend.dev>"
  ).trim();
  return {
    apiKey,
    from,
    configured: Boolean(apiKey && !apiKey.includes("<")),
  };
}

export function getAiConfig() {
  // AI API connectors are now managed per-user in Settings -> Connected Apps (encrypted in Neon Postgres),
  // not via environment variables.
  return {
    mode: "cloud",
    provider: "gemini",
    cloudProvider: "gemini",
    apiKey: "",
    model: "gemini-2.5-flash",
    cloudModel: "gemini-2.5-flash",
    baseUrl: "",
    kosmosBaseUrl: "http://localhost:11434",
    kosmosModel: "kosmos",
    kosmosApiKey: "",
    cloudConfigured: false,
    kosmosConfigured: false,
    configured: false,
  };
}

export async function listAiConnectorsForUser(userId, { includeSecrets = false } = {}) {
  if (!userId) return [];
  const res = await query(
    "SELECT account_key, account_label, account_email, token_encrypted, status, updated_at FROM connected_accounts WHERE user_id = $1 AND provider = 'ai_connector' ORDER BY updated_at ASC",
    [userId],
  );
  const connectors = res.rows.map((row, idx) => {
    let meta;
    try {
      meta = JSON.parse(row.account_email || "{}");
    } catch {
      meta = {};
    }
    let secret = "";
    if (row.token_encrypted) {
      try {
        secret = decryptVaultValue(row.token_encrypted) || "";
      } catch {
        secret = "";
      }
    }
    const id = String(row.account_key || "").replace(/^ai-/, "") || `conn-${idx + 1}`;
    const provider = String(meta.provider || "gemini").toLowerCase();
    const connector = {
      id,
      label: row.account_label || `${provider.toUpperCase()} #${idx + 1}`,
      provider,
      model: meta.model || (provider === "kosmos" ? "kosmos" : "gemini-2.5-flash"),
      baseUrl: meta.baseUrl || (provider === "kosmos" ? "http://localhost:11434" : ""),
      enabled: meta.enabled !== false && row.status !== "disabled",
      priority: Number.isFinite(Number(meta.priority)) ? Number(meta.priority) : idx,
      hasApiKey: Boolean(secret),
    };
    if (includeSecrets) {
      connector.apiKey = secret;
    }
    return connector;
  });
  connectors.sort((a, b) => a.priority - b.priority);
  return connectors;
}

export async function saveAiConnectorsForUser(userId, incoming = []) {
  if (!userId) return [];
  const existing = await listAiConnectorsForUser(userId, { includeSecrets: true });
  const existingById = new Map(existing.map((c) => [c.id, c]));

  const normalized = (Array.isArray(incoming) ? incoming : [])
    .filter((item) => item && typeof item === "object")
    .map((item, idx) => {
      const id =
        String(item.id || "")
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, "")
          .slice(0, 48) || `conn_${Date.now()}_${idx}`;
      const provider = String(item.provider || "gemini").trim().toLowerCase();
      const prev = existingById.get(id);
      const rawKey =
        item.apiKey !== undefined && String(item.apiKey).trim() !== ""
          ? String(item.apiKey).trim()
          : item.clearApiKey
            ? ""
            : prev?.apiKey || "";
      return {
        id,
        label: String(item.label || "").trim() || `${provider.toUpperCase()} #${idx + 1}`,
        provider,
        model: String(item.model || "").trim() || (provider === "kosmos" ? "kosmos" : "gemini-2.5-flash"),
        baseUrl: String(item.baseUrl || "").trim(),
        enabled: item.enabled !== false,
        priority: idx,
        apiKey: rawKey,
      };
    });

  await query(
    "DELETE FROM connected_accounts WHERE user_id = $1 AND provider = 'ai_connector'",
    [userId],
  );

  for (const conn of normalized) {
    const metaJson = JSON.stringify({
      provider: conn.provider,
      model: conn.model,
      baseUrl: conn.baseUrl,
      priority: conn.priority,
      enabled: conn.enabled,
    });
    const encKey = conn.apiKey ? encryptVaultValue(conn.apiKey) : null;
    await query(
      `INSERT INTO connected_accounts
        (id, user_id, provider, account_key, account_label, account_email, scopes, status, token_encrypted, updated_at)
       VALUES ($1, $2, 'ai_connector', $3, $4, $5, '', $6, $7, NOW())`,
      [
        crypto.randomUUID(),
        userId,
        `ai-${conn.id}`,
        conn.label,
        metaJson,
        conn.enabled ? "connected" : "disabled",
        encKey,
      ],
    );
  }

  return listAiConnectorsForUser(userId, { includeSecrets: false });
}

export function saveAiCredentialsToEnv() {
  // No-op: AI credentials are no longer written to .env; use saveAiConnectorsForUser instead.
}

export function resolveKosmosEndpoints(baseUrl, { hasImage = false } = {}) {
  const cleanBase = String(baseUrl || "http://localhost:11434")
    .trim()
    .replace(/\/+$/, "");
  const originMatch = /^(https?:\/\/[^/]+)/i.exec(cleanBase);
  const origin = originMatch ? originMatch[1] : cleanBase;
  const pathPart = cleanBase.slice(origin.length).replace(/\/+$/, "");

  // Explicit terminal endpoint (e.g. /v1/chat/completions, /api/chat, /chat, /api/generate)
  if (/\/(chat\/completions|chat|completions|generate)$/i.test(pathPart)) {
    return [cleanBase];
  }

  // OpenAI-compatible version prefix (e.g. http://127.0.0.1:8000/v1)
  if (/\/v1$/i.test(pathPart)) {
    return hasImage
      ? [`${origin}/api/chat`, `${cleanBase}/chat/completions`]
      : [`${cleanBase}/chat/completions`, `${origin}/api/chat`];
  }

  // API prefix (e.g. http://127.0.0.1:8000/api)
  if (/\/api$/i.test(pathPart)) {
    return [`${cleanBase}/chat`, `${origin}/v1/chat/completions`, `${cleanBase}/generate`];
  }

  // Origin or custom base prefix
  return hasImage
    ? [
        `${cleanBase}/api/chat`,
        `${cleanBase}/v1/chat/completions`,
        `${cleanBase}/chat`,
        `${cleanBase}/api/generate`,
      ]
    : [
        `${cleanBase}/v1/chat/completions`,
        `${cleanBase}/api/chat`,
        `${cleanBase}/chat`,
        `${cleanBase}/api/generate`,
      ];
}

async function callKosmosLocalAi({
  baseUrl,
  model,
  apiKey,
  systemPrompt,
  text,
  image,
  images = [],
}) {
  const allImages = images?.length ? images : image ? [image] : [];
  const cleanBase = (baseUrl || "http://localhost:11434").replace(/\/+$/, "");
  const headers = { "Content-Type": "application/json" };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
    headers["x-api-key"] = apiKey;
  }

  const userContentOpenAi = allImages.some((i) => i?.dataUrl)
    ? [
        { type: "text", text },
        ...allImages
          .filter((i) => i?.dataUrl)
          .map((i) => ({ type: "image_url", image_url: { url: i.dataUrl } })),
      ]
    : text;

  const openAiMessages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userContentOpenAi },
  ];

  const base64List = allImages.map((i) => i?.base64).filter(Boolean);
  const ollamaMessages = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: text,
      ...(base64List.length ? { images: base64List } : {}),
    },
  ];

  // Try explicit URL if path is already included, plus standard local AI routes.
  // When an image is attached, prefer Kosmos native `/api/chat` with `attachments: [{ name, kind: "image", mime_type, data_url }]`
  // before falling back to OpenAI `/v1/chat/completions`.
  const endpoints = resolveKosmosEndpoints(cleanBase, {
    hasImage: allImages.some((i) => i?.dataUrl),
  });

  let lastErr = null;
  for (const endpoint of endpoints) {
    try {
      const isGenerate = endpoint.endsWith("/generate");
      const isOpenAiRoute = endpoint.includes("/v1/");
      const isKosmosApiChat = endpoint.endsWith("/api/chat");
      const body = isGenerate
        ? {
            model: model || "kosmos",
            prompt: `${systemPrompt}\n\nUser: ${text}`,
            system: systemPrompt,
            ...(image?.base64 ? { images: [image.base64] } : {}),
            stream: false,
          }
        : isKosmosApiChat
          ? {
              model: model || "kosmos",
              message: `${systemPrompt}\n\nUser request: ${text}`,
              messages: ollamaMessages,
              use_web: false,
              max_tokens: 8192,
              options: { num_predict: 8192 },
              stream: false,
              ...(image?.dataUrl
                ? {
                    attachments: [
                      {
                        name: image.name || "attached-image.png",
                        size: image.base64
                          ? Math.floor((image.base64.length * 3) / 4)
                          : 0,
                        content: "",
                        kind: "image",
                        mime_type: image.mimeType || "image/png",
                        data_url: image.dataUrl,
                      },
                    ],
                    images: [image.base64],
                  }
                : {}),
            }
          : {
              model: model || "kosmos",
              messages: isOpenAiRoute ? openAiMessages : ollamaMessages,
              prompt: text,
              text,
              system: systemPrompt,
              ...(image?.base64
                ? { images: [image.base64], image: image.dataUrl }
                : {}),
              temperature: 0.4,
              max_tokens: 8192,
              options: { num_predict: 8192 },
              stream: false,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        lastErr = new Error(
          errJson?.error?.message ||
            errJson?.error ||
            errJson?.detail ||
            `Kosmos responded with HTTP ${res.status} at ${endpoint}`,
        );
        continue;
      }
      const data = await res.json().catch(() => null);
      const extracted =
        data?.assistant_message?.content ||
        data?.choices?.[0]?.message?.content ||
        data?.choices?.[0]?.text ||
        data?.message?.content ||
        data?.response ||
        data?.reply ||
        data?.output ||
        data?.content ||
        data?.answer ||
        data?.text ||
        (typeof data === "string" ? data : "");
      if (extracted) {
        return String(extracted);
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(
    `Could not reach local Kosmos AI at ${cleanBase} (${lastErr?.message || "connection refused"}). Make sure your local Kosmos server is running.`,
  );
}

async function invokeSingleAiConnector(
  connector,
  { systemPrompt, text, image, allImages },
) {
  const activeProvider = String(connector.provider || "gemini").toLowerCase();
  let model = String(
    connector.model || (activeProvider === "kosmos" ? "kosmos" : "gemini-2.5-flash"),
  ).trim();

  if (activeProvider === "kosmos" || activeProvider === "ollama") {
    return callKosmosLocalAi({
      baseUrl: connector.baseUrl || "http://localhost:11434",
      model,
      apiKey: connector.apiKey || "",
      systemPrompt,
      text,
      image,
      images: allImages,
    });
  }

  if (activeProvider === "gemini") {
    if (!connector.apiKey) throw new Error("Missing Gemini API key");
    model = model.replace(/^models\//, "");
    const userParts = [{ text }];
    for (const imgItem of allImages) {
      if (imgItem?.base64 && imgItem?.mimeType) {
        userParts.push({
          inlineData: {
            mimeType: imgItem.mimeType,
            data: imgItem.base64,
          },
        });
      }
    }
    const endpoint =
      connector.baseUrl ||
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": connector.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: userParts }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
        },
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        json?.error?.message || `Gemini API error (${res.status})`,
      );
    }
    return (
      json?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("") || ""
    );
  }

  if (activeProvider === "anthropic") {
    if (!connector.apiKey) throw new Error("Missing Anthropic API key");
    const endpoint = connector.baseUrl || "https://api.anthropic.com/v1/messages";
    const anthropicImages = allImages
      .filter((i) => i?.base64 && i?.mimeType)
      .map((i) => ({
        type: "image",
        source: {
          type: "base64",
          media_type: i.mimeType,
          data: i.base64,
        },
      }));
    const anthropicContent = anthropicImages.length
      ? [...anthropicImages, { type: "text", text }]
      : text;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": connector.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 8192,
        system: systemPrompt,
        messages: [{ role: "user", content: anthropicContent }],
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        json?.error?.message || `Anthropic API error (${res.status})`,
      );
    }
    return json?.content?.map((c) => c.text || "").join("") || "";
  }

  // OpenAI / Groq / OpenRouter / DeepSeek / Custom OpenAI-compatible endpoint
  const defaultBase =
    activeProvider === "groq"
      ? "https://api.groq.com/openai/v1"
      : activeProvider === "openrouter"
        ? "https://openrouter.ai/api/v1"
        : "https://api.openai.com/v1";
  const base = (connector.baseUrl || defaultBase).replace(/\/+$/, "");
  const endpoint = base.endsWith("/chat/completions")
    ? base
    : `${base}/chat/completions`;
  const openAiUserContent = allImages.some((i) => i?.dataUrl)
    ? [
        { type: "text", text },
        ...allImages
          .filter((i) => i?.dataUrl)
          .map((i) => ({ type: "image_url", image_url: { url: i.dataUrl } })),
      ]
    : text;
  const headers = { "Content-Type": "application/json" };
  if (connector.apiKey) headers.Authorization = `Bearer ${connector.apiKey}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: 8192,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: openAiUserContent },
      ],
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `AI API error (${res.status})`);
  }
  return json?.choices?.[0]?.message?.content || "";
}

export function orderConnectorsForRequest(
  enabledConnectors = [],
  { connectorId = "", engine = "" } = {},
) {
  const list = Array.isArray(enabledConnectors) ? [...enabledConnectors] : [];
  if (list.length <= 1) return list;

  const targetId = String(connectorId || "").trim();
  if (targetId) {
    const idx = list.findIndex((c) => c.id === targetId);
    if (idx > 0) {
      const [chosen] = list.splice(idx, 1);
      return [chosen, ...list];
    }
    if (idx === 0) return list;
  }

  if (engine === "kosmos" || engine === "local") {
    const kosmosFirst = list.filter(
      (c) => c.provider === "kosmos" || c.provider === "ollama",
    );
    const others = list.filter(
      (c) => c.provider !== "kosmos" && c.provider !== "ollama",
    );
    return [...kosmosFirst, ...others];
  }

  if (engine === "cloud") {
    const cloudFirst = list.filter(
      (c) => c.provider !== "kosmos" && c.provider !== "ollama",
    );
    const kosmosFallback = list.filter(
      (c) => c.provider === "kosmos" || c.provider === "ollama",
    );
    return [...cloudFirst, ...kosmosFallback];
  }

  return list;
}

export function detectPromptDomains({
  text = "",
  ragContext = "",
  hasAttachedDocs = false,
  hasImages = false,
  companion = "max",
} = {}) {
  const q = String(text || "");
  const hasRag = Boolean(String(ragContext || "").trim());

  const asksLibraryListing =
    /\b(my\s+(?:library|docs?|documents?|files?|notes?|drive|folders?)|in\s+(?:my\s+)?(?:library|app\s*drive|drive|files?)|what(?:'s| is)\s+in\s+(?:my\s+)?(?:library|drive|files?|docs?)|list\s+(?:my\s+)?(?:files?|docs?|documents?|notes?)|document\s+library)\b/i.test(
      q,
    );
  const asksDraftDoc =
    /\b((?:draft|write|create|save|make)\s+(?:a\s+|an\s+|new\s+)?(?:note|doc|document|study\s+guide|guide|summary|markdown|md|csv|json|docx|spreadsheet|file)|summarize\s+(?:this|the|my)?\s*(?:doc|document|note|file))\b/i.test(
      q,
    );
  const docs = Boolean(hasAttachedDocs || hasRag || asksLibraryListing || asksDraftDoc);

  const hasListStructure = /(?:^|\n)\s*(?:\d+[.)]|[-*•])\s+/m.test(q);
  const tasks =
    /\b(task|tasks|subtask|subtasks|todo|to-do|checklist|schedule|calendar|deadline|deadlines|assignment|assignments|homework|remind|reminder|reschedule|complete\s+task|finish\s+task|delete\s+task|remove\s+task|update\s+task|rename\s+task|edit\s+task|today'?s?\s+plan|my\s+day|my\s+week)\b/i.test(
      q,
    ) || hasListStructure;

  const projects =
    /\b(project|projects|kanban|board|boards|column|columns|sprint|roadmap)\b/i.test(
      q,
    );

  const goals =
    /\b(goal|goals|bucket\s*list|dream|dreams|milestone|milestones|achievement|achievements)\b/i.test(
      q,
    );

  const workouts =
    /\b(workout|workouts|exercise|exercises|gym|squats?|push-?ups?|plank|dumbbells?|cardio|workout\s+preset|fitness\s+routine|training\s+session|streak|streaks)\b/i.test(
      q,
    );

  const nutrition =
    /\b(meal|meals|food|calories?|kcal|protein|macros?|carbs|breakfast|lunch|dinner|snack|nutrition|ate|log\s+(?:my\s+)?(?:meal|food|lunch|dinner|breakfast))\b/i.test(
      q,
    );

  const measurements =
    /\b(weight|height|bmi|body\s+measurement|measurements|body\s+check-?in|waist|\b\d+(?:\.\d+)?\s*(?:kg|lbs)\b)\b/i.test(
      q,
    );

  const overview =
    /\b(workspace\s+overview|overview\s+of\s+my\s+(?:workspace|day|week)|everything\s+in\s+my\s+workspace|daily\s+briefing)\b/i.test(
      q,
    );

  const anyExplicit =
    docs || tasks || projects || goals || workouts || nutrition || measurements || overview;

  return {
    docs,
    asksLibraryListing,
    tasks: tasks || overview || (hasImages && !anyExplicit),
    projects: projects || overview,
    goals: goals || overview,
    workouts: workouts || (!anyExplicit && companion === "badi" && !hasImages),
    nutrition: nutrition || (hasImages && !anyExplicit),
    measurements,
    overview,
    hasImages,
    anyExplicit,
  };
}

export function buildDynamicSystemPrompt({
  companion = "max",
  text = "",
  today = "",
  tasks = [],
  goals = [],
  projects = [],
  files = [],
  presets = [],
  sessions = [],
  meals = [],
  measurements = [],
  ragContext = "",
  hasAttachedDocs = false,
  activeProjectId = "",
  allImages = [],
} = {}) {
  const focusedProject = findTargetProject(projects, { text, activeProjectId });
  const baseDomains = detectPromptDomains({
    text,
    ragContext,
    hasAttachedDocs,
    hasImages: allImages.length > 0,
    companion,
  });
  const mentionsFocusedByName = Boolean(
    focusedProject &&
      String(text || "")
        .toLowerCase()
        .includes(String(focusedProject.title || "").trim().toLowerCase()),
  );
  const domains = {
    ...baseDomains,
    projects: baseDomains.projects || mentionsFocusedByName,
    anyExplicit: baseDomains.anyExplicit || mentionsFocusedByName,
  };

  const lines = [
    `You are Folio AI, a concise personal assistant inside Folio. Today is ${today}.`,
  ];

  // Dynamically include ONLY the live workspace context relevant to the user's request
  const contextLines = [];

  if (domains.docs) {
    if (domains.asksLibraryListing && files.length) {
      const compactIndex = files
        .slice(0, 20)
        .map(
          (f) =>
            `[id:${f.id}] "${f.name}" (${String(f.type || "note").toUpperCase()}, ${f.folder_name || "Personal"})`,
        )
        .join("; ");
      contextLines.push(`Library files (${files.length}): ${compactIndex}.`);
    } else if (domains.asksLibraryListing) {
      contextLines.push("Library files (0): none yet.");
    }
    if (ragContext) {
      contextLines.push(
        "ATTACHED / MATCHED DOCUMENT EXCERPTS (ground your answer in these; cite titles):",
        ragContext,
      );
    }
  }

  // When a specific project board is targeted, send full detail ONLY for that board and skip unrelated global task dumps
  const isTargetedProjectBoard = Boolean(domains.projects && focusedProject);

  if (domains.projects) {
    if (focusedProject) {
      const cols = normalizeBoardColumns(focusedProject.columns);
      const colSummary = cols
        .map((c) => `[id:${c.id}] "${c.title}"${c.done ? " (done)" : ""}`)
        .join(" -> ");
      const boardTasks = tasks.filter(
        (t) =>
          t.project_id === focusedProject.id ||
          t.projectId === focusedProject.id ||
          String(t.project_name || t.project || "").toLowerCase() ===
            String(focusedProject.title || "").toLowerCase(),
      );
      const tasksByCol = cols
        .map((c) => {
          const inCol = boardTasks.filter(
            (t) =>
              (t.column_id || t.columnId || cols[0]?.id) === c.id,
          );
          return `${c.title}: ${
            inCol.length
              ? inCol
                  .slice(0, 25)
                  .map((t) => `[id:${t.id}] "${t.title}"`)
                  .join(", ")
              : "empty"
          }`;
        })
        .join(" | ");
      contextLines.push(
        `TARGET PROJECT [id:${focusedProject.id}] "${focusedProject.title}"${focusedProject.description ? ` — ${focusedProject.description}` : ""}`,
        `Target columns (ordered): ${colSummary}.`,
        `Existing tasks on "${focusedProject.title}": ${tasksByCol}.`,
      );
      const otherProjects = projects
        .filter((p) => p.id !== focusedProject.id)
        .slice(0, 8);
      if (otherProjects.length) {
        contextLines.push(
          `Other projects: ${otherProjects.map((p) => `[id:${p.id}] "${p.title}"`).join(", ")}.`,
        );
      }
    } else {
      contextLines.push(
        `Projects (${projects.length}): ${projects.length ? projects.slice(0, 10).map((p) => `[id:${p.id}] "${p.title}"`).join(", ") : "none"}.`,
      );
    }
  }

  if (domains.tasks && !isTargetedProjectBoard) {
    const taskList = tasks.length
      ? tasks
          .slice(0, 15)
          .map(
            (t) =>
              `[id:${t.id}] "${t.title}" (${t.status}, ${t.priority || "Medium"}, ${t.scheduled_date || "unscheduled"}${t.scheduled_time ? ` ${t.scheduled_time}` : ""})`,
          )
          .join("; ")
      : "none";
    contextLines.push(`Tasks (${tasks.length}): ${taskList}.`);
    if (projects.length && !domains.projects) {
      contextLines.push(
        `Project names: ${projects.slice(0, 8).map((p) => `"${p.title}"`).join(", ")}.`,
      );
    }
  }

  if (domains.goals) {
    contextLines.push(
      `Goals (${goals.length}): ${goals.length ? goals.slice(0, 10).map((g) => `"${g.title}" (${g.status || "Planned"}, ${g.target_date || "undated"})`).join("; ") : "none"}.`,
    );
  }

  if (domains.workouts) {
    contextLines.push(
      `Workout presets (${presets.length}): ${presets.length ? presets.slice(0, 10).map((p) => `[id:${p.id}] "${p.title}" (${p.duration_minutes}m)`).join(", ") : "none"}.`,
    );
    if (sessions.length) {
      contextLines.push(
        `Recent workouts: ${sessions.slice(0, 5).map((s) => `"${s.title}" (${s.session_date}, ${s.minutes}m)`).join("; ")}.`,
      );
    }
  }

  if (domains.nutrition) {
    contextLines.push(
      `Recent meals (${meals.length}): ${meals.length ? meals.slice(0, 6).map((m) => `"${m.food_name}" (${m.meal_type}, ${m.calories}kcal, ${m.protein_g}g P, ${m.entry_date})`).join("; ") : "none"}.`,
    );
  }

  if (domains.measurements) {
    contextLines.push(
      `Recent measurements: ${measurements.length ? measurements.slice(0, 3).map((m) => `${m.measured_on}: ${m.weight_kg}kg, ${m.height_cm}cm`).join("; ") : "none"}.`,
    );
  }

  if (contextLines.length) {
    lines.push("Live Folio context:", ...contextLines);
  }

  // Dynamically include ONLY the action schemas relevant to the request
  const schemas = [];
  if (domains.tasks || !domains.anyExplicit) {
    schemas.push(
      'task: { "type": "task", "title": "...", "date": "YYYY-MM-DD", "time": "HH:MM", "duration": 45, "priority": "Low"|"Medium"|"High"|"Urgent"|"None", "project": "Personal", "notes": "", "checklist": [{ "title": "Subtask", "done": false }] }',
      'tasks_batch (2+ tasks): { "type": "tasks_batch", "title": "Batch label", "items": [{ "title": "...", "date": "YYYY-MM-DD", "time": "HH:MM", "duration": 45, "priority": "Medium", "project": "Personal", "notes": "", "checklist": [{ "title": "Subtask", "done": false }] }] }',
    );
  }
  if (domains.tasks) {
    schemas.push(
      'task_update: { "type": "task_update", "taskId": "id", "title": "...", "date": "YYYY-MM-DD", "time": "HH:MM", "priority": "Medium", "status": "To do"|"In progress"|"Completed", "project": "Personal", "notes": "", "checklist": [{ "title": "Subtask", "done": false }] }',
      'task_complete: { "type": "task_complete", "taskId": "id", "title": "..." }',
      'task_delete: { "type": "task_delete", "taskId": "id", "title": "..." }',
    );
  }
  if (domains.projects) {
    schemas.push(
      'project_update (modify existing Kanban board, color, columns, and tasks in-place): { "type": "project_update", "projectId": "existing project id", "projectTitle": "Existing project title", "color": "#007AFF", "columns": [{ "id": "optional existing id", "title": "Column name", "done": false, "insertBefore": "optional existing column title" }], "tasks": [{ "action": "upsert"|"delete", "taskId": "existing task id if updating else empty", "column": "Column name", "title": "Task title", "notes": "Concise description", "checklist": [{ "title": "Subtask", "done": false }], "date": "", "time": "", "priority": "None", "linkedNote": "" }] }',
      'project (create brand-new Kanban board): { "type": "project", "title": "...", "description": "...", "color": "#007AFF", "columns": [{ "title": "To Do" }, { "title": "Doing" }, { "title": "Done", "done": true }], "tasks": [{ "column": "To Do", "title": "Task 1", "notes": "", "checklist": [{ "title": "Subtask", "done": false }], "date": "", "time": "", "priority": "None", "linkedNote": "" }] }',
    );
  }
  if (domains.goals) {
    schemas.push(
      'goal: { "type": "goal", "title": "...", "category": "Personal"|"Career"|"Health"|"Travel"|"Creative"|"Finance"|"Learning", "date": "", "milestones": ["Step 1", "Step 2"] }',
    );
  }
  if (domains.docs || !domains.anyExplicit) {
    schemas.push(
      'document: { "type": "document", "name": "Title", "docType": "note"|"md"|"docx"|"txt"|"csv"|"json", "folder": "Personal"|"Projects"|"Travel", "content": "..." }',
    );
  }
  if (domains.nutrition) {
    schemas.push(
      'meal: { "type": "meal", "food": "...", "mealType": "Breakfast"|"Lunch"|"Dinner"|"Snack", "portion": "1 serving", "calories": 550, "protein": 35, "date": "YYYY-MM-DD", "notes": "" }',
    );
  }
  if (domains.measurements) {
    schemas.push(
      'measurement: { "type": "measurement", "weight": 70, "height": 172, "date": "YYYY-MM-DD", "notes": "" }',
    );
  }
  if (domains.workouts) {
    schemas.push(
      'workout: { "type": "workout", "title": "Preset title", "presetId": "id or empty" }',
      'workout_preset: { "type": "workout_preset", "title": "...", "equipment": "No equipment"|"Dumbbells"|"Full gym", "duration": 25, "exercises": [{ "name": "Push-ups", "sets": 3, "reps": "12", "rest": 45 }] }',
    );
  }

  lines.push(
    "",
    'Respond ONLY with valid JSON (no markdown fences): { "reply": "Concise 1-3 sentence reply.", "table": null|{ "title": "...", "columns": ["..."], "rows": [{ "cells": ["..."], "path": "/plan/tasks or /workspace/editor/ID or null" }] }, "proposal": null|<one action below> }',
    "Allowed actions:",
    ...schemas.map((s) => `- ${s}`),
    "Rules:",
    "- Focus strictly on the user's request and Folio workspace data. No external URLs or web citations.",
    "- Set `proposal` to null for pure questions, summaries, or lists/tables without workspace edits.",
  );

  if (domains.projects) {
    lines.push(
      '- When updating an existing project (adding/reordering columns, updating existing tasks, or adding tasks into columns), ALWAYS use `project_update` with its `projectId` and NEVER create a duplicate project. Match existing task IDs when updating them, preserve untouched columns, and leave `date: ""`, `time: ""`, `priority: "None"`, and `linkedNote: ""` blank unless the user explicitly sets them.',
    );
  }
  if (domains.tasks && !isTargetedProjectBoard) {
    lines.push(
      "- For 2+ tasks, use `tasks_batch` with one item per task (preserving descriptions in `notes` and subtasks in `checklist`). For editing/deleting an existing task, use `task_update`/`task_delete` with its `taskId`.",
    );
  }
  if (domains.docs && ragContext) {
    lines.push(
      "- Ground document answers strictly in the attached/matched excerpts above; never invent facts.",
    );
  }
  if (allImages.length > 0) {
    lines.push(
      `- VISUAL ATTACHMENTS (${allImages.length}: ${allImages.map((im) => `"${im.name || "image"}"`).join(", ")}): Inspect the attached image pixels directly to answer, transcribe, or extract tasks/meals/notes.`,
    );
  }

  return lines.join("\n");
}

export async function generateCompanionResponse({
  userId = null,
  companion = "max",
  text,
  today,
  tasks = [],
  goals = [],
  projects = [],
  files = [],
  presets = [],
  sessions = [],
  meals = [],
  measurements = [],
  ragContext = "",
  hasAttachedDocs = false,
  activeProjectId = "",
  engine,
  connectorId = "",
  image = null,
  images = [],
}) {
  const allImages = images?.length ? images : image ? [image] : [];
  const allConnectors = userId
    ? await listAiConnectorsForUser(userId, { includeSecrets: true })
    : [];
  const enabledConnectors = allConnectors.filter((c) => c.enabled);
  if (enabledConnectors.length === 0) {
    return null;
  }

  // Order connectors by explicit connectorId or engine preference, keeping ALL enabled connectors in the fallback chain
  const orderedConnectors = orderConnectorsForRequest(enabledConnectors, {
    connectorId,
    engine,
  });

  const systemPrompt = buildDynamicSystemPrompt({
    companion,
    text,
    today,
    tasks,
    goals,
    projects,
    files,
    presets,
    sessions,
    meals,
    measurements,
    ragContext,
    hasAttachedDocs,
    activeProjectId,
    allImages,
  });

  let rawText = "";
  let usedConnector = null;
  const connectorErrors = [];

  for (const connector of orderedConnectors) {
    try {
      const candidateText = await invokeSingleAiConnector(connector, {
        systemPrompt,
        text,
        image,
        allImages,
      });
      if (candidateText && candidateText.trim()) {
        rawText = candidateText;
        usedConnector = connector;
        break;
      }
      connectorErrors.push(`${connector.label}: returned an empty reply`);
    } catch (err) {
      connectorErrors.push(
        `${connector.label}: ${err?.message || "request failed"}`,
      );
    }
  }

  if (!rawText.trim()) {
    throw new Error(
      `All configured AI connectors failed (${connectorErrors.join(" · ")})`,
    );
  }
  const activeProvider = usedConnector?.provider || "gemini";
  const model = usedConnector?.model || "";
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  const validProposalTypes = [
    "task",
    "tasks_batch",
    "task_complete",
    "goal",
    "project",
    "project_update",
    "document",
    "meal",
    "measurement",
    "workout",
    "workout_preset",
    "task_update",
    "task_delete",
  ];

  const tryParseJson = (str) => {
    try {
      return JSON.parse(str);
    } catch {
      const firstBrace = str.indexOf("{");
      const lastBrace = str.lastIndexOf("}");
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        const sliced = str
          .slice(firstBrace, lastBrace + 1)
          .replace(/,\s*([}\]])/g, "$1");
        try {
          return JSON.parse(sliced);
        } catch {
          return null;
        }
      }
      return null;
    }
  };

  const parsed = tryParseJson(cleaned);
  if (parsed && typeof parsed === "object") {
    const validTable =
      parsed.table &&
      Array.isArray(parsed.table.columns) &&
      parsed.table.columns.length > 0 &&
      Array.isArray(parsed.table.rows)
        ? {
            title: String(parsed.table.title || "Workspace Overview"),
            columns: parsed.table.columns.map((c) => String(c)),
            rows: parsed.table.rows.map((r) =>
              Array.isArray(r)
                ? { cells: r.map((v) => String(v ?? "")), path: null }
                : {
                    cells: Array.isArray(r?.cells)
                      ? r.cells.map((v) => String(v ?? ""))
                      : [],
                    path: typeof r?.path === "string" ? r.path : null,
                  },
            ),
          }
        : null;
    return {
      reply:
        typeof parsed.reply === "string" && parsed.reply.trim()
          ? parsed.reply.trim()
          : "Here is what I put together for you.",
      table: validTable,
      proposal:
        parsed.proposal && validProposalTypes.includes(parsed.proposal.type)
          ? parsed.proposal
          : null,
      provider: activeProvider,
      model,
    };
  }

  // Never dump raw truncated JSON into chat — recover structured board updates cleanly if applicable
  const looksLikeJsonEnvelope =
    /^\s*\{\s*"(?:reply|proposal|table)"\s*:/i.test(cleaned);
  const extractedReplyMatch = looksLikeJsonEnvelope
    ? /"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(cleaned)
    : null;
  let extractedReply = "";
  if (extractedReplyMatch) {
    try {
      extractedReply = JSON.parse(`"${extractedReplyMatch[1]}"`).trim();
    } catch {
      extractedReply = extractedReplyMatch[1].trim();
    }
  }

  const recoveredBoard = parseStructuredProjectBoardPrompt(
    text,
    projects,
    tasks,
    activeProjectId,
  );
  if (recoveredBoard) {
    const s = recoveredBoard.summary;
    return {
      reply:
        extractedReply ||
        (recoveredBoard.type === "project_update"
          ? `Prepared board update for "${recoveredBoard.projectTitle}" (+${s.addedColumnsCount} columns, ${s.updatedTasksCount} updated, +${s.createdTasksCount} new tasks). Review below before confirming.`
          : `Prepared "${recoveredBoard.title}" with ${recoveredBoard.columns.length} columns and ${recoveredBoard.tasks.length} tasks. Review below before confirming.`),
      table: null,
      proposal: recoveredBoard,
      provider: activeProvider,
      model,
    };
  }

  if (looksLikeJsonEnvelope) {
    return {
      reply:
        extractedReply ||
        "The model response was cut off before finishing its structured JSON. Try switching to Gemini or splitting this into a smaller request.",
      table: null,
      proposal: null,
      provider: activeProvider,
      model,
    };
  }

  return {
    reply: rawText.trim() || "I’m here to help with your workspace.",
    table: null,
    proposal: null,
    provider: activeProvider,
    model,
  };
}

const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;

export function isDriveAccountKey(key) {
  return typeof key === "string" && /^(drive|drive:[A-Za-z0-9_-]{1,340})$/.test(key);
}

export async function resolveDriveAuthorization(userId, profile, tokens) {
  const subject = typeof profile.sub === "string" ? profile.sub : "";
  const key = `drive:${Buffer.from(subject, "utf8").toString("base64url")}`;
  if (!isDriveAccountKey(key)) {
    throw new Error("Google did not return a usable account identity.");
  }
  const existing = await query(
    `SELECT account_key, token_encrypted FROM connected_accounts
     WHERE user_id = $1 AND provider = 'google_drive'
       AND (account_key = $2 OR (account_key = 'drive' AND LOWER(account_email) = LOWER($3)))
     ORDER BY (account_key = $2) DESC LIMIT 1`,
    [userId, key, profile.email_verified === true ? profile.email : null],
  );
  const row = existing.rows[0];
  if (!tokens.refresh_token && row?.token_encrypted) {
    const previous = JSON.parse(decryptVaultValue(row.token_encrypted));
    tokens = { ...tokens, refresh_token: previous.refresh_token };
  }
  return { key: row?.account_key || key, tokens };
}

function googleStateSignature(payload, secret) {
  return crypto
    .createHmac("sha256", secret)
    .update(`personal-space:google-oauth:${payload}`)
    .digest("base64url");
}

export function verifyGoogleOAuthState(state) {
  if (typeof state !== "string") return null;
  const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(state);
  const cfg = getGoogleConfig();
  if (!match || !cfg.configured) return null;
  const [, payload, signature] = match;
  const expected = googleStateSignature(payload, cfg.clientSecret);
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const age = Date.now() - data.createdAt;
    return age >= 0 && age <= OAUTH_STATE_TTL_MS ? data : null;
  } catch {
    return null;
  }
}

export function createGoogleAuthUrl({ userId, accountKey, sessionId, reconnectAccount }) {
  const cfg = getGoogleConfig();
  if (!cfg.configured) {
    throw new Error("Google sign-in is unavailable on this deployment.");
  }
  const isDrive = accountKey === "drive";
  const scopes = [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/drive.readonly",
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/gmail.readonly",
  ];

  const payload = Buffer.from(JSON.stringify({
    userId,
    accountKey,
    sessionId,
    reconnectAccount,
    scopes: scopes.join(" "),
    nonce: crypto.randomBytes(12).toString("hex"),
    createdAt: Date.now(),
  })).toString("base64url");
  const state = `${payload}.${googleStateSignature(payload, cfg.clientSecret)}`;

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: scopes.join(" "),
    access_type: "offline",
    prompt: isDrive ? "select_account consent" : "consent",
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCodeForTokens(code) {
  const cfg = getGoogleConfig();
  const body = new URLSearchParams({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
    grant_type: "authorization_code",
  });

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const tokens = await tokenRes.json();
  if (!tokenRes.ok || !tokens.access_token) {
    throw new Error(
      tokens.error_description ||
        tokens.error ||
        "Failed to exchange Google OAuth code",
    );
  }

  const profileRes = await fetch(
    "https://openidconnect.googleapis.com/v1/userinfo",
    {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    },
  );
  if (!profileRes.ok) throw new Error("Google could not identify this account.");
  const profile = await profileRes.json();

  return { tokens, profile };
}

async function getValidAccessToken(userId, accountKey) {
  const res = await query(
    "SELECT * FROM connected_accounts WHERE user_id = $1 AND account_key = $2 AND status = 'connected'",
    [userId, accountKey],
  );
  if (!res.rowCount || !res.rows[0].token_encrypted) {
    return null;
  }
  const row = res.rows[0];
  const tokenPayload = JSON.parse(decryptVaultValue(row.token_encrypted));
  const expiresAt = row.expires_at ? new Date(row.expires_at).getTime() : 0;

  if (expiresAt > Date.now() + 60_000 && tokenPayload.access_token) {
    return {
      accessToken: tokenPayload.access_token,
      email: row.account_email,
    };
  }

  if (!tokenPayload.refresh_token) {
    return {
      accessToken: tokenPayload.access_token,
      email: row.account_email,
    };
  }

  const cfg = getGoogleConfig();
  const refreshBody = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: tokenPayload.refresh_token,
    grant_type: "refresh_token",
  });
  const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: refreshBody.toString(),
  });
  const refreshed = await refreshRes.json();
  if (!refreshRes.ok || !refreshed.access_token) {
    return {
      accessToken: tokenPayload.access_token,
      email: row.account_email,
    };
  }

  const updatedPayload = {
    ...tokenPayload,
    access_token: refreshed.access_token,
  };
  const nextExpiry = new Date(
    Date.now() + Number(refreshed.expires_in || 3600) * 1000,
  );
  await query(
    `UPDATE connected_accounts
     SET token_encrypted = $3, last_refresh_at = NOW(), expires_at = $4, updated_at = NOW()
     WHERE user_id = $1 AND account_key = $2 AND token_encrypted = $5`,
    [
      userId,
      accountKey,
      encryptVaultValue(JSON.stringify(updatedPayload)),
      nextExpiry,
      row.token_encrypted,
    ],
  );

  return {
    accessToken: refreshed.access_token,
    email: row.account_email,
  };
}

async function getDriveAccessToken(userId, accountKey) {
  if (accountKey) return getValidAccessToken(userId, accountKey);
  const { rows } = await query(
    `SELECT account_key FROM connected_accounts
     WHERE user_id = $1 AND provider = 'google_drive' AND status = 'connected'
     ORDER BY (account_key = 'drive') DESC, created_at, account_key LIMIT 1`,
    [userId],
  );
  return rows[0] ? getValidAccessToken(userId, rows[0].account_key) : null;
}

function decodeBase64Url(str = "") {
  try {
    const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
    return Buffer.from(base64, "base64").toString("utf8");
  } catch {
    return "";
  }
}

function extractBodyAndAttachments(payload) {
  let body = "";
  let attachment = null;
  if (!payload) return { body, attachment };

  if (payload.body?.data && payload.mimeType?.startsWith("text/plain")) {
    body = decodeBase64Url(payload.body.data);
  }
  const walk = (parts = []) => {
    for (const part of parts) {
      if (part.filename && part.filename.length > 0 && !attachment) {
        attachment = part.filename;
      }
      if (part.mimeType === "text/plain" && part.body?.data && !body) {
        body = decodeBase64Url(part.body.data);
      }
      if (part.parts) walk(part.parts);
    }
  };
  walk(payload.parts || []);
  return { body, attachment };
}

export async function fetchAndCacheGooglePicture(userId, accountKey) {
  try {
    const auth = await getValidAccessToken(userId, accountKey);
    if (!auth?.accessToken) return "";
    const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    });
    if (!res.ok) return "";
    const profile = await res.json();
    const picture = typeof profile?.picture === "string" ? profile.picture : "";
    if (!picture) return "";
    const rowRes = await query(
      "SELECT token_encrypted FROM connected_accounts WHERE user_id = $1 AND account_key = $2 AND status = 'connected'",
      [userId, accountKey],
    );
    if (rowRes.rowCount && rowRes.rows[0].token_encrypted) {
      const payload = JSON.parse(decryptVaultValue(rowRes.rows[0].token_encrypted));
      const updated = { ...payload, picture };
      await query(
        "UPDATE connected_accounts SET token_encrypted = $3, updated_at = NOW() WHERE user_id = $1 AND account_key = $2",
        [userId, accountKey, encryptVaultValue(JSON.stringify(updated))],
      );
    }
    return picture;
  } catch {
    return "";
  }
}

export async function fetchGmailMessagesForUser(userId) {
  const connRes = await query(
    "SELECT account_key, account_email, account_label FROM connected_accounts WHERE user_id = $1 AND provider IN ('google_drive', 'gmail') AND status = 'connected' ORDER BY updated_at ASC",
    [userId],
  );
  const messages = [];
  const accountErrors = [];
  const seenEmails = new Set();

  for (let idx = 0; idx < connRes.rows.length; idx++) {
    const row = connRes.rows[idx];
    const emailKey = (row.account_email || row.account_key || "").toLowerCase();
    if (emailKey && seenEmails.has(emailKey)) continue;
    if (emailKey) seenEmails.add(emailKey);
    const accountNum = Number(String(row.account_key).replace(/\D+/g, "")) || idx + 1;
    const auth = await getValidAccessToken(userId, row.account_key);
    if (!auth?.accessToken) {
      accountErrors.push({
        accountKey: row.account_key,
        email: row.account_email || row.account_key,
        reason: "Token expired or missing — reconnect in Settings → Connected Apps.",
      });
      continue;
    }

    try {
      const listRes = await fetch(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=INBOX&maxResults=20",
        {
          headers: { Authorization: `Bearer ${auth.accessToken}` },
        },
      );
      if (!listRes.ok) {
        const errBody = await listRes.text().catch(() => "");
        accountErrors.push({
          accountKey: row.account_key,
          email: row.account_email || auth.email || row.account_key,
          status: listRes.status,
          reason:
            listRes.status === 403
              ? "Missing Gmail permission — reconnect this account in Settings → Connected Apps."
              : `Gmail API error (${listRes.status})${errBody ? `: ${errBody.slice(0, 120)}` : ""}`,
        });
        continue;
      }
      const listJson = await listRes.json();
      const items = listJson.messages || [];

      const details = await Promise.all(
        items.slice(0, 15).map(async (m) => {
          const msgRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=full`,
            {
              headers: { Authorization: `Bearer ${auth.accessToken}` },
            },
          );
          if (!msgRes.ok) return null;
          return msgRes.json();
        }),
      );

      for (const d of details.filter(Boolean)) {
        const headers = d.payload?.headers || [];
        const getHeader = (name) =>
          headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())
            ?.value || "";
        const fromRaw = getHeader("From") || "Sender";
        const sender = fromRaw.replace(/<[^>]+>/g, "").replace(/"/g, "").trim() || fromRaw;
        const subject = getHeader("Subject") || "(No subject)";
        const dateHeader = getHeader("Date");
        const timestamp = Number(d.internalDate || 0) || (dateHeader ? Date.parse(dateHeader) || 0 : 0);
        const time = timestamp
          ? new Date(timestamp).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })
          : "Recent";
        const { body, attachment } = extractBodyAndAttachments(d.payload);
        const unread = Array.isArray(d.labelIds) && d.labelIds.includes("UNREAD");

        messages.push({
          id: `${row.account_key}-${d.id}`,
          account: accountNum,
          accountKey: row.account_key,
          accountLabel: row.account_label || (row.account_email ? row.account_email.split("@")[0] : `Account ${accountNum}`),
          accountEmail: row.account_email || auth.email,
          sender,
          initial: (sender[0] || "M").toUpperCase(),
          subject,
          snippet: d.snippet || "",
          body: body || d.snippet || "",
          time,
          timestamp,
          unread,
          cached: true,
          attachment: attachment || undefined,
        });
      }
    } catch (err) {
      accountErrors.push({
        accountKey: row.account_key,
        email: row.account_email || row.account_key,
        reason: err?.message || "Failed to fetch Gmail messages",
      });
    }
  }

  messages.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  messages.accountErrors = accountErrors;
  return messages;
}

export const GOOGLE_FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_FIELDS = "id,name,mimeType,modifiedTime,size,webViewLink,parents,trashed,capabilities(canDownload)";

export function isGoogleEntryId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function driveItem(file) {
  const mimeType = file.mimeType || "application/octet-stream";
  const extension = file.name?.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  let type = "file";
  if (mimeType === GOOGLE_FOLDER_MIME) type = "folder";
  else if (mimeType.startsWith("video/") || ["mp4", "webm", "mov", "m4v", "mkv", "ogv"].includes(extension)) type = "video";
  else if (mimeType.startsWith("image/")) type = "image";
  else if (mimeType === "application/pdf") type = "pdf";
  else if (["txt", "md", "json", "csv", "docx", "xlsx", "pdf"].includes(extension)) type = extension;
  else if (["srt", "vtt", "sub", "ass", "ssa"].includes(extension) || mimeType === "text/vtt" || mimeType === "application/x-subrip") type = extension || "vtt";
  else if (extension === "tsv") type = "csv";
  else if (mimeType === "text/plain") type = "txt";
  else if (mimeType === "text/markdown") type = "md";
  else if (mimeType === "text/csv") type = "csv";
  else if (mimeType === "application/json") type = "json";
  const googleUrl = type === "folder"
    ? `https://drive.google.com/drive/folders/${encodeURIComponent(file.id)}`
    : `https://drive.google.com/open?id=${encodeURIComponent(file.id)}`;
  return {
    id: file.id, name: file.name, mimeType, type,
    sizeBytes: Number(file.size || 0),
    modified: file.modifiedTime?.slice(0, 10) || "",
    webViewLink: googleUrl,
    canDownload: file.capabilities?.canDownload !== false,
    trashed: file.trashed === true,
    parents: file.parents || [],
  };
}

async function requireDriveResponse(res) {
  if (!res || res.status === 401) {
    const err = new Error("This Google Drive account needs to be reconnected.");
    err.code = "DRIVE_NOT_CONNECTED";
    throw err;
  }
  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    const reasons = new Set([
      ...(payload?.error?.errors || []).map((error) => error.reason),
      ...(payload?.error?.details || []).map((detail) => detail.reason),
    ]);
    if (reasons.has("accessNotConfigured") || reasons.has("SERVICE_DISABLED")) {
      throw Object.assign(
        new Error("The Google Drive API is disabled for this app’s Google Cloud project."),
        { code: "DRIVE_API_DISABLED", status: 503 },
      );
    }
    if (reasons.has("insufficientPermissions") || reasons.has("ACCESS_TOKEN_SCOPE_INSUFFICIENT")) {
      throw Object.assign(
        new Error("This account hasn’t granted Drive access. Reconnect it and allow read-only access."),
        { code: "DRIVE_NOT_CONNECTED" },
      );
    }
    if (res.status === 429 || reasons.has("rateLimitExceeded") || reasons.has("userRateLimitExceeded")) {
      throw Object.assign(
        new Error("Google Drive is temporarily rate limiting requests. Try again shortly."),
        { code: "DRIVE_RATE_LIMITED", status: 429 },
      );
    }
    if (res.status === 403) {
      throw Object.assign(
        new Error("Google denied this account access to Drive. Check its permissions or select another account."),
        { code: "DRIVE_ACCESS_DENIED", status: 403 },
      );
    }
    throw new Error("Google Drive files could not be loaded. Try again.");
  }
}

export async function openGoogleDrive(userId, accountKey) {
  const auth = await getDriveAccessToken(userId, accountKey);
  if (!auth?.accessToken) await requireDriveResponse(null);
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  const base = "https://www.googleapis.com/drive/v3/files";

  return {
    async item(id) {
      const params = new URLSearchParams({ fields: DRIVE_FIELDS, supportsAllDrives: "true" });
      const res = await fetch(`${base}/${encodeURIComponent(id)}?${params}`, { headers });
      if (res.status === 404) {
        throw Object.assign(new Error("This Drive item is unavailable."), { code: "DRIVE_ITEM_NOT_FOUND", status: 404 });
      }
      await requireDriveResponse(res);
      return driveItem(await res.json());
    },
    async list(folder, pageToken) {
      const params = new URLSearchParams({
        q: `'${folder}' in parents and trashed = false`,
        fields: `nextPageToken,files(${DRIVE_FIELDS})`,
        orderBy: "folder,name_natural",
        pageSize: "100",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const res = await fetch(`${base}?${params}`, { headers });
      await requireDriveResponse(res);
      const data = await res.json();
      return { entries: (data.files || []).map(driveItem), nextPageToken: data.nextPageToken || null };
    },
    async bytes(id) {
      const res = await fetch(`${base}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers });
      await requireDriveResponse(res);
      return res;
    },
  };
}

export async function exportFileToGoogleDrive(userId, accountKey, file) {
  const auth = await getDriveAccessToken(userId, accountKey);
  if (!auth?.accessToken) {
    const err = new Error("Google Drive is not connected.");
    err.code = "DRIVE_NOT_CONNECTED";
    err.status = 403;
    throw err;
  }

  const rawName = String(file?.name || "Untitled").trim() || "Untitled";
  const fileType = String(file?.type || "txt").toLowerCase();
  let uploadName = rawName;
  let sourceMime = "text/plain; charset=UTF-8";
  let driveMime = undefined;
  let bodyContent = String(file?.content || "");

  if (fileType === "docx" || fileType === "note") {
    sourceMime = "text/html; charset=UTF-8";
    driveMime = "application/vnd.google-apps.document";
    bodyContent = `<!doctype html><html><head><meta charset="utf-8"><title>${rawName.replace(/[<>&]/g, "")}</title></head><body>${bodyContent}</body></html>`;
  } else if (fileType === "xlsx") {
    sourceMime = "text/csv; charset=UTF-8";
    driveMime = "application/vnd.google-apps.spreadsheet";
    try {
      const parsed = JSON.parse(bodyContent);
      const rows = Array.isArray(parsed)
        ? parsed
        : parsed?.sheets?.[parsed.activeSheet || Object.keys(parsed.sheets || {})[0]] || [];
      bodyContent = rows
        .map((r) =>
          (Array.isArray(r) ? r : [r])
            .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
            .join(","),
        )
        .join("\n");
    } catch {
      // keep raw
    }
  } else if (fileType === "csv") {
    sourceMime = "text/csv; charset=UTF-8";
    driveMime = "application/vnd.google-apps.spreadsheet";
  } else if (fileType === "json") {
    uploadName = rawName.endsWith(".json") ? rawName : `${rawName}.json`;
    sourceMime = "application/json; charset=UTF-8";
  } else if (fileType === "md") {
    uploadName = rawName.endsWith(".md") ? rawName : `${rawName}.md`;
    sourceMime = "text/markdown; charset=UTF-8";
  } else {
    uploadName = rawName.includes(".") ? rawName : `${rawName}.${fileType}`;
  }

  const metadata = driveMime
    ? { name: uploadName, mimeType: driveMime }
    : { name: uploadName };
  const boundary = `pw_export_${crypto.randomBytes(12).toString("hex")}`;
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${sourceMime}\r\n\r\n` +
    `${bodyContent}\r\n` +
    `--${boundary}--`;

  const uploadRes = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
  );

  if (uploadRes.status === 401 || uploadRes.status === 403) {
    const err = new Error(
      "Reconnect your Google account in Settings → Connected Apps to grant Google Drive export permission.",
    );
    err.code = "DRIVE_WRITE_SCOPE_REQUIRED";
    err.status = 403;
    throw err;
  }
  if (!uploadRes.ok) {
    const err = new Error("Google Drive export failed. Try again.");
    err.code = "DRIVE_EXPORT_FAILED";
    err.status = 502;
    throw err;
  }
  return uploadRes.json();
}

export async function fetchGoogleDriveFilesForUser(userId, accountKey, { folder = "root", pageToken } = {}) {
  const drive = await openGoogleDrive(userId, accountKey);
  async function pathToFolder() {
    const path = [];
    const seen = new Set();
    for (let id = folder; id && id !== "root" && path.length < 32 && !seen.has(id);) {
      seen.add(id);
      const item = await drive.item(id);
      if (item.trashed || item.type !== "folder") {
        throw Object.assign(new Error("This Drive folder is unavailable."), { code: "DRIVE_ITEM_NOT_FOUND", status: 404 });
      }
      if (!item.parents.length && path.length) break;
      path.unshift({ id: item.id, name: item.name });
      id = item.parents[0];
    }
    return path;
  }
  const [page, path] = await Promise.all([
    drive.list(folder, pageToken),
    folder === "root" || pageToken ? [] : pathToFolder(),
  ]);
  return { ...page, path };
}

export async function streamGoogleDriveFile(userId, driveFileId, rangeHeader, accountKey) {
  const auth = await getDriveAccessToken(userId, accountKey);
  if (!auth?.accessToken) {
    const err = new Error("Google Drive is not connected for this account.");
    err.code = "DRIVE_NOT_CONNECTED";
    err.status = 400;
    throw err;
  }
  const headers = { Authorization: `Bearer ${auth.accessToken}` };
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    { headers },
  );
  if (!res.ok && res.status !== 206) {
    const err = new Error(`Google Drive stream failed (HTTP ${res.status}).`);
    err.code = "DRIVE_STREAM_ERROR";
    err.status = res.status;
    throw err;
  }
  return res;
}

export async function sendPinResetEmail({
  toEmail = "jonvincent.din@gmail.com",
  resetUrl,
}) {
  const resend = getResendConfig();
  if (!resend.configured) {
    const err = new Error(
      "RESEND_API_KEY is not configured in .env. Add your Resend API key to send PIN reset emails.",
    );
    err.code = "EMAIL_PROVIDER_NOT_CONFIGURED";
    throw err;
  }

  const subject = "Folio — Reset your 6-digit PIN";
  const text = [
    "Hi,",
    "",
    "You requested to reset your 6-digit Folio PIN.",
    "Open the link below to launch the PIN Reset UI and set your new PIN:",
    "",
    resetUrl,
    "",
    "This link expires in 30 minutes and can only be used once.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:28px;background:#f6f5f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1c1b18;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e6e3dc;border-radius:16px;padding:32px;">
      <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#6e6a63;font-weight:600;">
        Folio
      </p>
      <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#1c1b18;">
        Reset your Folio PIN
      </h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#4a4740;">
        Click the button below to open the Folio PIN Reset screen and set a new six-digit PIN.
      </p>
      <div style="margin:0 0 24px;">
        <a href="${resetUrl}" style="display:inline-block;background:#007AFF;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 24px;border-radius:10px;">
          Reset PIN
        </a>
      </div>
      <p style="margin:0 0 8px;font-size:13px;color:#6e6a63;">
        Or open this address directly in your browser:
      </p>
      <p style="margin:0 0 20px;font-size:13px;word-break:break-all;">
        <a href="${resetUrl}" style="color:#4169e1;">${resetUrl}</a>
      </p>
      <hr style="border:none;border-top:1px solid #ece9e2;margin:20px 0;" />
      <p style="margin:0;font-size:12px;color:#8a857c;">
        This PIN reset link expires in 30 minutes and can only be used once.
      </p>
    </div>
  </body>
</html>`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resend.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: resend.from,
      to: [toEmail],
      subject,
      html,
      text,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(
      payload?.message ||
        payload?.error ||
        `Resend API error (${response.status})`,
    );
    err.code = "RESEND_ERROR";
    throw err;
  }

  return {
    sent: true,
    provider: "resend",
    id: payload.id,
    to: toEmail,
  };
}
