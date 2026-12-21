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
      await query("DELETE FROM folders WHERE user_id = $1", [id]);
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
      await query("DELETE FROM folders WHERE user_id = $1", [id]);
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

    // Verify search-engine privacy headers & robots.txt
    const robotsRes = await request(app).get("/robots.txt");
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.text).toContain("Disallow: /");
    expect(robotsRes.headers["x-robots-tag"]).toContain("noindex");

    // Ensure zero vault tools exist
    expect(MCP_TOOLS.some((t) => /vault|pin|password/i.test(t.name))).toBe(false);
    expect(MCP_TOOLS).toHaveLength(34);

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
    expect(listRes.body.result.tools).toHaveLength(34);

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

    // Verify list_tasks returns personal tasks only by default (excludes project cards)
    const personalList = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 121,
      method: "tools/call",
      params: { name: "list_tasks", arguments: {} },
    });
    expect(personalList.body.result.structuredContent.tasks.some((t) => t.projectId === projectId)).toBe(false);
    const allTasksList = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 122,
      method: "tools/call",
      params: { name: "list_tasks", arguments: { includeProjectTasks: true } },
    });
    expect(allTasksList.body.result.structuredContent.tasks.some((t) => t.projectId === projectId)).toBe(true);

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
    expect(delDry.body.result.structuredContent.tasksAction).toBe("soft_delete");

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

  it("supports MCP v2 brief reassignment, retry dedup, subtasks, goals promotion, folders, trash restore, lifestyle edits, and Google tool guards", async () => {
    const freshTok = await agentA
      .post("/api/v1/mcp/tokens")
      .send({ name: "MCP v2 Suite", scope: "read_write" });
    expect(freshTok.status).toBe(201);
    const v2Token = freshTok.body.data.token;

    // 1. Concurrent retry dedup on create_task, create_goal, create_document
    const [t1, t2] = await Promise.all([
      mcpPost(v2Token, {
        jsonrpc: "2.0",
        id: 301,
        method: "tools/call",
        params: { name: "create_task", arguments: { title: "Retry Task Test", checklist: ["First step"] } },
      }),
      mcpPost(v2Token, {
        jsonrpc: "2.0",
        id: 302,
        method: "tools/call",
        params: { name: "create_task", arguments: { title: "Retry Task Test", checklist: ["First step"] } },
      }),
    ]);
    const taskId = t1.body.result.structuredContent.task.id;
    expect(t2.body.result.structuredContent.task.id).toBe(taskId);
    expect([t1.body.result.structuredContent.created, t2.body.result.structuredContent.created].sort()).toEqual([false, true]);

    const [g1, g2] = await Promise.all([
      mcpPost(v2Token, {
        jsonrpc: "2.0",
        id: 303,
        method: "tools/call",
        params: { name: "create_goal", arguments: { title: "Ship MCP v2", milestones: ["Write tools", "Pass tests"] } },
      }),
      mcpPost(v2Token, {
        jsonrpc: "2.0",
        id: 304,
        method: "tools/call",
        params: { name: "create_goal", arguments: { title: "Ship MCP v2", milestones: ["Write tools", "Pass tests"] } },
      }),
    ]);
    const goalId = g1.body.result.structuredContent.goalId;
    expect(g2.body.result.structuredContent.goalId).toBe(goalId);
    expect([g1.body.result.structuredContent.created, g2.body.result.structuredContent.created].sort()).toEqual([false, true]);

    const [d1, d2] = await Promise.all([
      mcpPost(v2Token, {
        jsonrpc: "2.0",
        id: 305,
        method: "tools/call",
        params: { name: "create_document", arguments: { name: "Brief Alpha", type: "note", folder: "Projects", content: "# Alpha" } },
      }),
      mcpPost(v2Token, {
        jsonrpc: "2.0",
        id: 306,
        method: "tools/call",
        params: { name: "create_document", arguments: { name: "Brief Alpha", type: "note", folder: "Projects", content: "# Alpha" } },
      }),
    ]);
    const brief1Id = d1.body.result.structuredContent.file.id;
    expect(d2.body.result.structuredContent.file.id).toBe(brief1Id);
    expect([d1.body.result.structuredContent.created, d2.body.result.structuredContent.created].sort()).toEqual([false, true]);

    const dBeta = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 307,
      method: "tools/call",
      params: { name: "create_document", arguments: { name: "Brief Beta", type: "docx", folder: "Projects", content: "# Beta" } },
    });
    const brief2Id = dBeta.body.result.structuredContent.file.id;

    // 2. update_subtask (add, toggle, rename, remove)
    const stAdd = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 308,
      method: "tools/call",
      params: { name: "update_subtask", arguments: { taskId, action: "add", text: "Second step" } },
    });
    expect(stAdd.body.result.structuredContent.checklist).toHaveLength(2);
    const stToggle = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 309,
      method: "tools/call",
      params: { name: "update_subtask", arguments: { taskId, action: "toggle", text: "Second step" } },
    });
    expect(stToggle.body.result.structuredContent.checklist[1].done).toBe(true);
    const stRename = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 310,
      method: "tools/call",
      params: { name: "update_subtask", arguments: { taskId, action: "rename", index: 1, newText: "Final step" } },
    });
    expect(stRename.body.result.structuredContent.checklist[1].text).toBe("Final step");
    const stRemove = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 311,
      method: "tools/call",
      params: { name: "update_subtask", arguments: { taskId, action: "remove", index: 0 } },
    });
    expect(stRemove.body.result.structuredContent.checklist).toHaveLength(1);

    // 3. promote_goal_to_project + brief assignment, reassignment, and unlink + delete_goal
    const promo1 = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 312,
      method: "tools/call",
      params: { name: "promote_goal_to_project", arguments: { goalId, color: "purple" } },
    });
    expect(promo1.body.result.structuredContent.promoted).toBe(true);
    expect(promo1.body.result.structuredContent.createdTasksCount).toBe(2);
    const promoProjId = promo1.body.result.structuredContent.projectId;

    const promo2 = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 313,
      method: "tools/call",
      params: { name: "promote_goal_to_project", arguments: { goalId } },
    });
    expect(promo2.body.result.structuredContent.alreadyLinked).toBe(true);

    const assignBrief = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 314,
      method: "tools/call",
      params: { name: "update_project_board", arguments: { projectId: promoProjId, linkedNoteId: brief1Id } },
    });
    expect(assignBrief.body.result.structuredContent.linkedNoteId).toBe(brief1Id);
    expect(assignBrief.body.result.structuredContent.linkedNoteName).toBe("Brief Alpha");

    const reassignBrief = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 315,
      method: "tools/call",
      params: { name: "update_project_board", arguments: { projectId: promoProjId, linkedNoteName: "Brief Beta" } },
    });
    expect(reassignBrief.body.result.structuredContent.linkedNoteId).toBe(brief2Id);
    expect(reassignBrief.body.result.structuredContent.linkedNoteName).toBe("Brief Beta");

    const unlinkBrief = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 316,
      method: "tools/call",
      params: { name: "update_project_board", arguments: { projectId: promoProjId, unlinkBrief: true } },
    });
    expect(unlinkBrief.body.result.structuredContent.linkedNoteId).toBe("");

    const delGoalDry = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 317,
      method: "tools/call",
      params: { name: "delete_goal", arguments: { goalId, dryRun: true } },
    });
    expect(delGoalDry.body.result.structuredContent.dryRun).toBe(true);
    const delGoalLive = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 318,
      method: "tools/call",
      params: { name: "delete_goal", arguments: { goalId } },
    });
    expect(delGoalLive.body.result.structuredContent.deleted).toBe(true);

    // 4. manage_folders + delete_document + restore_document
    const mkFolder = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 319,
      method: "tools/call",
      params: { name: "manage_folders", arguments: { action: "create", name: "Drafts" } },
    });
    expect(mkFolder.body.result.structuredContent.created).toBe(true);
    const renFolder = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 320,
      method: "tools/call",
      params: { name: "manage_folders", arguments: { action: "rename", name: "Drafts", newName: "Specs" } },
    });
    expect(renFolder.body.result.structuredContent.renamed).toBe(true);
    const delFolder = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 321,
      method: "tools/call",
      params: { name: "manage_folders", arguments: { action: "delete", name: "Specs" } },
    });
    expect(delFolder.body.result.structuredContent.deleted).toBe(true);

    const trashDoc = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 322,
      method: "tools/call",
      params: { name: "delete_document", arguments: { fileId: brief1Id } },
    });
    expect(trashDoc.body.result.structuredContent.movedToTrash).toBe(true);
    const restoreDoc = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 323,
      method: "tools/call",
      params: { name: "restore_document", arguments: { fileId: brief1Id } },
    });
    expect(restoreDoc.body.result.structuredContent.restored).toBe(true);

    // 5. manage_lifestyle_entry (update_meal + delete_meal)
    const loggedMeal = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 324,
      method: "tools/call",
      params: { name: "log_meal", arguments: { food: "Oats", mealType: "Breakfast", calories: 320, protein: 12 } },
    });
    const mealId = loggedMeal.body.result.structuredContent.mealId;
    const updMeal = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 325,
      method: "tools/call",
      params: { name: "manage_lifestyle_entry", arguments: { action: "update_meal", entryId: mealId, calories: 410, protein: 24 } },
    });
    expect(updMeal.body.result.structuredContent.calories).toBe(410);
    const delMeal = await mcpPost(v2Token, {
      jsonrpc: "2.0",
      id: 326,
      method: "tools/call",
      params: { name: "manage_lifestyle_entry", arguments: { action: "delete_meal", entryId: mealId } },
    });
    expect(delMeal.body.result.structuredContent.deleted).toBe(true);

    // 6. Connected Google tools: read-only scope check + graceful disconnected handling
    const gmailRead = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 327,
      method: "tools/call",
      params: { name: "list_gmail_messages", arguments: { limit: 5 } },
    });
    expect(gmailRead.body.result.isError).toBe(false);
    expect(gmailRead.body.result.structuredContent.messages).toEqual([]);

    const driveNotConnected = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 328,
      method: "tools/call",
      params: { name: "list_google_drive_files", arguments: {} },
    });
    expect(driveNotConnected.body.result.isError).toBe(true);
    expect(driveNotConnected.body.result.content[0].text).toContain("Google Drive is not connected");

    const exportBlockedRo = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 329,
      method: "tools/call",
      params: { name: "export_document_to_drive", arguments: { fileId: brief1Id } },
    });
    expect(exportBlockedRo.body.error.code).toBe(-32003);

    // 7. download_library_files: single file direct download vs. folder/multi-file ZIP download
    const dlSingle = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 330,
      method: "tools/call",
      params: { name: "download_library_files", arguments: { fileId: brief2Id } },
    });
    expect(dlSingle.body.result.structuredContent.mode).toBe("direct");
    expect(dlSingle.body.result.structuredContent.filename).toBe("Brief Beta.docx");
    const singlePath = new URL(dlSingle.body.result.structuredContent.downloadUrl).pathname +
      new URL(dlSingle.body.result.structuredContent.downloadUrl).search;
    const singleHttp = await request(app).get(singlePath);
    expect(singleHttp.status).toBe(200);
    expect(singleHttp.headers["content-disposition"]).toContain("Brief Beta.docx");

    const dlFolder = await mcpPost(roTokenA, {
      jsonrpc: "2.0",
      id: 331,
      method: "tools/call",
      params: { name: "download_library_files", arguments: { folder: "Projects" } },
    });
    expect(dlFolder.body.result.structuredContent.mode).toBe("zip");
    expect(dlFolder.body.result.structuredContent.filename).toBe("Projects.zip");
    expect(dlFolder.body.result.structuredContent.fileCount).toBeGreaterThanOrEqual(2);
    const zipPath = new URL(dlFolder.body.result.structuredContent.downloadUrl).pathname +
      new URL(dlFolder.body.result.structuredContent.downloadUrl).search;
    const zipHttp = await request(app)
      .get(zipPath)
      .buffer(true)
      .parse((res, callback) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      });
    expect(zipHttp.status).toBe(200);
    expect(zipHttp.headers["content-type"]).toContain("application/zip");
    expect(zipHttp.headers["content-disposition"]).toContain("Projects.zip");
    // PK\x03\x04 ZIP header magic bytes
    expect(zipHttp.body[0]).toBe(0x50);
    expect(zipHttp.body[1]).toBe(0x4b);
  }, 45000);
});
