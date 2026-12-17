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
    expect(MCP_TOOLS).toHaveLength(22);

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
    expect(listRes.body.result.tools).toHaveLength(22);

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
    // 1. Create a Kanban project
    const projRes = await mcpPost(rwTokenA, {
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
    });
    const projectId = projRes.body.result.structuredContent.projectId;
    expect(projectId).toBeTruthy();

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

    // 3. Apply live board update
    const liveRes = await mcpPost(rwTokenA, {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: {
        name: "update_project_board",
        arguments: {
          projectId,
          columns: [{ title: "Ball Territory", insertBefore: "Doing" }],
          tasks: [
            { column: "To Do", title: "Automation", notes: "Updated via MCP", checklist: ["Step 1"], date: "", time: "", priority: "None" },
            { column: "Ball Territory", title: "Powerups", notes: "Balance", checklist: ["Tune laser"], date: "", time: "", priority: "None" },
          ],
        },
      },
    });
    expect(liveRes.body.result.structuredContent.updated).toBe(true);
    expect(liveRes.body.result.structuredContent.columns.map((c) => c.title)).toEqual([
      "To Do",
      "Ball Territory",
      "Doing",
      "Done",
    ]);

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
  }, 25000);
});
