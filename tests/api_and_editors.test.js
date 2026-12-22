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
import { parseCloudVideoUrl } from "../src/lib/localMediaStore.js";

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
    expect(initialData.routines).toBeUndefined();
    expect(initialData.automations).toBeUndefined();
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

  it("splits multi-item prompts into a tasks_batch proposal, creates all tasks at once, and undoes all of them cleanly", async () => {
    const batchProp = await jonAgent.post("/api/v1/assistant/proposals").send({
      companion: "max",
      text: "Make a task for these: Finish lab report, Buy groceries at 6 PM, Call dentist tomorrow",
    });
    expect(batchProp.status).toBe(201);
    const proposal = batchProp.body.data.proposal;
    expect(proposal.type).toBe("tasks_batch");
    expect(proposal.items.length).toBe(3);

    const confirmRes = await jonAgent
      .post(`/api/v1/assistant/proposals/${proposal.id}/confirm`)
      .send({ payload: proposal });
    expect(confirmRes.status).toBe(200);

    const tasksAfterConfirm = await jonAgent.get("/api/v1/tasks");
    const titles = tasksAfterConfirm.body.data.map((t) => t.title);
    expect(titles.some((t) => /Finish lab report/i.test(t))).toBe(true);
    expect(titles.some((t) => /Buy groceries/i.test(t))).toBe(true);
    expect(titles.some((t) => /Call dentist/i.test(t))).toBe(true);

    const undoRes = await jonAgent.post(
      `/api/v1/assistant/proposals/${proposal.id}/undo`,
    );
    expect(undoRes.status).toBe(200);

    const tasksAfterUndo = await jonAgent.get("/api/v1/tasks");
    const remainingTitles = tasksAfterUndo.body.data.map((t) => t.title);
    expect(remainingTitles.some((t) => /Finish lab report/i.test(t))).toBe(false);
    expect(remainingTitles.some((t) => /Buy groceries/i.test(t))).toBe(false);
    expect(remainingTitles.some((t) => /Call dentist/i.test(t))).toBe(false);
  });

  it("answers workspace library queries with a structured clickable document table scoped to the owner", async () => {
    const doc1 = await jonAgent.post("/api/v1/files").send({
      name: "Algorithms Cheat Sheet",
      type: "md",
      folder: "Projects",
      content: "# Big-O\n- QuickSort",
    });
    expect(doc1.status).toBe(201);
    const doc2 = await jonAgent.post("/api/v1/files").send({
      name: "Weekly Reflection",
      type: "note",
      folder: "Personal",
      content: "<p>Good week.</p>",
    });
    expect(doc2.status).toBe(201);

    const libRes = await jonAgent.post("/api/v1/assistant/proposals").send({
      companion: "max",
      text: "What's currently inside my library? Give me a table of all my documents.",
    });
    expect(libRes.status).toBe(200);
    expect(libRes.body.data.proposal).toBeNull();
    expect(libRes.body.data.table).toBeTruthy();
    expect(libRes.body.data.table.columns).toEqual([
      "Document",
      "Format",
      "Folder",
      "Modified",
    ]);
    const names = libRes.body.data.table.rows.map((r) => r.cells[0]);
    expect(names).toContain("Algorithms Cheat Sheet");
    expect(names).toContain("Weekly Reflection");
    const algoRow = libRes.body.data.table.rows.find(
      (r) => r.cells[0] === "Algorithms Cheat Sheet",
    );
    expect(algoRow.path).toBe(`/workspace/editor/${doc1.body.data.id}`);

    // Verify Alex does not see Jon's documents when querying his own library
    const alexLib = await alexAgent.post("/api/v1/assistant/proposals").send({
      companion: "max",
      text: "whats currently inside my library",
    });
    expect(alexLib.status).toBe(200);
    const alexNames = (alexLib.body.data.table?.rows || []).map((r) => r.cells[0]);
    expect(alexNames).not.toContain("Algorithms Cheat Sheet");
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

    // Unlock vault using env-only VAULT_PASSPHRASE when configured
    const prevEnvPass = process.env.VAULT_PASSPHRASE;
    try {
      process.env.VAULT_PASSPHRASE = "env-only-vault-phrase-2026";
      const wrongEnvUnlock = await jonAgent
        .post("/api/v1/vault/unlock")
        .send({ pin: "135790", password: "personal-space-2026" });
      expect(wrongEnvUnlock.status).toBe(401);

      const unlockVault = await jonAgent
        .post("/api/v1/vault/unlock")
        .send({ pin: "135790", password: "env-only-vault-phrase-2026" });
      expect(unlockVault.status).toBe(200);
    } finally {
      if (prevEnvPass === undefined) delete process.env.VAULT_PASSPHRASE;
      else process.env.VAULT_PASSPHRASE = prevEnvPass;
    }

    // Create encrypted vault entry with backup account, login method, 2FA, recovery codes & notes
    const createdVault = await jonAgent.post("/api/v1/vault/items").send({
      service: "GitHub Personal Token",
      url: "https://github.com",
      category: "Dev",
      loginMethod: "Google",
      username: "jonvincentdin",
      password: "super-secret-vault-value-999",
      backupAccount: "backup-recovery@gmail.com",
      twoFactorMethod: "Authenticator App",
      recoveryCodes: "ABCD-1234\nEFGH-5678",
      notes: "Primary dev account",
    });
    expect(createdVault.status).toBe(201);
    expect(createdVault.body.data.backupAccount).toBe("backup-recovery@gmail.com");
    expect(createdVault.body.data.twoFactorMethod).toBe("Authenticator App");
    const vaultItemId = createdVault.body.data.id;

    // Verify database stores AES-256-GCM ciphertext, never plaintext
    const rawDb = await query(
      "SELECT username_encrypted, password_encrypted, notes_encrypted FROM vault_items WHERE id = $1",
      [vaultItemId],
    );
    expect(rawDb.rows[0].password_encrypted).toMatch(/^v1:/);
    expect(rawDb.rows[0].password_encrypted).not.toContain(
      "super-secret-vault-value-999",
    );
    expect(rawDb.rows[0].notes_encrypted).toMatch(/^v1:/);
    expect(rawDb.rows[0].notes_encrypted).not.toContain("backup-recovery@gmail.com");
    expect(rawDb.rows[0].notes_encrypted).not.toContain("ABCD-1234");

    // Verify GET + PATCH round-trip preserves & updates encrypted structured fields
    const listedVault = await jonAgent.get("/api/v1/vault/items");
    expect(listedVault.status).toBe(200);
    const fetched = listedVault.body.data.find((i) => i.id === vaultItemId);
    expect(fetched.backupAccount).toBe("backup-recovery@gmail.com");
    expect(fetched.recoveryCodes).toBe("ABCD-1234\nEFGH-5678");
    const patchedVault = await jonAgent
      .patch(`/api/v1/vault/items/${vaultItemId}`)
      .send({ backupAccount: "secondary@gmail.com", twoFactorMethod: "Passkey" });
    expect(patchedVault.status).toBe(200);
    expect(patchedVault.body.data.backupAccount).toBe("secondary@gmail.com");
    expect(patchedVault.body.data.twoFactorMethod).toBe("Passkey");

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

  it("persists custom folders and supports Document RAG with brought documents and live drafts", async () => {
    const wsBefore = await jonAgent.get("/api/v1/workspace");
    expect(wsBefore.status).toBe(200);
    const current = wsBefore.body.data;
    const customFolder = "RAG Research";
    const ragDocId = "rag-doc-architecture-01";
    const nextFolders = Array.from(
      new Set([...(current.folders || ["Personal", "Projects", "Travel"]), customFolder]),
    );
    const nextFiles = [
      ...(current.files || []).filter((f) => f.id !== ragDocId),
      {
        id: ragDocId,
        name: "Distributed Cache Architecture",
        type: "md",
        folder: customFolder,
        source: "App copy",
        content:
          "# Distributed Cache Architecture\n\nWe use Redis Cluster with a 15-minute TTL and write-through invalidation to keep latency under 12ms.",
        modified: "2026-11-23",
        deleted: false,
      },
    ];

    const syncRes = await jonAgent
      .post("/api/v1/sync")
      .send({ workspace: { ...current, folders: nextFolders, files: nextFiles } });
    expect(syncRes.status).toBe(200);
    const wsAfter = await jonAgent.get("/api/v1/workspace");
    expect(wsAfter.status).toBe(200);
    expect(wsAfter.body.data.folders).toContain(customFolder);

    // 1. Explicitly brought document + live draft override
    const broughtRes = await jonAgent
      .post("/api/v1/assistant/proposals")
      .send({
        text: "What TTL and latency target do we use?",
        companion: "max",
        documentIds: [ragDocId],
        documentDrafts: {
          [ragDocId]:
            "# Distributed Cache Architecture\n\nUpdated draft: We use a 30-minute TTL with write-through invalidation to keep p99 latency under 8ms.",
        },
      });
    expect(broughtRes.status).toBe(200);
    expect(broughtRes.body.data.reply).toContain("30-minute TTL");
    expect(broughtRes.body.data.sources).toHaveLength(1);
    expect(broughtRes.body.data.sources[0]).toMatchObject({
      id: ragDocId,
      name: "Distributed Cache Architecture",
      pinned: true,
      path: `/workspace/editor/${ragDocId}`,
    });

    // 2. Auto-RAG retrieval without explicitly pinning documentIds
    const autoRagRes = await jonAgent
      .post("/api/v1/assistant/proposals")
      .send({
        text: "What does Distributed Cache Architecture say about write-through invalidation?",
        companion: "max",
      });
    expect(autoRagRes.status).toBe(200);
    expect(autoRagRes.body.data.reply).toContain("write-through invalidation");
    expect(
      autoRagRes.body.data.sources.some((s) => s.id === ragDocId),
    ).toBe(true);
  }, 20000);

  it("streams local MP4 uploads to disk with zero DB content bloat and supports HTTP 206 Range seeking", async () => {
    const fakeMp4 = Buffer.from(
      "00000018667479706d703432000000006d70343269736f6d_FAKE_3HR_MOVIE_STREAM_PAYLOAD",
      "utf8",
    );
    const videoId = "video-offline-movie-01";
    const uploadRes = await jonAgent
      .post("/api/v1/files/upload-stream")
      .set("Content-Type", "video/mp4")
      .set("X-File-Id", videoId)
      .set("X-File-Name", encodeURIComponent("Interstellar Cut"))
      .set("X-File-Original-Name", encodeURIComponent("interstellar.mp4"))
      .set("X-File-Type", "video")
      .set("X-File-Folder", "Personal")
      .send(fakeMp4);

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data).toMatchObject({
      id: videoId,
      name: "Interstellar Cut",
      type: "video",
      content: "",
      sizeBytes: fakeMp4.length,
    });
    expect(uploadRes.body.data.storageKey).toContain(videoId);

    // HTTP 206 Partial Content Range request for instant seeking
    const rangeRes = await jonAgent
      .get(`/api/v1/files/${videoId}/stream`)
      .set("Range", "bytes=0-15")
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers["accept-ranges"]).toBe("bytes");
    expect(rangeRes.headers["content-range"]).toBe(
      `bytes 0-15/${fakeMp4.length}`,
    );
    expect(rangeRes.body.toString("utf8")).toBe(
      fakeMp4.subarray(0, 16).toString("utf8"),
    );

    // Owner isolation: other user cannot stream Jon's video
    const denied = await alexAgent.get(`/api/v1/files/${videoId}/stream`);
    expect(denied.status).toBe(404);
  }, 20000);

  it("preserves shared Neon workspace data if a fresh installed app sends an empty unhydrated sync", async () => {
    const before = await jonAgent.get("/api/v1/workspace");
    expect(before.status).toBe(200);
    expect(before.body.data.files.length).toBeGreaterThan(0);

    // Simulate a brand-new standalone PWA install syncing an empty initial snapshot
    const emptySync = await jonAgent.post("/api/v1/sync").send({
      workspace: {
        tasks: [],
        goals: [],
        projects: [],
        files: [],
        presets: [],
        sessions: [],
        meals: [],
        measurements: [],
      },
      allowEmptyOverwrite: false,
    });
    expect(emptySync.status).toBe(200);
    expect(emptySync.body.meta?.preservedServerData).toBe(true);
    expect(emptySync.body.data.files.length).toBe(before.body.data.files.length);

    // Confirm Neon still holds all existing records
    const after = await jonAgent.get("/api/v1/workspace");
    expect(after.status).toBe(200);
    expect(after.body.data.files.length).toBe(before.body.data.files.length);
  }, 20000);

  it("parses Google Drive / direct cloud video links and validates Drive stream route", async () => {
    const parsedDrive = parseCloudVideoUrl(
      "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing",
    );
    expect(parsedDrive).toMatchObject({
      provider: "google-drive",
      driveFileId: "1AbCdEfGhIjKlMnOpQrStUvWxYz",
      previewUrl:
        "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/preview",
    });

    const parsedDirect = parseCloudVideoUrl("https://example.com/movie.mp4");
    expect(parsedDirect).toMatchObject({
      provider: "direct",
      driveFileId: null,
      cloudUrl: "https://example.com/movie.mp4",
    });

    const invalidIdRes = await jonAgent.get("/api/v1/drive/files/bad!/stream");
    expect(invalidIdRes.status).toBe(400);
    expect(invalidIdRes.body.error.code).toBe("INVALID_DRIVE_ID");

    const notConnRes = await jonAgent.get(
      "/api/v1/drive/files/1AbCdEfGhIjKlMnOpQrStUvWxYz/stream",
    );
    expect(notConnRes.status).toBe(400);
    expect(notConnRes.body.error.code).toBe("DRIVE_NOT_CONNECTED");
  }, 15000);

  it("updates an existing Kanban project board via project_update proposal, preserves blank fields & dedupes tasks, and rolls back atomically on undo", async () => {
    // 1. Seed a project with custom column and an existing task
    const projRes = await jonAgent.post("/api/v1/projects").send({
      title: "Slopmaxxx E2E",
      description: "Initial board",
      color: "#007AFF",
      columns: [
        { id: "todo", title: "To Do", done: false },
        { id: "find-the-coin", title: "Find The Coin", done: false },
        { id: "doing", title: "Doing", done: false },
        { id: "done", title: "Done", done: true },
      ],
    });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data.id;

    const existingTaskRes = await jonAgent.post("/api/v1/tasks").send({
      title: "Automation",
      notes: "Original automation note",
      project: "Slopmaxxx E2E",
      projectId,
      columnId: "todo",
      priority: "High",
      date: "2026-12-20",
      time: "19:00",
    });
    expect(existingTaskRes.status).toBe(201);
    const existingTaskId = existingTaskRes.body.data.id;

    // 2. Propose structured board update
    const promptText = `Update my existing "Slopmaxxx E2E" Kanban project board.
- Leave Date, Time, Priority, and Linked Library Document blank/unset on all tasks.
- Keep existing columns and create two new columns ("Ball Territory" and "Floor Breaker") before "Doing".

COLUMN: To Do
1. Task: Automation (update existing)
Description: Connect Slopmaxxx to Make.com.
Subtasks:
- Configure API token
- Run end-to-end dry run

COLUMN: Ball Territory (new column)
1. Task: Powerup Balancing
Description: Tune all 9 powerups.
Subtasks:
- Balance gforce and slingshot`;

    const propRes = await jonAgent
      .post("/api/v1/assistant/proposals")
      .send({ text: promptText, companion: "max", activeProjectId: projectId });
    expect(propRes.status).toBe(201);
    const proposal = propRes.body.data.proposal;
    expect(proposal.type).toBe("project_update");
    expect(proposal.projectId).toBe(projectId);
    expect(proposal.columns.map((c) => c.title)).toEqual([
      "To Do",
      "Find The Coin",
      "Ball Territory",
      "Floor Breaker",
      "Doing",
      "Done",
    ]);
    expect(proposal.summary).toEqual({
      addedColumnsCount: 2,
      updatedTasksCount: 1,
      createdTasksCount: 1,
      deletedTasksCount: 0,
    });

    // 3. Confirm and verify Neon state
    const confirmRes = await jonAgent
      .post(`/api/v1/assistant/proposals/${proposal.id}/confirm`)
      .send({ payload: proposal });
    expect(confirmRes.status).toBe(200);
    const wsAfter = confirmRes.body.data.workspace;
    const updatedProj = wsAfter.projects.find((p) => p.id === projectId);
    expect(updatedProj.columns.map((c) => c.title)).toEqual([
      "To Do",
      "Find The Coin",
      "Ball Territory",
      "Floor Breaker",
      "Doing",
      "Done",
    ]);

    const boardTasks = wsAfter.tasks.filter((t) => t.projectId === projectId);
    expect(boardTasks).toHaveLength(2); // Updated in-place, not duplicated!
    const autoTask = boardTasks.find((t) => t.id === existingTaskId);
    expect(autoTask.notes).toBe("Connect Slopmaxxx to Make.com.");
    expect(autoTask.checklist).toHaveLength(2);
    expect(autoTask.date).toBe("");
    expect(autoTask.time).toBe("");
    expect(autoTask.priority).toBe("None");

    const newTask = boardTasks.find((t) => t.title === "Powerup Balancing");
    expect(newTask.columnId).toBe("ball-territory");
    expect(newTask.checklist).toHaveLength(1);
    expect(newTask.date).toBe("");
    expect(newTask.priority).toBe("None");

    // 4. Atomic 1-click Undo restores columns, original task, and removes created task
    const undoRes = await jonAgent.post(
      `/api/v1/assistant/proposals/${proposal.id}/undo`,
    );
    expect(undoRes.status).toBe(200);
    const wsUndone = undoRes.body.data.workspace;
    const restoredProj = wsUndone.projects.find((p) => p.id === projectId);
    expect(restoredProj.columns.map((c) => c.title)).toEqual([
      "To Do",
      "Find The Coin",
      "Doing",
      "Done",
    ]);
    const restoredTasks = wsUndone.tasks.filter((t) => t.projectId === projectId);
    expect(restoredTasks).toHaveLength(1);
    expect(restoredTasks[0].id).toBe(existingTaskId);
    expect(restoredTasks[0].notes).toBe("Original automation note");
    expect(restoredTasks[0].priority).toBe("High");
  }, 20000);
});
