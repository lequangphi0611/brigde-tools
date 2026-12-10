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
