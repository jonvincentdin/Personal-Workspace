import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, resetRateLimitsForTest } from "../server/app.js";
import { runMigrations } from "../db/migrate.js";
import { runSeed } from "../db/seed.js";
import { query } from "../db/pool.js";
import { initialData, emails } from "../src/data/fixtures.js";
import { evaluateFormula, parseWorkbook } from "../src/components/Editors.jsx";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = createApp();

describe("Personal Workspace — Neon Postgres API, Security, Isolation & Editors", () => {
  const jonAgent = request.agent(app);
  const alexAgent = request.agent(app);

  beforeAll(async () => {
    await runMigrations();
    await runSeed();
    resetRateLimitsForTest();
  }, 30000);

  it("removes all sample data from initialData fixtures and seeded database", async () => {
    expect(initialData.tasks).toEqual([]);
    expect(initialData.goals).toEqual([]);
    expect(initialData.projects).toEqual([]);
    expect(initialData.routines).toEqual([]);
    expect(initialData.automations).toEqual([]);
    expect(initialData.files).toEqual([]);
    expect(initialData.presets).toEqual([]);
    expect(initialData.sessions).toEqual([]);
    expect(initialData.meals).toEqual([]);
    expect(initialData.measurements).toEqual([]);
    expect(initialData.activity).toEqual([]);
    expect(emails).toEqual([]);
  });

  it("blocks unauthenticated requests with 401", async () => {
    const res = await request(app).get("/api/v1/tasks");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("authenticates two separate users and enforces strict owner isolation across tasks, goals, and files", async () => {
    const jonLogin = await jonAgent
      .post("/api/v1/auth/login")
      .send({ email: "test-a@example.com", password: "personal-space-2026" });
    expect(jonLogin.status).toBe(200);
    expect(jonLogin.body.data.user.email).toBe("test-a@example.com");

    const alexLogin = await alexAgent
      .post("/api/v1/auth/login")
      .send({ email: "alex@example.com", password: "alex-pass-2026" });
    expect(alexLogin.status).toBe(200);
    expect(alexLogin.body.data.user.email).toBe("alex@example.com");

    // Jon starts with 0 sample tasks
    const initialTasks = await jonAgent.get("/api/v1/tasks");
    expect(initialTasks.status).toBe(200);
    expect(initialTasks.body.data).toEqual([]);

    // Jon creates a task
    const createdTask = await jonAgent.post("/api/v1/tasks").send({
      title: "Review CSIT340 notes",
      priority: "High",
      project: "University",
      date: "2026-11-23",
      time: "19:00",
      duration: 45,
      repeat: "Weekdays",
      major: true,
    });
    expect(createdTask.status).toBe(201);
    const jonTaskId = createdTask.body.data.id;

    // Alex cannot read, patch, complete, or delete Jon's task
    const alexRead = await alexAgent.get(`/api/v1/tasks/${jonTaskId}`);
    expect(alexRead.status).toBe(404);

    const alexPatch = await alexAgent
      .patch(`/api/v1/tasks/${jonTaskId}`)
      .send({ title: "Tampered by Alex" });
    expect(alexPatch.status).toBe(404);

    const alexDelete = await alexAgent.delete(`/api/v1/tasks/${jonTaskId}`);
    expect(alexDelete.status).toBe(404);

    // Jon completes the major task and earns Big Task Complete achievement idempotently once
    const complete1 = await jonAgent.post(`/api/v1/tasks/${jonTaskId}/complete`);
    expect(complete1.status).toBe(200);
    expect(complete1.body.data.status).toBe("Completed");

    const complete2 = await jonAgent.post(`/api/v1/tasks/${jonTaskId}/complete`);
    expect(complete2.status).toBe(200);

    const achRes = await jonAgent.get("/api/v1/achievements");
    expect(achRes.status).toBe(200);
    const bigTaskAch = achRes.body.data.find((a) => a.id === "ach-big-task");
    expect(bigTaskAch.earned).toBe(true);
  }, 20000);

  it("projects dated goals to Calendar while keeping undated goals out of Calendar", async () => {
    const undated = await jonAgent.post("/api/v1/goals").send({
      title: "Travel to Japan",
      category: "Travel",
      date: "",
      milestones: [{ title: "Plan route", done: false }],
    });
    expect(undated.status).toBe(201);
    const goalId = undated.body.data.id;

    const calBefore = await jonAgent.get("/api/v1/calendar");
    expect(
      calBefore.body.data.some((e) => e.sourceType === "Goal" && e.id === goalId),
    ).toBe(false);

    const dated = await jonAgent
      .patch(`/api/v1/goals/${goalId}`)
      .send({ date: "2026-12-15" });
    expect(dated.status).toBe(200);

    const calAfter = await jonAgent.get("/api/v1/calendar");
    expect(
      calAfter.body.data.some(
        (e) => e.sourceType === "Goal" && e.id === goalId && e.date === "2026-12-15",
      ),
    ).toBe(true);
  });

  it("enforces DAG cycle detection on project task dependencies", async () => {
    const projRes = await jonAgent.post("/api/v1/projects").send({
      title: "Architecture Project",
    });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data.id;

    const dep1 = await jonAgent
      .post(`/api/v1/projects/${projectId}/dependencies`)
      .send({ predecessorTaskId: "step-1", successorTaskId: "step-2" });
    expect(dep1.status).toBe(201);

    const dep2 = await jonAgent
      .post(`/api/v1/projects/${projectId}/dependencies`)
      .send({ predecessorTaskId: "step-2", successorTaskId: "step-3" });
    expect(dep2.status).toBe(201);

    // Cycle: step-3 -> step-1 must be rejected with 400 CYCLE_DETECTED
    const cycleRes = await jonAgent
      .post(`/api/v1/projects/${projectId}/dependencies`)
      .send({ predecessorTaskId: "step-3", successorTaskId: "step-1" });
    expect(cycleRes.status).toBe(400);
    expect(cycleRes.body.error.code).toBe("CYCLE_DETECTED");
  });

  it("supports document versioning, optimistic concurrency conflict (409), and cross-user file isolation", async () => {
    const fileRes = await jonAgent.post("/api/v1/files").send({
      name: "System Architecture",
      type: "md",
      folder: "Projects",
      content: "# Version 1",
    });
    expect(fileRes.status).toBe(201);
    const fileId = fileRes.body.data.id;
    expect(fileRes.body.data.version).toBe(1);

    // Save version 2
    const update1 = await jonAgent.patch(`/api/v1/files/${fileId}`).send({
      content: "# Version 2",
      expectedVersion: 1,
    });
    expect(update1.status).toBe(200);
    expect(update1.body.data.version).toBe(2);

    // Stale expectedVersion=1 returns 409 VERSION_CONFLICT
    const conflictRes = await jonAgent.patch(`/api/v1/files/${fileId}`).send({
      content: "# Stale overwrite attempt",
      expectedVersion: 1,
    });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe("VERSION_CONFLICT");

    // Alex cannot download Jon's file
    const alexDownload = await alexAgent.get(`/api/v1/files/${fileId}/download`);
    expect(alexDownload.status).toBe(404);
  });

  it("executes Max assistant action proposal -> confirm -> undo pipeline in Neon", async () => {
    const propRes = await jonAgent.post("/api/v1/assistant/proposals").send({
      companion: "max",
      text: "Max, add Review CSIT340 notes every weekday at 7 PM for 45 minutes",
    });
    expect(propRes.status).toBe(201);
    const proposal = propRes.body.data.proposal;
    expect(proposal.intent).toBe("task.create");
    expect(proposal.duration).toBe(45);

    const confirmRes = await jonAgent
      .post(`/api/v1/assistant/proposals/${proposal.id}/confirm`)
      .send({ payload: { ...proposal, title: "Review CSIT340 Lecture 7" } });
    expect(confirmRes.status).toBe(200);
    const createdTaskId = confirmRes.body.data.resultEntityId;

    const tasksAfterConfirm = await jonAgent.get("/api/v1/tasks");
    expect(
      tasksAfterConfirm.body.data.some(
        (t) => t.id === createdTaskId && t.title === "Review CSIT340 Lecture 7",
      ),
    ).toBe(true);

    // Undo removes the created task from Neon
    const undoRes = await jonAgent.post(
      `/api/v1/assistant/proposals/${proposal.id}/undo`,
    );
    expect(undoRes.status).toBe(200);

    const tasksAfterUndo = await jonAgent.get("/api/v1/tasks");
    expect(
      tasksAfterUndo.body.data.some((t) => t.id === createdTaskId),
    ).toBe(false);
  });

  it("enforces PIN setup, 3-attempt cooldown rate limit, passphrase recovery, and AES-256-GCM encrypted Private Vault", async () => {
    const setupPin = await jonAgent
      .post("/api/v1/auth/pin/setup")
      .send({ pin: "246810" });
    expect(setupPin.status).toBe(200);

    // Once set, permanent PIN cannot be overwritten via /api/v1/auth/pin/setup
    const overwriteAttempt = await jonAgent
      .post("/api/v1/auth/pin/setup")
      .send({ pin: "999999" });
    expect(overwriteAttempt.status).toBe(409);
    expect(overwriteAttempt.body.error.code).toBe("PIN_ALREADY_CONFIGURED");

    // Wrong PIN 3 times triggers 429 PIN_COOLDOWN
    const bad1 = await jonAgent
      .post("/api/v1/auth/pin/verify")
      .send({ pin: "000001" });
    expect(bad1.status).toBe(401);
    const bad2 = await jonAgent
      .post("/api/v1/auth/pin/verify")
      .send({ pin: "000002" });
    expect(bad2.status).toBe(401);
    const bad3 = await jonAgent
      .post("/api/v1/auth/pin/verify")
      .send({ pin: "000003" });
    expect(bad3.status).toBe(429);
    expect(bad3.body.error.code).toBe("PIN_COOLDOWN");

    // Recover PIN with account passphrase
    const recover = await jonAgent
      .post("/api/v1/auth/pin/recover")
      .send({ password: "personal-space-2026", newPin: "135790" });
    expect(recover.status).toBe(200);

    // Vault items are blocked before two-step unlock
    const lockedVault = await jonAgent.get("/api/v1/vault/items");
    expect(lockedVault.status).toBe(403);

    // Unlock vault with both PIN + account passphrase
    const unlockVault = await jonAgent
      .post("/api/v1/vault/unlock")
      .send({ pin: "135790", password: "personal-space-2026" });
    expect(unlockVault.status).toBe(200);

    // Create encrypted vault entry
    const createdVault = await jonAgent.post("/api/v1/vault/items").send({
      service: "GitHub Personal Token",
      url: "https://github.com",
      username: "jonvincentdin",
      password: "super-secret-vault-value-999",
    });
    expect(createdVault.status).toBe(201);
    const vaultItemId = createdVault.body.data.id;

    // Verify database stores AES-256-GCM ciphertext, never plaintext
    const rawDb = await query(
      "SELECT username_encrypted, password_encrypted FROM vault_items WHERE id = $1",
      [vaultItemId],
    );
    expect(rawDb.rows[0].password_encrypted).toMatch(/^v1:/);
    expect(rawDb.rows[0].password_encrypted).not.toContain(
      "super-secret-vault-value-999",
    );

    // Lock vault and confirm access is immediately revoked
    await jonAgent.post("/api/v1/vault/lock");
    const afterLock = await jonAgent.get("/api/v1/vault/items");
    expect(afterLock.status).toBe(403);

    // Wrong Gmail address is rejected when requesting PIN reset
    const wrongEmailReset = await jonAgent
      .post("/api/v1/auth/pin/request-reset-email")
      .send({ email: "stranger@gmail.com", origin: "http://localhost:5173" });
    expect(wrongEmailReset.status).toBe(403);
    expect(wrongEmailReset.body.error.code).toBe("EMAIL_MISMATCH");

    // Matching owner Gmail (jonvincent.din@gmail.com) sends PIN reset link and resets PIN via one-time token
    const reqReset = await jonAgent
      .post("/api/v1/auth/pin/request-reset-email")
      .send({
        email: "jonvincent.din@gmail.com",
        origin: "http://localhost:5173",
      });
    expect(reqReset.status).toBe(200);
    expect(reqReset.body.data.resetUrl).toContain("pin_reset_token=");
    const resetToken = reqReset.body.data.testToken;

    const verifyToken = await jonAgent.get(
      `/api/v1/auth/pin/reset-token/verify?token=${resetToken}`,
    );
    expect(verifyToken.status).toBe(200);
    expect(verifyToken.body.data.valid).toBe(true);
    expect(verifyToken.body.data.email).toBe("jonvincent.din@gmail.com");

    const resetWithToken = await jonAgent
      .post("/api/v1/auth/pin/reset-with-token")
      .send({ token: resetToken, pin: "654321" });
    expect(resetWithToken.status).toBe(200);
    expect(resetWithToken.body.data.reset).toBe(true);

    // One-time token cannot be reused
    const reuseToken = await jonAgent.get(
      `/api/v1/auth/pin/reset-token/verify?token=${resetToken}`,
    );
    expect(reuseToken.status).toBe(400);

    // New PIN set via reset link unlocks the session
    const verifyNewPin = await jonAgent
      .post("/api/v1/auth/pin/verify")
      .send({ pin: "654321" });
    expect(verifyNewPin.status).toBe(200);
    expect(verifyNewPin.body.data.pinVerified).toBe(true);
  }, 20000);

  it("evaluates ONLYOFFICE-inspired spreadsheet formulas and multi-sheet workbooks accurately", () => {
    const rows = [
      ["Item", "Budget", "Actual"],
      ["Flights", "20000", "18500"],
      ["Hotel", "15000", "15000"],
      ["Food", "8000", "7500"],
    ];
    expect(evaluateFormula("=SUM(B2:B4)", rows)).toBe(43000);
    expect(evaluateFormula("=AVERAGE(B2:B4)", rows)).toBe(14333.33);
    expect(evaluateFormula("=MIN(C2:C4)", rows)).toBe(7500);
    expect(evaluateFormula("=MAX(C2:C4)", rows)).toBe(18500);
    expect(evaluateFormula("=COUNT(B2:C4)", rows)).toBe(6);
    expect(evaluateFormula("=MEDIAN(B2:B4)", rows)).toBe(15000);
    expect(evaluateFormula("=B2-C2", rows)).toBe(1500);
    expect(evaluateFormula('=IF(B2>C2, "Under budget", "Over")', rows)).toBe(
      "Under budget",
    );
    expect(evaluateFormula("=CONCAT(A2, A3)", rows)).toBe("FlightsHotel");
    expect(evaluateFormula("=B2/0", rows)).toBe("#DIV/0!");

    const multi = parseWorkbook(
      JSON.stringify({
        sheets: {
          "Sheet 1": [["A", "B"]],
          "Sheet 2": [["C", "D"]],
        },
        activeSheet: "Sheet 2",
      }),
      false,
    );
    expect(Object.keys(multi.sheets)).toEqual(["Sheet 1", "Sheet 2"]);
    expect(multi.activeSheet).toBe("Sheet 2");
  });

  it("never leaks database credentials or secret keys into frontend src/ or dist/", () => {
    const srcDir = path.resolve(__dirname, "../src");
    const checkDir = (dir) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          checkDir(full);
        } else if (/\.(js|jsx|html|css)$/.test(entry.name)) {
          const text = fs.readFileSync(full, "utf8");
          expect(text).not.toMatch(/postgresql:\/\/neondb_owner/);
          expect(text).not.toMatch(/VAULT_ENCRYPTION_KEY/);
          expect(text).not.toMatch(/VITE_DATABASE_URL/);
        }
      }
    };
    checkDir(srcDir);
    checkDir(path.resolve(__dirname, "../dist"));
  });
});
