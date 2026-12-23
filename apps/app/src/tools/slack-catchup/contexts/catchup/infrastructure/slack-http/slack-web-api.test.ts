import { describe, expect, it, vi } from "vitest";
import type { SlackUserToken } from "../../../../shared/ports/slack-gateway.port.ts";
import type { SlackReadMethod } from "../../domain/slack-read-methods.ts";
import { callSlackWebApi, printableSlackCode, SlackMethodBlockedError, type SlackFetch } from "./slack-web-api.ts";

const TOKEN = "xoxp-secret-token-0001" as SlackUserToken;
const signal = AbortSignal.timeout(5000);
const okJson = (body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status: 200, headers });

describe("vận chuyển Slack (145 AC-1, AC-2, AC-12)", () => {
  it("method ngoài danh sách bị chặn trước khi gửi, kể cả ép kiểu", async () => {
    const fetchImpl = vi.fn<SlackFetch>();
    for (const m of ["chat.postMessage", "reactions.add", "conversations.mark", "auth.revoke"]) {
      await expect(callSlackWebApi(fetchImpl, m as SlackReadMethod, TOKEN, {}, signal)).rejects.toBeInstanceOf(SlackMethodBlockedError);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("đúng một POST tới host cố định, form-urlencoded, token chỉ ở header, không theo redirect", async () => {
    const fetchImpl = vi.fn<SlackFetch>(async () => okJson({ ok: true }, { "x-oauth-scopes": "channels:read,users:read" }));
    const r = await callSlackWebApi(fetchImpl, "conversations.history", TOKEN, { channel: "C01AAAAAAA", limit: "1000" }, signal);
    expect(r).toEqual({ ok: true, body: { ok: true }, scopes: ["channels:read", "users:read"] });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://slack.com/api/conversations.history");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    expect(init.credentials).toBe("omit");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(headers.get("content-type")).toMatch(/^application\/x-www-form-urlencoded/);
    expect(String(init.body)).toBe("channel=C01AAAAAAA&limit=1000");
    expect(url).not.toContain(TOKEN);
    expect(String(init.body)).not.toContain(TOKEN);
  });

  it("không token thì không có header Authorization", async () => {
    const fetchImpl = vi.fn<SlackFetch>(async () => okJson({ ok: false, error: "not_authed" }));
    expect(await callSlackWebApi(fetchImpl, "auth.test", null, {}, signal)).toEqual({ ok: false, failure: { kind: "slack_error", code: "not_authed" } });
    expect(new Headers(fetchImpl.mock.calls[0]![1].headers).has("authorization")).toBe(false);
  });

  it("3xx thành redirected, 5xx thành http_status, 429 mang Retry-After", async () => {
    expect(await callSlackWebApi(async () => new Response(null, { status: 302, headers: { location: "https://x" } }), "auth.test", TOKEN, {}, signal)).toEqual({ ok: false, failure: { kind: "redirected" } });
    expect(await callSlackWebApi(async () => new Response("", { status: 503 }), "auth.test", TOKEN, {}, signal)).toEqual({ ok: false, failure: { kind: "http_status", status: 503 } });
    expect(await callSlackWebApi(async () => new Response("", { status: 429, headers: { "retry-after": "12" } }), "auth.test", TOKEN, {}, signal)).toEqual({ ok: false, failure: { kind: "rate_limited", retryAfterSec: 12 } });
    expect(await callSlackWebApi(async () => new Response("", { status: 429, headers: { "retry-after": "soon" } }), "auth.test", TOKEN, {}, signal)).toEqual({ ok: false, failure: { kind: "rate_limited", retryAfterSec: null } });
    expect(await callSlackWebApi(async () => okJson({ ok: false, error: "ratelimited" }, { "retry-after": "3" }), "auth.test", TOKEN, {}, signal)).toEqual({ ok: false, failure: { kind: "rate_limited", retryAfterSec: 3 } });
  });

  it("thân không phải JSON, không phải object, hoặc quá trần thành bad_response", async () => {
    expect(await callSlackWebApi(async () => new Response("<html>", { status: 200 }), "auth.test", TOKEN, {}, signal)).toEqual({ ok: false, failure: { kind: "bad_response" } });
    expect(await callSlackWebApi(async () => okJson([1]), "auth.test", TOKEN, {}, signal)).toEqual({ ok: false, failure: { kind: "bad_response" } });
    expect(await callSlackWebApi(async () => okJson({ ok: true, pad: "x".repeat(200) }), "auth.test", TOKEN, {}, signal, 100)).toEqual({ ok: false, failure: { kind: "bad_response" } });
  });

  it("lỗi mạng thành unreachable, không lộ message", async () => {
    const r = await callSlackWebApi(async () => {
      throw Object.assign(new TypeError("fetch failed secret-host"), { cause: Object.assign(new Error("x"), { code: "ENOTFOUND" }) });
    }, "auth.test", TOKEN, {}, signal);
    expect(r).toEqual({ ok: false, failure: { kind: "unreachable", reason: "dns" } });
  });

  it("mã lỗi Slack lạ in thành other", () => {
    expect(printableSlackCode("missing_scope")).toBe("missing_scope");
    expect(printableSlackCode("Bad Code")).toBe("other");
    expect(printableSlackCode("a".repeat(41))).toBe("other");
    expect(printableSlackCode(42)).toBe("other");
  });
});
