import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractJsonObject } from "../llm-json";
import { callNexus, NexusError } from "../nexus";

const originalKey = process.env.FIREWORKS_API_KEY;

function modelResponse(content: string, overrides: { model?: string; served?: string } = {}): Response {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (overrides.served) headers["x-firerouter-served-model"] = overrides.served;
  return new Response(
    JSON.stringify({
      model: overrides.model ?? "glm-5p3-flash",
      choices: [{ finish_reason: "stop", message: { content } }],
      usage: {
        prompt_tokens: 1_000,
        completion_tokens: 500,
        prompt_tokens_details: { cached_tokens: 200 },
        completion_tokens_details: { reasoning_tokens: 50 },
      },
    }),
    { status: 200, headers },
  );
}

describe("extractJsonObject", () => {
  it("parses a bare JSON object", () => {
    expect(extractJsonObject('{"ok":true}')).toEqual({ ok: true, value: { ok: true } });
  });

  it("unwraps fenced JSON", () => {
    expect(extractJsonObject('```json\n{"subject":"Hi","body":"There"}\n```')).toEqual({
      ok: true,
      value: { subject: "Hi", body: "There" },
    });
  });

  it("finds a balanced object inside prose, braces, and strings", () => {
    const result = extractJsonObject('Note {not json} first.\n{"answer":"a } brace { inside","n":1}\nTrailing prose {here}.');
    expect(result).toEqual({ ok: true, value: { answer: "a } brace { inside", n: 1 } });
  });

  it("rejects arrays, primitives, empty, and invalid responses", () => {
    expect(extractJsonObject("")).toMatchObject({ ok: false });
    expect(extractJsonObject("[1,2,3]")).toMatchObject({ ok: false });
    expect(extractJsonObject('"text"')).toMatchObject({ ok: false });
    expect(extractJsonObject("{broken")).toMatchObject({ ok: false });
    expect(extractJsonObject("no braces here")).toMatchObject({ ok: false });
  });
});

describe("callNexus", () => {
  beforeEach(() => {
    process.env.FIREWORKS_API_KEY = "unit-test-placeholder-key";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.FIREWORKS_API_KEY;
    else process.env.FIREWORKS_API_KEY = originalKey;
  });

  it("requests model auto and records the served open-weight model and cost", async () => {
    const fetchMock = vi.fn(async () => modelResponse('{"fields":{}}', { served: "glm-5p3-flash", model: "glm-5p3-flash" }));
    vi.stubGlobal("fetch", fetchMock);
    const outcome = await callNexus({
      stage: "Extract terms",
      messages: [
        { role: "system", content: "Return JSON." },
        { role: "user", content: "Extract." },
      ],
      maxTokens: 8000,
      json: true,
    });
    expect(outcome.content).toBe('{"fields":{}}');
    expect(outcome.servedModel).toBe("glm-5p3-flash");
    expect(outcome.call.requestedModel).toBe("auto");
    expect(outcome.call.costSource).toBe("list-price");
    expect(outcome.call.actualCostUsd).not.toBeNull();
    expect(outcome.call.actualCostUsd!).toBeGreaterThan(0);
    expect(outcome.call.reasoningTokens).toBe(50);
    expect(outcome.call.cachedInputTokens).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toMatch(/\/chat\/completions$/);
    const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(sent.model).toBe("auto");
    expect(sent.max_tokens).toBe(8000);
    expect(sent.response_format).toEqual({ type: "json_object" });
  });

  it("rejects a proprietary served model from the response header or body", async () => {
    const fetchMock = vi.fn(async () => modelResponse('{"ok":true}', { served: "claude-opus-4-1", model: "claude-opus-4-1" }));
    vi.stubGlobal("fetch", fetchMock);
    const error = await callNexus({
      stage: "Extract terms",
      messages: [{ role: "user", content: "Extract." }],
      maxTokens: 100,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe("upstream_error");
    expect(nexusError.calls).toHaveLength(1);
    expect(nexusError.calls[0].servedModel).toBe("claude-opus-4-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a response that names no served model", async () => {
    const response = new Response(
      JSON.stringify({
        choices: [{ finish_reason: "stop", message: { content: "{}" } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
    vi.stubGlobal("fetch", vi.fn(async () => response));
    const error = await callNexus({
      stage: "Extract terms",
      messages: [{ role: "user", content: "Extract." }],
      maxTokens: 100,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NexusError);
    expect((error as NexusError).calls[0].servedModel).toBe("unknown");
  });

  it("maps a missing API key to no_api_key", async () => {
    delete process.env.FIREWORKS_API_KEY;
    await expect(
      callNexus({ stage: "Extract terms", messages: [{ role: "user", content: "x" }], maxTokens: 10 }),
    ).rejects.toMatchObject({ name: "NexusError", code: "no_api_key" });
  });

  it("retries once after a transport error and returns the successful second call", async () => {
    const fetchMock = vi.fn(async () => modelResponse('{"ok":true}', { served: "glm-5p3-flash", model: "glm-5p3-flash" }));
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchMock);
    const outcome = await callNexus({
      stage: "Extract terms",
      messages: [{ role: "user", content: "Extract." }],
      maxTokens: 100,
      retryDelayMs: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(outcome.content).toBe('{"ok":true}');
    expect(outcome.servedModel).toBe("glm-5p3-flash");
  });

  it.each([429, 502, 503, 504])("retries HTTP %i once and returns a successful second attempt", async (status) => {
    const fetchMock = vi.fn(async () => modelResponse('{"ok":true}', { served: "glm-5p3-flash", model: "glm-5p3-flash" }));
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "temporary upstream failure" } }), {
        status,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const outcome = await callNexus({
      stage: "Extract terms",
      messages: [{ role: "user", content: "Extract." }],
      maxTokens: 100,
      retryDelayMs: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(outcome.servedModel).toBe("glm-5p3-flash");
  });

  it.each([429, 502, 503, 504])("makes only one retry for HTTP %i and surfaces the final error", async (status) => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: "still unavailable" } }), {
        status,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const error = await callNexus({
      stage: "Extract terms",
      messages: [{ role: "user", content: "Extract." }],
      maxTokens: 100,
      retryDelayMs: 0,
    }).catch((caught: unknown) => caught);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    if (status === 429) {
      expect(nexusError.code).toBe("rate_limited");
      expect(nexusError.status).toBe(429);
    } else {
      expect(nexusError.code).toBe("upstream_error");
      expect(nexusError.status).toBe(502);
      expect(errorLog).toHaveBeenCalled();
    }
  });

  it("does not retry auth failures", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      callNexus({
        stage: "Extract terms",
        messages: [{ role: "user", content: "x" }],
        maxTokens: 10,
        retryDelayMs: 0,
      }),
    ).rejects.toMatchObject({ name: "NexusError", code: "auth_error", status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([400, 403, 404, 500])("does not retry non-retryable HTTP %i", async (status) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response("{}", { status }));
    vi.stubGlobal("fetch", fetchMock);
    const error = await callNexus({
      stage: "Extract terms",
      messages: [{ role: "user", content: "x" }],
      maxTokens: 10,
      retryDelayMs: 0,
    }).catch((caught: unknown) => caught);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(NexusError);
    expect((error as NexusError).code).toBe(status === 403 ? "auth_error" : "upstream_error");
  });

  it("does not retry an empty successful response", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          model: "glm-5p3-flash",
          choices: [],
          usage: { prompt_tokens: 10, completion_tokens: 0 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const error = await callNexus({
      stage: "Extract terms",
      messages: [{ role: "user", content: "x" }],
      maxTokens: 10,
      retryDelayMs: 0,
    }).catch((caught: unknown) => caught);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(NexusError);
    expect((error as NexusError).code).toBe("empty_response");
  });
});
