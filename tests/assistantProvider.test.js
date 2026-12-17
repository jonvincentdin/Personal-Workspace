import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../db/pool.js", () => ({
  query: vi.fn(),
}));

import { query } from "../db/pool.js";
import { encryptVaultValue } from "../server/crypto.js";
import {
  buildDynamicSystemPrompt,
  generateCompanionResponse,
  getAiConfig,
  orderConnectorsForRequest,
  resolveKosmosEndpoints,
} from "../server/googleIntegration.js";

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  vi.clearAllMocks();
});

describe("AI API Connectors & Automatic Failover", () => {
  it("does not read AI API keys from environment variables", () => {
    const cfg = getAiConfig();
    expect(cfg.apiKey).toBe("");
    expect(cfg.configured).toBe(false);
  });

  it("redirects automatically from connector #1 to connector #2 until one succeeds", async () => {
    query.mockResolvedValueOnce({
      rows: [
        {
          account_key: "ai-gemini-1",
          account_label: "Gemini Primary",
          account_email: JSON.stringify({
            provider: "gemini",
            model: "gemini-2.5-flash",
            baseUrl: "",
            priority: 0,
            enabled: true,
          }),
          token_encrypted: encryptVaultValue("test-gemini-key"),
          status: "connected",
        },
        {
          account_key: "ai-kosmos-2",
          account_label: "Kosmos Backup",
          account_email: JSON.stringify({
            provider: "kosmos",
            model: "kosmos-fast",
            baseUrl: "http://127.0.0.1:11434",
            priority: 1,
            enabled: true,
          }),
          token_encrypted: null,
          status: "connected",
        },
      ],
    });

    const calls = [];
    global.fetch = vi.fn(async (url) => {
      calls.push(String(url));
      if (String(url).includes("generativelanguage.googleapis.com")) {
        return new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), {
          status: 429,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ reply: "Answered by Kosmos backup.", proposal: null }) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const result = await generateCompanionResponse({
      userId: "user-1",
      companion: "max",
      text: "How is my day looking?",
      today: "2026-11-26",
    });

    expect(calls[0]).toContain("generativelanguage.googleapis.com");
    expect(calls.some((u) => u.startsWith("http://127.0.0.1:11434"))).toBe(true);
    expect(result).toMatchObject({
      provider: "kosmos",
      model: "kosmos-fast",
      reply: "Answered by Kosmos backup.",
    });
  });

  it("sends inlineData image parts to Gemini when Library or uploaded images are attached", async () => {
    query.mockResolvedValueOnce({
      rows: [
        {
          account_key: "ai-gemini-1",
          account_label: "Gemini Primary",
          account_email: JSON.stringify({
            provider: "gemini",
            model: "gemini-2.5-flash",
            baseUrl: "",
            priority: 0,
            enabled: true,
          }),
          token_encrypted: encryptVaultValue("test-gemini-key"),
          status: "connected",
        },
      ],
    });

    let capturedBody = null;
    global.fetch = vi.fn(async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply: "I can see the MALFUNCTION image clearly.",
                      proposal: null,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const sampleB64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
    const result = await generateCompanionResponse({
      userId: "user-1",
      companion: "max",
      text: "What is in MALFUNCTION?",
      today: "2026-12-16",
      images: [
        {
          name: "MALFUNCTION",
          mimeType: "image/png",
          base64: sampleB64,
          dataUrl: `data:image/png;base64,${sampleB64}`,
        },
      ],
    });

    expect(result.reply).toContain("MALFUNCTION");
    const parts = capturedBody.contents[0].parts;
    expect(parts).toHaveLength(2);
    expect(parts[1]).toEqual({
      inlineData: { mimeType: "image/png", data: sampleB64 },
    });
    expect(capturedBody.systemInstruction.parts[0].text).toContain("MALFUNCTION");
  });

  it("prioritizes an explicitly selected connectorId while keeping remaining connectors as failover", () => {
    const connectors = [
      { id: "c-gemini", provider: "gemini", model: "gemini-2.5-flash", enabled: true },
      { id: "c-groq", provider: "groq", model: "llama-3.3-70b-versatile", enabled: true },
      { id: "c-kosmos", provider: "kosmos", model: "kosmos", enabled: true },
    ];
    const pickedGroq = orderConnectorsForRequest(connectors, {
      connectorId: "c-groq",
      engine: "cloud",
    });
    expect(pickedGroq.map((c) => c.id)).toEqual(["c-groq", "c-gemini", "c-kosmos"]);

    const pickedKosmos = orderConnectorsForRequest(connectors, {
      connectorId: "c-kosmos",
      engine: "kosmos",
    });
    expect(pickedKosmos.map((c) => c.id)).toEqual(["c-kosmos", "c-gemini", "c-groq"]);
  });

  it("expands /v1 and /api Kosmos base URLs to chat endpoints instead of POSTing to /v1 directly", () => {
    expect(resolveKosmosEndpoints("http://127.0.0.1:8000/v1")).toEqual([
      "http://127.0.0.1:8000/v1/chat/completions",
      "http://127.0.0.1:8000/api/chat",
    ]);
    expect(resolveKosmosEndpoints("http://127.0.0.1:8000/v1/")).toEqual([
      "http://127.0.0.1:8000/v1/chat/completions",
      "http://127.0.0.1:8000/api/chat",
    ]);
    expect(resolveKosmosEndpoints("http://127.0.0.1:8000/v1/chat/completions")).toEqual([
      "http://127.0.0.1:8000/v1/chat/completions",
    ]);
    expect(resolveKosmosEndpoints("http://127.0.0.1:8000/v1", { hasImage: true })).toEqual([
      "http://127.0.0.1:8000/api/chat",
      "http://127.0.0.1:8000/v1/chat/completions",
    ]);
  });

  it("builds a lean, dynamic system prompt without unrelated files or lifestyle data", () => {
    const prompt = buildDynamicSystemPrompt({
      text: "1. Task: Docs, Audio & Export Verification\nSubtasks:\n- Create README.md\n- Run a 9:16 MP4 export test",
      today: "2026-12-16",
      tasks: [{ id: "t1", title: "Existing task", status: "To do", priority: "Medium" }],
      files: [
        { id: "f1", name: "Secret Tax Doc", type: "note", content: "Private financial content" },
      ],
      presets: [{ id: "wp1", title: "Full Body Blast", duration_minutes: 30 }],
      meals: [{ food_name: "Chicken Bowl", meal_type: "Lunch", calories: 600, protein_g: 45 }],
      hasAttachedDocs: false,
      ragContext: "",
      allImages: [],
    });

    expect(prompt).toContain("Existing task");
    expect(prompt).toContain("tasks_batch");
    expect(prompt).not.toContain("Secret Tax Doc");
    expect(prompt).not.toContain("Full Body Blast");
    expect(prompt).not.toContain("Chicken Bowl");
    expect(prompt).not.toContain("workout_preset");
  });

  it("includes document excerpts only when attached or explicitly requested", () => {
    const prompt = buildDynamicSystemPrompt({
      text: "Summarize the attached document",
      today: "2026-12-16",
      ragContext: "[Doc: Architecture] Write-through cache keeps p99 under 8ms.",
      hasAttachedDocs: true,
      presets: [{ id: "wp1", title: "Leg Day", duration_minutes: 40 }],
    });

    expect(prompt).toContain("Write-through cache keeps p99 under 8ms.");
    expect(prompt).not.toContain("Leg Day");
  });

  it("accepts project_update proposals and recovers cleanly if a local model truncates large JSON", async () => {
    const mockConnectorRow = {
      account_key: "ai-kosmos-1",
      account_label: "Kosmos Local",
      account_email: JSON.stringify({
        provider: "kosmos",
        model: "kosmos",
        baseUrl: "http://127.0.0.1:8000",
        priority: 0,
        enabled: true,
      }),
      token_encrypted: null,
      status: "connected",
    };

    // 1. Valid project_update JSON passes straight through validProposalTypes
    query.mockResolvedValueOnce({ rows: [mockConnectorRow] });
    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          reply: JSON.stringify({
            reply: "Updated Slopmaxxx board.",
            table: null,
            proposal: {
              type: "project_update",
              projectId: "proj-1",
              projectTitle: "Slopmaxxx",
              columns: [{ title: "To Do" }, { title: "Ball Territory", insertBefore: "Doing" }],
              tasks: [{ column: "To Do", title: "Automation", notes: "Make.com sync" }],
            },
          }),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const validRes = await generateCompanionResponse({
      userId: "user-1",
      text: 'Update "Slopmaxxx" project.',
      today: "2026-12-16",
      projects: [{ id: "proj-1", title: "Slopmaxxx", columns: [{ id: "todo", title: "To Do" }] }],
    });
    expect(validRes.reply).toBe("Updated Slopmaxxx board.");
    expect(validRes.proposal?.type).toBe("project_update");

    // 2. Truncated JSON from local model never dumps raw JSON and recovers structured board update
    query.mockResolvedValueOnce({ rows: [mockConnectorRow] });
    global.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          reply:
            '{\n  "reply": "Prepared Slopmaxxx update.",\n  "table": null,\n  "proposal": {\n    "type": "project_update",\n    "columns": [ { "id": "todo"',
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const truncatedRes = await generateCompanionResponse({
      userId: "user-1",
      text: `Update "Slopmaxxx" board.\nCOLUMN: To Do\n1. Task: Automation\nDescription: Connect Make.com\nSubtasks:\n- Configure token`,
      today: "2026-12-16",
      projects: [
        {
          id: "proj-1",
          title: "Slopmaxxx",
          columns: [
            { id: "todo", title: "To Do", done: false },
            { id: "done", title: "Done", done: true },
          ],
        },
      ],
    });
    expect(truncatedRes.reply).toBe("Prepared Slopmaxxx update.");
    expect(truncatedRes.reply.startsWith("{")).toBe(false);
    expect(truncatedRes.proposal?.type).toBe("project_update");
    expect(truncatedRes.proposal?.tasks).toHaveLength(1);
  });

  it("returns null when no enabled connectors are configured for the user", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    const result = await generateCompanionResponse({
      userId: "user-1",
      companion: "max",
      text: "Hello",
      today: "2026-11-26",
    });
    expect(result).toBeNull();
  });
});
