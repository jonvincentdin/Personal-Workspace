import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateCompanionResponse, getAiConfig } from "../server/googleIntegration.js";

vi.mock("node:fs", () => ({
  default: { existsSync: () => false },
}));
vi.mock("../db/pool.js", () => ({ query: vi.fn() }));

const request = {
  companion: "badi",
  text: "Say hello.",
  today: "2026-11-24",
};

describe("Helper AI engine selection", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("AI_MODE", "kosmos");
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("AI_MODEL", "gemini-3.1-flash-lite");
    vi.stubEnv("AI_API_KEY", "test-api-key");
    vi.stubEnv("AI_BASE_URL", "");
    vi.stubEnv("OLLAMA_BASE_URL", "");
    vi.stubEnv("KOSMOS_BASE_URL", "http://localhost:11434");
    vi.stubEnv("KOSMOS_MODEL", "test-kosmos");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the configured Gemini model when Cloud AI is selected over the Kosmos default", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ text: '{"reply":"Hello!","proposal":null}' }] } }],
    }));
    vi.stubGlobal("fetch", fetch);

    await expect(generateCompanionResponse({ ...request, engine: "cloud" }))
      .resolves.toMatchObject({ provider: "gemini", model: "gemini-3.1-flash-lite", reply: "Hello!" });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      expect.objectContaining({
        headers: expect.objectContaining({ "x-goog-api-key": "test-api-key" }),
      }),
    );
  });

  it("uses the Cloud AI provider's own endpoint when the server defaults to Kosmos", async () => {
    vi.stubEnv("AI_PROVIDER", "groq");
    vi.stubEnv("AI_MODEL", "test-groq");
    const fetch = vi.fn().mockResolvedValue(Response.json({
      choices: [{ message: { content: '{"reply":"Hello from Groq"}' } }],
    }));
    vi.stubGlobal("fetch", fetch);

    await expect(generateCompanionResponse({ ...request, engine: "cloud" }))
      .resolves.toMatchObject({ provider: "groq", model: "test-groq", reply: "Hello from Groq" });
    const [[url, options]] = fetch.mock.calls;
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(JSON.parse(options.body).model).toBe("test-groq");
  });

  it("sends requests to the local model when Kosmos is selected", async () => {
    vi.stubEnv("AI_MODE", "cloud");
    const fetch = vi.fn().mockResolvedValue(Response.json({
      choices: [{ message: { content: '{"reply":"Hello locally"}' } }],
    }));
    vi.stubGlobal("fetch", fetch);

    await expect(generateCompanionResponse({ ...request, engine: "kosmos" }))
      .resolves.toMatchObject({ provider: "kosmos", model: "test-kosmos", reply: "Hello locally" });
    expect(fetch.mock.calls[0][0]).toBe("http://localhost:11434/v1/chat/completions");
  });

  it("keeps cloud AI available when Vercel cannot reach the local Kosmos URL", () => {
    vi.stubEnv("VERCEL", "1");
    expect(getAiConfig()).toMatchObject({ cloudConfigured: true, kosmosConfigured: false });

    vi.stubEnv("KOSMOS_BASE_URL", "https://kosmos.example.test");
    expect(getAiConfig()).toMatchObject({ cloudConfigured: true, kosmosConfigured: true });
  });
});
