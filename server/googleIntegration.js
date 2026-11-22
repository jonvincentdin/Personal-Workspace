import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { query } from "../db/pool.js";
import { encryptVaultValue, decryptVaultValue } from "./crypto.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, "../.env");
const serverEnvPath = path.resolve(__dirname, ".env");

export function reloadEnv() {
  const prevNodeEnv = process.env.NODE_ENV;
  dotenv.config({ path: serverEnvPath, override: true, quiet: true });
  dotenv.config({ path: rootEnvPath, override: true, quiet: true });
  if (prevNodeEnv === "test" || process.env.VITEST) {
    process.env.NODE_ENV = "test";
  }
}

export function getGoogleConfig() {
  reloadEnv();
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const redirectUri = (
    process.env.GOOGLE_REDIRECT_URI ||
    "http://localhost:3001/api/v1/integrations/google/callback"
  ).trim();
  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret && !clientId.includes("<")),
  };
}

export function getResendConfig() {
  reloadEnv();
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const from = (
    process.env.RESEND_FROM || "Personal Workspace <onboarding@resend.dev>"
  ).trim();
  return {
    apiKey,
    from,
    configured: Boolean(apiKey && !apiKey.includes("<")),
  };
}

export function saveGoogleCredentialsToEnv({
  clientId,
  clientSecret,
  redirectUri = "http://localhost:3001/api/v1/integrations/google/callback",
}) {
  const cleanId = String(clientId || "").trim();
  const cleanSecret = String(clientSecret || "").trim();
  const cleanRedirect = String(redirectUri || "").trim();

  const upsertEnvFile = (filePath) => {
    if (!fs.existsSync(filePath)) return;
    let content = fs.readFileSync(filePath, "utf8");
    const setKey = (key, val) => {
      const regex = new RegExp(`^${key}=.*$`, "m");
      const line = `${key}="${val.replace(/"/g, "")}"`;
      if (regex.test(content)) {
        content = content.replace(regex, line);
      } else {
        content = content.trimEnd() + `\n${line}\n`;
      }
    };
    setKey("GOOGLE_CLIENT_ID", cleanId);
    setKey("GOOGLE_CLIENT_SECRET", cleanSecret);
    setKey("GOOGLE_REDIRECT_URI", cleanRedirect);
    fs.writeFileSync(filePath, content, "utf8");
  };

  upsertEnvFile(rootEnvPath);
  upsertEnvFile(serverEnvPath);
  process.env.GOOGLE_CLIENT_ID = cleanId;
  process.env.GOOGLE_CLIENT_SECRET = cleanSecret;
  process.env.GOOGLE_REDIRECT_URI = cleanRedirect;
}

const pendingStates = new Map();

export function createGoogleAuthUrl({ userId, accountKey }) {
  const cfg = getGoogleConfig();
  if (!cfg.configured) {
    throw new Error(
      "Google OAuth is not configured. Provide GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env or Settings -> Connected Apps.",
    );
  }
  const isDrive = accountKey === "drive";
  const scopes = isDrive
    ? [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/drive.readonly",
      ]
    : [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/gmail.readonly",
      ];

  const state = crypto.randomBytes(24).toString("hex");
  pendingStates.set(state, {
    userId,
    accountKey,
    scopes: scopes.join(" "),
    createdAt: Date.now(),
  });

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: scopes.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function consumeOAuthState(state) {
  const data = pendingStates.get(state);
  if (!data) return null;
  pendingStates.delete(state);
  if (Date.now() - data.createdAt > 15 * 60 * 1000) return null;
  return data;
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
    "https://www.googleapis.com/oauth2/v2/userinfo",
    {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    },
  );
  const profile = await profileRes.json().catch(() => ({}));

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
     WHERE user_id = $1 AND account_key = $2`,
    [
      userId,
      accountKey,
      encryptVaultValue(JSON.stringify(updatedPayload)),
      nextExpiry,
    ],
  );

  return {
    accessToken: refreshed.access_token,
    email: row.account_email,
  };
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

export async function fetchGmailMessagesForUser(userId) {
  const connRes = await query(
    "SELECT account_key, account_email FROM connected_accounts WHERE user_id = $1 AND provider = 'gmail' AND status = 'connected'",
    [userId],
  );
  const messages = [];

  for (const row of connRes.rows) {
    const accountNum = Number(row.account_key.replace("gmail", "")) || 1;
    const auth = await getValidAccessToken(userId, row.account_key);
    if (!auth?.accessToken) continue;

    try {
      const listRes = await fetch(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=12",
        {
          headers: { Authorization: `Bearer ${auth.accessToken}` },
        },
      );
      if (!listRes.ok) continue;
      const listJson = await listRes.json();
      const items = listJson.messages || [];

      const details = await Promise.all(
        items.slice(0, 10).map(async (m) => {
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
        const time = dateHeader
          ? new Date(dateHeader).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })
          : "Recent";
        const { body, attachment } = extractBodyAndAttachments(d.payload);
        const unread = Array.isArray(d.labelIds) && d.labelIds.includes("UNREAD");

        messages.push({
          id: `${row.account_key}-${d.id}`,
          account: accountNum,
          accountEmail: row.account_email || auth.email,
          sender,
          initial: (sender[0] || "M").toUpperCase(),
          subject,
          snippet: d.snippet || "",
          body: body || d.snippet || "",
          time,
          unread,
          cached: true,
          attachment: attachment || undefined,
        });
      }
    } catch {
      // Continue other accounts if one fails
    }
  }

  return messages;
}

export async function fetchGoogleDriveFilesForUser(userId) {
  const auth = await getValidAccessToken(userId, "drive");
  if (!auth?.accessToken) return [];

  const res = await fetch(
    "https://www.googleapis.com/drive/v3/files?pageSize=20&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)",
    {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    },
  );
  if (!res.ok) return [];
  const json = await res.json();
  return (json.files || []).map((f) => {
    const mime = f.mimeType || "";
    const type =
      mime.includes("spreadsheet") || f.name?.endsWith(".xlsx")
        ? "xlsx"
        : mime.includes("csv") || f.name?.endsWith(".csv")
          ? "csv"
          : mime.includes("pdf") || f.name?.endsWith(".pdf")
            ? "pdf"
            : mime.includes("image")
              ? "image"
              : mime.includes("json")
                ? "json"
                : mime.includes("markdown") || f.name?.endsWith(".md")
                  ? "md"
                  : mime.includes("plain") || f.name?.endsWith(".txt")
                    ? "txt"
                    : "docx";
    return {
      id: f.id,
      name: f.name,
      mimeType: mime,
      type,
      modified: f.modifiedTime ? f.modifiedTime.slice(0, 10) : "",
      webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
    };
  });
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

  const subject = "Personal Workspace — Reset your 6-digit PIN";
  const text = [
    "Hi Jon,",
    "",
    "You requested to reset your 6-digit Personal Workspace PIN.",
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
        Personal Workspace
      </p>
      <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#1c1b18;">
        Reset your workspace PIN
      </h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#4a4740;">
        Click the button below to open the Personal Workspace PIN Reset UI and set a new six-digit PIN.
      </p>
      <div style="margin:0 0 24px;">
        <a href="${resetUrl}" style="display:inline-block;background:#4169e1;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 24px;border-radius:10px;">
          Reset Workspace PIN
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
