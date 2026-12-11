import { describe, expect, it } from "vitest";
import { runAiGatewayModelsContract } from "../application/ai-gateway-models.contract.ts";
import { FakeAiGateway } from "./fake-ai-gateway.ts";

runAiGatewayModelsContract("FakeAiGateway", {
  create: (scenario) => {
    const gateway = new FakeAiGateway();
    gateway.setScript(scenario);
    return { gateway, calls: () => gateway.stats().calls, lastAuthHeader: () => gateway.stats().lastAuthHeader };
  },
});

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const TOKEN2 = "sk-other-0123456789abcdefQRST";
const target = (token = TOKEN) => ({ baseUrl: "https://litellm.corp-test.local", token, authHeader: "bearer" as const });
const opts = { timeoutMs: 15_000 };

describe("068 D-6 FakeAiGateway", () => {
  it("mặc định { models: [] }; reset về mặc định, xoá bộ đếm và header", async () => {
    const g = new FakeAiGateway();
    expect(g.stats()).toEqual({ calls: 0, lastAuthHeader: null });
    expect(await g.list(target(), opts)).toEqual({ kind: "ok", ids: [] });
    g.setScript({ status: 500 });
    g.reset();
    expect(g.stats()).toEqual({ calls: 0, lastAuthHeader: null });
    expect(g.lastBaseUrl()).toBeNull();
    expect(await g.list(target(), opts)).toEqual({ kind: "ok", ids: [] });
  });

  it("acceptToken: token khác → 401 nhưng vẫn đếm; token đúng → danh sách", async () => {
    const g = new FakeAiGateway();
    g.setScript({ models: ["a"], acceptToken: TOKEN });
    expect(await g.list(target(TOKEN2), opts)).toEqual({ kind: "http", status: 401 });
    expect(await g.list(target(TOKEN), opts)).toEqual({ kind: "ok", ids: ["a"] });
    expect(g.stats().calls).toBe(2);
    expect(g.lastBaseUrl()).toBe("https://litellm.corp-test.local");
  });

  it("đặt kịch bản không xoá bộ đếm", async () => {
    const g = new FakeAiGateway();
    await g.list(target(), opts);
    g.setScript({ unreachable: "timeout" });
    expect(g.stats().calls).toBe(1);
    expect(await g.list(target(), opts)).toEqual({ kind: "unreachable", reason: "timeout", cause: null });
    expect(g.stats().calls).toBe(2);
  });

  it("không giữ tham chiếu mảng của kịch bản", async () => {
    const g = new FakeAiGateway();
    const models = ["a"];
    g.setScript({ models });
    const r = await g.list(target(), opts);
    models.push("b");
    expect(r).toEqual({ kind: "ok", ids: ["a"] });
  });
});
