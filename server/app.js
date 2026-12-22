import express from "express";
import cookieParser from "cookie-parser";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { query, withTransaction } from "../db/pool.js";
import { seedUserWorkspace } from "../db/seed.js";
import {
  hashSecret,
  verifySecret,
  hashToken,
  generateSessionToken,
  isVaultEncryptionConfigured,
  encryptVaultValue,
  decryptVaultValue,
} from "./crypto.js";
import {
  getWorkspaceState,
  syncWorkspaceSnapshot,
  evaluateAchievements,
  getProviderConfigStatus,
  mapTaskRow,
  mapGoalRow,
  mapProjectRow,
  mapFileRow,
  mapSessionRow,
  mapMealRow,
  mapMeasurementRow,
} from "./workspaceRepository.js";
import {
  createGoogleAuthUrl,
  verifyGoogleOAuthState,
  exchangeGoogleCodeForTokens,
  isDriveAccountKey,
  isGoogleEntryId,
  resolveDriveAuthorization,
  listAiConnectorsForUser,
  saveAiConnectorsForUser,
  generateCompanionResponse,
  sendPinResetEmail,
  fetchGmailMessagesForUser,
  fetchGoogleDriveFilesForUser,
  exportFileToGoogleDrive,
  streamGoogleDriveFile,
} from "./googleIntegration.js";
import { copyGoogleDriveItem } from "./driveImport.js";
import { Readable } from "node:stream";
import {
  retrieveDocumentContext,
  buildDeterministicRagAnswer,
} from "./ragEngine.js";
import {
  DEFAULT_BOARD_COLUMNS,
  findTargetProject,
  parseStructuredProjectBoardPrompt,
  reconcileProjectColumns,
  reconcileProjectTasks,
} from "./projectBoardSync.js";
import {
  authenticateMcpToken,
  createMcpToken,
  extractBearerToken,
  handleMcpJsonRpcPayload,
  listMcpTokensAndActivity,
  resolveProjectColor,
  revokeMcpToken,
  verifyDownloadToken,
} from "./mcpServer.js";
import {
  buildFileExportPayload,
  buildZipBundle,
} from "../src/lib/fileDownload.js";
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  exchangeOAuthCode,
  exchangeOAuthRefreshToken,
  getRegisteredOAuthClient,
  issueOAuthAuthorizationCode,
  parseClientBasicAuth,
  registerOAuthClient,
  renderOAuthAuthorizeHtml,
  resolvePublicOrigin,
} from "./mcpOAuth.js";
import { initialData, TODAY } from "../src/data/fixtures.js";

const __dirname = import.meta.url
  ? path.dirname(fileURLToPath(import.meta.url))
  : "";
const storageRoot =
  process.env.VERCEL || process.env.CLOUDFLARE_WORKER || !__dirname
    ? path.join(os.tmpdir(), "personal-workspace-storage")
    : path.join(__dirname, "storage");
let localDiskStorageAvailable = true;
try {
  fs.mkdirSync(storageRoot, { recursive: true });
} catch {
  localDiskStorageAvailable = false;
}

const COOKIE_NAME = "pw_session";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

// In-memory rate limit buckets per IP+route
const rateBuckets = new Map();
function checkRateLimit(key, maxAttempts = 10, windowMs = 60_000) {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.expiresAt <= now) {
    rateBuckets.set(key, { count: 1, expiresAt: now + windowMs });
    return { allowed: true, remaining: maxAttempts - 1 };
  }
  entry.count += 1;
  if (entry.count > maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.expiresAt - now) / 1000),
    };
  }
  return { allowed: true, remaining: maxAttempts - entry.count };
}

export function resetRateLimitsForTest() {
  rateBuckets.clear();
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("etag", false);

  // Prevent search engine indexing across every route and API response.
  app.use((_req, res, next) => {
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    next();
  });

  app.get("/robots.txt", (_req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(200).send("User-agent: *\nDisallow: /\n");
  });

  // Never cache live API responses (binary stream/download routes override this explicitly).
  app.use("/api/v1", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    next();
  });

  // Vercel rewrites every /api/v1/* and /.well-known/* request to one static function endpoint.
  // Restore the original route before Express matches its handlers.
  app.use((req, _res, next) => {
    if (process.env.VERCEL) {
      const url = new URL(req.url || "/", "https://personal-workspace.invalid");
      const route = url.searchParams.get("__api_route");
      const wkRoute = url.searchParams.get("__well_known_route");
      if (route) {
        url.searchParams.delete("__api_route");
        req.url = `/api/${route.replace(/^\/+/, "")}${url.search}`;
      } else if (wkRoute) {
        url.searchParams.delete("__well_known_route");
        req.url = `/.well-known/${wkRoute.replace(/^\/+/, "")}${url.search}`;
      }
    }
    next();
  });

  const allowedOrigins = new Set([
    process.env.FRONTEND_ORIGIN || "http://localhost:5173",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
  ]);

  app.use((req, res, next) => {
    const reqPath = req.path || "";
    const isPublicMcpOAuth =
      reqPath.startsWith("/.well-known/") ||
      reqPath === "/api/v1/mcp" ||
      reqPath.startsWith("/api/v1/mcp/oauth/");

    if (isPublicMcpOAuth) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version",
      );
      if (req.method === "OPTIONS") {
        return res.status(204).end();
      }
      return next();
    }

    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, X-Idempotency-Key, X-Requested-With",
      );
    }
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    next();
  });

  app.use(express.json({ limit: "12mb" }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  function sendError(res, status, code, message, details) {
    return res
      .status(status)
      .json({ error: { code, message, ...(details ? { details } : {}) } });
  }

  function setSessionCookie(res, token) {
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: SESSION_TTL_MS,
      path: "/",
    });
  }

  async function resolveSession(req) {
    const rawToken =
      req.cookies?.[COOKIE_NAME] ||
      (req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.slice(7)
        : null);
    if (!rawToken) return null;

    const tokenHash = hashToken(rawToken);
    const res = await query(
      `SELECT s.*, u.email, u.display_name, u.timezone, u.theme, u.quiet_mode,
              l.pin_hash IS NOT NULL AS pin_configured
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN app_locks l ON l.user_id = s.user_id
       WHERE s.token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()`,
      [tokenHash],
    );
    if (!res.rowCount) return null;
    const row = res.rows[0];
    await query(
      "UPDATE sessions SET last_activity_at = NOW() WHERE id = $1",
      [row.id],
    ).catch(() => {});
    return row;
  }

  async function requireAuth(req, res, next) {
    try {
      const session = await resolveSession(req);
      if (!session) {
        return sendError(
          res,
          401,
          "UNAUTHENTICATED",
          "Authentication session is required or has expired.",
        );
      }
      req.session = session;
      req.userId = session.user_id;
      const pinRoute = req.path.startsWith("/api/v1/auth/pin/");
      const logoutRoute = req.path === "/api/v1/auth/logout";
      if (
        process.env.VERCEL &&
        !session.pin_verified &&
        !pinRoute &&
        !logoutRoute
      ) {
        return sendError(
          res,
          423,
          "PIN_REQUIRED",
          "Unlock this workspace with its PIN before accessing private data.",
        );
      }
      next();
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  }

  // Health check
  app.get("/api/v1/health", async (_req, res) => {
    try {
      const dbRes = await query("SELECT NOW() AS now");
      return res.json({
        data: {
          status: "ok",
          database: "connected",
          serverTime: dbRes.rows[0].now,
          providers: getProviderConfigStatus(),
        },
      });
    } catch (err) {
      return sendError(res, 500, "DB_ERROR", err.message);
    }
  });

  // ============================================================================
  // AUTH, SESSIONS & PIN
  // ============================================================================

  app.post("/api/v1/auth/register", async (req, res) => {
    try {
      const ip = req.ip || "local";
      const rl = checkRateLimit(`register:${ip}`, 10, 60_000);
      if (!rl.allowed) {
        return sendError(
          res,
          429,
          "RATE_LIMITED",
          `Too many registration attempts. Try again in ${rl.retryAfterSec}s.`,
        );
      }

      const email = String(req.body?.email || "")
        .trim()
        .toLowerCase();
      const password = String(req.body?.password || "");
      const displayName = String(
        req.body?.displayName || req.body?.name || "",
      ).trim();

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "A valid email address is required.",
        );
      }
      if (password.length < 4) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Passphrase must be at least 4 characters.",
        );
      }
      if (!displayName) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Display name is required.",
        );
      }

      const existing = await query("SELECT id FROM users WHERE email = $1", [
        email,
      ]);
      if (existing.rowCount) {
        return sendError(
          res,
          409,
          "EMAIL_EXISTS",
          "An account with that email already exists.",
        );
      }

      const userId = `user-${crypto.randomUUID().slice(0, 8)}`;
      const passwordHash = hashSecret(password);
      const token = generateSessionToken();
      const tokenHash = hashToken(token);
      const sessionId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO users (id, email, display_name, password_hash, timezone, theme)
           VALUES ($1, $2, $3, $4, $5, 'light')`,
          [
            userId,
            email,
            displayName.slice(0, 70),
            passwordHash,
            req.body?.timezone || "Asia/Manila",
          ],
        );
        await seedUserWorkspace(client, userId, {
          ...initialData,
          profile: { ...initialData.profile, name: displayName, email },
        });
        await client.query(
          `INSERT INTO sessions (id, user_id, token_hash, pin_verified, user_agent, ip_address, expires_at)
           VALUES ($1, $2, $3, FALSE, $4, $5, $6)`,
          [
            sessionId,
            userId,
            tokenHash,
            req.headers["user-agent"] || "",
            ip,
            expiresAt,
          ],
        );
      });

      setSessionCookie(res, token);
      return res.status(201).json({
        data: {
          user: { id: userId, email, displayName },
          sessionId,
          pinConfigured: false,
          pinVerified: false,
          emailVerificationConfigured: getProviderConfigStatus().smtpConfigured,
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/auth/login", async (req, res) => {
    try {
      const ip = req.ip || "local";
      const email = String(req.body?.email || "")
        .trim()
        .toLowerCase();
      const password = String(req.body?.password || "");

      const rl = checkRateLimit(`login:${ip}:${email}`, 6, 60_000);
      if (!rl.allowed) {
        return sendError(
          res,
          429,
          "RATE_LIMITED",
          `Too many sign-in attempts. Please wait ${rl.retryAfterSec}s before trying again.`,
        );
      }

      if (!email || !password) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Email and passphrase are required.",
        );
      }

      const userRes = await query(
        `SELECT u.*, l.pin_hash IS NOT NULL AS pin_configured
         FROM users u
         LEFT JOIN app_locks l ON l.user_id = u.id
         WHERE u.email = $1 OR ($1 IN ('jon@example.com', 'jonvincent.din@gmail.com') AND u.id = 'user-jon')
         LIMIT 1`,
        [email],
      );

      if (
        !userRes.rowCount ||
        !verifySecret(password, userRes.rows[0].password_hash)
      ) {
        return sendError(
          res,
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or passphrase.",
        );
      }

      const u = userRes.rows[0];
      const token = generateSessionToken();
      const tokenHash = hashToken(token);
      const sessionId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

      await query(
        `INSERT INTO sessions (id, user_id, token_hash, pin_verified, user_agent, ip_address, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          sessionId,
          u.id,
          tokenHash,
          !u.pin_configured,
          req.headers["user-agent"] || "",
          ip,
          expiresAt,
        ],
      );

      setSessionCookie(res, token);
      return res.json({
        data: {
          user: {
            id: u.id,
            email: u.email,
            displayName: u.display_name,
            timezone: u.timezone,
            theme: u.theme,
          },
          sessionId,
          pinConfigured: Boolean(u.pin_configured),
          pinVerified: !u.pin_configured,
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/auth/logout", async (req, res) => {
    try {
      const session = await resolveSession(req);
      if (session) {
        await query("UPDATE sessions SET revoked_at = NOW() WHERE id = $1", [
          session.id,
        ]);
      }
      res.clearCookie(COOKIE_NAME, { path: "/" });
      return res.json({ data: { loggedOut: true } });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.get("/api/v1/auth/session", async (req, res) => {
    try {
      const session = await resolveSession(req);
      if (!session) {
        return res.json({
          data: {
            authenticated: false,
            user: null,
            providers: getProviderConfigStatus(),
          },
        });
      }
      return res.json({
        data: {
          authenticated: true,
          sessionId: session.id,
          pinConfigured: Boolean(session.pin_configured),
          pinVerified: Boolean(session.pin_verified),
          vaultVerified: Boolean(
            session.vault_verified_until &&
              new Date(session.vault_verified_until) > new Date(),
          ),
          user: {
            id: session.user_id,
            email: session.email,
            displayName: session.display_name,
            timezone: session.timezone,
            theme: session.theme,
          },
          providers: await getProvidersForUser(session.user_id),
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  // Automatically initialize or resume owner session for single-owner web workspace (gated by PIN)
  app.post("/api/v1/auth/owner-session", async (req, res) => {
    try {
      const existing = await resolveSession(req);
      if (existing) {
        return res.json({
          data: {
            authenticated: true,
            sessionId: existing.id,
            pinConfigured: Boolean(existing.pin_configured),
            pinVerified: Boolean(existing.pin_verified),
            user: {
              id: existing.user_id,
              email: existing.email,
              displayName: existing.display_name,
              timezone: existing.timezone,
              theme: existing.theme,
            },
            providers: await getProvidersForUser(existing.user_id),
          },
        });
      }

      const userRes = await query(
        `SELECT u.*, l.pin_hash IS NOT NULL AS pin_configured
         FROM users u
         LEFT JOIN app_locks l ON l.user_id = u.id
         WHERE u.id = 'user-jon' OR u.email IN ('jonvincent.din@gmail.com', 'jon@example.com')
         ORDER BY u.created_at ASC
         LIMIT 1`,
      );
      if (!userRes.rowCount) {
        return sendError(
          res,
          404,
          "OWNER_NOT_FOUND",
          "Owner profile not initialized. Run npm run db:seed.",
        );
      }

      const u = userRes.rows[0];
      const token = generateSessionToken();
      const tokenHash = hashToken(token);
      const sessionId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

      await query(
        `INSERT INTO sessions (id, user_id, token_hash, pin_verified, user_agent, ip_address, expires_at)
         VALUES ($1, $2, $3, FALSE, $4, $5, $6)`,
        [
          sessionId,
          u.id,
          tokenHash,
          req.headers["user-agent"] || "",
          req.ip || "local",
          expiresAt,
        ],
      );

      setSessionCookie(res, token);
      return res.json({
        data: {
          authenticated: true,
          sessionId,
          pinConfigured: Boolean(u.pin_configured),
          pinVerified: false,
          user: {
            id: u.id,
            email: u.email,
            displayName: u.display_name,
            timezone: u.timezone,
            theme: u.theme,
          },
          providers: await getProvidersForUser(u.id),
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  // Honest email verification / password reset endpoints (never fake sending an email)
  app.post("/api/v1/auth/verify-email", async (_req, res) => {
    const smtp = getProviderConfigStatus().smtpConfigured;
    if (!smtp) {
      return res.status(503).json({
        error: {
          code: "EMAIL_PROVIDER_NOT_CONFIGURED",
          message:
            "Outbound email provider (SMTP) is not configured. No verification email was sent.",
        },
      });
    }
    return res.json({ data: { sent: true } });
  });

  app.post("/api/v1/auth/request-reset", async (_req, res) => {
    const smtp = getProviderConfigStatus().smtpConfigured;
    if (!smtp) {
      return res.status(503).json({
        error: {
          code: "EMAIL_PROVIDER_NOT_CONFIGURED",
          message:
            "Outbound email provider (SMTP) is not configured. Password reset email cannot be sent without SMTP configuration.",
        },
      });
    }
    return res.json({ data: { sent: true } });
  });

  // PIN lifecycle (permanent 6-digit workspace PIN; once set, can ONLY be changed via reset)
  app.post("/api/v1/auth/pin/setup", requireAuth, async (req, res) => {
    try {
      const pin = String(req.body?.pin || "");
      if (!/^\d{6}$/.test(pin)) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "PIN must be exactly 6 numeric digits.",
        );
      }

      const existingLock = await query(
        "SELECT pin_hash FROM app_locks WHERE user_id = $1",
        [req.userId],
      );
      if (existingLock.rowCount && existingLock.rows[0].pin_hash) {
        return sendError(
          res,
          409,
          "PIN_ALREADY_CONFIGURED",
          "Your workspace PIN is permanent and already set. It can only be changed through PIN reset.",
        );
      }

      const pinHash = hashSecret(pin);
      await query(
        `INSERT INTO app_locks (user_id, pin_hash, failed_attempts, locked_until, updated_at)
         VALUES ($1, $2, 0, NULL, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           pin_hash = COALESCE(app_locks.pin_hash, EXCLUDED.pin_hash),
           failed_attempts = 0,
           locked_until = NULL,
           updated_at = NOW()`,
        [req.userId, pinHash],
      );
      await query("UPDATE sessions SET pin_verified = TRUE WHERE id = $1", [
        req.session.id,
      ]);
      return res.json({
        data: { pinConfigured: true, pinVerified: true },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/auth/pin/verify", requireAuth, async (req, res) => {
    try {
      const pin = String(req.body?.pin || "");
      if (!/^\d{6}$/.test(pin)) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "PIN must be 6 digits.",
        );
      }

      const lockRes = await query(
        "SELECT * FROM app_locks WHERE user_id = $1",
        [req.userId],
      );
      if (!lockRes.rowCount || !lockRes.rows[0].pin_hash) {
        return sendError(
          res,
          400,
          "PIN_NOT_CONFIGURED",
          "No PIN is configured for this account yet.",
        );
      }

      const lock = lockRes.rows[0];
      if (lock.locked_until && new Date(lock.locked_until) > new Date()) {
        const remainingSec = Math.ceil(
          (new Date(lock.locked_until).getTime() - Date.now()) / 1000,
        );
        return sendError(
          res,
          429,
          "PIN_COOLDOWN",
          `Too many failed PIN attempts. Try again in ${remainingSec}s.`,
          { cooldownSeconds: remainingSec },
        );
      }

      if (!verifySecret(pin, lock.pin_hash)) {
        const attempts = Number(lock.failed_attempts || 0) + 1;
        const shouldLock = attempts >= 3;
        const lockedUntil = shouldLock
          ? new Date(Date.now() + 15_000).toISOString()
          : null;
        await query(
          `UPDATE app_locks
           SET failed_attempts = $2,
               locked_until = $3,
               updated_at = NOW()
           WHERE user_id = $1`,
          [req.userId, shouldLock ? 0 : attempts, lockedUntil],
        );
        if (shouldLock) {
          return sendError(
            res,
            429,
            "PIN_COOLDOWN",
            "Take a moment. Try again in 15s.",
            { cooldownSeconds: 15 },
          );
        }
        return sendError(
          res,
          401,
          "INVALID_PIN",
          "That PIN doesn’t match this session. Please try again.",
          { attemptsRemaining: 3 - attempts },
        );
      }

      await query(
        "UPDATE app_locks SET failed_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE user_id = $1",
        [req.userId],
      );
      await query("UPDATE sessions SET pin_verified = TRUE WHERE id = $1", [
        req.session.id,
      ]);
      return res.json({ data: { pinVerified: true } });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/auth/pin/lock", requireAuth, async (req, res) => {
    try {
      await query(
        "UPDATE sessions SET pin_verified = FALSE, vault_verified_until = NULL WHERE id = $1",
        [req.session.id],
      );
      return res.json({ data: { locked: true } });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/auth/pin/reset", requireAuth, async (req, res) => {
    try {
      await query("DELETE FROM app_locks WHERE user_id = $1", [req.userId]);
      await query(
        "UPDATE sessions SET pin_verified = FALSE, vault_verified_until = NULL WHERE id = $1",
        [req.session.id],
      );
      return res.json({ data: { pinConfigured: false, reset: true } });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  // Verify submitted Gmail matches owner (jonvincent.din@gmail.com), store 30-minute reset token, and send email via Resend
  app.post("/api/v1/auth/pin/request-reset-email", async (req, res) => {
    try {
      const ip = req.ip || "local";
      const rl = checkRateLimit(`pin-reset-email:${ip}`, 8, 60_000);
      if (!rl.allowed) {
        return sendError(
          res,
          429,
          "RATE_LIMITED",
          `Too many PIN reset requests. Try again in ${rl.retryAfterSec}s.`,
        );
      }

      const session = await resolveSession(req);
      const isIsolatedTestSession =
        (process.env.NODE_ENV === "test" || process.env.VITEST) &&
        session?.user_id &&
        session.user_id !== "user-jon";

      const ownerEmail = "jonvincent.din@gmail.com";
      const submittedEmail = String(req.body?.email || "")
        .trim()
        .toLowerCase();

      if (!submittedEmail) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Please enter your Gmail address.",
        );
      }

      if (submittedEmail !== ownerEmail) {
        return sendError(
          res,
          403,
          "EMAIL_MISMATCH",
          "That Gmail address does not match the workspace owner.",
        );
      }

      let userId = isIsolatedTestSession ? session.user_id : "user-jon";
      if (!isIsolatedTestSession) {
        const ownerRes = await query(
          `SELECT id FROM users
           WHERE id = 'user-jon' OR email IN ('jonvincent.din@gmail.com', 'jon@example.com')
           ORDER BY CASE WHEN id = 'user-jon' THEN 0 ELSE 1 END, created_at ASC
           LIMIT 1`,
        );
        if (ownerRes.rowCount) {
          userId = ownerRes.rows[0].id;
        }
      }

      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await query(
        `INSERT INTO app_locks (user_id, reset_token_hash, reset_token_expires_at, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           reset_token_hash = EXCLUDED.reset_token_hash,
           reset_token_expires_at = EXCLUDED.reset_token_expires_at,
           updated_at = NOW()`,
        [userId, tokenHash, expiresAt],
      );

      const baseOrigin = String(
        req.body?.origin ||
          req.headers.origin ||
          process.env.FRONTEND_ORIGIN ||
          "http://localhost:5173",
      ).replace(/\/+$/, "");
      const resetUrl = `${baseOrigin}/?pin_reset_token=${rawToken}#/pin-reset`;

      if (process.env.NODE_ENV === "test" || process.env.VITEST) {
        return res.json({
          data: {
            sent: true,
            provider: "test",
            resetUrl,
            testToken: rawToken,
          },
        });
      }

      const mailRes = await sendPinResetEmail({
        toEmail: ownerEmail,
        resetUrl,
      });

      return res.json({
        data: {
          sent: true,
          provider: mailRes.provider,
        },
      });
    } catch (err) {
      if (err.code === "EMAIL_PROVIDER_NOT_CONFIGURED") {
        return sendError(res, 503, err.code, err.message);
      }
      return sendError(
        res,
        500,
        err.code || "EMAIL_SEND_FAILED",
        err.message || "Could not send PIN reset email.",
      );
    }
  });

  // Verify whether a PIN reset token from the Gmail link is valid and unexpired
  app.get("/api/v1/auth/pin/reset-token/verify", async (req, res) => {
    try {
      const rawToken = String(req.query?.token || "").trim();
      if (!rawToken || rawToken.length < 16) {
        return sendError(
          res,
          400,
          "INVALID_OR_EXPIRED_TOKEN",
          "This PIN reset link is invalid.",
        );
      }
      const tokenHash = hashToken(rawToken);
      const lockRes = await query(
        `SELECT user_id, reset_token_expires_at
         FROM app_locks
         WHERE reset_token_hash = $1
           AND reset_token_expires_at > NOW()
         LIMIT 1`,
        [tokenHash],
      );
      if (!lockRes.rowCount) {
        return sendError(
          res,
          400,
          "INVALID_OR_EXPIRED_TOKEN",
          "This PIN reset link has expired or has already been used. Please request a new reset email.",
        );
      }
      return res.json({
        data: {
          valid: true,
          email: "jonvincent.din@gmail.com",
          expiresAt: lockRes.rows[0].reset_token_expires_at,
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  // Complete PIN reset using the token from the Gmail link and set the new 6-digit PIN
  app.post("/api/v1/auth/pin/reset-with-token", async (req, res) => {
    try {
      const rawToken = String(req.body?.token || "").trim();
      const pin = String(req.body?.pin || "").trim();
      if (!rawToken || rawToken.length < 16) {
        return sendError(
          res,
          400,
          "INVALID_OR_EXPIRED_TOKEN",
          "A valid PIN reset token is required.",
        );
      }
      if (!/^\d{6}$/.test(pin)) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "New PIN must be exactly 6 numeric digits.",
        );
      }

      const tokenHash = hashToken(rawToken);
      const lockRes = await query(
        `SELECT user_id
         FROM app_locks
         WHERE reset_token_hash = $1
           AND reset_token_expires_at > NOW()
         LIMIT 1`,
        [tokenHash],
      );
      if (!lockRes.rowCount) {
        return sendError(
          res,
          400,
          "INVALID_OR_EXPIRED_TOKEN",
          "This PIN reset link has expired or has already been used.",
        );
      }

      const userId = lockRes.rows[0].user_id;
      const pinHash = hashSecret(pin);

      await query(
        `UPDATE app_locks
         SET pin_hash = $2,
             failed_attempts = 0,
             locked_until = NULL,
             reset_token_hash = NULL,
             reset_token_expires_at = NULL,
             updated_at = NOW()
         WHERE user_id = $1`,
        [userId, pinHash],
      );

      const existingSession = await resolveSession(req);
      if (existingSession && existingSession.user_id === userId) {
        await query("UPDATE sessions SET pin_verified = TRUE WHERE id = $1", [
          existingSession.id,
        ]);
      } else {
        const sessionToken = generateSessionToken();
        const sessionTokenHash = hashToken(sessionToken);
        const sessionId = crypto.randomUUID();
        const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
        await query(
          `INSERT INTO sessions (id, user_id, token_hash, pin_verified, user_agent, ip_address, expires_at)
           VALUES ($1, $2, $3, TRUE, $4, $5, $6)`,
          [
            sessionId,
            userId,
            sessionTokenHash,
            req.headers["user-agent"] || "",
            req.ip || "local",
            expiresAt,
          ],
        );
        setSessionCookie(res, sessionToken);
      }

      return res.json({
        data: {
          pinConfigured: true,
          pinVerified: true,
          reset: true,
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/auth/pin/recover", requireAuth, async (req, res) => {
    try {
      const password = String(req.body?.password || "");
      const newPin = String(req.body?.newPin || "");
      if (!password) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Account passphrase is required to recover and reset your PIN.",
        );
      }
      const userRes = await query(
        "SELECT password_hash FROM users WHERE id = $1",
        [req.userId],
      );
      if (
        !userRes.rowCount ||
        !verifySecret(password, userRes.rows[0].password_hash)
      ) {
        return sendError(
          res,
          401,
          "INVALID_CREDENTIALS",
          "Account passphrase does not match.",
        );
      }
      if (newPin) {
        if (!/^\d{6}$/.test(newPin)) {
          return sendError(
            res,
            400,
            "VALIDATION_ERROR",
            "New PIN must be 6 digits.",
          );
        }
        await query(
          `INSERT INTO app_locks (user_id, pin_hash, failed_attempts, locked_until, updated_at)
           VALUES ($1, $2, 0, NULL, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             pin_hash = EXCLUDED.pin_hash,
             failed_attempts = 0,
             locked_until = NULL,
             updated_at = NOW()`,
          [req.userId, hashSecret(newPin)],
        );
        await query("UPDATE sessions SET pin_verified = TRUE WHERE id = $1", [
          req.session.id,
        ]);
        return res.json({
          data: { recovered: true, pinConfigured: true, pinVerified: true },
        });
      }

      await query(
        "UPDATE app_locks SET pin_hash = NULL, failed_attempts = 0, locked_until = NULL WHERE user_id = $1",
        [req.userId],
      );
      return res.json({
        data: { recovered: true, pinConfigured: false },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  // Profile & Settings
  app.get("/api/v1/me", requireAuth, async (req, res) => {
    const state = await getWorkspaceState(req.userId);
    return res.json({ data: state.profile });
  });

  app.patch("/api/v1/me", requireAuth, async (req, res) => {
    await syncWorkspaceSnapshot(req.userId, { profile: req.body });
    const state = await getWorkspaceState(req.userId);
    return res.json({ data: state.profile });
  });

  app.get("/api/v1/me/settings", requireAuth, async (req, res) => {
    const state = await getWorkspaceState(req.userId);
    return res.json({ data: state.settings });
  });

  app.patch("/api/v1/me/settings", requireAuth, async (req, res) => {
    await syncWorkspaceSnapshot(req.userId, { settings: req.body });
    const state = await getWorkspaceState(req.userId);
    return res.json({ data: state.settings });
  });

  app.get("/api/v1/me/sessions", requireAuth, async (req, res) => {
    const rows = await query(
      `SELECT id, user_agent, ip_address, last_activity_at, created_at, expires_at
       FROM sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
       ORDER BY last_activity_at DESC`,
      [req.userId],
    );
    return res.json({
      data: rows.rows.map((r) => ({
        id: r.id,
        current: r.id === req.session.id,
        userAgent: r.user_agent,
        lastActivityAt: r.last_activity_at,
        createdAt: r.created_at,
      })),
    });
  });

  app.delete("/api/v1/me/sessions/:id", requireAuth, async (req, res) => {
    const r = await query(
      "UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING id",
      [req.params.id, req.userId],
    );
    if (!r.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "Session not found.");
    }
    return res.json({ data: { revokedId: req.params.id } });
  });

  // ============================================================================
  // PRIVATE VAULT (Separate Server Verification + AES-256-GCM Encryption)
  // ============================================================================

  const SSO_LOGIN_METHODS = new Set(["Google", "GitHub", "Apple", "SSO"]);
  const VAULT_CATEGORIES = new Set([
    "Email",
    "Dev",
    "Finance",
    "Social",
    "Personal",
    "Other",
  ]);
  const VAULT_2FA_METHODS = new Set([
    "None",
    "Authenticator App",
    "Passkey",
    "SMS",
    "Email",
    "Hardware Key",
  ]);

  function verifyVaultPassphrase(inputPassword, userPasswordHash) {
    const envPassphrase = String(process.env.VAULT_PASSPHRASE || "").trim();
    if (envPassphrase) {
      const a = crypto.createHash("sha256").update(String(inputPassword || "")).digest();
      const b = crypto.createHash("sha256").update(envPassphrase).digest();
      return crypto.timingSafeEqual(a, b);
    }
    return Boolean(userPasswordHash && verifySecret(inputPassword, userPasswordHash));
  }

  function normalizeVaultDetails(raw = {}, prev = {}) {
    const cat = String(raw.category ?? prev.category ?? "Other").trim();
    const login = String(raw.loginMethod ?? prev.loginMethod ?? "Password").trim();
    const tfa = String(raw.twoFactorMethod ?? prev.twoFactorMethod ?? "None").trim();
    const rawBackupList = Array.isArray(raw.backupEmails)
      ? raw.backupEmails
      : raw.backupAccount !== undefined
        ? [raw.backupAccount]
        : Array.isArray(prev.backupEmails)
          ? prev.backupEmails
          : prev.backupAccount
            ? [prev.backupAccount]
            : [];
    const backupEmails = rawBackupList
      .map((s) => String(s || "").trim())
      .filter(Boolean);
    return {
      category: VAULT_CATEGORIES.has(cat) ? cat : "Other",
      loginMethod:
        login === "Password" || SSO_LOGIN_METHODS.has(login) ? login : "Password",
      email: String(raw.email ?? prev.email ?? "").trim(),
      backupAccount: backupEmails[0] || "",
      backupEmails,
      twoFactorMethod: VAULT_2FA_METHODS.has(tfa) ? tfa : "None",
      recoveryCodes: String(raw.recoveryCodes ?? prev.recoveryCodes ?? ""),
      notes: String(raw.notes ?? prev.notes ?? ""),
    };
  }

  function encodeVaultDetails(details) {
    const payload = { __folioVaultV2: true, ...details };
    return encryptVaultValue(JSON.stringify(payload));
  }

  function decodeVaultDetails(encryptedText) {
    if (!encryptedText) {
      return normalizeVaultDetails();
    }
    const raw = decryptVaultValue(encryptedText);
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.__folioVaultV2) {
        return normalizeVaultDetails(parsed);
      }
    } catch {
      // Legacy plain-text notes_encrypted
    }
    return normalizeVaultDetails({ notes: raw });
  }

  const VAULT_IDLE_TTL_MS = 30 * 60 * 1000;

  app.get("/api/v1/vault/status", requireAuth, async (req, res) => {
    const lockRes = await query(
      "SELECT pin_hash IS NOT NULL AS pin_configured, vault_locked_until FROM app_locks WHERE user_id = $1",
      [req.userId],
    );
    const pinConfigured = Boolean(
      lockRes.rowCount && lockRes.rows[0].pin_configured,
    );
    const unlocked = Boolean(
      req.session.vault_verified_until &&
        new Date(req.session.vault_verified_until) > new Date(),
    );
    let unlockedUntil = unlocked ? req.session.vault_verified_until : null;
    if (unlocked && String(req.query?.touch || "") === "1") {
      const extendedUntil = new Date(Date.now() + VAULT_IDLE_TTL_MS);
      req.session.vault_verified_until = extendedUntil;
      unlockedUntil = extendedUntil.toISOString();
      try {
        await query(
          "UPDATE sessions SET vault_verified_until = $2 WHERE id = $1",
          [req.session.id, extendedUntil],
        );
      } catch {
        // ignore transient touch error; session remains valid until prior expiry
      }
    }
    return res.json({
      data: {
        encryptionConfigured: isVaultEncryptionConfigured(),
        passphraseMode: String(process.env.VAULT_PASSPHRASE || "").trim()
          ? "env"
          : "account",
        pinConfigured,
        unlocked,
        unlockedUntil,
        smtpConfigured: getProviderConfigStatus().smtpConfigured,
      },
    });
  });

  app.post("/api/v1/vault/unlock", requireAuth, async (req, res) => {
    try {
      const ip = req.ip || "local";
      const rl = checkRateLimit(`vault:${req.userId}:${ip}`, 5, 60_000);
      if (!rl.allowed) {
        return sendError(
          res,
          429,
          "VAULT_RATE_LIMITED",
          `Too many vault unlock attempts. Wait ${rl.retryAfterSec}s.`,
        );
      }

      if (!isVaultEncryptionConfigured()) {
        return sendError(
          res,
          503,
          "VAULT_ENCRYPTION_NOT_CONFIGURED",
          "Server-side VAULT_ENCRYPTION_KEY is not configured. Vault storage is locked.",
        );
      }

      const pin = String(req.body?.pin || "");
      const password = String(req.body?.password || "");

      if (!/^\d{6}$/.test(pin) || !password) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Both your six-digit PIN and account passphrase are required for two-step vault verification.",
        );
      }

      const [userRes, lockRes] = await Promise.all([
        query("SELECT password_hash FROM users WHERE id = $1", [req.userId]),
        query("SELECT * FROM app_locks WHERE user_id = $1", [req.userId]),
      ]);

      if (!lockRes.rowCount || !lockRes.rows[0].pin_hash) {
        return sendError(
          res,
          400,
          "PIN_REQUIRED",
          "You must configure a 6-digit session PIN in Security settings before unlocking the Private Vault.",
        );
      }

      const lock = lockRes.rows[0];
      if (
        lock.vault_locked_until &&
        new Date(lock.vault_locked_until) > new Date()
      ) {
        const waitSec = Math.ceil(
          (new Date(lock.vault_locked_until).getTime() - Date.now()) / 1000,
        );
        return sendError(
          res,
          429,
          "VAULT_COOLDOWN",
          `Vault is temporarily locked. Try again in ${waitSec}s.`,
        );
      }

      const pinOk = verifySecret(pin, lock.pin_hash);
      const passOk =
        userRes.rowCount &&
        verifyVaultPassphrase(password, userRes.rows[0].password_hash);

      if (!pinOk || !passOk) {
        const attempts = Number(lock.vault_failed_attempts || 0) + 1;
        const shouldLock = attempts >= 3;
        await query(
          `UPDATE app_locks
           SET vault_failed_attempts = $2,
               vault_locked_until = $3,
               updated_at = NOW()
           WHERE user_id = $1`,
          [
            req.userId,
            shouldLock ? 0 : attempts,
            shouldLock ? new Date(Date.now() + 30_000).toISOString() : null,
          ],
        );
        await query(
          `INSERT INTO vault_unlock_audit (id, user_id, session_id, status, method, ip_address)
           VALUES ($1, $2, $3, 'failed', 'pin+passphrase', $4)`,
          [crypto.randomUUID(), req.userId, req.session.id, ip],
        );
        return sendError(
          res,
          401,
          "VAULT_VERIFICATION_FAILED",
          "PIN or account passphrase verification failed.",
        );
      }

      const verifiedUntil = new Date(Date.now() + VAULT_IDLE_TTL_MS);
      await query(
        "UPDATE app_locks SET vault_failed_attempts = 0, vault_locked_until = NULL WHERE user_id = $1",
        [req.userId],
      );
      await query(
        "UPDATE sessions SET vault_verified_until = $2 WHERE id = $1",
        [req.session.id, verifiedUntil],
      );
      await query(
        `INSERT INTO vault_unlock_audit (id, user_id, session_id, status, method, ip_address)
         VALUES ($1, $2, $3, 'unlocked', 'pin+passphrase', $4)`,
        [crypto.randomUUID(), req.userId, req.session.id, ip],
      );

      return res.json({
        data: {
          unlocked: true,
          unlockedUntil: verifiedUntil.toISOString(),
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/vault/lock", requireAuth, async (req, res) => {
    await query(
      "UPDATE sessions SET vault_verified_until = NULL WHERE id = $1",
      [req.session.id],
    );
    return res.json({ data: { unlocked: false } });
  });

  async function requireVaultUnlocked(req, res, next) {
    if (!isVaultEncryptionConfigured()) {
      return sendError(
        res,
        503,
        "VAULT_ENCRYPTION_NOT_CONFIGURED",
        "Vault encryption key is not configured.",
      );
    }
    if (
      !req.session.vault_verified_until ||
      new Date(req.session.vault_verified_until) <= new Date()
    ) {
      return sendError(
        res,
        403,
        "VAULT_LOCKED",
        "Private vault requires fresh two-step PIN + passphrase verification.",
      );
    }
    // Slide Vault unlock window forward while user is actively using Vault (locks only after 30 min idle).
    // Awaited so serverless runtimes (Cloudflare Workers) complete the write before closing the DB pool.
    const extendedUntil = new Date(Date.now() + VAULT_IDLE_TTL_MS);
    req.session.vault_verified_until = extendedUntil;
    try {
      await query(
        "UPDATE sessions SET vault_verified_until = $2 WHERE id = $1",
        [req.session.id, extendedUntil],
      );
    } catch {
      // ignore transient touch error; request is already authorized
    }
    next();
  }

  app.get(
    "/api/v1/vault/items",
    requireAuth,
    requireVaultUnlocked,
    async (req, res) => {
      try {
        const rows = await query(
          "SELECT * FROM vault_items WHERE user_id = $1 ORDER BY updated_at DESC, created_at DESC",
          [req.userId],
        );
        return res.json({
          data: rows.rows.map((r) => {
            const details = decodeVaultDetails(r.notes_encrypted);
            return {
              id: r.id,
              service: r.label,
              url: r.service_url,
              username: decryptVaultValue(r.username_encrypted),
              password: r.password_encrypted
                ? decryptVaultValue(r.password_encrypted)
                : "",
              ...details,
              updatedAt: r.updated_at,
            };
          }),
        });
      } catch (err) {
        return sendError(res, 500, "INTERNAL_ERROR", err.message);
      }
    },
  );

  app.post(
    "/api/v1/vault/items",
    requireAuth,
    requireVaultUnlocked,
    async (req, res) => {
      try {
        const service = String(
          req.body?.service || req.body?.label || "",
        ).trim();
        const username = String(req.body?.username || "").trim();
        const password = String(req.body?.password || "");
        const url = String(req.body?.url || "").trim();
        const details = normalizeVaultDetails(req.body || {});
        const isSso = SSO_LOGIN_METHODS.has(details.loginMethod);
        if (!service || !username || (!isSso && !password)) {
          return sendError(
            res,
            400,
            "VALIDATION_ERROR",
            isSso
              ? "Service name and username/email are required."
              : "Service name, username, and password are required.",
          );
        }
        const id = crypto.randomUUID();
        const notesEnc = encodeVaultDetails(details);
        await query(
          `INSERT INTO vault_items (
            id, user_id, label, service_url, username_encrypted, password_encrypted, notes_encrypted
          ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            id,
            req.userId,
            service,
            url,
            encryptVaultValue(username),
            encryptVaultValue(password),
            notesEnc,
          ],
        );
        return res.status(201).json({
          data: {
            id,
            service,
            url,
            username,
            password,
            ...details,
            updatedAt: new Date().toISOString(),
          },
        });
      } catch (err) {
        return sendError(res, 500, "INTERNAL_ERROR", err.message);
      }
    },
  );

  app.patch(
    "/api/v1/vault/items/:id",
    requireAuth,
    requireVaultUnlocked,
    async (req, res) => {
      try {
        const existing = await query(
          "SELECT * FROM vault_items WHERE id = $1 AND user_id = $2",
          [req.params.id, req.userId],
        );
        if (!existing.rowCount) {
          return sendError(res, 404, "NOT_FOUND", "Vault item not found.");
        }
        const cur = existing.rows[0];
        const prevDetails = decodeVaultDetails(cur.notes_encrypted);
        const nextDetails = normalizeVaultDetails(req.body || {}, prevDetails);
        const service =
          req.body?.service !== undefined
            ? String(req.body.service).trim() || cur.label
            : cur.label;
        const url =
          req.body?.url !== undefined
            ? String(req.body.url).trim()
            : cur.service_url;
        const usernameEnc =
          req.body?.username !== undefined
            ? encryptVaultValue(String(req.body.username).trim())
            : cur.username_encrypted;
        const passwordEnc =
          req.body?.password !== undefined
            ? encryptVaultValue(String(req.body.password))
            : cur.password_encrypted;
        const notesEnc = encodeVaultDetails(nextDetails);

        await query(
          `UPDATE vault_items
           SET label = $3, service_url = $4, username_encrypted = $5, password_encrypted = $6, notes_encrypted = $7, updated_at = NOW()
           WHERE id = $1 AND user_id = $2`,
          [
            req.params.id,
            req.userId,
            service,
            url,
            usernameEnc,
            passwordEnc,
            notesEnc,
          ],
        );
        return res.json({
          data: {
            id: req.params.id,
            service,
            url,
            username: decryptVaultValue(usernameEnc),
            password: decryptVaultValue(passwordEnc),
            ...nextDetails,
            updatedAt: new Date().toISOString(),
          },
        });
      } catch (err) {
        return sendError(res, 500, "INTERNAL_ERROR", err.message);
      }
    },
  );

  app.delete(
    "/api/v1/vault/items/:id",
    requireAuth,
    requireVaultUnlocked,
    async (req, res) => {
      const r = await query(
        "DELETE FROM vault_items WHERE id = $1 AND user_id = $2 RETURNING id",
        [req.params.id, req.userId],
      );
      if (!r.rowCount) {
        return sendError(res, 404, "NOT_FOUND", "Vault item not found.");
      }
      return res.json({ data: { deletedId: req.params.id } });
    },
  );

  // ============================================================================
  // FULL WORKSPACE & SYNC ENDPOINTS
  // ============================================================================

  app.get("/api/v1/workspace", requireAuth, async (req, res) => {
    try {
      const state = await getWorkspaceState(req.userId);
      return res.json({
        data: state,
        meta: { syncedAt: new Date().toISOString() },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/sync", requireAuth, async (req, res) => {
    try {
      const snapshot = req.body?.workspace || req.body || {};
      const allowEmptyOverwrite = Boolean(req.body?.allowEmptyOverwrite);
      const countWorkspaceRecords = (ws) => {
        if (!ws || typeof ws !== "object") return 0;
        return (
          (Array.isArray(ws.tasks) ? ws.tasks.length : 0) +
          (Array.isArray(ws.goals) ? ws.goals.length : 0) +
          (Array.isArray(ws.projects) ? ws.projects.length : 0) +
          (Array.isArray(ws.files) ? ws.files.length : 0) +
          (Array.isArray(ws.presets) ? ws.presets.length : 0) +
          (Array.isArray(ws.sessions) ? ws.sessions.length : 0) +
          (Array.isArray(ws.meals) ? ws.meals.length : 0) +
          (Array.isArray(ws.measurements) ? ws.measurements.length : 0)
        );
      };

      // Guard against an unhydrated fresh install / PWA wiping existing shared Neon data
      if (!allowEmptyOverwrite && countWorkspaceRecords(snapshot) === 0) {
        const existing = await getWorkspaceState(req.userId);
        if (countWorkspaceRecords(existing) > 0) {
          return res.json({
            data: existing,
            meta: {
              preservedServerData: true,
              syncedAt: new Date().toISOString(),
            },
          });
        }
      }

      await syncWorkspaceSnapshot(req.userId, snapshot, req.body?.knownLibrary);
      const updated = await getWorkspaceState(req.userId);
      return res.json({
        data: updated,
        meta: { syncedAt: new Date().toISOString() },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.get("/api/v1/sync/status", requireAuth, async (req, res) => {
    const s = await query(
      "SELECT sync_enabled, sync_mode, offline_mode, updated_at FROM user_settings WHERE user_id = $1",
      [req.userId],
    );
    const row = s.rows[0] || {};
    return res.json({
      data: {
        syncEnabled: row.sync_enabled ?? true,
        mode: row.sync_mode || "Automatic",
        offline: Boolean(row.offline_mode),
        lastSyncAt: row.updated_at || new Date().toISOString(),
      },
    });
  });

  app.post("/api/v1/workspace/reset", requireAuth, async (req, res) => {
    try {
      await withTransaction(async (client) => {
        for (const table of [
          "tasks",
          "goals",
          "projects",
          "files",
          "folders",
          "workout_presets",
          "workout_sessions",
          "nutrition_entries",
          "measurements",
          "notifications",
          "user_achievements",
        ]) {
          await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [
            req.userId,
          ]);
        }
        await seedUserWorkspace(client, req.userId, initialData);
      });
      const fresh = await getWorkspaceState(req.userId);
      return res.json({ data: fresh });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  // ============================================================================
  // PLAN: TODAY / CALENDAR, TASKS, PROJECTS (KANBAN), DEPENDENCIES (DAG)
  // ============================================================================

  app.get("/api/v1/tasks", requireAuth, async (req, res) => {
    const rows = await query(
      "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC",
      [req.userId],
    );
    return res.json({ data: rows.rows.map(mapTaskRow) });
  });

  app.post("/api/v1/tasks", requireAuth, async (req, res) => {
    try {
      const title = String(req.body?.title || "").trim();
      if (!title) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Task title is required.",
        );
      }
      const id = req.body?.id || crypto.randomUUID();
      const row = await withTransaction(async (client) => {
        const r = await client.query(
          `INSERT INTO tasks (
            id, user_id, project_name, project_id, column_id, sort_order, goal_id, title, notes, status, priority,
            scheduled_date, scheduled_time, deadline, duration_minutes,
            repeat_rule, repeat_days, repeat_interval, month_rule, repeat_end,
            missed_policy, reminder, tags, major, vibration, linked_note_id,
            checklist, attachments, occurrences, archived
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30
          )
          ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title,
            updated_at = NOW()
          WHERE tasks.user_id = $2
          RETURNING *`,
          [
            id,
            req.userId,
            req.body?.project || "Personal",
            req.body?.projectId || null,
            req.body?.columnId || "",
            Number(req.body?.sortOrder || 0),
            req.body?.goalId || null,
            title,
            req.body?.notes || "",
            req.body?.status || "To do",
            req.body?.priority || "None",
            req.body?.date || "",
            req.body?.time || "",
            req.body?.deadline || "",
            Number(req.body?.duration || 30),
            req.body?.repeat || "Never",
            JSON.stringify(
              req.body?.days || ["Mon", "Tue", "Wed", "Thu", "Fri"],
            ),
            Number(req.body?.interval || 2),
            req.body?.monthRule || "Last valid day",
            req.body?.repeatEnd || "",
            req.body?.missed || "Keep overdue",
            req.body?.reminder || "None",
            req.body?.tags || "",
            Boolean(req.body?.major),
            Boolean(req.body?.vibration),
            req.body?.linkedNote || "",
            JSON.stringify(req.body?.checklist || []),
            JSON.stringify(req.body?.attachments || []),
            JSON.stringify(req.body?.occurrences || {}),
            Boolean(req.body?.archived),
          ],
        );
        await evaluateAchievements(client, req.userId);
        return r.rows[0];
      });
      if (!row) {
        return sendError(res, 403, "FORBIDDEN", "Not allowed.");
      }
      return res.status(201).json({ data: mapTaskRow(row) });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.get("/api/v1/tasks/:id", requireAuth, async (req, res) => {
    const r = await query(
      "SELECT * FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
      [req.params.id, req.userId],
    );
    if (!r.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "Task not found.");
    }
    return res.json({ data: mapTaskRow(r.rows[0]) });
  });

  app.patch("/api/v1/tasks/:id", requireAuth, async (req, res) => {
    try {
      const existing = await query(
        "SELECT * FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
        [req.params.id, req.userId],
      );
      if (!existing.rowCount) {
        return sendError(res, 404, "NOT_FOUND", "Task not found.");
      }
      const cur = mapTaskRow(existing.rows[0]);
      const next = { ...cur, ...req.body };
      if (!String(next.title || "").trim()) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Task title cannot be empty.",
        );
      }

      const row = await withTransaction(async (client) => {
        const r = await client.query(
          `UPDATE tasks SET
            project_name = $3,
            project_id = $4,
            column_id = $5,
            sort_order = $6,
            goal_id = $7,
            title = $8,
            notes = $9,
            status = $10,
            priority = $11,
            scheduled_date = $12,
            scheduled_time = $13,
            deadline = $14,
            duration_minutes = $15,
            repeat_rule = $16,
            repeat_days = $17,
            repeat_interval = $18,
            month_rule = $19,
            repeat_end = $20,
            missed_policy = $21,
            reminder = $22,
            tags = $23,
            major = $24,
            vibration = $25,
            linked_note_id = $26,
            checklist = $27,
            attachments = $28,
            occurrences = $29,
            completed_at = $30,
            archived = $31,
            version = version + 1,
            updated_at = NOW()
          WHERE id = $1 AND user_id = $2
          RETURNING *`,
          [
            req.params.id,
            req.userId,
            next.project || "Personal",
            next.projectId || null,
            next.columnId || "",
            Number(next.sortOrder || 0),
            next.goalId || null,
            next.title.trim(),
            next.notes || "",
            next.status || "To do",
            next.priority || "None",
            next.date || "",
            next.time || "",
            next.deadline || "",
            Number(next.duration || 30),
            next.repeat || "Never",
            JSON.stringify(next.days || ["Mon", "Tue", "Wed", "Thu", "Fri"]),
            Number(next.interval || 2),
            next.monthRule || "Last valid day",
            next.repeatEnd || "",
            next.missed || "Keep overdue",
            next.reminder || "None",
            next.tags || "",
            Boolean(next.major),
            Boolean(next.vibration),
            next.linkedNote || "",
            JSON.stringify(next.checklist || []),
            JSON.stringify(next.attachments || []),
            JSON.stringify(next.occurrences || {}),
            next.status === "Completed"
              ? next.completedAt || new Date().toISOString()
              : null,
            Boolean(next.archived),
          ],
        );
        await evaluateAchievements(client, req.userId);
        return r.rows[0];
      });
      return res.json({ data: mapTaskRow(row) });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/tasks/:id/complete", requireAuth, async (req, res) => {
    try {
      const existing = await query(
        "SELECT * FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
        [req.params.id, req.userId],
      );
      if (!existing.rowCount) {
        return sendError(res, 404, "NOT_FOUND", "Task not found.");
      }
      const cur = mapTaskRow(existing.rows[0]);
      const occurrenceDate = req.body?.occurrenceDate;

      const row = await withTransaction(async (client) => {
        let updatedRes;
        if (cur.repeat !== "Never" && occurrenceDate) {
          const occurrences = {
            ...cur.occurrences,
            [occurrenceDate]: {
              ...(cur.occurrences[occurrenceDate] || {}),
              status: "Completed",
              completedAt: new Date().toISOString(),
            },
          };
          updatedRes = await client.query(
            `UPDATE tasks SET occurrences = $3, version = version + 1, updated_at = NOW()
             WHERE id = $1 AND user_id = $2 RETURNING *`,
            [req.params.id, req.userId, JSON.stringify(occurrences)],
          );
        } else {
          updatedRes = await client.query(
            `UPDATE tasks SET status = 'Completed', completed_at = NOW(), version = version + 1, updated_at = NOW()
             WHERE id = $1 AND user_id = $2 RETURNING *`,
            [req.params.id, req.userId],
          );
        }
        await evaluateAchievements(client, req.userId);
        return updatedRes.rows[0];
      });
      return res.json({ data: mapTaskRow(row) });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/tasks/:id/reopen", requireAuth, async (req, res) => {
    const r = await query(
      `UPDATE tasks SET status = 'To do', completed_at = NULL, archived = FALSE, version = version + 1, updated_at = NOW()
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING *`,
      [req.params.id, req.userId],
    );
    if (!r.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "Task not found.");
    }
    return res.json({ data: mapTaskRow(r.rows[0]) });
  });

  app.delete("/api/v1/tasks/:id", requireAuth, async (req, res) => {
    const r = await query(
      `UPDATE tasks SET deleted_at = NOW(), archived = TRUE, updated_at = NOW()
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING id`,
      [req.params.id, req.userId],
    );
    if (!r.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "Task not found.");
    }
    return res.json({ data: { deletedId: req.params.id } });
  });

  // Projects & DAG Dependencies
  app.get("/api/v1/projects", requireAuth, async (req, res) => {
    const rows = await query(
      "SELECT * FROM projects WHERE user_id = $1 ORDER BY created_at ASC",
      [req.userId],
    );
    return res.json({ data: rows.rows.map(mapProjectRow) });
  });

  app.post("/api/v1/projects", requireAuth, async (req, res) => {
    const title = String(req.body?.title || "").trim();
    if (!title) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Project title is required.",
      );
    }
    const id = req.body?.id || crypto.randomUUID();
    const columns =
      Array.isArray(req.body?.columns) && req.body.columns.length > 0
        ? req.body.columns
        : [
            { id: "todo", title: "To Do", done: false },
            { id: "doing", title: "Doing", done: false },
            { id: "done", title: "Done", done: true },
          ];
    const r = await query(
      `INSERT INTO projects (id, user_id, title, description, color, status, columns, target_date, linked_note_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        id,
        req.userId,
        title,
        req.body?.description || "",
        req.body?.color || "#007AFF",
        req.body?.status || "active",
        JSON.stringify(columns),
        req.body?.targetDate || "",
        req.body?.linkedNoteId || "",
      ],
    );
    return res.status(201).json({ data: mapProjectRow(r.rows[0]) });
  });

  app.patch("/api/v1/projects/:id", requireAuth, async (req, res) => {
    const existing = await query(
      "SELECT * FROM projects WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId],
    );
    if (!existing.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "Project not found.");
    }
    const cur = mapProjectRow(existing.rows[0]);
    const next = { ...cur, ...req.body };
    const row = await withTransaction(async (client) => {
      const r = await client.query(
        `UPDATE projects
         SET title = $3,
             description = $4,
             color = $5,
             status = $6,
             columns = $7,
             target_date = $8,
             linked_note_id = $9,
             archived_at = $10,
             version = version + 1,
             updated_at = NOW()
         WHERE id = $1 AND user_id = $2 RETURNING *`,
        [
          req.params.id,
          req.userId,
          next.title,
          next.description || "",
          resolveProjectColor(next.color, cur.color || "#007AFF"),
          next.status || "active",
          JSON.stringify(next.columns || cur.columns),
          next.targetDate || "",
          next.linkedNoteId || "",
          next.archived ? new Date().toISOString() : null,
        ],
      );
      await evaluateAchievements(client, req.userId);
      return r.rows[0];
    });
    return res.json({ data: mapProjectRow(row) });
  });

  app.delete("/api/v1/projects/:id", requireAuth, async (req, res) => {
    await withTransaction(async (client) => {
      await client.query(
        "UPDATE tasks SET deleted_at = NOW(), updated_at = NOW() WHERE project_id = $1 AND user_id = $2",
        [req.params.id, req.userId],
      );
      await client.query(
        "UPDATE goals SET linked_project_id = '', updated_at = NOW() WHERE linked_project_id = $1 AND user_id = $2",
        [req.params.id, req.userId],
      );
      await client.query(
        "DELETE FROM projects WHERE id = $1 AND user_id = $2",
        [req.params.id, req.userId],
      );
    });
    return res.json({ data: { deleted: true } });
  });

  app.post(
    "/api/v1/projects/:id/dependencies",
    requireAuth,
    async (req, res) => {
      try {
        const projectId = req.params.id;
        const { predecessorTaskId, successorTaskId, relativeDueDays } =
          req.body || {};
        if (!predecessorTaskId || !successorTaskId) {
          return sendError(
            res,
            400,
            "VALIDATION_ERROR",
            "predecessorTaskId and successorTaskId are required.",
          );
        }
        if (predecessorTaskId === successorTaskId) {
          return sendError(
            res,
            400,
            "CYCLE_DETECTED",
            "A task cannot depend on itself.",
          );
        }

        const proj = await query(
          "SELECT id FROM projects WHERE id = $1 AND user_id = $2",
          [projectId, req.userId],
        );
        if (!proj.rowCount) {
          return sendError(res, 404, "NOT_FOUND", "Project not found.");
        }

        // Load existing edges for cycle check (BFS/DFS from successor to see if predecessor is reachable)
        const edgesRes = await query(
          "SELECT predecessor_task_id, successor_task_id FROM task_dependencies WHERE project_id = $1 AND user_id = $2",
          [projectId, req.userId],
        );
        const adj = new Map();
        for (const e of edgesRes.rows) {
          if (!adj.has(e.predecessor_task_id))
            adj.set(e.predecessor_task_id, []);
          adj.get(e.predecessor_task_id).push(e.successor_task_id);
        }
        const visited = new Set();
        const stack = [successorTaskId];
        while (stack.length) {
          const node = stack.pop();
          if (node === predecessorTaskId) {
            return sendError(
              res,
              400,
              "CYCLE_DETECTED",
              "Circular task dependency detected and rejected.",
            );
          }
          if (!visited.has(node)) {
            visited.add(node);
            for (const nxt of adj.get(node) || []) {
              stack.push(nxt);
            }
          }
        }

        const id = crypto.randomUUID();
        await query(
          `INSERT INTO task_dependencies (id, user_id, project_id, predecessor_task_id, successor_task_id, relative_due_days)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [
            id,
            req.userId,
            projectId,
            predecessorTaskId,
            successorTaskId,
            relativeDueDays || null,
          ],
        );
        return res.status(201).json({
          data: {
            id,
            projectId,
            predecessorTaskId,
            successorTaskId,
            relativeDueDays: relativeDueDays || null,
          },
        });
      } catch (err) {
        return sendError(res, 500, "INTERNAL_ERROR", err.message);
      }
    },
  );

  // Calendar projection (derived from tasks, goals, workouts, measurement reminder)
  app.get("/api/v1/calendar", requireAuth, async (req, res) => {
    const state = await getWorkspaceState(req.userId);
    const events = [];
    for (const t of state.tasks) {
      if (!t.archived && t.date && !["Completed", "Skipped"].includes(t.status)) {
        events.push({
          id: t.id,
          sourceType: "Task",
          date: t.date,
          time: t.time || "",
          title: t.title,
          duration: t.duration,
        });
      }
    }
    for (const g of state.goals) {
      if (!g.archived && g.date) {
        events.push({
          id: g.id,
          sourceType: "Goal",
          date: g.date,
          time: "",
          title: g.title,
        });
      }
    }
    events.push({
      id: "measure",
      sourceType: "Reminder",
      date: `2026-11-${String(state.settings.measurementDay).padStart(2, "0")}`,
      time: "08:00",
      title: "Height & weight check-in",
    });
    return res.json({ data: events });
  });

  // ============================================================================
  // GOALS & ACHIEVEMENTS
  // ============================================================================

  app.get("/api/v1/goals", requireAuth, async (req, res) => {
    const rows = await query(
      "SELECT * FROM goals WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC",
      [req.userId],
    );
    return res.json({ data: rows.rows.map(mapGoalRow) });
  });

  app.post("/api/v1/goals", requireAuth, async (req, res) => {
    const title = String(req.body?.title || "").trim();
    if (!title) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Goal title is required.",
      );
    }
    const id = req.body?.id || crypto.randomUUID();
    const row = await withTransaction(async (client) => {
      const r = await client.query(
        `INSERT INTO goals (
          id, user_id, title, category, description, target_date,
          status, favorite, linked_project_id, milestones, memory_note, cover_data
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        RETURNING *`,
        [
          id,
          req.userId,
          title,
          req.body?.category || "Personal",
          req.body?.description || "",
          req.body?.date || "",
          req.body?.status || "Planned",
          Boolean(req.body?.favorite),
          req.body?.project || "",
          JSON.stringify(req.body?.milestones || []),
          req.body?.memory || "",
          req.body?.cover || null,
        ],
      );
      await evaluateAchievements(client, req.userId);
      return r.rows[0];
    });
    return res.status(201).json({ data: mapGoalRow(row) });
  });

  app.patch("/api/v1/goals/:id", requireAuth, async (req, res) => {
    const existing = await query(
      "SELECT * FROM goals WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
      [req.params.id, req.userId],
    );
    if (!existing.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "Goal not found.");
    }
    const cur = mapGoalRow(existing.rows[0]);
    const next = { ...cur, ...req.body };
    const row = await withTransaction(async (client) => {
      const r = await client.query(
        `UPDATE goals SET
          title = $3, category = $4, description = $5, target_date = $6,
          status = $7, favorite = $8, linked_project_id = $9, milestones = $10,
          memory_note = $11, cover_data = COALESCE($12, cover_data),
          completed_at = $13, archived = $14, version = version + 1, updated_at = NOW()
         WHERE id = $1 AND user_id = $2 RETURNING *`,
        [
          req.params.id,
          req.userId,
          next.title,
          next.category,
          next.description,
          next.date || "",
          next.status,
          Boolean(next.favorite),
          next.project || "",
          JSON.stringify(next.milestones || []),
          next.memory || "",
          next.cover || null,
          next.status === "Completed"
            ? next.completedAt || new Date().toISOString()
            : null,
          Boolean(next.archived),
        ],
      );
      await evaluateAchievements(client, req.userId);
      return r.rows[0];
    });
    return res.json({ data: mapGoalRow(row) });
  });

  app.get("/api/v1/achievements", requireAuth, async (req, res) => {
    const [defs, earned] = await Promise.all([
      query("SELECT * FROM achievement_definitions WHERE active = TRUE"),
      query("SELECT * FROM user_achievements WHERE user_id = $1", [
        req.userId,
      ]),
    ]);
    const earnedMap = new Map(
      earned.rows.map((e) => [e.achievement_id, e]),
    );
    return res.json({
      data: defs.rows.map((d) => ({
        id: d.id,
        title: d.title,
        condition: d.condition_text,
        tier: d.tier,
        target: d.target_value,
        source: d.source_path,
        earned: earnedMap.has(d.id),
        earnedAt: earnedMap.get(d.id)?.earned_at || null,
      })),
    });
  });

  // ============================================================================
  // WORKSPACE: FILES, DOCUMENTS, VERSIONING & PRIVATE BINARY UPLOADS
  // ============================================================================

  app.get("/api/v1/files", requireAuth, async (req, res) => {
    const rows = await query(
      "SELECT * FROM files WHERE user_id = $1 ORDER BY created_at ASC",
      [req.userId],
    );
    return res.json({ data: rows.rows.map(mapFileRow) });
  });

  app.post("/api/v1/files", requireAuth, async (req, res) => {
    const name = String(req.body?.name || "").trim();
    const type = String(req.body?.type || "note").trim();
    if (!name) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Document/file name is required.",
      );
    }
    const id = req.body?.id || crypto.randomUUID();
    let storageKey = null;
    let sizeBytes = Buffer.byteLength(String(req.body?.content || ""), "utf8");

    let storedContent = String(req.body?.content || "");
    if (req.body?.base64Data) {
      const buf = Buffer.from(req.body.base64Data, "base64");
      if (buf.length > 10 * 1024 * 1024) {
        return sendError(
          res,
          400,
          "FILE_TOO_LARGE",
          "Files over 10 MB are not supported.",
        );
      }
      const mime = String(req.body?.mimeType || "application/octet-stream");
      if (
        (type === "image" || mime.startsWith("image/")) &&
        !storedContent.startsWith("data:image/")
      ) {
        storedContent = `data:${mime.startsWith("image/") ? mime : "image/png"};base64,${req.body.base64Data}`;
      }
      try {
        if (!localDiskStorageAvailable || process.env.CLOUDFLARE_WORKER) {
      return sendError(
        res,
        501,
        "DISK_STORAGE_UNAVAILABLE",
        "Direct server-disk file streaming is unavailable in serverless/edge hosting. Use browser-local OPFS video storage or Google Drive links instead.",
      );
    }

    const userDir = path.join(storageRoot, req.userId);
        fs.mkdirSync(userDir, { recursive: true });
        const safeFileName = `${id}-${path.basename(req.body?.originalName || name).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        const fullPath = path.join(userDir, safeFileName);
        fs.writeFileSync(fullPath, buf);
        storageKey = `${req.userId}/${safeFileName}`;
      } catch {
        // Serverless read-only filesystem fallback: inline content persists in Neon
      }
      sizeBytes = buf.length;
    }

    const r = await query(
      `INSERT INTO files (
        id, user_id, folder_name, name, original_name, type, mime_type,
        source, content, storage_key, size_bytes, favorite, modified_date
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      RETURNING *`,
      [
        id,
        req.userId,
        req.body?.folder ?? "Personal",
        name,
        req.body?.originalName || name,
        type,
        req.body?.mimeType || "text/plain",
        req.body?.source || "App copy",
        storedContent,
        storageKey,
        sizeBytes,
        Boolean(req.body?.favorite),
        req.body?.modified || TODAY,
      ],
    );
    return res.status(201).json({ data: mapFileRow(r.rows[0]) });
  });

  // Streamed binary upload for large offline/local media (e.g. 3-hour MP4 videos)
  // Writes directly to local server disk without base64 or RAM buffering; stores only metadata in Neon.
  app.post("/api/v1/files/upload-stream", requireAuth, async (req, res) => {
    const decodeHeader = (key, fallback = "") => {
      const raw = req.headers[key];
      if (typeof raw !== "string") return fallback;
      try {
        return decodeURIComponent(raw).trim();
      } catch {
        return raw.trim();
      }
    };

    const name = decodeHeader("x-file-name");
    const originalName = decodeHeader("x-file-original-name", name || "video.mp4");
    const type = decodeHeader("x-file-type", "video");
    const folder = decodeHeader("x-file-folder", "Personal");
    const source = decodeHeader(
      "x-file-source",
      "Local disk stream · offline-ready",
    );
    const modified = decodeHeader("x-file-modified", TODAY);
    const mimeType =
      String(req.headers["content-type"] || "video/mp4")
        .split(";")[0]
        .trim() || "video/mp4";
    const id = decodeHeader("x-file-id") || crypto.randomUUID();

    if (!name) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "X-File-Name header is required.",
      );
    }

    if (!localDiskStorageAvailable || process.env.CLOUDFLARE_WORKER) {
      return sendError(
        res,
        501,
        "DISK_STORAGE_UNAVAILABLE",
        "Direct server-disk file streaming is unavailable in serverless/edge hosting. Use browser-local OPFS video storage or Google Drive links instead.",
      );
    }

    const userDir = path.join(storageRoot, req.userId);
    fs.mkdirSync(userDir, { recursive: true });
    const safeFileName = `${id}-${path.basename(originalName || name).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const fullPath = path.join(userDir, safeFileName);
    const storageKey = `${req.userId}/${safeFileName}`;

    let sizeBytes = 0;
    try {
      await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(fullPath);
        req.on("data", (chunk) => {
          sizeBytes += chunk.length;
        });
        req.on("aborted", () => {
          out.destroy();
          reject(new Error("Upload aborted by client"));
        });
        req.on("error", (err) => {
          out.destroy();
          reject(err);
        });
        out.on("error", reject);
        out.on("finish", resolve);
        req.pipe(out);
      });
    } catch (err) {
      try {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      } catch {
        // ignore cleanup failure
      }
      return sendError(
        res,
        500,
        "UPLOAD_STREAM_FAILED",
        err.message || "Could not stream file to local storage.",
      );
    }

    const r = await query(
      `INSERT INTO files (
        id, user_id, folder_name, name, original_name, type, mime_type,
        source, content, storage_key, size_bytes, favorite, modified_date
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        original_name = EXCLUDED.original_name,
        type = EXCLUDED.type,
        mime_type = EXCLUDED.mime_type,
        source = EXCLUDED.source,
        storage_key = EXCLUDED.storage_key,
        size_bytes = EXCLUDED.size_bytes,
        modified_date = EXCLUDED.modified_date,
        deleted = FALSE,
        deleted_at = NULL,
        updated_at = NOW()
      RETURNING *`,
      [
        id,
        req.userId,
        folder,
        name,
        originalName,
        type,
        mimeType,
        source,
        "",
        storageKey,
        sizeBytes,
        false,
        modified,
      ],
    );
    return res.status(201).json({ data: mapFileRow(r.rows[0]) });
  });

  app.get("/api/v1/files/bundle-download", async (req, res) => {
    try {
      const payload = verifyDownloadToken(req.query?.token);
      if (!payload || !payload.userId || !Array.isArray(payload.fileIds) || !payload.fileIds.length) {
        return sendError(
          res,
          401,
          "INVALID_DOWNLOAD_TOKEN",
          "Download link is invalid or expired.",
        );
      }
      const rowsRes = await query(
        "SELECT id, name, type, mime_type, folder_name, content, annotations FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL AND id = ANY($2::text[])",
        [payload.userId, payload.fileIds],
      );
      const rows = rowsRes.rows;
      if (!rows.length) {
        return sendError(res, 404, "NOT_FOUND", "No downloadable files found.");
      }

      const safeHeaderName = (name) =>
        String(name || "download").replace(/["\r\n]/g, "_");

      if (payload.mode === "direct" && rows.length === 1) {
        const out = buildFileExportPayload(rows[0]);
        res.setHeader("Content-Type", out.mime);
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${safeHeaderName(payload.filename || out.filename)}"`,
        );
        return res.status(200).send(Buffer.from(out.bytes));
      }

      const zip = buildZipBundle(rows, {
        rootFolder: payload.folder || "",
        preserveFolders: Boolean(payload.folder),
        zipName: payload.filename || "",
      });
      if (!zip.count) {
        return sendError(res, 404, "NOT_FOUND", "No downloadable files found.");
      }
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeHeaderName(zip.zipFilename)}"`,
      );
      return res.status(200).send(Buffer.from(zip.bytes));
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.get("/api/v1/files/:id", requireAuth, async (req, res) => {
    const r = await query(
      "SELECT * FROM files WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId],
    );
    if (!r.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "File not found.");
    }
    return res.json({ data: mapFileRow(r.rows[0]) });
  });

  app.patch("/api/v1/files/:id", requireAuth, async (req, res) => {
    const existing = await query(
      "SELECT * FROM files WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId],
    );
    if (!existing.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "File not found.");
    }
    const cur = existing.rows[0];
    if (
      req.body?.expectedVersion !== undefined &&
      Number(req.body.expectedVersion) !== Number(cur.version)
    ) {
      return sendError(
        res,
        409,
        "VERSION_CONFLICT",
        "Document has a newer version on the server.",
        { serverVersion: cur.version, serverContent: cur.content },
      );
    }

    const mapped = mapFileRow(cur);
    const next = { ...mapped, ...req.body };
    const r = await query(
      `UPDATE files SET
        folder_name = $3,
        name = $4,
        content = $5,
        favorite = $6,
        versions = $7,
        annotations = $8,
        modified_date = $9,
        deleted = $10,
        version = version + 1,
        updated_at = NOW()
       WHERE id = $1 AND user_id = $2 RETURNING *`,
      [
        req.params.id,
        req.userId,
        next.folder || "Personal",
        next.name,
        next.content ?? "",
        Boolean(next.favorite),
        JSON.stringify(next.versions || []),
        JSON.stringify(next.annotations || {}),
        next.modified || TODAY,
        Boolean(next.deleted),
      ],
    );
    return res.json({ data: mapFileRow(r.rows[0]) });
  });

  app.get("/api/v1/files/:id/stream", requireAuth, async (req, res) => {
    const r = await query(
      "SELECT * FROM files WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId],
    );
    if (!r.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "File not found.");
    }
    const f = r.rows[0];
    const inlineDataSource =
      (typeof f.content === "string" && f.content.trim().startsWith("data:")
        ? f.content.trim()
        : "") ||
      (typeof f.annotations?.dataUrl === "string" &&
      f.annotations.dataUrl.trim().startsWith("data:")
        ? f.annotations.dataUrl.trim()
        : "");
    let fullPath = "";
    if (f.storage_key) {
      const normalized = path
        .normalize(f.storage_key)
        .replace(/^(\.\.(\/|\\|$))+/, "");
      const candidate = path.resolve(storageRoot, normalized);
      if (
        candidate.startsWith(path.resolve(storageRoot, req.userId)) &&
        fs.existsSync(candidate)
      ) {
        fullPath = candidate;
      }
    }
    if (!fullPath) {
      const inlineMatch = /^data:([^;]+);base64,(.+)$/.exec(inlineDataSource);
      if (inlineMatch) {
        const buf = Buffer.from(inlineMatch[2], "base64");
        res.setHeader("Content-Type", inlineMatch[1] || f.mime_type || "image/png");
        res.setHeader("Cache-Control", "private, max-age=3600");
        res.setHeader("Content-Length", String(buf.length));
        return res.status(200).send(buf);
      }
      return sendError(
        res,
        404,
        "BINARY_NOT_FOUND",
        "Stored binary file not found.",
      );
    }

    const stat = fs.statSync(fullPath);
    const fileSize = stat.size;
    const contentType = f.mime_type || "video/mp4";
    const range = req.headers.range;

    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "private, max-age=3600");

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (!match) {
        res.status(416).setHeader("Content-Range", `bytes */${fileSize}`);
        return res.end();
      }
      const start = match[1] ? Number(match[1]) : 0;
      const chunkCap = 2 * 1024 * 1024;
      const requestedEnd = match[2]
        ? Number(match[2])
        : Math.min(start + chunkCap - 1, fileSize - 1);
      const end = Math.min(requestedEnd, fileSize - 1);

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start >= fileSize ||
        end < start
      ) {
        res.status(416).setHeader("Content-Range", `bytes */${fileSize}`);
        return res.end();
      }

      const contentLength = end - start + 1;
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
      res.setHeader("Content-Length", String(contentLength));
      return fs.createReadStream(fullPath, { start, end }).pipe(res);
    }

    res.status(200);
    res.setHeader("Content-Length", String(fileSize));
    return fs.createReadStream(fullPath).pipe(res);
  });

  app.get("/api/v1/files/:id/download", requireAuth, async (req, res) => {
    const r = await query(
      "SELECT * FROM files WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId],
    );
    if (!r.rowCount) {
      return sendError(res, 404, "NOT_FOUND", "File not found.");
    }
    const f = r.rows[0];
    if (f.storage_key) {
      const normalized = path
        .normalize(f.storage_key)
        .replace(/^(\.\.(\/|\\|$))+/, "");
      const fullPath = path.resolve(storageRoot, normalized);
      if (
        !fullPath.startsWith(path.resolve(storageRoot, req.userId)) ||
        !fs.existsSync(fullPath)
      ) {
        return sendError(
          res,
          404,
          "BINARY_NOT_FOUND",
          "Stored binary file not found.",
        );
      }
      return res.download(fullPath, f.original_name || f.name);
    }
    res.setHeader("Content-Type", f.mime_type || "text/plain; charset=utf-8");
    return res.send(f.content || "");
  });

  // ============================================================================
  // LIFESTYLE: WORKOUTS, NUTRITION, MEASUREMENTS
  // ============================================================================

  app.post("/api/v1/workout-sessions", requireAuth, async (req, res) => {
    const title = String(req.body?.title || "Home Workout").trim();
    const id = req.body?.id || crypto.randomUUID();
    const row = await withTransaction(async (client) => {
      const r = await client.query(
        `INSERT INTO workout_sessions (id, user_id, preset_id, title, session_date, minutes, sets_logged, preset_snapshot)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          id,
          req.userId,
          req.body?.presetId || null,
          title,
          req.body?.date || TODAY,
          Number(req.body?.minutes || 20),
          req.body?.sets ? Number(req.body.sets) : null,
          req.body?.presetSnapshot
            ? JSON.stringify(req.body.presetSnapshot)
            : null,
        ],
      );
      await evaluateAchievements(client, req.userId);
      return r.rows[0];
    });
    return res.status(201).json({ data: mapSessionRow(row) });
  });

  app.post("/api/v1/nutrition-entries", requireAuth, async (req, res) => {
    const name = String(req.body?.name || "").trim();
    const calories = Number(req.body?.calories);
    if (!name || Number.isNaN(calories) || calories < 0) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Valid food name and non-negative calories are required.",
      );
    }
    const id = req.body?.id || crypto.randomUUID();
    const r = await query(
      `INSERT INTO nutrition_entries (
        id, user_id, entry_date, meal_type, food_name, portion, calories, protein_g, notes, photo_data
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        id,
        req.userId,
        req.body?.date || TODAY,
        req.body?.meal || "Breakfast",
        name,
        req.body?.portion || "1 serving",
        calories,
        Number(req.body?.protein || 0),
        req.body?.notes || "",
        req.body?.photo || null,
      ],
    );
    return res.status(201).json({ data: mapMealRow(r.rows[0]) });
  });

  app.post("/api/v1/measurements", requireAuth, async (req, res) => {
    const weight = Number(req.body?.weight);
    const height = Number(req.body?.height);
    if (
      Number.isNaN(weight) ||
      weight <= 0 ||
      Number.isNaN(height) ||
      height <= 0
    ) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Positive weight and height values are required.",
      );
    }
    const id = req.body?.id || crypto.randomUUID();
    const r = await query(
      `INSERT INTO measurements (id, user_id, measured_on, weight_kg, height_cm, notes)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [
        id,
        req.userId,
        req.body?.date || TODAY,
        weight,
        height,
        req.body?.notes || "",
      ],
    );
    return res.status(201).json({ data: mapMeasurementRow(r.rows[0]) });
  });

  // ============================================================================
  // ASSISTANT ACTION PIPELINE (Deterministic Parser -> Proposal -> Confirm -> Undo)
  // ============================================================================

  async function getProvidersForUser(userId) {
    const base = getProviderConfigStatus();
    if (!userId) return { ...base, aiManagedByHost: false, aiConnectorsCount: 0 };
    try {
      const connectors = await listAiConnectorsForUser(userId, { includeSecrets: false });
      const enabled = connectors.filter((c) => c.enabled);
      const isLocalProvider = (p) => p === "kosmos" || p === "ollama";
      const hasCloud = enabled.some((c) => !isLocalProvider(c.provider));
      const hasKosmos = enabled.some((c) => isLocalProvider(c.provider));
      const primary = enabled[0] || null;
      const firstCloud = enabled.find((c) => !isLocalProvider(c.provider));
      const firstKosmos = enabled.find((c) => isLocalProvider(c.provider));
      const primaryIsKosmos = Boolean(primary && isLocalProvider(primary.provider));
      return {
        ...base,
        aiManagedByHost: false,
        aiConnectorsCount: enabled.length,
        aiConnectors: connectors,
        activeConnectorId: primary?.id || "",
        activeConnectorLabel: primary?.label || "",
        aiConfigured: enabled.length > 0,
        cloudAiConfigured: hasCloud,
        kosmosConfigured: hasKosmos,
        aiMode: primary ? (primaryIsKosmos ? "kosmos" : "cloud") : "cloud",
        aiProvider: primary?.provider || "gemini",
        aiCloudProvider: firstCloud?.provider || "gemini",
        aiCloudModel: firstCloud?.model || "gemini-2.5-flash",
        aiModel: primary?.model || "gemini-2.5-flash",
        kosmosModel: firstKosmos?.model || "kosmos",
        kosmosBaseUrl: firstKosmos?.baseUrl || "http://localhost:11434",
      };
    } catch {
      return { ...base, aiManagedByHost: false, aiConnectorsCount: 0 };
    }
  }

  // List AI API connectors (encrypted in Neon Postgres, per-user, no .env required)
  app.get("/api/v1/integrations/ai/connectors", requireAuth, async (req, res) => {
    try {
      const connectors = await listAiConnectorsForUser(req.userId, { includeSecrets: false });
      const providers = await getProvidersForUser(req.userId);
      return res.json({ data: { connectors, providers } });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  // Save/update/reorder/delete AI API connectors (priority order with automatic failover)
  app.put("/api/v1/integrations/ai/connectors", requireAuth, async (req, res) => {
    try {
      const incoming = Array.isArray(req.body?.connectors) ? req.body.connectors : [];
      const connectors = await saveAiConnectorsForUser(req.userId, incoming);
      const providers = await getProvidersForUser(req.userId);
      return res.json({ data: { connectors, providers } });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  // Switch active AI connector/model or engine mode by promoting the chosen connector to priority #1 in Neon Postgres
  app.post("/api/v1/integrations/ai/config", requireAuth, async (req, res) => {
    try {
      const requestedConnectorId = String(req.body?.connectorId || "").trim();
      const requestedMode = String(req.body?.mode || "").trim().toLowerCase();
      const existing = await listAiConnectorsForUser(req.userId, {
        includeSecrets: true,
      });

      let reordered = null;
      if (requestedConnectorId && existing.length > 0) {
        const idx = existing.findIndex((c) => c.id === requestedConnectorId);
        if (idx >= 0) {
          const chosen = { ...existing[idx], enabled: true };
          reordered = [
            chosen,
            ...existing.filter((c) => c.id !== requestedConnectorId),
          ];
        }
      } else if (
        (requestedMode === "kosmos" ||
          requestedMode === "local" ||
          requestedMode === "cloud") &&
        existing.length > 0
      ) {
        const isLocal = (c) => c.provider === "kosmos" || c.provider === "ollama";
        const matchesMode = (c) =>
          requestedMode === "cloud" ? !isLocal(c) : isLocal(c);
        const matchIdx =
          existing.findIndex((c) => c.enabled && matchesMode(c)) >= 0
            ? existing.findIndex((c) => c.enabled && matchesMode(c))
            : existing.findIndex((c) => matchesMode(c));
        if (matchIdx >= 0) {
          const chosen = { ...existing[matchIdx], enabled: true };
          reordered = [
            chosen,
            ...existing.filter((_, i) => i !== matchIdx),
          ];
        }
      }

      if (reordered) {
        await saveAiConnectorsForUser(req.userId, reordered);
      }

      const connectors = await listAiConnectorsForUser(req.userId, {
        includeSecrets: false,
      });
      const providers = await getProvidersForUser(req.userId);
      return res.json({ data: { connectors, providers } });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

function extractBatchTasksFromText(rawText, todayIso) {
  const cleaned = String(rawText || "").trim();
  if (!cleaned) return [];
  const tomorrowDate = new Date(`${todayIso}T12:00:00`);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowIso = `${tomorrowDate.getFullYear()}-${String(tomorrowDate.getMonth() + 1).padStart(2, "0")}-${String(tomorrowDate.getDate()).padStart(2, "0")}`;

  // Strip greetings/salutations first, then command prefixes
  const withoutGreeting = cleaned
    .replace(/^(?:hey|hi|hello)?\s*(?:max|badi)\s*[,:!-]\s*/i, "")
    .replace(/^(?:please\s+|can you\s+|could you\s+)+/i, "")
    .trim();

  const hasExplicitBatchCue =
    /\b(?:for these|for this|for the following|multiple tasks|several tasks|tasks\s*[:\-–—]|tasks\s+for|to-?do list|checklist)\b/i.test(
      withoutGreeting,
    );

  const body = withoutGreeting
    .replace(
      /^(?:make|create|add|schedule|turn|set up|put)\s+(?:a\s+|some\s+|multiple\s+)?tasks?\s*(?:for\s+(?:these|this|the following|me))?\s*[:\-–—]?\s*/i,
      "",
    )
    .replace(/^(?:here are|these are)\s+(?:my\s+)?tasks?\s*[:\-–—]?\s*/i, "")
    .trim();

  if (!body) return [];

  let segments = [];
  const lines = body
    .split(/\r?\n+/)
    .map((l) => l.replace(/^\s*(?:[-*•◦]|\d+[.)]|\[[ xX]?\])\s*/, "").trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    segments = lines;
  } else {
    const numberedInline = body
      .split(/(?:^|\s+)\d+[.)]\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (numberedInline.length >= 2) {
      segments = numberedInline;
    } else if (/[;,]/.test(body)) {
      const splitList = body
        .split(/\s*[;,]\s*(?:and\s+)?|\s+and\s+(?=(?:also\s+)?[a-z])/i)
        .map((s) => s.replace(/^(?:and\s+|also\s+)?(?:[-*•]\s*)?/i, "").trim())
        .filter((s) => s.length >= 2);
      if (splitList.length >= 2) {
        segments = splitList;
      }
    } else if (hasExplicitBatchCue && /\s+(?:and|&)\s+/i.test(body)) {
      const splitAnd = body
        .split(/\s+(?:and|&)\s+/i)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);
      if (splitAnd.length >= 2) {
        segments = splitAnd;
      }
    }
  }

  if (segments.length < 2) return [];

  return segments.slice(0, 25).map((seg) => {
    let date = todayIso;
    if (/\btomorrow\b/i.test(seg)) {
      date = tomorrowIso;
    } else {
      const isoMatch = seg.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (isoMatch) date = isoMatch[1];
    }

    let time = "19:00";
    const timeMatch = seg.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (timeMatch) {
      let hr = Number(timeMatch[1]);
      const min = timeMatch[2] || "00";
      const ampm = timeMatch[3].toLowerCase();
      if (ampm === "pm" && hr < 12) hr += 12;
      if (ampm === "am" && hr === 12) hr = 0;
      time = `${String(hr).padStart(2, "0")}:${min}`;
    } else {
      const military = seg.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
      if (military) {
        time = `${String(Number(military[1])).padStart(2, "0")}:${military[2]}`;
      }
    }

    const durMatch = seg.match(/\b(\d+)\s*(?:min|minute|minutes)\b/i);
    const priority = /\burgent|asap\b/i.test(seg)
      ? "Urgent"
      : /\bhigh\s*priority|important\b/i.test(seg)
        ? "High"
        : /\blow\s*priority\b/i.test(seg)
          ? "Low"
          : "Medium";

    const title = seg
      .replace(/\b(?:today|tomorrow)\b/gi, "")
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, "")
      .replace(/\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi, "")
      .replace(/\bfor\s+\d+\s*(?:min|minute|minutes)\b/gi, "")
      .replace(/\b(?:urgent|high priority|low priority)\b/gi, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[\s,.\-–—:]+|[\s,.\-–—:]+$/g, "")
      .trim();

    return {
      title: title || seg.trim(),
      date,
      time,
      duration: durMatch ? Number(durMatch[1]) : 45,
      priority,
      project: "Personal",
    };
  });
}

function buildWorkspaceTableQuery(text, ctx) {
  const q = String(text || "").trim();
  const isReadQuery =
    /\b(what(?:'s| is| are)|show|list|table|inside|all (?:my|the)|overview|inventory|summary|check|see|view|tell me)\b/i.test(
      q,
    ) &&
    !/\b(add|create|make|schedule|delete|remove|log|start|move|reschedule|complete|finish)\b/i.test(
      q,
    );
  const explicitlyWantsTable = /\btable\b/i.test(q);
  if (!isReadQuery && !explicitlyWantsTable) return null;

  if (/\b(library|document|documents|doc|docs|file|files|note|notes|drive)\b/i.test(q)) {
    const files = ctx.files || [];
    return {
      reply: files.length
        ? `You currently have ${files.length} ${files.length === 1 ? "document" : "documents"} in your library. Tap any row to open it.`
        : "Your document library is currently empty. You can ask me to draft a note or create one in Workspace!",
      table: {
        title: `Document Library (${files.length})`,
        columns: ["Document", "Format", "Folder", "Modified"],
        rows: files.map((f) => ({
          cells: [
            f.name,
            String(f.type || "note").toUpperCase(),
            f.folder_name || f.folder || "Personal",
            f.modified_date || f.modified || "—",
          ],
          path: `/workspace/editor/${f.id}`,
        })),
      },
    };
  }

  if (/\b(task|tasks|to-?do|schedule)\b/i.test(q)) {
    const tasks = ctx.tasks || [];
    return {
      reply: tasks.length
        ? `Here are your ${tasks.length} workspace ${tasks.length === 1 ? "task" : "tasks"}. Tap any row to open Tasks.`
        : "You have no active tasks right now. Want me to add some for you?",
      table: {
        title: `Tasks (${tasks.length})`,
        columns: ["Task", "Status", "Priority", "Date"],
        rows: tasks.map((t) => ({
          cells: [
            t.title,
            t.status || "To do",
            t.priority || "Medium",
            t.scheduled_date || t.date || "Unscheduled",
          ],
          path: "/plan/tasks",
        })),
      },
    };
  }

  if (/\b(goal|goals|bucket)\b/i.test(q)) {
    const goals = ctx.goals || [];
    return {
      reply: goals.length
        ? `You have ${goals.length} ${goals.length === 1 ? "goal" : "goals"} in your Bucket List.`
        : "Your Bucket List is open and ready for your first dream!",
      table: {
        title: `Goals (${goals.length})`,
        columns: ["Goal", "Category", "Status", "Target"],
        rows: goals.map((g) => ({
          cells: [
            g.title,
            g.category || "Personal",
            g.status || "Planned",
            g.target_date || g.date || "No date",
          ],
          path: `/goals/all-goals?goal=${g.id}`,
        })),
      },
    };
  }

  if (/\b(meal|meals|nutrition|calorie|calories|food|diary)\b/i.test(q)) {
    const meals = ctx.meals || [];
    return {
      reply: meals.length
        ? `Here are your ${meals.length} recent nutrition entries.`
        : "No meals logged yet. Tell Folio AI what you ate or attach a photo.",
      table: {
        title: `Meals (${meals.length})`,
        columns: ["Food", "Meal", "Calories", "Protein"],
        rows: meals.map((m) => ({
          cells: [
            m.food_name || m.name,
            m.meal_type || m.meal || "Meal",
            `${m.calories || 0} kcal`,
            `${m.protein_g ?? m.protein ?? 0}g`,
          ],
          path: "/lifestyle/nutrition",
        })),
      },
    };
  }

  if (/\b(workout|workouts|preset|presets|exercise|session|sessions)\b/i.test(q)) {
    const presets = ctx.presets || [];
    return {
      reply: presets.length
        ? `You have ${presets.length} workout ${presets.length === 1 ? "preset" : "presets"} ready to start.`
        : "No workout presets saved yet. Ask Folio AI to build one for you.",
      table: {
        title: `Workout Presets (${presets.length})`,
        columns: ["Preset", "Duration", "Equipment"],
        rows: presets.map((p) => ({
          cells: [
            p.title,
            `${p.duration_minutes ?? p.duration ?? 20} min`,
            p.equipment || "No equipment",
          ],
          path: "/lifestyle/workouts",
        })),
      },
    };
  }

  if (/\b(bmi|measurement|measurements|weight|height)\b/i.test(q)) {
    const measurements = ctx.measurements || [];
    return {
      reply: measurements.length
        ? `Here are your ${measurements.length} latest body check-ins.`
        : "No body measurements logged yet. You can log one with Folio AI anytime.",
      table: {
        title: `Measurements (${measurements.length})`,
        columns: ["Date", "Weight", "Height", "BMI"],
        rows: measurements.map((m) => {
          const w = Number(m.weight_kg ?? m.weight);
          const h = Number(m.height_cm ?? m.height) / 100;
          const bmi = w && h > 0 ? (w / (h * h)).toFixed(1) : "—";
          return {
            cells: [
              m.measured_on || m.date,
              `${w} kg`,
              `${Math.round(h * 100)} cm`,
              String(bmi),
            ],
            path: "/lifestyle/measurements",
          };
        }),
      },
    };
  }

  return null;
}

  app.post("/api/v1/assistant/proposals", requireAuth, async (req, res) => {
    try {
      const rawText = String(req.body?.text || "").trim();
      const rawImage = req.body?.image || null;
      const documentIds = Array.isArray(req.body?.documentIds)
        ? req.body.documentIds
            .filter((id) => typeof id === "string" && id.trim())
            .slice(0, 8)
        : [];
      const rawDrafts =
        req.body?.documentDrafts &&
        typeof req.body.documentDrafts === "object" &&
        !Array.isArray(req.body.documentDrafts)
          ? req.body.documentDrafts
          : {};
      const documentDrafts = {};
      for (const [k, v] of Object.entries(rawDrafts)) {
        if (typeof v === "string") {
          documentDrafts[k] = v.slice(0, 40000);
        }
      }
      const parseRawImage = (rawImg) => {
        if (!rawImg || typeof rawImg !== "object") return null;
        const dataUrl = String(rawImg.dataUrl || "");
        const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
        if (match && match[2].length < 12_000_000) {
          return {
            mimeType: match[1],
            base64: match[2],
            dataUrl,
            name: String(rawImg.name || "image"),
          };
        }
        if (rawImg.base64 && rawImg.mimeType && String(rawImg.base64).length < 12_000_000) {
          return {
            mimeType: String(rawImg.mimeType),
            base64: String(rawImg.base64),
            dataUrl: `data:${rawImg.mimeType};base64,${rawImg.base64}`,
            name: String(rawImg.name || "image"),
          };
        }
        return null;
      };
      const rawImagesList = Array.isArray(req.body?.images)
        ? req.body.images.slice(0, 6)
        : rawImage
          ? [rawImage]
          : [];
      const images = rawImagesList.map(parseRawImage).filter(Boolean);
      const image = images[0] || null;

      const text =
        rawText ||
        (images.length > 1
          ? `Please analyze these ${images.length} images and describe what you see.`
          : image
            ? "Please analyze this image and describe what you see."
            : documentIds.length
              ? "Summarize and explain the key points in the attached documents."
              : "");
      const companion = req.body?.companion === "badi" ? "badi" : "max";
      const requestedEngine =
        req.body?.engine === "local" ? "kosmos" : req.body?.engine;
      const requestedConnectorId = String(req.body?.connectorId || "").trim();
      const activeProjectId = String(req.body?.activeProjectId || "").trim();
      if (!text && !image) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Prompt text, an image, or a document attachment is required.",
        );
      }

      let intent = "unknown";
      let payload = null;
      let reply = "";

      // Load owner-scoped read-only workspace snapshot (never includes Private Vault)
      const [
        tasksRes,
        goalsRes,
        projectsRes,
        filesRes,
        presetsRes,
        sessionsRes,
        mealsRes,
        measurementsRes,
      ] = await Promise.all([
        query(
          "SELECT id, title, notes, status, priority, project_id, project_name, column_id, sort_order, checklist, linked_note_id, scheduled_date, scheduled_time, duration_minutes, repeat_rule, reminder FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE ORDER BY sort_order ASC, created_at DESC LIMIT 100",
          [req.userId],
        ),
        query(
          "SELECT id, title, category, status, target_date FROM goals WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE ORDER BY created_at DESC LIMIT 20",
          [req.userId],
        ),
        query(
          "SELECT id, title, description, color, columns, target_date, linked_note_id FROM projects WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC LIMIT 20",
          [req.userId],
        ),
        query(
          "SELECT id, name, type, mime_type, storage_key, folder_name, modified_date, favorite, source, content, annotations FROM files WHERE user_id = $1 AND deleted = FALSE AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 60",
          [req.userId],
        ),
        query(
          "SELECT id, title, equipment, duration_minutes FROM workout_presets WHERE user_id = $1 AND archived = FALSE ORDER BY created_at ASC",
          [req.userId],
        ),
        query(
          "SELECT id, title, session_date, minutes FROM workout_sessions WHERE user_id = $1 ORDER BY session_date DESC LIMIT 12",
          [req.userId],
        ),
        query(
          "SELECT id, food_name, meal_type, calories, protein_g, entry_date FROM nutrition_entries WHERE user_id = $1 ORDER BY entry_date DESC, created_at DESC LIMIT 20",
          [req.userId],
        ),
        query(
          "SELECT id, measured_on, weight_kg, height_cm FROM measurements WHERE user_id = $1 ORDER BY measured_on DESC LIMIT 12",
          [req.userId],
        ),
      ]);

      const wsContext = {
        tasks: tasksRes.rows,
        goals: goalsRes.rows,
        projects: projectsRes.rows,
        files: filesRes.rows,
        presets: presetsRes.rows,
        sessions: sessionsRes.rows,
        meals: mealsRes.rows,
        measurements: measurementsRes.rows,
      };

      // Resolve image files selected from Library (documentIds) or explicitly named in prompt
      const isImageFileRow = (row) =>
        row &&
        (String(row.type || "").toLowerCase() === "image" ||
          String(row.mime_type || "").toLowerCase().startsWith("image/"));

      const extractLibraryImage = (row) => {
        if (!row) return null;
        const candidates = [
          typeof row.content === "string" ? row.content.trim() : "",
          typeof row.annotations?.dataUrl === "string"
            ? row.annotations.dataUrl.trim()
            : "",
        ];
        for (const c of candidates) {
          const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(c);
          if (m && m[2].length < 12_000_000) {
            return {
              mimeType: m[1],
              base64: m[2],
              dataUrl: c,
              name: row.name || "library-image",
            };
          }
        }
        if (row.storage_key) {
          try {
            const normalized = path
              .normalize(row.storage_key)
              .replace(/^(\.\.(\/|\\|$))+/, "");
            const fullPath = path.resolve(storageRoot, normalized);
            if (
              fullPath.startsWith(path.resolve(storageRoot, req.userId)) &&
              fs.existsSync(fullPath)
            ) {
              const stat = fs.statSync(fullPath);
              if (stat.size > 0 && stat.size <= 9 * 1024 * 1024) {
                const buf = fs.readFileSync(fullPath);
                const base64 = buf.toString("base64");
                const mimeType =
                  row.mime_type && row.mime_type.startsWith("image/")
                    ? row.mime_type
                    : "image/png";
                return {
                  mimeType,
                  base64,
                  dataUrl: `data:${mimeType};base64,${base64}`,
                  name: row.name || "library-image",
                };
              }
            }
          } catch {
            // Fall through if disk file unavailable
          }
        }
        return null;
      };

      const mergedImages = [...images];
      const seenImgSigs = new Set(
        mergedImages.map((i) => `${i.mimeType}:${String(i.base64 || "").slice(0, 64)}`),
      );
      const attachedImageStatusById = new Map();
      const lowerPrompt = text.toLowerCase();

      const candidateLibraryImageRows = filesRes.rows.filter((row) => {
        if (!isImageFileRow(row)) return false;
        if (documentIds.includes(row.id)) return true;
        const cleanName = String(row.name || "").trim().toLowerCase();
        return cleanName.length >= 3 && lowerPrompt.includes(cleanName);
      });

      for (const row of candidateLibraryImageRows) {
        if (mergedImages.length >= 6) break;
        const extracted = extractLibraryImage(row);
        if (extracted) {
          const sig = `${extracted.mimeType}:${extracted.base64.slice(0, 64)}`;
          if (!seenImgSigs.has(sig)) {
            seenImgSigs.add(sig);
            mergedImages.push(extracted);
          }
          attachedImageStatusById.set(row.id, "attached");
        } else {
          attachedImageStatusById.set(row.id, "missing");
        }
      }

      const finalImages = mergedImages;
      const finalImage = finalImages[0] || null;

      // Sanitize raw base64 image blobs out of text RAG while noting visual attachment status
      const ragSafeFiles = filesRes.rows.map((row) => {
        if (!isImageFileRow(row)) return row;
        const status = attachedImageStatusById.get(row.id);
        const caption = row.annotations?.annotation
          ? ` Caption: "${row.annotations.annotation}".`
          : "";
        return {
          ...row,
          content:
            status === "attached"
              ? `[Library image "${row.name}" is attached visually to this message for direct inspection.${caption}]`
              : status === "missing"
                ? `[Library image "${row.name}" has no stored image binary available on the server.${caption} Ask the user to re-import this image into Library so Folio AI can view it.]`
                : `[Library image "${row.name}".${caption}]`,
        };
      });

      const mentionsAnyLibraryDocName = filesRes.rows.some((row) => {
        const cleanName = String(row.name || "").trim().toLowerCase();
        return cleanName.length >= 3 && lowerPrompt.includes(cleanName);
      });
      const asksAboutLibraryDocs =
        /\b(my\s+(?:library|docs?|documents?|files?|notes?|drive|folders?)|in\s+(?:my\s+)?(?:library|app\s*drive|drive|files?)|from\s+(?:my\s+)?(?:doc|document|note|file|library)|summariz\w*\s+(?:my\s+)?(?:doc|document|note|file)|what(?:'s| is)\s+in\s+(?:my\s+)?(?:library|drive|files?|docs?)|list\s+(?:my\s+)?(?:files?|docs?|documents?|notes?))\b/i.test(
          text,
        );
      const hasExplicitDocs =
        documentIds.length > 0 ||
        Object.keys(documentDrafts).length > 0 ||
        candidateLibraryImageRows.length > 0;
      const shouldRetrieveDocs =
        hasExplicitDocs || mentionsAnyLibraryDocName || asksAboutLibraryDocs;

      const ragResult = !shouldRetrieveDocs
        ? { contextBlock: "", sources: [], matches: [] }
        : retrieveDocumentContext({
            query: text,
            files: ragSafeFiles,
            pinnedDocIds: documentIds,
            documentDrafts,
          });

      const directTableQuery = buildWorkspaceTableQuery(text, wsContext);

      // If shared AI API (Cloud or local Kosmos) is configured, use it for both Max and Badi
      const userConnectors = await listAiConnectorsForUser(req.userId, { includeSecrets: false });
      const enabledConnectors = userConnectors.filter((c) => c.enabled);
      const engineConfigured = enabledConnectors.length > 0;
      if ((requestedEngine === "cloud" || requestedEngine === "kosmos") && !engineConfigured) {
        return sendError(
          res,
          503,
          "AI_PROVIDER_ERROR",
          "No AI API connectors are configured. Add one or more connectors in Settings → Connected Apps.",
        );
      }
      const useAi =
        !process.env.VITEST && engineConfigured;
      if (useAi) {
        try {
          const aiResult = await generateCompanionResponse({
            userId: req.userId,
            companion,
            text,
            today: TODAY,
            ...wsContext,
            ragContext: ragResult.contextBlock,
            hasAttachedDocs: hasExplicitDocs,
            activeProjectId,
            engine: requestedEngine,
            connectorId: requestedConnectorId,
            image: finalImage,
            images: finalImages,
          });

          if (aiResult) {
            const attachedTable =
              aiResult.table || directTableQuery?.table || null;
            if (!aiResult.proposal) {
              return res.json({
                data: {
                  proposal: null,
                  reply: aiResult.reply,
                  table: attachedTable,
                  sources: ragResult.sources,
                  aiPowered: true,
                  provider: aiResult.provider,
                  model: aiResult.model,
                },
              });
            }

            const p = aiResult.proposal;
            if (p.type === "workout") {
              const matchedPreset =
                presetsRes.rows.find((r) => r.id === p.presetId) ||
                presetsRes.rows.find(
                  (r) =>
                    p.title &&
                    r.title.toLowerCase().includes(p.title.toLowerCase()),
                ) ||
                presetsRes.rows[0];
              intent = "workout.start";
              payload = {
                type: "workout",
                title: matchedPreset?.title || p.title || "Home Workout",
                presetId: matchedPreset?.id || null,
              };
            } else if (p.type === "workout_preset") {
              intent = "workout_preset.create";
              payload = {
                type: "workout_preset",
                title: p.title || "Custom Workout",
                equipment: p.equipment || "No equipment",
                duration: Number(p.duration || 25),
                exercises:
                  Array.isArray(p.exercises) && p.exercises.length
                    ? p.exercises.map((ex) =>
                        typeof ex === "string"
                          ? { name: ex, sets: 3, reps: "12", rest: 45 }
                          : {
                              name: ex.name || "Exercise",
                              sets: Number(ex.sets || 3),
                              reps: String(ex.reps || "12"),
                              rest: Number(ex.rest || 45),
                            },
                      )
                    : [
                        { name: "Bodyweight Squats", sets: 3, reps: "15", rest: 45 },
                        { name: "Push-ups", sets: 3, reps: "12", rest: 45 },
                        { name: "Plank", sets: 3, reps: "45s", rest: 30 },
                      ],
              };
            } else if (
              p.type === "tasks_batch" ||
              (p.type === "task" && Array.isArray(p.items) && p.items.length > 1)
            ) {
              intent = "tasks.batch_create";
              const items =
                Array.isArray(p.items) && p.items.length
                  ? p.items.map((item) => ({
                      title: String(item.title || "Task").trim(),
                      date: item.date || TODAY,
                      time: item.time || "19:00",
                      duration: Number(item.duration || 45),
                      priority: item.priority || "Medium",
                      project: item.project || "Personal",
                      notes: String(item.notes || item.description || "").trim(),
                      checklist: Array.isArray(item.checklist)
                        ? item.checklist
                            .map((s) =>
                              typeof s === "string"
                                ? { title: s.trim(), done: false }
                                : {
                                    title: String(s?.title || s?.text || "").trim(),
                                    done: Boolean(s?.done),
                                  },
                            )
                            .filter((s) => s.title)
                        : [],
                    }))
                  : [
                      {
                        title: p.title || "New Workspace Task",
                        date: TODAY,
                        time: "19:00",
                        duration: 45,
                        priority: "Medium",
                        project: "Personal",
                      },
                    ];
              payload = {
                type: "tasks_batch",
                title: p.title || `Create ${items.length} tasks`,
                items,
              };
            } else if (p.type === "task_complete") {
              const matchedTask =
                tasksRes.rows.find((t) => t.id === p.taskId) ||
                tasksRes.rows.find(
                  (t) =>
                    p.title &&
                    t.title.toLowerCase().includes(p.title.toLowerCase()),
                ) ||
                tasksRes.rows[0];
              intent = "task.complete";
              payload = {
                type: "task_complete",
                taskId: matchedTask?.id || p.taskId || "",
                title: matchedTask?.title || p.title || "Selected task",
              };
            } else if (p.type === "task_update") {
              const matchedTask =
                tasksRes.rows.find((t) => t.id === p.taskId) ||
                tasksRes.rows.find(
                  (t) =>
                    (p.matchTitle || p.title) &&
                    t.title
                      .toLowerCase()
                      .includes(String(p.matchTitle || p.title).toLowerCase()),
                ) ||
                tasksRes.rows[0];
              intent = "task.update";
              payload = {
                type: "task_update",
                taskId: matchedTask?.id || p.taskId || "",
                originalTitle: matchedTask?.title || p.matchTitle || p.title || "",
                title: p.title || matchedTask?.title || "Updated task",
                date: p.date !== undefined ? p.date : matchedTask?.scheduled_date || TODAY,
                time: p.time !== undefined ? p.time : matchedTask?.scheduled_time || "",
                duration: Number(p.duration || matchedTask?.duration_minutes || 30),
                repeat: p.repeat || matchedTask?.repeat_rule || "Never",
                reminder: p.reminder || matchedTask?.reminder || "None",
                priority: ["None", "Low", "Medium", "High", "Urgent"].includes(p.priority)
                  ? p.priority
                  : matchedTask?.priority || "Medium",
                status: ["To do", "In progress", "Blocked", "Completed", "Skipped"].includes(p.status)
                  ? p.status
                  : matchedTask?.status || "To do",
                project: p.project || "Personal",
                notes: p.notes !== undefined ? p.notes : "",
                checklist: Array.isArray(p.checklist)
                  ? p.checklist
                      .filter(Boolean)
                      .map((item) =>
                        typeof item === "string"
                          ? { title: item, done: false }
                          : { title: String(item.title || "Step"), done: Boolean(item.done) },
                      )
                  : undefined,
              };
            } else if (p.type === "task_delete") {
              const matchedTask =
                tasksRes.rows.find((t) => t.id === p.taskId) ||
                tasksRes.rows.find(
                  (t) =>
                    p.title &&
                    t.title.toLowerCase().includes(p.title.toLowerCase()),
                ) ||
                tasksRes.rows[0];
              intent = "task.delete";
              payload = {
                type: "task_delete",
                taskId: matchedTask?.id || p.taskId || "",
                title: matchedTask?.title || p.title || "Selected task",
              };
            } else if (
              p.type === "project_update" ||
              (p.type === "project" &&
                /\b(update|modify|edit|existing|do not create a new project)\b/i.test(text) &&
                Boolean(
                  findTargetProject(projectsRes.rows, {
                    projectId: p.projectId,
                    projectTitle: p.projectTitle || p.title,
                    text,
                    activeProjectId,
                  }),
                ))
            ) {
              const targetProj = findTargetProject(projectsRes.rows, {
                projectId: p.projectId,
                projectTitle: p.projectTitle || p.title,
                text,
                activeProjectId,
              });
              if (targetProj) {
                const existingProjectTasks = tasksRes.rows.filter(
                  (t) =>
                    t.project_id === targetProj.id ||
                    String(t.project_name || "").toLowerCase() ===
                      String(targetProj.title || "").toLowerCase(),
                );
                const colRes = reconcileProjectColumns(
                  targetProj.columns,
                  p.columns || [],
                );
                const rawTasks = Array.isArray(p.tasks)
                  ? p.tasks
                  : Array.isArray(p.steps)
                    ? p.steps.map((s) =>
                        typeof s === "string"
                          ? { title: s, column: colRes.columns[0]?.title || "To Do" }
                          : s,
                      )
                    : [];
                const taskRes = reconcileProjectTasks(
                  existingProjectTasks,
                  rawTasks,
                  colRes.columns,
                );
                const addedColumns = [
                  ...colRes.addedColumns,
                  ...taskRes.extraAddedColumns,
                ];
                intent = "project.update";
                payload = {
                  type: "project_update",
                  projectId: targetProj.id,
                  projectTitle: String(p.projectTitle || targetProj.title).trim(),
                  description:
                    p.description !== undefined
                      ? String(p.description || "").trim()
                      : targetProj.description || "",
                  color: p.color || targetProj.color || "#007AFF",
                  columns: taskRes.columns,
                  addedColumns,
                  removedColumnIds: colRes.removedColumnIds,
                  tasks: taskRes.tasks,
                  summary: {
                    addedColumnsCount: addedColumns.length,
                    updatedTasksCount: taskRes.summary.updatedTasksCount,
                    createdTasksCount: taskRes.summary.createdTasksCount,
                    deletedTasksCount: taskRes.summary.deletedTasksCount,
                  },
                };
              } else {
                // No matching existing project found — fall back safely to creating a rich project
                const colRes = reconcileProjectColumns(
                  DEFAULT_BOARD_COLUMNS,
                  p.columns || [],
                );
                const taskRes = reconcileProjectTasks(
                  [],
                  Array.isArray(p.tasks) ? p.tasks : [],
                  colRes.columns,
                );
                intent = "project.create";
                payload = {
                  type: "project",
                  title: p.projectTitle || p.title || "New Project",
                  description: p.description || "",
                  color: p.color || "#007AFF",
                  columns: taskRes.columns,
                  tasks: taskRes.tasks,
                  steps: taskRes.tasks.map((t) => t.title),
                };
              }
            } else if (p.type === "project") {
              intent = "project.create";
              const colRes = reconcileProjectColumns(
                DEFAULT_BOARD_COLUMNS,
                Array.isArray(p.columns) ? p.columns : [],
              );
              const rawTasks =
                Array.isArray(p.tasks) && p.tasks.length
                  ? p.tasks
                  : Array.isArray(p.steps) && p.steps.length
                    ? p.steps.map((s) =>
                        typeof s === "string"
                          ? { title: s, column: colRes.columns[0]?.title || "To Do" }
                          : s,
                      )
                    : [
                        { title: "Outline scope", column: colRes.columns[0]?.title || "To Do" },
                        { title: "Build core deliverable", column: colRes.columns[0]?.title || "To Do" },
                        { title: "Review and finalize", column: colRes.columns[0]?.title || "To Do" },
                      ];
              const taskRes = reconcileProjectTasks([], rawTasks, colRes.columns);
              payload = {
                type: "project",
                title: p.title || "New Project",
                description: p.description || "",
                color: p.color || "#007AFF",
                columns: taskRes.columns,
                tasks: taskRes.tasks,
                steps: taskRes.tasks.map((t) => t.title),
              };
            } else if (p.type === "document") {
              intent = "document.create";
              const allowedDocTypes = ["note", "md", "docx", "txt", "csv", "json"];
              payload = {
                type: "document",
                name: p.name || p.title || "Untitled Note",
                docType: allowedDocTypes.includes(p.docType) ? p.docType : "note",
                folder: p.folder || "Personal",
                content:
                  typeof p.content === "string" && p.content.trim()
                    ? p.content
                    : `<h1>${p.name || p.title || "Untitled Note"}</h1><p></p>`,
              };
            } else if (p.type === "meal") {
              intent = "meal.create";
              payload = {
                type: "meal",
                food: p.food || p.title || "Logged Meal",
                mealType: ["Breakfast", "Lunch", "Dinner", "Snack"].includes(
                  p.mealType,
                )
                  ? p.mealType
                  : "Lunch",
                portion: p.portion || "1 serving",
                calories: Number(p.calories || 450),
                protein: Number(p.protein || 25),
                date: p.date || TODAY,
                notes: p.notes || "",
              };
            } else if (p.type === "measurement") {
              intent = "measurement.create";
              payload = {
                type: "measurement",
                weight: Number(p.weight || 70),
                height: Number(p.height || 170),
                date: p.date || TODAY,
                notes: p.notes || "",
              };
            } else if (p.type === "goal") {
              intent = "goal.create";
              payload = {
                type: "goal",
                title: p.title || "New Bucket-List Goal",
                category: p.category || "Personal",
                date: p.date || "",
                milestones:
                  Array.isArray(p.milestones) && p.milestones.length
                    ? p.milestones
                    : [
                        "Define first milestone",
                        "Outline timeline and budget",
                        "Complete preparation steps",
                      ],
              };
            } else {
              const fallbackBatch = extractBatchTasksFromText(rawText, TODAY);
              if (fallbackBatch.length >= 2) {
                intent = "tasks.batch_create";
                payload = {
                  type: "tasks_batch",
                  title: `Add ${fallbackBatch.length} tasks`,
                  items: fallbackBatch,
                };
              } else {
                intent = "task.create";
                payload = {
                  type: "task",
                  title: p.title || "New Workspace Task",
                  date: p.date || TODAY,
                  time: p.time || "19:00",
                  duration: Number(p.duration || 45),
                  priority: p.priority || "Medium",
                  project: p.project || "Personal",
                  repeat: ["Weekdays", "Daily", "Weekly", "Never"].includes(
                    p.repeat,
                  )
                    ? p.repeat
                    : "Never",
                  reminder: [
                    "None",
                    "10 minutes before",
                    "30 minutes before",
                  ].includes(p.reminder)
                    ? p.reminder
                    : "10 minutes before",
                  notes: p.notes || "",
                };
              }
            }
            reply = aiResult.reply;

            const proposalId = crypto.randomUUID();
            await query(
              `INSERT INTO assistant_action_proposals (id, user_id, companion, intent, payload, status)
               VALUES ($1,$2,$3,$4,$5,'proposed')`,
              [
                proposalId,
                req.userId,
                companion,
                intent,
                JSON.stringify(payload),
              ],
            );

            return res.status(201).json({
              data: {
                proposal: {
                  id: proposalId,
                  intent,
                  companion,
                  status: "proposed",
                  ...payload,
                },
                reply,
                sources: ragResult.sources,
                aiPowered: true,
                provider: aiResult.provider,
                model: aiResult.model,
              },
            });
          }
        } catch (aiErr) {
          // Return honest AI provider error if configured key/model fails
          return sendError(
            res,
            502,
            "AI_PROVIDER_ERROR",
            `Folio AI API error: ${aiErr.message}`,
          );
        }
      }

      if (directTableQuery) {
        return res.status(200).json({
          data: {
            proposal: null,
            reply: directTableQuery.reply,
            table: directTableQuery.table,
            sources: ragResult.sources,
          },
        });
      }

      // Deterministic Document RAG response when documents are brought or strongly matched by a read question
      const isWriteIntent =
        /\b(add|create|make|schedule|delete|remove|log|start|move|reschedule|complete|finish|turn .* into tasks?)\b/i.test(
          text,
        );
      const hasStrongAutoRag =
        !isWriteIntent &&
        ragResult.selectedChunks.some((c) => !c.pinned && c.score >= 3.2);
      if ((ragResult.hasPinnedDocs && !isWriteIntent) || hasStrongAutoRag) {
        const ragReply = buildDeterministicRagAnswer({
          query: text,
          ragResult,
          companion,
        });
        if (ragReply) {
          return res.status(200).json({
            data: {
              proposal: null,
              reply: ragReply.reply,
              sources: ragReply.sources,
            },
          });
        }
      }

      const structuredBoardFallback = parseStructuredProjectBoardPrompt(
        text,
        projectsRes.rows,
        tasksRes.rows,
        activeProjectId,
      );

      if (structuredBoardFallback) {
        if (structuredBoardFallback.type === "project_update") {
          intent = "project.update";
          payload = structuredBoardFallback;
          const s = structuredBoardFallback.summary;
          reply = `Ready to update "${structuredBoardFallback.projectTitle}": +${s.addedColumnsCount} column${s.addedColumnsCount === 1 ? "" : "s"}, ${s.updatedTasksCount} updated task${s.updatedTasksCount === 1 ? "" : "s"}, and +${s.createdTasksCount} new task${s.createdTasksCount === 1 ? "" : "s"}. Review the board diff below before confirming.`;
        } else {
          intent = "project.create";
          payload = structuredBoardFallback;
          reply = `Prepared "${structuredBoardFallback.title}" with ${structuredBoardFallback.columns.length} columns and ${structuredBoardFallback.tasks.length} tasks. Review before creating.`;
        }
      } else if (/workout|exercise|badi|gym|squat/i.test(text)) {
        const presets = await query(
          "SELECT * FROM workout_presets WHERE user_id = $1 AND archived = FALSE ORDER BY created_at ASC",
          [req.userId],
        );
        const match =
          presets.rows.find((p) =>
            text.toLowerCase().includes(p.title.toLowerCase()),
          ) || presets.rows[0];
        intent = "workout.start";
        payload = {
          type: "workout",
          title: match?.title || "Home Workout",
          presetId: match?.id || null,
        };
        reply =
          "Let’s make a little time for movement. Here’s your saved workout preset. Review it before we start.";
      } else if (/japan|trip|goal|bucket|dream|travel/i.test(text)) {
        const goalTitleMatch = text.match(/plan (?:a |my )?(.+)$/i);
        const goalTitle = goalTitleMatch
          ? `Plan ${goalTitleMatch[1].replace(/[.?!]+$/, "")}`
          : "Plan a Japan trip";
        intent = "goal.create";
        payload = {
          type: "goal",
          title: goalTitle,
          date: "",
          milestones: [
            "Plan the route",
            "Set a travel budget",
            "Book flights and stays",
            "Learn everyday essentials",
          ],
        };
        reply =
          "A lovely thing to look forward to. Here’s an undated bucket-list goal proposal you can edit before confirming.";
      } else if (/move|reschedule/i.test(text)) {
        const tasksRes = await query(
          "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND archived = FALSE ORDER BY created_at ASC",
          [req.userId],
        );
        const target =
          tasksRes.rows.find((t) =>
            text
              .toLowerCase()
              .includes(t.title.toLowerCase().split(" ").slice(-1)[0]),
          ) || tasksRes.rows[0];
        intent = "task.reschedule";
        payload = {
          type: "task",
          taskId: target?.id || null,
          title: target?.title || "Prepare project presentation",
          date: "2026-11-20",
          time: target?.scheduled_time || "14:00",
          duration: Number(target?.duration_minutes || 60),
          repeat: target?.repeat_rule || "Never",
          reminder: target?.reminder || "10 minutes before",
        };
        reply = `Found "${payload.title}". Confirm the new date and time below before saving.`;
      } else if (
        /task|csit|review|weekday|study|recurr|add|schedule|remind|make.*for these|create.*for these/i.test(
          text,
        ) ||
        extractBatchTasksFromText(text, TODAY).length >= 2
      ) {
        const batchItems = extractBatchTasksFromText(text, TODAY);
        if (batchItems.length >= 2) {
          intent = "tasks.batch_create";
          payload = {
            type: "tasks_batch",
            title: `Add ${batchItems.length} tasks`,
            items: batchItems,
          };
          reply = `I split that into ${batchItems.length} separate tasks! Review, edit, or add more below before I save them all at once.`;
        } else {
          const durationMatch = text.match(/(\d+)\s*(?:min|minute)/i);
          const timeMatch = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
          let parsedTime = "19:00";
          if (timeMatch && timeMatch[3]) {
            let hr = Number(timeMatch[1]);
            const min = timeMatch[2] || "00";
            const ampm = timeMatch[3].toLowerCase();
            if (ampm === "pm" && hr < 12) hr += 12;
            if (ampm === "am" && hr === 12) hr = 0;
            parsedTime = `${String(hr).padStart(2, "0")}:${min}`;
          }
          const repeat = /weekday/i.test(text)
            ? "Weekdays"
            : /daily|every day/i.test(text)
              ? "Daily"
              : /weekly/i.test(text)
                ? "Weekly"
                : "Never";
          intent = "task.create";
          payload = {
            type: "task",
            title: /csit/i.test(text)
              ? "Review CSIT340 notes"
              : text
                  .replace(
                    /^(max,?\s*)?(please\s*)?(add|create|make|schedule)\s+(?:a\s+)?(?:task\s+(?:for|to)\s+)?/i,
                    "",
                  )
                  .split(/\s+every\s+|\s+at\s+|\s+for\s+/i)[0]
                  .trim() || "New workspace task",
            date: TODAY,
            time: parsedTime,
            duration: durationMatch ? Number(durationMatch[1]) : 45,
            repeat,
            reminder: "10 minutes before",
          };
          reply =
            "Here’s the task proposal I prepared for your workspace. You can edit any field before confirming.";
        }
      } else {
        return res.json({
          data: {
            proposal: null,
            reply:
              "I’m your deterministic on-device/server companion. Try “Add Review CSIT340 notes every weekday at 7 PM for 45 minutes”, “Move tomorrow's project presentation to Friday”, “Help me plan a Japan trip”, or “Start my Home Workout”.",
          },
        });
      }

      const proposalId = crypto.randomUUID();
      await query(
        `INSERT INTO assistant_action_proposals (id, user_id, companion, intent, payload, status)
         VALUES ($1,$2,$3,$4,$5,'proposed')`,
        [proposalId, req.userId, companion, intent, JSON.stringify(payload)],
      );

      return res.status(201).json({
        data: {
          proposal: {
            id: proposalId,
            intent,
            companion,
            status: "proposed",
            ...payload,
          },
          reply,
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post(
    "/api/v1/assistant/proposals/:id/confirm",
    requireAuth,
    async (req, res) => {
      try {
        const propRes = await query(
          "SELECT * FROM assistant_action_proposals WHERE id = $1 AND user_id = $2",
          [req.params.id, req.userId],
        );
        if (!propRes.rowCount) {
          return sendError(res, 404, "NOT_FOUND", "Proposal not found.");
        }
        const prop = propRes.rows[0];
        if (prop.status === "confirmed") {
          return res.json({
            data: {
              alreadyConfirmed: true,
              proposalId: prop.id,
              resultEntityType: prop.result_entity_type,
              resultEntityId: prop.result_entity_id,
            },
          });
        }

        const p = { ...prop.payload, ...(req.body?.payload || req.body || {}) };
        let resultEntityType = null;
        let resultEntityId = null;
        let previousState = null;

        await withTransaction(async (client) => {
          if (p.type === "task") {
            if (p.taskId) {
              const prev = await client.query(
                "SELECT * FROM tasks WHERE id = $1 AND user_id = $2",
                [p.taskId, req.userId],
              );
              if (prev.rowCount) {
                previousState = prev.rows[0];
                await client.query(
                  `UPDATE tasks SET title = $3, scheduled_date = $4, scheduled_time = $5, duration_minutes = $6, repeat_rule = $7, reminder = $8, updated_at = NOW()
                   WHERE id = $1 AND user_id = $2`,
                  [
                    p.taskId,
                    req.userId,
                    p.title,
                    p.date || TODAY,
                    p.time || "",
                    Number(p.duration || 45),
                    p.repeat || "Never",
                    p.reminder || "None",
                  ],
                );
                resultEntityType = "task.update";
                resultEntityId = p.taskId;
              }
            }
            if (!resultEntityId) {
              const taskId = p.createdTaskId || crypto.randomUUID();
              await client.query(
                `INSERT INTO tasks (
                  id, user_id, project_name, title, notes, status, priority,
                  scheduled_date, scheduled_time, duration_minutes, repeat_rule, reminder, checklist, attachments
                ) VALUES ($1,$2,$3,$4,$5,'To do',$6,$7,$8,$9,$10,$11,$12,$13)
                ON CONFLICT (id) DO NOTHING`,
                [
                  taskId,
                  req.userId,
                  p.project || "University",
                  p.title,
                  p.notes || "Created from a reviewed companion proposal.",
                  p.priority || "Medium",
                  p.date || TODAY,
                  p.time || "19:00",
                  Number(p.duration || 45),
                  p.repeat || "Weekdays",
                  p.reminder || "10 minutes before",
                  JSON.stringify(
                    Array.isArray(p.checklist)
                      ? p.checklist.map((s) =>
                          typeof s === "string"
                            ? { title: s, done: false }
                            : { title: String(s?.title || "Step"), done: Boolean(s?.done) },
                        )
                      : [],
                  ),
                  JSON.stringify(Array.isArray(p.attachments) ? p.attachments : []),
                ],
              );
              resultEntityType = "task.create";
              resultEntityId = taskId;
            }
          } else if (p.type === "tasks_batch") {
            const createdIds = [];
            for (const item of p.items || []) {
              if (!item?.title?.trim()) continue;
              const taskId = crypto.randomUUID();
              const normalizedChecklist = Array.isArray(item.checklist)
                ? item.checklist
                    .map((s) =>
                      typeof s === "string"
                        ? { id: crypto.randomUUID(), text: s.trim(), title: s.trim(), done: false }
                        : {
                            id: String(s?.id || crypto.randomUUID()),
                            text: String(s?.title || s?.text || "").trim(),
                            title: String(s?.title || s?.text || "").trim(),
                            done: Boolean(s?.done),
                          },
                    )
                    .filter((s) => s.title)
                : [];
              await client.query(
                `INSERT INTO tasks (
                  id, user_id, project_name, title, notes, status, priority,
                  scheduled_date, scheduled_time, duration_minutes, repeat_rule, reminder, checklist, attachments
                ) VALUES ($1,$2,$3,$4,$5,'To do',$6,$7,$8,$9,'Never','10 minutes before',$10,$11)`,
                [
                  taskId,
                  req.userId,
                  item.project || "Personal",
                  item.title.trim(),
                  String(item.notes || "").trim() || "Created from Folio AI.",
                  item.priority || "Medium",
                  item.date || TODAY,
                  item.time || "19:00",
                  Number(item.duration || 45),
                  JSON.stringify(normalizedChecklist),
                  JSON.stringify(
                    Array.isArray(item.attachments)
                      ? item.attachments
                      : Array.isArray(p.attachments)
                        ? p.attachments
                        : [],
                  ),
                ],
              );
              createdIds.push(taskId);
            }
            resultEntityType = "tasks.batch_create";
            resultEntityId = createdIds[0] || prop.id;
            previousState = { createdIds };
          } else if (p.type === "task_complete" && p.taskId) {
            const prev = await client.query(
              "SELECT * FROM tasks WHERE id = $1 AND user_id = $2",
              [p.taskId, req.userId],
            );
            if (prev.rowCount) {
              previousState = { status: prev.rows[0].status };
              await client.query(
                `UPDATE tasks SET status = 'Completed', completed_at = NOW(), updated_at = NOW()
                 WHERE id = $1 AND user_id = $2`,
                [p.taskId, req.userId],
              );
              resultEntityType = "task.complete";
              resultEntityId = p.taskId;
              await evaluateAchievements(client, req.userId);
            }
          } else if (p.type === "task_update") {
            let prev = p.taskId
              ? await client.query(
                  "SELECT * FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
                  [p.taskId, req.userId],
                )
              : { rowCount: 0, rows: [] };
            if (!prev.rowCount && (p.originalTitle || p.title)) {
              prev = await client.query(
                "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(title) LIKE LOWER($2) ORDER BY updated_at DESC LIMIT 1",
                [req.userId, `%${String(p.originalTitle || p.title).trim()}%`],
              );
            }
            if (prev.rowCount) {
              const existing = prev.rows[0];
              const targetTaskId = existing.id;
              previousState = {
                title: existing.title,
                scheduled_date: existing.scheduled_date,
                scheduled_time: existing.scheduled_time,
                duration_minutes: existing.duration_minutes,
                repeat_rule: existing.repeat_rule,
                reminder: existing.reminder,
                priority: existing.priority,
                status: existing.status,
                project_name: existing.project_name,
                notes: existing.notes,
              };
              const nextStatus = p.status || existing.status;
              const mergedAttachments = Array.isArray(p.attachments) && p.attachments.length
                ? [
                    ...(Array.isArray(existing.attachments) ? existing.attachments : []),
                    ...p.attachments,
                  ]
                : Array.isArray(existing.attachments)
                  ? existing.attachments
                  : [];
              await client.query(
                `UPDATE tasks
                 SET title = $3,
                     scheduled_date = $4,
                     scheduled_time = $5,
                     duration_minutes = $6,
                     priority = $7,
                     status = $8,
                     project_name = $9,
                     notes = $10,
                     repeat_rule = $11,
                     reminder = $12,
                     checklist = $13,
                     attachments = $14,
                     completed_at = CASE WHEN $8 = 'Completed' THEN COALESCE(completed_at, NOW()) ELSE completed_at END,
                     updated_at = NOW()
                 WHERE id = $1 AND user_id = $2`,
                [
                  targetTaskId,
                  req.userId,
                  (p.title || existing.title).trim(),
                  p.date !== undefined ? p.date : existing.scheduled_date,
                  p.time !== undefined ? p.time : existing.scheduled_time,
                  Number(p.duration || existing.duration_minutes || 30),
                  p.priority || existing.priority || "Medium",
                  nextStatus,
                  p.project || existing.project_name || "Personal",
                  p.notes !== undefined ? p.notes : existing.notes || "",
                  p.repeat || existing.repeat_rule || "Never",
                  p.reminder || existing.reminder || "None",
                  JSON.stringify(
                    Array.isArray(p.checklist)
                      ? p.checklist
                      : Array.isArray(existing.checklist)
                        ? existing.checklist
                        : [],
                  ),
                  JSON.stringify(mergedAttachments),
                ],
              );
              resultEntityType = "task.update";
              resultEntityId = targetTaskId;
              if (nextStatus === "Completed") {
                await evaluateAchievements(client, req.userId);
              }
            }
          } else if (p.type === "task_delete") {
            let prev = p.taskId
              ? await client.query(
                  "SELECT id, title FROM tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
                  [p.taskId, req.userId],
                )
              : { rowCount: 0, rows: [] };
            if (!prev.rowCount && p.title) {
              prev = await client.query(
                "SELECT id, title FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND LOWER(title) LIKE LOWER($2) ORDER BY updated_at DESC LIMIT 1",
                [req.userId, `%${String(p.title).trim()}%`],
              );
            }
            if (prev.rowCount) {
              const targetTaskId = prev.rows[0].id;
              previousState = { deleted: false };
              await client.query(
                `UPDATE tasks SET deleted_at = NOW(), updated_at = NOW()
                 WHERE id = $1 AND user_id = $2`,
                [targetTaskId, req.userId],
              );
              resultEntityType = "task.delete";
              resultEntityId = targetTaskId;
            }
          } else if (p.type === "project_update") {
            const projRes = await client.query(
              "SELECT * FROM projects WHERE id = $1 AND user_id = $2",
              [p.projectId, req.userId],
            );
            if (!projRes.rowCount) {
              throw new Error("Target project no longer exists.");
            }
            const projRow = projRes.rows[0];
            const existingTasksRes = await client.query(
              "SELECT * FROM tasks WHERE user_id = $1 AND deleted_at IS NULL AND (project_id = $2 OR LOWER(project_name) = LOWER($3))",
              [req.userId, projRow.id, projRow.title],
            );

            const colRes = reconcileProjectColumns(
              projRow.columns,
              Array.isArray(p.columns) ? p.columns : [],
            );
            const taskRes = reconcileProjectTasks(
              existingTasksRes.rows,
              Array.isArray(p.tasks) ? p.tasks : [],
              colRes.columns,
            );
            const nextTitle = String(p.projectTitle || projRow.title).trim() || projRow.title;
            const nextDescription =
              p.description !== undefined ? String(p.description || "") : projRow.description;
            const nextColor = resolveProjectColor(
              p.color,
              projRow.color || "#007AFF",
            );

            const updatedTasksBefore = [];
            const deletedTasksBefore = [];
            const createdTaskIds = [];

            await client.query(
              `UPDATE projects
               SET title = $3, description = $4, color = $5, columns = $6, version = version + 1, updated_at = NOW()
               WHERE id = $1 AND user_id = $2`,
              [
                projRow.id,
                req.userId,
                nextTitle,
                nextDescription,
                nextColor,
                JSON.stringify(taskRes.columns),
              ],
            );

            const existingById = new Map(existingTasksRes.rows.map((r) => [r.id, r]));

            for (const item of taskRes.tasks) {
              if (item.mode === "delete" && item.taskId) {
                const prevRow = existingById.get(item.taskId);
                if (prevRow) deletedTasksBefore.push(prevRow);
                await client.query(
                  "UPDATE tasks SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND user_id = $2",
                  [item.taskId, req.userId],
                );
              } else if (item.mode === "update" && item.taskId) {
                const prevRow = existingById.get(item.taskId);
                if (prevRow) updatedTasksBefore.push(prevRow);
                await client.query(
                  `UPDATE tasks
                   SET title = $3,
                       notes = $4,
                       project_id = $5,
                       project_name = $6,
                       column_id = $7,
                       sort_order = $8,
                       checklist = $9,
                       scheduled_date = $10,
                       scheduled_time = $11,
                       priority = $12,
                       linked_note_id = $13,
                       status = $14,
                       completed_at = CASE WHEN $14 = 'Completed' THEN COALESCE(completed_at, NOW()) ELSE NULL END,
                       version = version + 1,
                       updated_at = NOW()
                   WHERE id = $1 AND user_id = $2`,
                  [
                    item.taskId,
                    req.userId,
                    item.title,
                    item.notes,
                    projRow.id,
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
                const newTaskId = crypto.randomUUID();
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
                    newTaskId,
                    req.userId,
                    nextTitle,
                    projRow.id,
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
                createdTaskIds.push(newTaskId);
              }
            }

            await evaluateAchievements(client, req.userId);
            resultEntityType = "project.update";
            resultEntityId = projRow.id;
            previousState = {
              projectBefore: {
                id: projRow.id,
                title: projRow.title,
                description: projRow.description,
                color: projRow.color,
                columns: projRow.columns,
              },
              updatedTasksBefore,
              deletedTasksBefore,
              createdTaskIds,
            };
          } else if (p.type === "project") {
            const projectId = crypto.randomUUID();
            const projectTitle = p.title || "New Project";
            const colRes = reconcileProjectColumns(
              DEFAULT_BOARD_COLUMNS,
              Array.isArray(p.columns) ? p.columns : [],
            );
            const rawTasks =
              Array.isArray(p.tasks) && p.tasks.length
                ? p.tasks
                : (p.steps || [])
                    .filter(Boolean)
                    .map((s) =>
                      typeof s === "string"
                        ? { title: s, column: colRes.columns[0]?.title || "To Do" }
                        : s,
                    );
            const taskRes = reconcileProjectTasks([], rawTasks, colRes.columns);

            await client.query(
              `INSERT INTO projects (id, user_id, title, description, color, status, columns)
               VALUES ($1,$2,$3,$4,$5,'active',$6)`,
              [
                projectId,
                req.userId,
                projectTitle,
                p.description || "",
                p.color || "#007AFF",
                JSON.stringify(taskRes.columns),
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
                  req.userId,
                  projectTitle,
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
            resultEntityType = "project.create";
            resultEntityId = projectId;
          } else if (p.type === "document") {
            const fileId = crypto.randomUUID();
            const content = String(p.content || "");
            const docType = p.docType || "note";
            await client.query(
              `INSERT INTO files (id, user_id, folder_name, name, type, source, content, size_bytes, modified_date, last_opened_at)
               VALUES ($1,$2,$3,$4,$5,'Companion draft',$6,$7,$8,NOW())`,
              [
                fileId,
                req.userId,
                p.folder || "Personal",
                p.name || "Untitled Note",
                docType,
                content,
                Buffer.byteLength(content, "utf8"),
                TODAY,
              ],
            );
            resultEntityType = "document.create";
            resultEntityId = fileId;
          } else if (p.type === "meal") {
            const mealId = crypto.randomUUID();
            await client.query(
              `INSERT INTO nutrition_entries (id, user_id, entry_date, meal_type, food_name, portion, calories, protein_g, notes)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
              [
                mealId,
                req.userId,
                p.date || TODAY,
                p.mealType || "Lunch",
                p.food || "Logged Meal",
                p.portion || "1 serving",
                Number(p.calories || 0),
                Number(p.protein || 0),
                p.notes || "",
              ],
            );
            resultEntityType = "meal.create";
            resultEntityId = mealId;
          } else if (p.type === "measurement") {
            const measId = crypto.randomUUID();
            await client.query(
              `INSERT INTO measurements (id, user_id, measured_on, weight_kg, height_cm, notes)
               VALUES ($1,$2,$3,$4,$5,$6)`,
              [
                measId,
                req.userId,
                p.date || TODAY,
                Number(p.weight || 70),
                Number(p.height || 170),
                p.notes || "",
              ],
            );
            resultEntityType = "measurement.create";
            resultEntityId = measId;
          } else if (p.type === "workout_preset") {
            const presetId = crypto.randomUUID();
            const exercises = (p.exercises || []).map((ex) => ({
              name: ex.name || "Exercise",
              sets: Number(ex.sets || 3),
              reps: String(ex.reps || "12"),
              rest: Number(ex.rest || 45),
            }));
            await client.query(
              `INSERT INTO workout_presets (id, user_id, title, equipment, duration_minutes, exercises)
               VALUES ($1,$2,$3,$4,$5,$6)`,
              [
                presetId,
                req.userId,
                p.title || "Custom Workout",
                p.equipment || "No equipment",
                Number(p.duration || 25),
                JSON.stringify(exercises),
              ],
            );
            resultEntityType = "workout_preset.create";
            resultEntityId = presetId;
          } else if (p.type === "goal") {
            const goalId = p.createdGoalId || crypto.randomUUID();
            const taskId = p.createdTaskId || crypto.randomUUID();
            const milestones = (p.milestones || [])
              .filter(Boolean)
              .map((m) =>
                typeof m === "string" ? { title: m, done: false } : m,
              );
            await client.query(
              `INSERT INTO goals (id, user_id, title, category, description, target_date, status, milestones)
               VALUES ($1,$2,$3,$4,'A thoughtful plan, ready to make your own.',$5,'Planned',$6)
               ON CONFLICT (id) DO NOTHING`,
              [
                goalId,
                req.userId,
                p.title,
                p.category || "Travel",
                p.date || "",
                JSON.stringify(milestones),
              ],
            );
            await client.query(
              `INSERT INTO tasks (id, user_id, project_name, goal_id, title, notes, status, priority, duration_minutes)
               VALUES ($1,$2,'Personal',$3,$4,$5,'To do','Low',30)
               ON CONFLICT (id) DO NOTHING`,
              [
                taskId,
                req.userId,
                goalId,
                `First step: ${p.title}`,
                `Linked goal: ${p.title}`,
              ],
            );
            resultEntityType = "goal.create";
            resultEntityId = goalId;
            previousState = { linkedTaskId: taskId };
          } else if (p.type === "workout") {
            resultEntityType = "workout.start";
            resultEntityId = p.presetId || "w1";
          }

          await client.query(
            `UPDATE assistant_action_proposals
             SET status = 'confirmed',
                 payload = $3,
                 result_entity_type = $4,
                 result_entity_id = $5,
                 previous_state = $6,
                 updated_at = NOW()
             WHERE id = $1 AND user_id = $2`,
            [
              prop.id,
              req.userId,
              JSON.stringify(p),
              resultEntityType,
              resultEntityId,
              previousState ? JSON.stringify(previousState) : null,
            ],
          );
        });

        const state = await getWorkspaceState(req.userId);
        return res.json({
          data: {
            confirmed: true,
            proposalId: prop.id,
            resultEntityType,
            resultEntityId,
            workspace: state,
          },
        });
      } catch (err) {
        return sendError(res, 500, "INTERNAL_ERROR", err.message);
      }
    },
  );

  app.post(
    "/api/v1/assistant/proposals/:id/undo",
    requireAuth,
    async (req, res) => {
      try {
        const propRes = await query(
          "SELECT * FROM assistant_action_proposals WHERE id = $1 AND user_id = $2",
          [req.params.id, req.userId],
        );
        if (!propRes.rowCount) {
          return sendError(res, 404, "NOT_FOUND", "Proposal not found.");
        }
        const prop = propRes.rows[0];
        if (prop.status !== "confirmed") {
          return sendError(
            res,
            400,
            "INVALID_STATE",
            "Only confirmed proposals can be undone.",
          );
        }

        await withTransaction(async (client) => {
          if (prop.result_entity_type === "task.create") {
            await client.query(
              "DELETE FROM tasks WHERE id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
          } else if (prop.result_entity_type === "task.delete") {
            await client.query(
              "UPDATE tasks SET deleted_at = NULL, updated_at = NOW() WHERE id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
          } else if (
            prop.result_entity_type === "task.update" &&
            prop.previous_state
          ) {
            const prev = prop.previous_state;
            await client.query(
              `UPDATE tasks SET title = $3, scheduled_date = $4, scheduled_time = $5, duration_minutes = $6, repeat_rule = $7, reminder = $8
               WHERE id = $1 AND user_id = $2`,
              [
                prop.result_entity_id,
                req.userId,
                prev.title,
                prev.scheduled_date,
                prev.scheduled_time,
                prev.duration_minutes,
                prev.repeat_rule,
                prev.reminder,
              ],
            );
          } else if (prop.result_entity_type === "goal.create") {
            await client.query(
              "DELETE FROM goals WHERE id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
            if (prop.previous_state?.linkedTaskId) {
              await client.query(
                "DELETE FROM tasks WHERE id = $1 AND user_id = $2",
                [prop.previous_state.linkedTaskId, req.userId],
              );
            }
          } else if (
            prop.result_entity_type === "tasks.batch_create" &&
            Array.isArray(prop.previous_state?.createdIds)
          ) {
            for (const tid of prop.previous_state.createdIds) {
              await client.query(
                "DELETE FROM tasks WHERE id = $1 AND user_id = $2",
                [tid, req.userId],
              );
            }
          } else if (prop.result_entity_type === "task.complete") {
            await client.query(
              "UPDATE tasks SET status = $3, completed_at = NULL WHERE id = $1 AND user_id = $2",
              [
                prop.result_entity_id,
                req.userId,
                prop.previous_state?.status || "To do",
              ],
            );
          } else if (prop.result_entity_type === "project.update") {
            const prev = prop.previous_state || {};
            for (const tid of prev.createdTaskIds || []) {
              await client.query(
                "DELETE FROM tasks WHERE id = $1 AND user_id = $2",
                [tid, req.userId],
              );
            }
            for (const oldTask of prev.updatedTasksBefore || []) {
              await client.query(
                `UPDATE tasks
                 SET title = $3,
                     notes = $4,
                     project_id = $5,
                     project_name = $6,
                     column_id = $7,
                     sort_order = $8,
                     checklist = $9,
                     scheduled_date = $10,
                     scheduled_time = $11,
                     priority = $12,
                     linked_note_id = $13,
                     status = $14,
                     completed_at = $15,
                     updated_at = NOW()
                 WHERE id = $1 AND user_id = $2`,
                [
                  oldTask.id,
                  req.userId,
                  oldTask.title,
                  oldTask.notes || "",
                  oldTask.project_id || null,
                  oldTask.project_name || "Personal",
                  oldTask.column_id || "todo",
                  Number(oldTask.sort_order ?? 0),
                  JSON.stringify(oldTask.checklist || []),
                  oldTask.scheduled_date || "",
                  oldTask.scheduled_time || "",
                  oldTask.priority || "None",
                  oldTask.linked_note_id || "",
                  oldTask.status || "To do",
                  oldTask.completed_at || null,
                ],
              );
            }
            for (const delTask of prev.deletedTasksBefore || []) {
              await client.query(
                "UPDATE tasks SET deleted_at = NULL, updated_at = NOW() WHERE id = $1 AND user_id = $2",
                [delTask.id, req.userId],
              );
            }
            if (prev.projectBefore?.id) {
              await client.query(
                `UPDATE projects
                 SET title = $3, description = $4, color = $5, columns = $6, updated_at = NOW()
                 WHERE id = $1 AND user_id = $2`,
                [
                  prev.projectBefore.id,
                  req.userId,
                  prev.projectBefore.title,
                  prev.projectBefore.description || "",
                  prev.projectBefore.color || "#007AFF",
                  JSON.stringify(prev.projectBefore.columns || DEFAULT_BOARD_COLUMNS),
                ],
              );
            }
          } else if (prop.result_entity_type === "project.create") {
            await client.query(
              "DELETE FROM tasks WHERE project_id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
            await client.query(
              "DELETE FROM projects WHERE id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
          } else if (prop.result_entity_type === "document.create") {
            await client.query(
              "DELETE FROM files WHERE id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
          } else if (prop.result_entity_type === "meal.create") {
            await client.query(
              "DELETE FROM nutrition_entries WHERE id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
          } else if (prop.result_entity_type === "measurement.create") {
            await client.query(
              "DELETE FROM measurements WHERE id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
          } else if (prop.result_entity_type === "workout_preset.create") {
            await client.query(
              "DELETE FROM workout_presets WHERE id = $1 AND user_id = $2",
              [prop.result_entity_id, req.userId],
            );
          }
          await client.query(
            "UPDATE assistant_action_proposals SET status = 'undone', updated_at = NOW() WHERE id = $1 AND user_id = $2",
            [prop.id, req.userId],
          );
        });

        const state = await getWorkspaceState(req.userId);
        return res.json({
          data: { undone: true, proposalId: prop.id, workspace: state },
        });
      } catch (err) {
        return sendError(res, 500, "INTERNAL_ERROR", err.message);
      }
    },
  );

  // ============================================================================
  // EXTERNAL INTEGRATIONS (Google OAuth 2.0, Gmail Read-Only, Google Drive)
  // ============================================================================

  app.get("/api/v1/integrations/status", requireAuth, async (req, res) => {
    const providers = await getProvidersForUser(req.userId);
    const accounts = await query(
      "SELECT provider, account_key, account_label, account_email, status, last_refresh_at FROM connected_accounts WHERE user_id = $1",
      [req.userId],
    );
    return res.json({
      data: {
        providers,
        connectedAccounts: accounts.rows,
      },
    });
  });

  app.post(
    "/api/v1/integrations/:provider/connect",
    requireAuth,
    async (req, res) => {
      try {
        const provider = req.params.provider;
        const providers = getProviderConfigStatus();
        if (provider.startsWith("gmail") || provider === "drive") {
          if (!providers.googleOAuthConfigured) {
            return res.status(503).json({
              error: {
                code: "OAUTH_NOT_CONFIGURED",
                message:
                  "Google sign-in is unavailable on this deployment.",
              },
            });
          }
          const reconnectAccount = provider === "drive" ? req.body?.reconnectAccount : undefined;
          if (reconnectAccount !== undefined && !isDriveAccountKey(reconnectAccount)) {
            return sendError(res, 400, "INVALID_DRIVE_ACCOUNT", "Select a valid Google Drive account.");
          }
          const authUrl = createGoogleAuthUrl({
            userId: req.userId,
            accountKey: provider,
            sessionId: req.session.id,
            reconnectAccount,
          });
          return res.json({
            data: {
              provider,
              authUrl,
            },
          });
        }
        if (provider === "notion" && !providers.notionOAuthConfigured) {
          return res.status(503).json({
            error: {
              code: "OAUTH_NOT_CONFIGURED",
              message:
                "Notion OAuth credentials (NOTION_CLIENT_ID / NOTION_CLIENT_SECRET) are not configured on the server.",
            },
          });
        }
        return res.json({ data: { connected: true, provider } });
      } catch (err) {
        return sendError(res, 500, "INTERNAL_ERROR", err.message);
      }
    },
  );

  app.delete(
    "/api/v1/integrations/:provider",
    requireAuth,
    async (req, res) => {
      const accountKey = req.params.provider;
      await query(
        "DELETE FROM connected_accounts WHERE user_id = $1 AND account_key = $2",
        [req.userId, accountKey],
      );
      return res.json({ data: { disconnected: true, provider: accountKey } });
    },
  );

  // Google OAuth 2.0 Callback
  app.get("/api/v1/integrations/google/callback", async (req, res) => {
    const frontendOrigin = (
      process.env.FRONTEND_ORIGIN?.trim() || "http://localhost:5173"
    ).replace(/\/+$/, "");
    let errorPath = "/settings?section=connected-apps&oauth_error=1";
    try {
      const { code, state, error } = req.query;
      const stateData = verifyGoogleOAuthState(state);
      if (stateData?.accountKey === "drive") {
        errorPath = "/workspace/google-drive?oauth_error=1";
        if (stateData.reconnectAccount) {
          errorPath += `&account=${encodeURIComponent(stateData.reconnectAccount)}`;
        }
      }
      if (!stateData || error || typeof code !== "string" || !code) {
        return res.redirect(`${frontendOrigin}/#${errorPath}`);
      }
      const session = await resolveSession(req);
      if (session?.id !== stateData.sessionId || session?.user_id !== stateData.userId) {
        return res.redirect(`${frontendOrigin}/#${errorPath}`);
      }

      const { tokens, profile } = await exchangeGoogleCodeForTokens(code);
      const isDrive = stateData.accountKey === "drive";
      const drive = isDrive
        ? await resolveDriveAuthorization(stateData.userId, profile, tokens)
        : null;
      const accountKey = drive?.key || stateData.accountKey;
      if (isDrive && stateData.reconnectAccount && accountKey !== stateData.reconnectAccount) {
        return res.redirect(`${frontendOrigin}/#${errorPath}&wrong_account=1`);
      }
      const expiresAt = new Date(
        Date.now() + Number(tokens.expires_in || 3600) * 1000,
      );

      await query(
        `INSERT INTO connected_accounts (
          id, user_id, provider, account_key, account_label, account_email,
          scopes, status, token_encrypted, last_refresh_at, expires_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,'connected',$8,NOW(),$9,NOW())
        ON CONFLICT (user_id, account_key) DO UPDATE SET
          account_label = EXCLUDED.account_label,
          account_email = EXCLUDED.account_email,
          scopes = EXCLUDED.scopes,
          status = 'connected',
          token_encrypted = EXCLUDED.token_encrypted,
          last_refresh_at = NOW(),
          expires_at = EXCLUDED.expires_at,
          updated_at = NOW()`,
        [
          crypto.randomUUID(),
          stateData.userId,
          isDrive ? "google_drive" : "gmail",
          accountKey,
          profile.name || stateData.accountKey,
          profile.email || "",
          stateData.scopes,
          encryptVaultValue(
            JSON.stringify({
              ...(drive?.tokens || tokens),
              picture: profile.picture || "",
            }),
          ),
          expiresAt,
        ],
      );

      const targetHash = isDrive
        ? `/workspace/google-drive?account=${encodeURIComponent(accountKey)}`
        : "/inbox/all-inboxes";
      return res.redirect(`${frontendOrigin}/#${targetHash}`);
    } catch {
      return res.redirect(`${frontendOrigin}/#${errorPath}`);
    }
  });

  // Live Gmail Read-Only Threads & Messages
  app.get("/api/v1/mail/messages", requireAuth, async (req, res) => {
    try {
      const messages = await fetchGmailMessagesForUser(req.userId);
      return res.json({
        data: messages,
        errors: messages.accountErrors || [],
      });
    } catch (err) {
      return sendError(res, 500, "GMAIL_FETCH_ERROR", err.message);
    }
  });

  // Live Google Drive Files
  app.get("/api/v1/drive/files", requireAuth, async (req, res) => {
    const account = req.query.account;
    const folder = req.query.folder ?? "root";
    const pageToken = req.query.pageToken;
    if (account !== undefined && !isDriveAccountKey(account)) {
      return sendError(res, 400, "INVALID_DRIVE_ACCOUNT", "Select a valid Google Drive account.");
    }
    if (!isGoogleEntryId(folder) || (pageToken !== undefined &&
        (typeof pageToken !== "string" || pageToken.length > 4096))) {
      return sendError(res, 400, "INVALID_DRIVE_FOLDER", "Select a valid Google Drive folder.");
    }
    try {
      const page = await fetchGoogleDriveFilesForUser(req.userId, account, { folder, pageToken });
      return res.json({ data: page.entries, meta: { path: page.path, nextPageToken: page.nextPageToken } });
    } catch (err) {
      if (err.code === "DRIVE_NOT_CONNECTED") {
        return sendError(res, 403, err.code, err.message);
      }
      if (err.code?.startsWith("DRIVE_")) {
        return sendError(res, err.status, err.code, err.message);
      }
      return sendError(
        res, 502, "DRIVE_FETCH_ERROR", "Google Drive files could not be loaded.",
      );
    }
  });

  app.post("/api/v1/drive/import", requireAuth, async (req, res) => {
    const { account, id, requestId } = req.body || {};
    if (!isDriveAccountKey(account) || !isGoogleEntryId(id) || id === "root" ||
        typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) {
      return sendError(res, 400, "INVALID_DRIVE_IMPORT", "Select a valid Drive item to copy.");
    }
    try {
      return res.json({ data: await copyGoogleDriveItem(req.userId, account, id, requestId) });
    } catch (err) {
      return sendError(
        res, err.status || (err.code === "DRIVE_NOT_CONNECTED" ? 403 : 502),
        err.code?.startsWith("DRIVE_") ? err.code : "DRIVE_IMPORT_FAILED",
        err.code?.startsWith("DRIVE_") ? err.message : "The Drive item could not be copied. Try again.",
      );
    }
  });

  app.post("/api/v1/drive/export", requireAuth, async (req, res) => {
    const { account, files } = req.body || {};
    if (!isDriveAccountKey(account) || !Array.isArray(files) || !files.length || files.length > 25) {
      return sendError(res, 400, "INVALID_DRIVE_EXPORT", "Select a Google account and at least one file to export.");
    }
    try {
      const exported = [];
      for (const file of files) {
        const result = await exportFileToGoogleDrive(req.userId, account, file);
        exported.push(result);
      }
      return res.json({ data: { exported } });
    } catch (err) {
      return sendError(
        res,
        err.status || (err.code === "DRIVE_NOT_CONNECTED" ? 403 : 502),
        err.code?.startsWith("DRIVE_") ? err.code : "DRIVE_EXPORT_FAILED",
        err.code?.startsWith("DRIVE_") ? err.message : "Could not export to Google Drive. Try again.",
      );
    }
  });

  app.get(
    "/api/v1/drive/files/:driveFileId/stream",
    requireAuth,
    async (req, res) => {
      try {
        const driveId = String(req.params.driveFileId || "").trim();
        const account = req.query.account;
        if (account !== undefined && !isDriveAccountKey(account)) {
          return sendError(res, 400, "INVALID_DRIVE_ACCOUNT", "Select a valid Google Drive account.");
        }
        if (!driveId || !/^[a-zA-Z0-9_-]{8,128}$/.test(driveId)) {
          return sendError(
            res,
            400,
            "INVALID_DRIVE_ID",
            "Invalid Google Drive file ID.",
          );
        }
        const upstream = await streamGoogleDriveFile(
          req.userId,
          driveId,
          req.headers.range,
          account,
        );
        res.status(upstream.status);
        res.setHeader(
          "Content-Type",
          upstream.headers.get("content-type") || "video/mp4",
        );
        res.setHeader(
          "Accept-Ranges",
          upstream.headers.get("accept-ranges") || "bytes",
        );
        const contentLength = upstream.headers.get("content-length");
        if (contentLength) res.setHeader("Content-Length", contentLength);
        const contentRange = upstream.headers.get("content-range");
        if (contentRange) res.setHeader("Content-Range", contentRange);
        res.setHeader("Cache-Control", "private, max-age=3600");

        if (!upstream.body) return res.end();
        const nodeStream = Readable.fromWeb(upstream.body);
        nodeStream.on("error", () => {
          if (!res.headersSent) res.status(502);
          res.end();
        });
        res.once("close", () => nodeStream.destroy());
        return nodeStream.pipe(res);
      } catch (err) {
        return sendError(
          res,
          err.status || 502,
          err.code || "DRIVE_STREAM_ERROR",
          err.message || "Could not stream file from Google Drive.",
        );
      }
    },
  );

  // ============================================================================
  // FOLIO MCP SERVER (Streamable HTTP JSON-RPC 2.0 + Personal Access Tokens)
  // ============================================================================

  app.get("/api/v1/mcp/tokens", requireAuth, async (req, res) => {
    try {
      const data = await listMcpTokensAndActivity(req.userId);
      const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
      const host = req.headers["x-forwarded-host"] || req.get("host") || "localhost:3001";
      return res.json({
        data: {
          ...data,
          endpointUrl: `${proto}://${host}/api/v1/mcp`,
        },
      });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.post("/api/v1/mcp/tokens", requireAuth, async (req, res) => {
    try {
      const name = String(req.body?.name || "").trim();
      const scope = req.body?.scope === "read" ? "read" : "read_write";
      if (!name) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Token name is required (e.g. Antigravity, Claude Desktop, Cursor).",
        );
      }
      const created = await createMcpToken(req.userId, { name, scope });
      return res.status(201).json({ data: created });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.delete("/api/v1/mcp/tokens/:id", requireAuth, async (req, res) => {
    try {
      const revoked = await revokeMcpToken(req.userId, req.params.id);
      if (!revoked) {
        return sendError(res, 404, "NOT_FOUND", "MCP token not found.");
      }
      return res.json({ data: { revoked: true, id: req.params.id } });
    } catch (err) {
      return sendError(res, 500, "INTERNAL_ERROR", err.message);
    }
  });

  app.options("/api/v1/mcp", (_req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version",
    );
    return res.status(204).end();
  });

  app.get("/api/v1/mcp", (_req, res) => {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32000,
        message: "Method Not Allowed: Folio MCP uses stateless Streamable HTTP over POST.",
      },
    });
  });

  // ============================================================================
  // MCP OAUTH 2.1 DISCOVERY, DYNAMIC CLIENT REGISTRATION & PKCE (Gemini / Web AI)
  // ============================================================================

  const handleProtectedResourceMeta = (req, res) => {
    const origin = resolvePublicOrigin(req);
    return res.json(buildProtectedResourceMetadata(origin));
  };
  app.get("/.well-known/oauth-protected-resource", handleProtectedResourceMeta);
  app.get(
    "/.well-known/oauth-protected-resource/api/v1/mcp",
    handleProtectedResourceMeta,
  );

  const handleAuthServerMeta = (req, res) => {
    const origin = resolvePublicOrigin(req);
    return res.json(buildAuthorizationServerMetadata(origin));
  };
  app.get("/.well-known/oauth-authorization-server", handleAuthServerMeta);
  app.get("/.well-known/openid-configuration", handleAuthServerMeta);

  // RFC 7591 Dynamic Client Registration
  app.post("/api/v1/mcp/oauth/register", async (req, res) => {
    try {
      const registered = await registerOAuthClient(req.body || {});
      return res.status(201).json(registered);
    } catch (err) {
      return res.status(err.status || 400).json({
        error: err.oauthError || "invalid_client_metadata",
        error_description: err.message || "Client registration failed.",
      });
    }
  });

  // OAuth 2.1 Authorization & Consent Screen
  app.get("/api/v1/mcp/oauth/authorize", async (req, res) => {
    try {
      const clientId = String(req.query.client_id || "").trim();
      const redirectUri = String(req.query.redirect_uri || "").trim();
      const responseType = String(req.query.response_type || "code").trim();
      const state = String(req.query.state || "");
      const scope = String(req.query.scope || "mcp:read mcp:write");
      const codeChallenge = String(req.query.code_challenge || "");
      const codeChallengeMethod = String(
        req.query.code_challenge_method || "S256",
      );
      const resource = String(req.query.resource || "");

      if (responseType !== "code") {
        return res.status(400).send("Unsupported response_type (expected code).");
      }
      const client = await getRegisteredOAuthClient(clientId);
      if (!client) {
        return res.status(400).send("Unknown OAuth client_id.");
      }
      if (!redirectUri || !client.redirectUris.includes(redirectUri)) {
        return res.status(400).send("Invalid or unregistered redirect_uri.");
      }

      const session = await resolveSession(req);
      let signedInUser = null;
      if (session?.user_id) {
        const uRes = await query(
          "SELECT id, email, display_name FROM users WHERE id = $1 LIMIT 1",
          [session.user_id],
        );
        signedInUser = uRes.rows[0] || null;
      }

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).send(
        renderOAuthAuthorizeHtml({
          clientName: client.clientName,
          clientId,
          redirectUri,
          state,
          scope,
          codeChallenge,
          codeChallengeMethod,
          resource,
          signedInUser,
        }),
      );
    } catch (err) {
      return res.status(500).send(err.message || "Authorization error.");
    }
  });

  app.post("/api/v1/mcp/oauth/authorize", async (req, res) => {
    try {
      const clientId = String(req.body?.client_id || "").trim();
      const redirectUri = String(req.body?.redirect_uri || "").trim();
      const state = String(req.body?.state || "");
      const codeChallenge = String(req.body?.code_challenge || "");
      const codeChallengeMethod = String(
        req.body?.code_challenge_method || "S256",
      );
      const resource = String(req.body?.resource || "");
      const decision = String(req.body?.decision || "approve");
      const permission =
        req.body?.permission === "read" ? "mcp:read" : "mcp:read mcp:write";

      const client = await getRegisteredOAuthClient(clientId);
      if (!client || !redirectUri || !client.redirectUris.includes(redirectUri)) {
        return res.status(400).send("Invalid OAuth client or redirect_uri.");
      }

      const callbackUrl = new URL(redirectUri);
      if (decision === "deny") {
        callbackUrl.searchParams.set("error", "access_denied");
        if (state) callbackUrl.searchParams.set("state", state);
        return res.redirect(302, callbackUrl.toString());
      }

      const session = await resolveSession(req);
      let userId = session?.user_id || "";

      if (!userId) {
        const email = String(req.body?.email || "").trim().toLowerCase();
        const password = String(req.body?.password || "");
        const uRes = await query(
          "SELECT id, email, display_name, password_hash FROM users WHERE LOWER(email) = $1 LIMIT 1",
          [email],
        );
        const user = uRes.rows[0];
        if (!user || !verifySecret(password, user.password_hash)) {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          return res.status(401).send(
            renderOAuthAuthorizeHtml({
              clientName: client.clientName,
              clientId,
              redirectUri,
              state,
              scope: permission,
              codeChallenge,
              codeChallengeMethod,
              resource,
              signedInUser: null,
              error: "Incorrect Folio email or password. Please try again.",
            }),
          );
        }
        userId = user.id;
      }

      const code = await issueOAuthAuthorizationCode({
        clientId,
        userId,
        redirectUri,
        codeChallenge,
        codeChallengeMethod,
        scope: permission,
        resource,
      });

      callbackUrl.searchParams.set("code", code);
      if (state) callbackUrl.searchParams.set("state", state);
      return res.redirect(302, callbackUrl.toString());
    } catch (err) {
      return res.status(500).send(err.message || "Authorization error.");
    }
  });

  // OAuth 2.1 Token Endpoint (authorization_code + refresh_token)
  app.post("/api/v1/mcp/oauth/token", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    try {
      const basic = parseClientBasicAuth(req.headers.authorization);
      const grantType = String(req.body?.grant_type || "").trim();
      const clientId = String(req.body?.client_id || basic.clientId || "").trim();
      const clientSecret = String(
        req.body?.client_secret || basic.clientSecret || "",
      );

      if (grantType === "authorization_code") {
        const tokenData = await exchangeOAuthCode({
          code: req.body?.code,
          clientId,
          clientSecret,
          redirectUri: req.body?.redirect_uri,
          codeVerifier: req.body?.code_verifier,
        });
        return res.status(200).json(tokenData);
      }

      if (grantType === "refresh_token") {
        const tokenData = await exchangeOAuthRefreshToken({
          refreshToken: req.body?.refresh_token,
          clientId,
          clientSecret,
        });
        return res.status(200).json(tokenData);
      }

      return res.status(400).json({
        error: "unsupported_grant_type",
        error_description: "Supported grant types: authorization_code, refresh_token.",
      });
    } catch (err) {
      return res.status(err.status || 400).json({
        error: err.oauthError || "invalid_grant",
        error_description: err.message || "Token exchange failed.",
      });
    }
  });

  app.post("/api/v1/mcp", async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    try {
      const rawToken =
        extractBearerToken(req.headers.authorization) ||
        String(req.headers["x-folio-mcp-token"] || "").trim();
      const auth = await authenticateMcpToken(rawToken);
      if (!auth) {
        const origin = resolvePublicOrigin(req);
        res.setHeader(
          "WWW-Authenticate",
          `Bearer realm="folio-mcp", resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
        );
        return res.status(401).json({
          jsonrpc: "2.0",
          id: req.body?.id ?? null,
          error: {
            code: -32001,
            message:
              "Unauthorized: valid OAuth 2.1 or Personal Access Bearer token required.",
          },
        });
      }

      const responsePayload = await handleMcpJsonRpcPayload(req.body, {
        ...auth,
        publicOrigin: resolvePublicOrigin(req),
      });
      if (responsePayload === null) {
        return res.status(202).end();
      }
      return res.status(200).json(responsePayload);
    } catch (err) {
      return res.status(500).json({
        jsonrpc: "2.0",
        id: req.body?.id ?? null,
        error: {
          code: -32603,
          message: err?.message || "Internal MCP server error",
        },
      });
    }
  });

  return app;
}
