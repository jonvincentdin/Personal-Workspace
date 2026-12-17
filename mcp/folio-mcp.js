#!/usr/bin/env node
/**
 * Folio MCP stdio bridge (newline-delimited JSON-RPC 2.0 over stdin/stdout).
 *
 * Mode A — Remote Streamable HTTP Proxy (recommended for deployed Vercel/Express):
 *   FOLIO_MCP_URL=https://personal-workspace-din.vercel.app/api/v1/mcp
 *   FOLIO_MCP_TOKEN=flio_mcp_...
 *   node mcp/folio-mcp.js
 *
 * Mode B — Direct Local Neon Postgres (when FOLIO_MCP_URL is omitted):
 *   FOLIO_MCP_TOKEN=flio_mcp_...
 *   node mcp/folio-mcp.js
 */
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const remoteUrl = String(process.env.FOLIO_MCP_URL || "").trim();
const rawToken = String(process.env.FOLIO_MCP_TOKEN || "").trim();

if (!rawToken) {
  process.stderr.write(
    "[folio-mcp] Missing FOLIO_MCP_TOKEN environment variable. Generate a token in Folio Settings -> Connected Apps -> Folio MCP Server.\n",
  );
  process.exit(1);
}

let localAuth = null;
let localHandlePayload = null;

async function ensureLocalHandler() {
  if (localHandlePayload) return;
  dotenv.config({ path: path.resolve(__dirname, "../server/.env"), quiet: true });
  dotenv.config({ path: path.resolve(__dirname, "../.env"), quiet: true });
  const mod = await import("../server/mcpServer.js");
  localAuth = await mod.authenticateMcpToken(rawToken);
  if (!localAuth) {
    throw new Error("Invalid or revoked FOLIO_MCP_TOKEN.");
  }
  localHandlePayload = mod.handleMcpJsonRpcPayload;
}

async function forwardRemote(payload) {
  const res = await fetch(remoteUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${rawToken}`,
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 202 || res.status === 204) return null;
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return {
      jsonrpc: "2.0",
      id: payload?.id ?? null,
      error: {
        code: -32000,
        message: `Remote MCP server returned HTTP ${res.status}: ${text.slice(0, 200)}`,
      },
    };
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON" },
      })}\n`,
    );
    return;
  }

  try {
    let response;
    if (remoteUrl) {
      response = await forwardRemote(parsed);
    } else {
      await ensureLocalHandler();
      response = await localHandlePayload(parsed, localAuth);
    }
    if (response !== null && response !== undefined) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  } catch (err) {
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: parsed?.id ?? null,
        error: {
          code: -32603,
          message: err?.message || "MCP bridge execution error",
        },
      })}\n`,
    );
  }
});
