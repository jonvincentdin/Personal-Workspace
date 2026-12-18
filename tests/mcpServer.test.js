import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp, resetRateLimitsForTest } from "../server/app.js";
import { runMigrations } from "../db/migrate.js";
import { query } from "../db/pool.js";
import { hashSecret } from "../server/crypto.js";
import { MCP_TOOLS, markdownToHtml } from "../server/mcpServer.js";

const app = createApp();

describe("Folio MCP Server — Streamable HTTP, Auth Scopes, Documents & Isolation", () => {
  const agentA = request.agent(app);
  const agentB = request.agent(app);
  let rwTokenA = "";
  let rwTokenAId = "";
  let roTokenA = "";
  let rwTokenB = "";

  const mcpPost = (token, body) => {
    const req = request(app).post("/api/v1/mcp");
    if (token) req.set("Authorization", `Bearer ${token}`);
    return req.send(body);
  };

  beforeAll(async () => {
    await runMigrations();
    resetRateLimitsForTest();

    const pass = hashSecret("mcp-test-pass-2026");
    for (const [id, email, name] of [
      ["user-mcp-a", "mcp-a@folio.local", "MCP User A"],
      ["user-mcp-b", "mcp-b@folio.local", "MCP User B"],
    ]) {
      await query(
        `INSERT INTO users (id, email, display_name, password_hash, email_verified_at)
         VALUES ($1,$2,$3,$4,NOW())
         ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash`,
        [id, email, name, pass],
      );
      await query("DELETE FROM mcp_tokens WHERE user_id = $1", [id]);
      await query("DELETE FROM tasks WHERE user_id = $1", [id]);
      await query("DELETE FROM projects WHERE user_id = $1", [id]);
      await query("DELETE FROM goals WHERE user_id = $1", [id]);
      await query("DELETE FROM files WHERE user_id = $1", [id]);
      await query("DELETE FROM nutrition_entries WHERE user_id = $1", [id]);
      await query("DELETE FROM workout_sessions WHERE user_id = $1", [id]);
      await query("DELETE FROM audit_events WHERE user_id = $1", [id]);
    }

    const loginA = await agentA
      .post("/api/v1/auth/login")
      .send({ email: "mcp-a@folio.local", password: "mcp-test-pass-2026" });
    expect(loginA.status).toBe(200);

    const loginB = await agentB
      .post("/api/v1/auth/login")
      .send({ email: "mcp-b@folio.local", password: "mcp-test-pass-2026" });
    expect(loginB.status).toBe(200);

    const tokA = await agentA
      .post("/api/v1/mcp/tokens")
      .send({ name: "Antigravity RW", scope: "read_write" });
    expect(tokA.status).toBe(201);
    rwTokenA = tokA.body.data.token;
    rwTokenAId = tokA.body.data.record.id;
    expect(rwTokenA.startsWith("flio_mcp_")).toBe(true);

    const tokRo = await agentA
      .post("/api/v1/mcp/tokens")
      .send({ name: "Dashboard ReadOnly", scope: "read" });
    expect(tokRo.status).toBe(201);
    roTokenA = tokRo.body.data.token;

    const tokB = await agentB
      .post("/api/v1/mcp/tokens")
      .send({ name: "User B RW", scope: "read_write" });
    expect(tokB.status).toBe(201);
    rwTokenB = tokB.body.data.token;
  }, 30000);

  afterAll(async () => {
    for (const id of ["user-mcp-a", "user-mcp-b"]) {
      await query("DELETE FROM mcp_tokens WHERE user_id = $1", [id]);
      await query("DELETE FROM tasks WHERE user_id = $1", [id]);
      await query("DELETE FROM projects WHERE user_id = $1", [id]);
      await query("DELETE FROM goals WHERE user_id = $1", [id]);
      await query("DELETE FROM files WHERE user_id = $1", [id]);
      await query("DELETE FROM nutrition_entries WHERE user_id = $1", [id]);
      await query("DELETE FROM workout_sessions WHERE user_id = $1", [id]);
      await query("DELETE FROM audit_events WHERE user_id = $1", [id]);
    }
  });

  it("rejects missing or invalid Bearer tokens and excludes Private Vault from tool catalog", async () => {
    const noAuth = await mcpPost("", { jsonrpc: "2.0", id: 1, method: "ping" });
    expect(noAuth.status).toBe(401);

    const badAuth = await mcpPost("flio_mcp_invalid_token_123", {
      jsonrpc: "2.0",
      id: 2,
      method: "ping",
    });
    expect(badAuth.status).toBe(401);

    // Ensure zero vault tools exist
    expect(MCP_TOOLS.some((t) => /vault|pin|password/i.test(t.name))).toBe(false);
    expect(MCP_TOOLS).toHaveLength(23);

    // Verify Markdown-to-HTML helper
    expect(markdownToHtml("# Spec\n- Item **one**")).toContain("<h1>Spec</h1>");
    expect(markdownToHtml("# Spec\n- Item **one**")).toContain("<strong>one</strong>");
  });

  it("completes MCP initialize, tools/list, and resources/list handshake and enforces read-only scope", async () => {
    const initRes = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", clientInfo: { name: "vitest" } },
    });
    expect(initRes.status).toBe(200);
    expect(initRes.body.result.serverInfo.name).toBe("folio-workspace-mcp");

    const listRes = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.result.tools).toHaveLength(23);

    // Read-only token can read workspace summary
    const readRes = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "get_workspace_summary", arguments: {} },
    });
    expect(readRes.status).toBe(200);
    expect(readRes.body.result.isError).toBe(false);

    // Read-only token is blocked from write tools
    const writeBlocked = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "create_task",
        arguments: { title: "Should be forbidden" },
      },
    });
    expect(writeBlocked.status).toBe(200);
    expect(writeBlocked.body.error.code).toBe(-32003);
  });

  it("executes tasks, Kanban board sync (dryRun + live), goals, Word/Excel documents, lifestyle, audit log, and cross-user isolation", async () => {
    // 1. Create a Kanban project (and verify concurrent duplicate retry deduplicates into 1 project)
    const createPayload = {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: {
        name: "create_project",
        arguments: {
          title: "Slopmaxxx MCP",
          columns: [
            { title: "To Do" },
            { title: "Doing" },
            { title: "Done", done: true },
          ],
          tasks: [{ column: "To Do", title: "Automation", notes: "Initial" }],
        },
      },
    };
    const [projRes, dupRetryRes] = await Promise.all([
      mcpPost(rwTokenA, createPayload),
      mcpPost(rwTokenA, { ...createPayload, id: 101 }),
    ]);
    const projectId = projRes.body.result.structuredContent.projectId;
    expect(projectId).toBeTruthy();
    expect(dupRetryRes.body.result.structuredContent.projectId).toBe(projectId);
    const createdFlags = [
      projRes.body.result.structuredContent.created,
      dupRetryRes.body.result.structuredContent.created,
    ].sort();
    expect(createdFlags).toEqual([false, true]);
    const afterCreateList = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 102,
      method: "tools/call",
      params: { name: "list_projects", arguments: {} },
    });
    expect(afterCreateList.body.result.structuredContent.projects).toHaveLength(1);

    // 2. Dry-run board update previews diff without mutating
    const dryRes = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: {
        name: "update_project_board",
        arguments: {
          projectId,
          dryRun: true,
          columns: [{ title: "Ball Territory", insertBefore: "Doing" }],
          tasks: [
            { column: "To Do", title: "Automation", notes: "Updated via MCP", checklist: ["Step 1"] },
            { column: "Ball Territory", title: "Powerups", notes: "Balance", checklist: ["Tune laser"] },
          ],
        },
      },
    });
    expect(dryRes.body.result.structuredContent.dryRun).toBe(true);
    expect(dryRes.body.result.structuredContent.summary).toEqual({
      addedColumnsCount: 1,
      updatedTasksCount: 1,
      createdTasksCount: 1,
      deletedTasksCount: 0,
    });

    // 3. Apply live board update (including named project color -> hex)
    const liveRes = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: {
        name: "update_project_board",
        arguments: {
          projectId,
          color: "purple",
          columns: [{ title: "Ball Territory", insertBefore: "Doing" }],
          tasks: [
            { column: "To Do", title: "Automation", notes: "Updated via MCP", checklist: ["Step 1"], date: "", time: "", priority: "None" },
            { column: "Ball Territory", title: "Powerups", notes: "Balance", checklist: ["Tune laser"], date: "", time: "", priority: "None" },
          ],
        },
      },
    });
    expect(liveRes.body.result.structuredContent.updated).toBe(true);
    expect(liveRes.body.result.structuredContent.color).toBe("#7C3AED");
    expect(liveRes.body.result.structuredContent.columns.map((c) => c.title)).toEqual([
      "To Do",
      "Ball Territory",
      "Doing",
      "Done",
    ]);

    // Verify REST PATCH /api/v1/projects/:id updates color (named + hex)
    const patchColor = await agentA
      .patch(`/api/v1/projects/${projectId}`)
      .send({ color: "emerald" });
    expect(patchColor.status).toBe(200);
    expect(patchColor.body.data.color).toBe("#108A6E");

    // 4. Create native Word (.docx) and Excel (.xlsx) documents directly from MCP
    const docxRes = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: {
        name: "create_document",
        arguments: {
          name: "Slopmaxxx Architecture",
          type: "docx",
          folder: "MCP Docs",
          content: "# Overview\nAutomated render pipeline.\n- Make.com\n- Drive",
          linkToProjectId: projectId,
        },
      },
    });
    const docxId = docxRes.body.result.structuredContent.file.id;
    expect(docxRes.body.result.structuredContent.file.type).toBe("docx");

    const xlsxRes = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 14,
      method: "tools/call",
      params: {
        name: "create_document",
        arguments: {
          name: "Episode Tracker",
          type: "xlsx",
          folder: "MCP Docs",
          sheets: {
            Episodes: [
              ["Game", "Count"],
              ["Ball Territory", "10"],
              ["Total", "=SUM(B2:B2)"],
            ],
          },
        },
      },
    });
    const xlsxId = xlsxRes.body.result.structuredContent.file.id;
    expect(xlsxRes.body.result.structuredContent.file.type).toBe("xlsx");

    const readDocx = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 15,
      method: "tools/call",
      params: { name: "read_file", arguments: { fileId: docxId } },
    });
    expect(readDocx.body.result.structuredContent.content).toContain("<h1>Overview</h1>");

    const readXlsx = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 16,
      method: "tools/call",
      params: { name: "read_file", arguments: { fileId: xlsxId } },
    });
    const parsedWb = JSON.parse(readXlsx.body.result.structuredContent.content);
    expect(parsedWb.sheets.Episodes[2][1]).toBe("=SUM(B2:B2)");

    // 5. Create Goal & Log Meal
    const goalRes = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 17,
      method: "tools/call",
      params: {
        name: "create_goal",
        arguments: {
          title: "Hit 100k views",
          category: "Career",
          projectId,
          milestones: ["Ship 10 episodes", "Automate upload"],
        },
      },
    });
    expect(goalRes.body.result.structuredContent.created).toBe(true);

    const mealRes = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 18,
      method: "tools/call",
      params: {
        name: "log_meal",
        arguments: { food: "Grilled Salmon", mealType: "Dinner", calories: 580, protein: 46 },
      },
    });
    expect(mealRes.body.result.structuredContent.logged).toBe(true);

    // 6. Cross-user isolation: User B cannot see User A's projects or files
    const userBProjects = await mcpPost(rwTokenB, {
      jsonrpc: "2.0",
      id: 19,
      method: "tools/call",
      params: { name: "list_projects", arguments: {} },
    });
    expect(userBProjects.body.result.structuredContent.projects).toHaveLength(0);

    const userBReadDoc = await mcpPost(rwTokenB, {
      jsonrpc: "2.0",
      id: 20,
      method: "tools/call",
      params: { name: "read_file", arguments: { fileId: docxId } },
    });
    expect(userBReadDoc.body.result.isError).toBe(true);

    // 6b. MCP delete_project (dryRun preview + live delete detaching tasks & clearing goal link)
    const delDry = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 201,
      method: "tools/call",
      params: {
        name: "delete_project",
        arguments: { projectId, dryRun: true },
      },
    });
    expect(delDry.body.result.structuredContent.dryRun).toBe(true);
    expect(delDry.body.result.structuredContent.affectedTasksCount).toBeGreaterThanOrEqual(2);
    expect(delDry.body.result.structuredContent.tasksAction).toBe("detach_to_personal");

    const delLive = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 202,
      method: "tools/call",
      params: {
        name: "delete_project",
        arguments: { projectId, deleteTasks: false },
      },
    });
    expect(delLive.body.result.structuredContent.deleted).toBe(true);
    expect(delLive.body.result.structuredContent.tasksAction).toBe("detach_to_personal");

    const afterDelList = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 203,
      method: "tools/call",
      params: { name: "list_projects", arguments: {} },
    });
    expect(afterDelList.body.result.structuredContent.projects).toHaveLength(0);

    // 6c. REST DELETE /api/v1/projects/:id works cleanly even when deleting the last project
    const tempProj = await agentA
      .post("/api/v1/projects")
      .send({ title: "Temp Delete Board", color: "#E11D48" });
    expect(tempProj.status).toBe(201);
    const restDel = await agentA.delete(`/api/v1/projects/${tempProj.body.data.id}`);
    expect(restDel.status).toBe(200);
    expect(restDel.body.data.deleted).toBe(true);

    // 7. Verify Settings tokens + audit activity + token revocation
    const tokensList = await agentA.get("/api/v1/mcp/tokens");
    expect(tokensList.status).toBe(200);
    expect(tokensList.body.data.recentActivity.length).toBeGreaterThanOrEqual(4);

    const revRes = await agentA.delete(`/api/v1/mcp/tokens/${rwTokenAId}`);
    expect(revRes.status).toBe(200);

    const afterRevoke = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 21,
      method: "ping",
    });
    expect(afterRevoke.status).toBe(401);
  }, 45000);

  it("completes the full Gemini MCP OAuth 2.1 flow (RFC 9728 + RFC 8414 + RFC 7591 DCR + PKCE S256 + refresh token)", async () => {
    // 1. 401 challenge includes RFC 9728 resource_metadata
    const challenge = await mcpPost("", { jsonrpc: "2.0", id: 1, method: "ping" });
    expect(challenge.status).toBe(401);
    expect(challenge.headers["www-authenticate"]).toContain(
      "/.well-known/oauth-protected-resource",
    );

    // 2. Protected Resource Metadata (RFC 9728) & Auth Server Metadata (RFC 8414)
    const prm = await request(app).get("/.well-known/oauth-protected-resource");
    expect(prm.status).toBe(200);
    expect(prm.body.resource).toMatch(/\/api\/v1\/mcp$/);
    expect(prm.body.authorization_servers).toHaveLength(1);

    const asm = await request(app).get("/.well-known/oauth-authorization-server");
    expect(asm.status).toBe(200);
    expect(asm.body.authorization_endpoint).toMatch(/\/api\/v1\/mcp\/oauth\/authorize$/);
    expect(asm.body.token_endpoint).toMatch(/\/api\/v1\/mcp\/oauth\/token$/);
    expect(asm.body.registration_endpoint).toMatch(/\/api\/v1\/mcp\/oauth\/register$/);
    expect(asm.body.code_challenge_methods_supported).toContain("S256");

    // 3. Dynamic Client Registration (RFC 7591) with Gemini redirect URI
    const redirectUri = "https://oauth-redirect.googleusercontent.com/r/folio-gemini";
    const regRes = await request(app)
      .post("/api/v1/mcp/oauth/register")
      .send({
        client_name: "Gemini",
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: "none",
      });
    expect(regRes.status).toBe(201);
    const clientId = regRes.body.client_id;
    expect(clientId.startsWith("flio_client_")).toBe(true);

    // 4. PKCE S256 Authorize GET + POST (using Folio credentials)
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");
    const state = "gemini-state-xyz";

    const authPage = await request(app).get("/api/v1/mcp/oauth/authorize").query({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      state,
      scope: "mcp:read mcp:write",
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });
    expect(authPage.status).toBe(200);
    expect(authPage.text).toContain("Connect Gemini");

    const approveRes = await request(app)
      .post("/api/v1/mcp/oauth/authorize")
      .type("form")
      .send({
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        email: "mcp-a@folio.local",
        password: "mcp-test-pass-2026",
        permission: "read_write",
        decision: "approve",
      });
    expect(approveRes.status).toBe(302);
    const loc = new URL(approveRes.headers.location);
    expect(loc.origin + loc.pathname).toBe(redirectUri);
    expect(loc.searchParams.get("state")).toBe(state);
    const authCode = loc.searchParams.get("code");
    expect(authCode.startsWith("flio_code_")).toBe(true);

    // 5. Exchange code + PKCE verifier via application/x-www-form-urlencoded
    const tokenRes = await request(app)
      .post("/api/v1/mcp/oauth/token")
      .type("form")
      .send({
        grant_type: "authorization_code",
        code: authCode,
        client_id: clientId,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      });
    expect(tokenRes.status).toBe(200);
    expect(tokenRes.body.token_type).toBe("Bearer");
    expect(tokenRes.body.access_token.startsWith("flio_mcp_")).toBe(true);
    expect(tokenRes.body.refresh_token.startsWith("flio_rt_")).toBe(true);

    // 6. Use the OAuth access token to create a task via MCP
    const taskRes = await mcpPost(tokenRes.body.access_token, {
      jsonrpc: "2.0",
      id: 99,
      method: "tools/call",
      params: {
        name: "create_task",
        arguments: { title: "Created via Gemini OAuth 2.1" },
      },
    });
    expect(taskRes.status).toBe(200);
    expect(taskRes.body.result.structuredContent.created).toBe(true);

    // 7. Refresh token grant works
    const refreshRes = await request(app)
      .post("/api/v1/mcp/oauth/token")
      .type("form")
      .send({
        grant_type: "refresh_token",
        refresh_token: tokenRes.body.refresh_token,
        client_id: clientId,
      });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.access_token.startsWith("flio_mcp_")).toBe(true);

    // Clean up test OAuth client
    await query("DELETE FROM mcp_oauth_clients WHERE client_id = $1", [clientId]);
  }, 20000);
});
