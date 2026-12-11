import { describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApp } from "../server/app.ts";

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";

function setup() {
  const deps = buildDeps("fake");
  const app = createApp(deps);
  const post = (body: unknown) => app.request("/__test__/ai-secrets/master-key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const reset = () => app.request("/__test__/reset", { method: "POST" });
  return { deps, post, reset };
}

describe("067 harness /__test__/ai-secrets/master-key", () => {
  it("lost: key và base URL cần nhập lại; resolve báo key_needs_reentry; lưu lại tạo khoá mới", async () => {
    const { deps, post } = setup();
    deps.aiSettings.saveBaseUrl.save(URL_, 1);
    deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "m" }, 1);
    expect(deps.aiCredentials.resolve("app").ok).toBe(true);
    expect((await post({ state: "lost" })).status).toBe(200);
    expect(deps.aiSettings.getSettings.read()).toMatchObject({ baseUrl: { state: "needs_reentry" }, appKey: { state: "needs_reentry", masked: "sk-…WXYZ" } });
    expect(deps.aiCredentials.resolve("app")).toEqual({ ok: false, reason: "key_needs_reentry" });
    deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "m" }, 1);
    expect(deps.aiCredentials.resolve("app")).toEqual({ ok: false, reason: "base_url_needs_reentry" });
  });

  it("corrupt: cần nhập lại; lưu lại dời file hỏng và tạo khoá mới", async () => {
    const { deps, post } = setup();
    deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "m" }, 1);
    await post({ state: "corrupt" });
    expect(deps.aiSettings.getSettings.read().appKey.state).toBe("needs_reentry");
    deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "m" }, 1);
    expect(deps.aiSettings.getSettings.read().appKey.state).toBe("set");
  });

  it("body sai → 400", async () => {
    const { post } = setup();
    for (const bad of [{ state: "gone" }, {}, { state: "lost", x: 1 }, "lost"]) expect((await post(bad)).status).toBe(400);
  });

  it("/reset xoá kho và khoá chủ giả", async () => {
    const { deps, reset } = setup();
    deps.aiSettings.saveBaseUrl.save(URL_, 1);
    deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "m" }, 1);
    expect((await reset()).status).toBe(200);
    expect(deps.aiSettings.getSettings.read()).toEqual({ baseUrl: { state: "not_set" }, appKey: { state: "not_set" } });
    deps.aiSettings.saveAppKey.save({ token: TOKEN, model: "m" }, 1);
    expect(deps.aiSettings.getSettings.read().appKey.state).toBe("set");
  });
});

describe("068 harness /__test__/ai-secrets/gateway (D-6)", () => {
  function gatewaySetup() {
    const s = setup();
    const app = createApp(s.deps);
    const setScript = (body: unknown) => app.request("/__test__/ai-secrets/gateway", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
    const stats = async () => {
      const res = await app.request("/__test__/ai-secrets/gateway");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type") ?? "").toContain("application/json");
      return res.json();
    };
    const check = (input: { token?: string; authHeader?: "bearer" | "x-api-key" } = {}) => s.deps.aiSettings.checkConnection.check(input, 1);
    s.deps.aiSettings.saveBaseUrl.save(URL_, 1);
    return { ...s, setScript, stats, check };
  }

  it("mặc định sau khởi động: { models: [] }, calls 0, lastAuthHeader null", async () => {
    const { stats, check } = gatewaySetup();
    expect(await stats()).toEqual({ calls: 0, lastAuthHeader: null });
    expect(await check({ token: TOKEN })).toEqual({ ok: true, check: { result: "ok", source: "form", models: [], truncated: false } });
    expect(await stats()).toEqual({ calls: 1, lastAuthHeader: "bearer" });
  });

  it("models + acceptToken: id nguyên văn qua fake, token khác → 401 vẫn đếm; trả 200 { ok: true }", async () => {
    const { setScript, stats, check } = gatewaySetup();
    const res = await setScript({ models: ["corp/Fast-Alias@2", "claude-sonnet-x", "gpt-4o", "corp/Fast-Alias@2"], acceptToken: TOKEN });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(await check({ token: TOKEN })).toMatchObject({ ok: true, check: { result: "ok", models: ["claude-sonnet-x", "corp/Fast-Alias@2", "gpt-4o"] } });
    expect(await check({ token: "sk-other-0123456789abcdefQRST", authHeader: "x-api-key" })).toEqual({ ok: true, check: { result: "key_rejected", status: 401 } });
    expect(await stats()).toEqual({ calls: 2, lastAuthHeader: "x-api-key" });
  });

  it("status / unreachable / badResponse đi qua fake; đặt kịch bản không xoá bộ đếm", async () => {
    const { setScript, stats, check } = gatewaySetup();
    await setScript({ status: 403 });
    expect(await check({ token: TOKEN })).toEqual({ ok: true, check: { result: "access_denied", status: 403 } });
    await setScript({ status: 302 });
    expect(await check({ token: TOKEN })).toEqual({ ok: true, check: { result: "bad_response" } });
    await setScript({ unreachable: "tls_untrusted" });
    expect(await check({ token: TOKEN })).toEqual({ ok: true, check: { result: "unreachable", reason: "tls_untrusted" }, cause: null }); // 072 D-7: fake không có mã Node
    await setScript({ badResponse: true });
    expect(await check({ token: TOKEN })).toEqual({ ok: true, check: { result: "bad_response" } });
    expect((await stats()).calls).toBe(4);
  });

  it("GET không trả token hay URL", async () => {
    const { setScript, stats, check } = gatewaySetup();
    await setScript({ models: ["a"], acceptToken: TOKEN });
    await check({ token: TOKEN });
    expect(JSON.stringify(await stats())).not.toMatch(/0123456789abcdef|corp-test|litellm/);
  });

  it("body sai → 400 { error: invalid_body }, kịch bản giữ nguyên", async () => {
    const { setScript, check } = gatewaySetup();
    await setScript({ models: ["keep"] });
    const bad: unknown[] = [
      {},
      [],
      "x",
      "{not json",
      { models: "a" },
      { models: [1] },
      { models: ["a"], extra: 1 },
      { models: ["a"], acceptToken: 5 },
      { status: 299 },
      { status: 600 },
      { status: 404.5 },
      { status: "404" },
      { unreachable: "sdk_missing" },
      { badResponse: false },
      { badResponse: true, status: 500 },
      { status: 500, models: [] },
    ];
    for (const b of bad) {
      const res = await setScript(b);
      expect(res.status, JSON.stringify(b)).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_body" });
    }
    expect(await check({ token: TOKEN })).toMatchObject({ ok: true, check: { result: "ok", models: ["keep"] } });
  });

  it("biên status 300 và 599 hợp lệ", async () => {
    const { setScript } = gatewaySetup();
    expect((await setScript({ status: 300 })).status).toBe(200);
    expect((await setScript({ status: 599 })).status).toBe(200);
  });

  it("/reset về { models: [] }, calls 0, lastAuthHeader null", async () => {
    const { setScript, stats, check, reset, deps } = gatewaySetup();
    await setScript({ status: 500 });
    await check({ token: TOKEN });
    expect((await reset()).status).toBe(200);
    expect(await stats()).toEqual({ calls: 0, lastAuthHeader: null });
    deps.aiSettings.saveBaseUrl.save(URL_, 1);
    expect(await check({ token: TOKEN })).toEqual({ ok: true, check: { result: "ok", source: "form", models: [], truncated: false } });
  });
});
