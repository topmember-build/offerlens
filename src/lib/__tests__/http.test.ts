import { afterEach, describe, expect, it } from "vitest";
import {
  checkRateLimit,
  clientKey,
  consumeModelBudget,
  dailyModelCallBudget,
  readBytesCapped,
  readJsonBody,
  refundModelBudget,
} from "../http";

const originalBudget = process.env.DAILY_MODEL_CALL_BUDGET;

function streamedBody(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

describe("clientKey", () => {
  it("trusts proxy-set headers and prefers the Vercel client IP", () => {
    const request = new Request("https://example.test/api/ask", {
      headers: {
        "x-vercel-forwarded-for": "203.0.113.9, 10.0.0.1",
        "x-real-ip": "198.51.100.7",
        "x-forwarded-for": "1.2.3.4",
      },
    });
    expect(clientKey(request)).toBe("ip:203.0.113.9");
  });

  it("uses x-real-ip when there is no Vercel forwarded header", () => {
    const request = new Request("https://example.test/api/ask", { headers: { "x-real-ip": "198.51.100.7" } });
    expect(clientKey(request)).toBe("ip:198.51.100.7");
  });

  it("ignores spoofable x-forwarded-for without a platform IP", () => {
    const a = new Request("https://example.test/api/ask", {
      headers: { "user-agent": "UnitTest/1.0", "accept-language": "en-US", "x-forwarded-for": "1.1.1.1" },
    });
    const b = new Request("https://example.test/api/ask", {
      headers: { "user-agent": "UnitTest/1.0", "accept-language": "en-US", "x-forwarded-for": "2.2.2.2" },
    });
    expect(clientKey(a)).toMatch(/^anon:[a-f0-9]{20}$/);
    expect(clientKey(a)).toBe(clientKey(b));
    const c = new Request("https://example.test/api/ask", {
      headers: { "user-agent": "Other/2.0", "accept-language": "en-US" },
    });
    expect(clientKey(c)).not.toBe(clientKey(a));
  });
});

describe("checkRateLimit", () => {
  it("allows up to the limit and then reports a retry window", () => {
    const bucket = `unit-${Date.now()}-${Math.random()}`;
    expect(checkRateLimit(bucket, "key", 2, 60_000).ok).toBe(true);
    expect(checkRateLimit(bucket, "key", 2, 60_000).ok).toBe(true);
    const blocked = checkRateLimit(bucket, "key", 2, 60_000);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
    // A different key has its own window.
    expect(checkRateLimit(bucket, "other-key", 2, 60_000).ok).toBe(true);
  });
});

describe("daily model budget", () => {
  afterEach(() => {
    if (originalBudget === undefined) delete process.env.DAILY_MODEL_CALL_BUDGET;
    else process.env.DAILY_MODEL_CALL_BUDGET = originalBudget;
  });

  it("parses the environment value and falls back on invalid input", () => {
    delete process.env.DAILY_MODEL_CALL_BUDGET;
    expect(dailyModelCallBudget()).toBe(400);
    process.env.DAILY_MODEL_CALL_BUDGET = " 25 ";
    expect(dailyModelCallBudget()).toBe(25);
    process.env.DAILY_MODEL_CALL_BUDGET = "0";
    expect(dailyModelCallBudget()).toBe(0);
    process.env.DAILY_MODEL_CALL_BUDGET = "lots";
    expect(dailyModelCallBudget()).toBe(400);
    process.env.DAILY_MODEL_CALL_BUDGET = "-3";
    expect(dailyModelCallBudget()).toBe(400);
  });

  it("refunds unused reserved calls", () => {
    process.env.DAILY_MODEL_CALL_BUDGET = "3";
    // Use a unique sequence: consume to the limit, fail closed, then refund and consume again.
    const first = consumeModelBudget(3);
    expect(first.ok).toBe(true);
    const blocked = consumeModelBudget(1);
    expect(blocked.ok).toBe(false);
    refundModelBudget(2);
    expect(consumeModelBudget(2).ok).toBe(true);
    // Leave the global budget lower than it started for any later test in this file.
    refundModelBudget(3);
  });
});

describe("readBytesCapped and readJsonBody", () => {
  it("reads bodies under the cap, including streams split into chunks", async () => {
    const request = new Request("https://example.test/api/x", {
      method: "POST",
      body: streamedBody(['{"a":', "1}"]),
      duplex: "half",
    } as RequestInit);
    const result = await readJsonBody(request, 100);
    expect(result).toEqual({ ok: true, data: { a: 1 } });
  });

  it("rejects a streamed body once it exceeds the cap", async () => {
    const request = new Request("https://example.test/api/x", {
      method: "POST",
      body: streamedBody(["12345", "67890"]),
      duplex: "half",
    } as RequestInit);
    expect(await readBytesCapped(request, 8)).toBeNull();
  });

  it("rejects a declared Content-Length above the cap before reading", async () => {
    const request = new Request("https://example.test/api/x", {
      method: "POST",
      headers: { "content-length": "500" },
      body: "small",
    });
    expect(await readBytesCapped(request, 100)).toBeNull();
    const bodyResult = await readJsonBody(request, 100);
    expect(bodyResult.ok).toBe(false);
    if (!bodyResult.ok) expect(bodyResult.response.status).toBe(413);
  });

  it("returns clear JSON error responses for invalid JSON and bad UTF-8", async () => {
    const badJson = await readJsonBody(
      new Request("https://example.test/api/x", { method: "POST", body: "{not json" }),
      100,
    );
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.response.status).toBe(400);
      expect(await badJson.response.json()).toMatchObject({ error: { code: "INVALID_JSON" } });
    }
    const badUtf8 = await readJsonBody(
      new Request("https://example.test/api/x", { method: "POST", body: new Uint8Array([0xff, 0xfe]) }),
      100,
    );
    expect(badUtf8.ok).toBe(false);
    if (!badUtf8.ok) expect(badUtf8.response.status).toBe(400);
  });
});
