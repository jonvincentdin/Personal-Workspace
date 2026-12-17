import crypto from "node:crypto";
import { query } from "../db/pool.js";
import { createMcpToken, hashMcpToken } from "./mcpServer.js";

let oauthTablesReady = false;

export async function ensureMcpOAuthTables() {
  if (oauthTablesReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS mcp_oauth_clients (
      client_id TEXT PRIMARY KEY,
      client_secret_hash TEXT,
      client_name TEXT NOT NULL DEFAULT 'MCP Client',
      redirect_uris JSONB NOT NULL DEFAULT '[]'::jsonb,
      token_endpoint_auth_method TEXT NOT NULL DEFAULT 'none',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS mcp_oauth_codes (
      code_hash TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES mcp_oauth_clients(client_id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      redirect_uri TEXT NOT NULL,
      code_challenge TEXT NOT NULL DEFAULT '',
      code_challenge_method TEXT NOT NULL DEFAULT 'S256',
      scope TEXT NOT NULL DEFAULT 'mcp:read mcp:write',
      resource TEXT NOT NULL DEFAULT '',
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS mcp_oauth_refresh_tokens (
      token_hash TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES mcp_oauth_clients(client_id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scope TEXT NOT NULL DEFAULT 'read_write',
      token_name TEXT NOT NULL DEFAULT 'OAuth MCP Client',
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  oauthTablesReady = true;
}

export function resolvePublicOrigin(req) {
  const proto = String(
    req.headers["x-forwarded-proto"] || req.protocol || "https",
  )
    .split(",")[0]
    .trim();
  const host = String(
    req.headers["x-forwarded-host"] || req.get("host") || "localhost:3001",
  )
    .split(",")[0]
    .trim();
  return `${proto}://${host}`;
}

export function buildProtectedResourceMetadata(origin) {
  return {
    resource: `${origin}/api/v1/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
    scopes_supported: ["mcp:read", "mcp:write"],
    resource_name: "Folio Personal Workspace MCP",
  };
}

export function buildAuthorizationServerMetadata(origin) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/api/v1/mcp/oauth/authorize`,
    token_endpoint: `${origin}/api/v1/mcp/oauth/token`,
    registration_endpoint: `${origin}/api/v1/mcp/oauth/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: [
      "none",
      "client_secret_post",
      "client_secret_basic",
    ],
    scopes_supported: ["mcp:read", "mcp:write"],
  };
}

function isValidRedirectUri(uri) {
  try {
    const u = new URL(String(uri || ""));
    if (u.protocol === "https:") return true;
    if (
      u.protocol === "http:" &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function registerOAuthClient(body = {}) {
  await ensureMcpOAuthTables();
  const rawUris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  const redirectUris = rawUris
    .map((u) => String(u || "").trim())
    .filter(isValidRedirectUri);
  if (redirectUris.length === 0) {
    const err = new Error("At least one valid HTTPS (or localhost) redirect_uri is required.");
    err.status = 400;
    err.oauthError = "invalid_redirect_uri";
    throw err;
  }

  const clientName =
    String(body.client_name || "External AI Client").trim().slice(0, 80) ||
    "External AI Client";
  const authMethod = [
    "none",
    "client_secret_post",
    "client_secret_basic",
  ].includes(body.token_endpoint_auth_method)
    ? body.token_endpoint_auth_method
    : "none";

  const clientId = `flio_client_${crypto.randomBytes(16).toString("base64url")}`;
  const rawSecret =
    authMethod === "none"
      ? null
      : `flio_secret_${crypto.randomBytes(24).toString("base64url")}`;
  const secretHash = rawSecret ? hashMcpToken(rawSecret) : null;

  await query(
    `INSERT INTO mcp_oauth_clients (client_id, client_secret_hash, client_name, redirect_uris, token_endpoint_auth_method)
     VALUES ($1,$2,$3,$4,$5)`,
    [clientId, secretHash, clientName, JSON.stringify(redirectUris), authMethod],
  );

  const nowSec = Math.floor(Date.now() / 1000);
  return {
    client_id: clientId,
    ...(rawSecret ? { client_secret: rawSecret, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: nowSec,
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: authMethod,
  };
}

export async function getRegisteredOAuthClient(clientId) {
  await ensureMcpOAuthTables();
  const cleanId = String(clientId || "").trim();
  if (!cleanId) return null;
  const res = await query(
    "SELECT * FROM mcp_oauth_clients WHERE client_id = $1 LIMIT 1",
    [cleanId],
  );
  if (!res.rowCount) return null;
  const row = res.rows[0];
  return {
    clientId: row.client_id,
    clientSecretHash: row.client_secret_hash || null,
    clientName: row.client_name || "External AI Client",
    redirectUris: Array.isArray(row.redirect_uris) ? row.redirect_uris : [],
    tokenEndpointAuthMethod: row.token_endpoint_auth_method || "none",
  };
}

export function resolveOAuthScopeToInternal(scopeStr = "") {
  const tokens = String(scopeStr || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.includes("read") && !tokens.includes("mcp:write") && !tokens.includes("write") && !tokens.includes("read_write")) {
    return "read";
  }
  if (tokens.length === 1 && tokens[0] === "mcp:read") {
    return "read";
  }
  return "read_write";
}

export async function issueOAuthAuthorizationCode({
  clientId,
  userId,
  redirectUri,
  codeChallenge = "",
  codeChallengeMethod = "S256",
  scope = "mcp:read mcp:write",
  resource = "",
}) {
  await ensureMcpOAuthTables();
  const rawCode = `flio_code_${crypto.randomBytes(24).toString("base64url")}`;
  const codeHash = hashMcpToken(rawCode);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  await query(
    `INSERT INTO mcp_oauth_codes (
      code_hash, client_id, user_id, redirect_uri, code_challenge,
      code_challenge_method, scope, resource, expires_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      codeHash,
      clientId,
      userId,
      redirectUri,
      String(codeChallenge || ""),
      String(codeChallengeMethod || "S256"),
      String(scope || "mcp:read mcp:write"),
      String(resource || ""),
      expiresAt,
    ],
  );
  return rawCode;
}

function verifyPkceS256(verifier, challenge) {
  if (!challenge) return true;
  if (!verifier) return false;
  const computed = crypto
    .createHash("sha256")
    .update(String(verifier))
    .digest("base64url");
  const a = Buffer.from(computed);
  const b = Buffer.from(String(challenge));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function parseClientBasicAuth(authHeader) {
  const raw = String(authHeader || "").trim();
  const match = /^Basic\s+(.+)$/i.exec(raw);
  if (!match) return { clientId: "", clientSecret: "" };
  try {
    const decoded = Buffer.from(match[1], "base64").toString("utf8");
    const idx = decoded.indexOf(":");
    if (idx < 0) return { clientId: decoded, clientSecret: "" };
    return {
      clientId: decodeURIComponent(decoded.slice(0, idx)),
      clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
    };
  } catch {
    return { clientId: "", clientSecret: "" };
  }
}

function assertClientSecret(client, providedSecret) {
  if (!client.clientSecretHash) return;
  const providedHash = hashMcpToken(String(providedSecret || ""));
  const a = Buffer.from(client.clientSecretHash, "hex");
  const b = Buffer.from(providedHash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    const err = new Error("Invalid client_secret.");
    err.status = 401;
    err.oauthError = "invalid_client";
    throw err;
  }
}

export async function exchangeOAuthCode({
  code,
  clientId,
  clientSecret = "",
  redirectUri = "",
  codeVerifier = "",
}) {
  await ensureMcpOAuthTables();
  const cleanCode = String(code || "").trim();
  if (!cleanCode) {
    const err = new Error("Missing authorization code.");
    err.status = 400;
    err.oauthError = "invalid_request";
    throw err;
  }

  const codeHash = hashMcpToken(cleanCode);
  const codeRes = await query(
    `UPDATE mcp_oauth_codes
     SET used_at = NOW()
     WHERE code_hash = $1 AND used_at IS NULL AND expires_at > NOW()
     RETURNING *`,
    [codeHash],
  );
  if (!codeRes.rowCount) {
    const err = new Error("Authorization code is invalid, expired, or already used.");
    err.status = 400;
    err.oauthError = "invalid_grant";
    throw err;
  }
  const row = codeRes.rows[0];

  const resolvedClientId = String(clientId || row.client_id).trim();
  if (resolvedClientId !== row.client_id) {
    const err = new Error("client_id does not match authorization code.");
    err.status = 400;
    err.oauthError = "invalid_grant";
    throw err;
  }
  if (redirectUri && String(redirectUri).trim() !== row.redirect_uri) {
    const err = new Error("redirect_uri does not match authorization code.");
    err.status = 400;
    err.oauthError = "invalid_grant";
    throw err;
  }

  const client = await getRegisteredOAuthClient(row.client_id);
  if (!client) {
    const err = new Error("Unknown OAuth client.");
    err.status = 401;
    err.oauthError = "invalid_client";
    throw err;
  }
  assertClientSecret(client, clientSecret);

  if (row.code_challenge && !verifyPkceS256(codeVerifier, row.code_challenge)) {
    const err = new Error("PKCE code_verifier verification failed.");
    err.status = 400;
    err.oauthError = "invalid_grant";
    throw err;
  }

  const internalScope = resolveOAuthScopeToInternal(row.scope);
  const tokenName = `${client.clientName} (OAuth)`;
  const issued = await createMcpToken(row.user_id, {
    name: tokenName,
    scope: internalScope,
  });

  const rawRefresh = `flio_rt_${crypto.randomBytes(24).toString("base64url")}`;
  const refreshExpires = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  await query(
    `INSERT INTO mcp_oauth_refresh_tokens (token_hash, client_id, user_id, scope, token_name, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      hashMcpToken(rawRefresh),
      client.clientId,
      row.user_id,
      internalScope,
      tokenName,
      refreshExpires,
    ],
  );

  return {
    access_token: issued.token,
    token_type: "Bearer",
    expires_in: 30 * 24 * 60 * 60,
    refresh_token: rawRefresh,
    scope: internalScope === "read" ? "mcp:read" : "mcp:read mcp:write",
  };
}

export async function exchangeOAuthRefreshToken({
  refreshToken,
  clientId = "",
  clientSecret = "",
}) {
  await ensureMcpOAuthTables();
  const cleanRt = String(refreshToken || "").trim();
  if (!cleanRt) {
    const err = new Error("Missing refresh_token.");
    err.status = 400;
    err.oauthError = "invalid_request";
    throw err;
  }

  const rtRes = await query(
    `SELECT * FROM mcp_oauth_refresh_tokens
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW()
     LIMIT 1`,
    [hashMcpToken(cleanRt)],
  );
  if (!rtRes.rowCount) {
    const err = new Error("Refresh token is invalid or expired.");
    err.status = 400;
    err.oauthError = "invalid_grant";
    throw err;
  }
  const rtRow = rtRes.rows[0];
  if (clientId && clientId !== rtRow.client_id) {
    const err = new Error("client_id does not match refresh token.");
    err.status = 400;
    err.oauthError = "invalid_grant";
    throw err;
  }
  const client = await getRegisteredOAuthClient(rtRow.client_id);
  if (!client) {
    const err = new Error("Unknown OAuth client.");
    err.status = 401;
    err.oauthError = "invalid_client";
    throw err;
  }
  assertClientSecret(client, clientSecret);

  const issued = await createMcpToken(rtRow.user_id, {
    name: rtRow.token_name,
    scope: rtRow.scope === "read" ? "read" : "read_write",
  });

  return {
    access_token: issued.token,
    token_type: "Bearer",
    expires_in: 30 * 24 * 60 * 60,
    refresh_token: cleanRt,
    scope: rtRow.scope === "read" ? "mcp:read" : "mcp:read mcp:write",
  };
}

function escapeAttr(val) {
  return String(val || "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function renderOAuthAuthorizeHtml({
  clientName,
  clientId,
  redirectUri,
  state = "",
  scope = "mcp:read mcp:write",
  codeChallenge = "",
  codeChallengeMethod = "S256",
  resource = "",
  signedInUser = null,
  error = "",
}) {
  const defaultPerm = resolveOAuthScopeToInternal(scope);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Authorize ${escapeAttr(clientName)} · Folio</title>
  <style>
    :root { color-scheme: dark light; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif;
      background: #111215; color: #f4f5f7;
    }
    .card {
      width: min(440px, 100%); padding: 24px; border-radius: 16px;
      background: #191b20; border: 1px solid rgba(255,255,255,0.12);
      box-shadow: 0 24px 60px rgba(0,0,0,0.45);
    }
    .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; font-weight: 700; font-size: 15px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: #0a84ff; }
    h1 { margin: 0 0 6px; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
    p { margin: 0 0 14px; font-size: 13.5px; line-height: 1.5; color: #949ba8; }
    .pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px;
      border-radius: 999px; font-size: 12px; font-weight: 600;
      background: rgba(52, 211, 153, 0.14); color: #34d399; margin-bottom: 16px;
    }
    .box {
      padding: 12px; border-radius: 10px; background: #22252c;
      border: 1px solid rgba(255,255,255,0.08); margin-bottom: 14px; font-size: 13px;
    }
    .box ul { margin: 6px 0 0; padding-left: 18px; color: #cbd2de; }
    .box li { margin: 3px 0; }
    label { display: block; font-size: 12px; font-weight: 600; color: #949ba8; margin: 10px 0 5px; }
    input, select {
      width: 100%; height: 38px; padding: 0 11px; border-radius: 8px;
      border: 1px solid rgba(255,255,255,0.14); background: #22252c; color: #f4f5f7; font-size: 13.5px;
    }
    .err {
      padding: 10px 12px; border-radius: 8px; margin-bottom: 12px; font-size: 13px;
      background: rgba(255, 90, 95, 0.14); border: 1px solid rgba(255, 90, 95, 0.35); color: #ff8084;
    }
    .actions { display: flex; gap: 10px; margin-top: 18px; }
    button {
      flex: 1; height: 38px; border-radius: 8px; font-size: 13.5px; font-weight: 600; cursor: pointer; border: 0;
    }
    .primary { background: #0a84ff; color: #fff; }
    .secondary { background: #262932; color: #d0d5df; border: 1px solid rgba(255,255,255,0.12); }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand"><span class="dot"></span> Folio MCP Authorization</div>
    <h1>Connect ${escapeAttr(clientName)}</h1>
    <p><strong>${escapeAttr(clientName)}</strong> wants to connect to your Folio workspace via MCP.</p>
    <div class="pill">Private Vault is permanently excluded</div>
    <div class="box">
      <strong>Allowed workspace tools:</strong>
      <ul>
        <li>Tasks, Today schedule &amp; Kanban project boards</li>
        <li>Goals, milestones &amp; achievements</li>
        <li>Library documents (.note, .docx, .xlsx, .md, .csv, .json)</li>
        <li>Lifestyle meals, workouts &amp; measurements</li>
      </ul>
    </div>
    ${error ? `<div class="err">${escapeAttr(error)}</div>` : ""}
    <form method="POST" action="/api/v1/mcp/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeAttr(clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeAttr(redirectUri)}" />
      <input type="hidden" name="state" value="${escapeAttr(state)}" />
      <input type="hidden" name="code_challenge" value="${escapeAttr(codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeAttr(codeChallengeMethod)}" />
      <input type="hidden" name="resource" value="${escapeAttr(resource)}" />
      ${
        signedInUser
          ? `<p>Signed in as <strong>${escapeAttr(signedInUser.display_name || signedInUser.email)}</strong> (${escapeAttr(signedInUser.email)}).</p>`
          : `<label for="email">Folio account email</label>
             <input id="email" name="email" type="email" required autocomplete="username" placeholder="you@example.com" />
             <label for="password">Folio password</label>
             <input id="password" name="password" type="password" required autocomplete="current-password" />`
      }
      <label for="permission">Permission scope</label>
      <select id="permission" name="permission">
        <option value="read_write"${defaultPerm === "read_write" ? " selected" : ""}>Read &amp; Write (add/edit tasks, boards, docs)</option>
        <option value="read"${defaultPerm === "read" ? " selected" : ""}>Read-Only (inspect workspace only)</option>
      </select>
      <div class="actions">
        <button class="secondary" type="submit" name="decision" value="deny">Cancel</button>
        <button class="primary" type="submit" name="decision" value="approve">Approve &amp; Connect</button>
      </div>
    </form>
  </main>
</body>
</html>`;
}
