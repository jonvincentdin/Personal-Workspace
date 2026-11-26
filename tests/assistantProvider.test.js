import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../db/pool.js", () => ({
  query: vi.fn(),
}));

import { query } from "../db/pool.js";
import { encryptVaultValue } from "../server/crypto.js";
import { generateCompanionResponse, getAiConfig } from "../server/googleIntegration.js";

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
