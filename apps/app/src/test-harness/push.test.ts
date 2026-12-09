import { describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApp } from "../server/app.ts";
import type { PushSubject } from "../server/push/push-hub.ts";

const admin: PushSubject = { userId: 1, username: "fake-user", role: "admin", access: { kind: "full" }, sessionTokenHash: "h" };

function setup() {
  const deps = buildDeps("fake");
  const app = createApp(deps);
  const post = (path: string, body?: unknown, method = "POST") =>
    app.request(`/__test__${path}`, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const spy: string[][] = [];
  const realSignal = deps.pushHub.signal.bind(deps.pushHub);
  deps.pushHub.signal = (topics, target) => {
    spy.push([...topics]);
    realSignal(topics, target);
  };
  let revalidations = 0;
  const realRevalidate = deps.pushHub.revalidate.bind(deps.pushHub);
  deps.pushHub.revalidate = (r) => {
    revalidations++;
    realRevalidate(r);
  };
  return { deps, app, post, spy, revalidations: () => revalidations };
}

describe("052 harness /__test__/push/*", () => {
  it("signal: danh sách chủ đề hợp lệ hoặc \"all\" → 200 JSON; sai dạng hoặc chủ đề lạ → 400", async () => {
    const { post, spy, deps } = setup();
    const ok = await post("/push/signal", { topics: ["translator.issues"] });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toContain("application/json");
    expect(spy).toEqual([["translator.issues"]]);
    spy.length = 0;
    expect((await post("/push/signal", { topics: "all" })).status).toBe(200);
    expect(spy[0]).toEqual(deps.pushHub.allTopics());
    for (const bad of [{ topics: ["nope.x"] }, { topics: "some" }, { topics: [1] }, {}, "x"]) expect((await post("/push/signal", bad)).status).toBe(400);
  });

  it("connections liệt kê {userId, username}; drop đóng mọi luồng", async () => {
    const { deps, post, app } = setup();
    let closed = 0;
    deps.pushHub.open(admin, { write: () => {}, close: () => void closed++ });
    const res = await app.request("/__test__/push/connections");
    expect(await res.json()).toEqual({ connections: [{ userId: 1, username: "fake-user" }] });
    expect((await post("/push/drop")).status).toBe(200);
    expect(closed).toBe(1);
    expect(deps.pushHub.connectionCount()).toBe(0);
  });

  it("refuse: GET /api/events trả 503 push_unavailable; tắt thì mở được; reset tắt và đóng luồng", async () => {
    const { deps, post, app } = setup();
    const cookie = { cookie: `${deps.identity.cookieName}=fake-session-fake-user` };
    expect((await post("/push/refuse", { refuse: true })).status).toBe(200);
    const refused = await app.request("/api/events", { headers: cookie });
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ error: "push_unavailable" });
    expect((await post("/push/refuse", { refuse: "x" })).status).toBe(400);
    deps.pushHub.open(admin, { write: () => {}, close: () => {} });
    await post("/push/refuse", { refuse: true });
    await post("/reset");
    expect(deps.pushHub.connectionCount()).toBe(0);
    const ok = await app.request("/api/events", { headers: cookie });
    expect(ok.status).toBe(200);
    await ok.body?.cancel();
    deps.pushHub.closeAll();
  });

  it("D-9: route đổi trạng thái ngoài luồng ứng dụng phát \"all\" + kiểm lại kết nối; route nạp đồ giả và luồng nền thật thì không", async () => {
    const { post, spy, revalidations, deps } = setup();
    const all = deps.pushHub.allTopics();
    for (const [path, body] of [
      ["/clock", { now: "2026-12-01T00:00:00Z" }],
      ["/build-info", { version: "1", commit: null }],
      ["/projects", { projects: [] }],
    ] as const) {
      spy.length = 0;
      const before = revalidations();
      await post(path, body);
      expect(spy, path).toEqual([all]);
      expect(revalidations(), path).toBe(before + 1);
    }
    for (const [path, body] of [
      ["/github/issues", []],
      ["/translator/failures", { count: 0, reason: "timeout" }],
      ["/identity/client-address", { address: null }],
      ["/translate"],
      ["/poll"],
    ] as const) {
      spy.length = 0;
      await post(path, body);
      expect(spy.filter((t) => t.length === all.length), path).toEqual([]);
    }
  });

  it("D-9: route tài khoản/phiên/quyền chỉ phát chủ đề quản trị (như route app/admin thật) + kiểm lại kết nối, không đẩy chủ đề vận hành tới trang admin đang mở (052 sửa hồi quy 061 AC-7)", async () => {
    const { post, spy, revalidations } = setup();
    for (const [path, body, method] of [
      ["/identity/accounts", { username: "m1", password: "member-pass-12345", role: "member" }, "POST"],
      ["/identity/access", { username: "m1", tools: [] }, "PUT"],
      ["/identity/sessions", { username: "m1" }, "POST"],
    ] as const) {
      spy.length = 0;
      const before = revalidations();
      const res = await post(path, body, method);
      expect(res.ok, path).toBe(true);
      expect(spy, path).toEqual([["admin.members", "admin.invites"]]);
      expect(revalidations(), path).toBe(before + 1);
    }
  });
});
