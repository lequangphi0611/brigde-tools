import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { createAppWithApiTable } from "../app.ts";
import type { ApiRouteEntry } from "../api-route.ts";

const PASSWORD = "mat-khau-admin-1";
let deps: Deps;
let app: ReturnType<typeof createAppWithApiTable>["app"];
let table: readonly ApiRouteEntry[];
let token: string;
const LOOPBACK = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const LAN = { incoming: { socket: { remoteAddress: "192.168.1.20" } } };

/** Đường mẫu cho route có tham số. */
const concrete = (path: string) => path.replace(/:\w+/g, "x");
const req = (e: { method: string; path: string }, cookie?: string, env: object = LOOPBACK, headers: Record<string, string> = {}) =>
  app.request(concrete(e.path), { method: e.method, headers: { ...(e.method === "GET" ? {} : { "content-type": "application/json" }), ...(cookie ? { cookie } : {}), ...headers }, ...(e.method === "GET" ? {} : { body: "{}" }) }, env);

beforeEach(async () => {
  deps = buildDeps("fake");
  deps.storage.raw.exec("DELETE FROM user_session; DELETE FROM user_account");
  ({ app, apiTable: table } = createAppWithApiTable(deps));
  const r = await deps.identity.setUp.setUp("octo-cat", PASSWORD);
  token = r.ok ? r.sessionToken : "";
});
const cookie = (t: string) => `${deps.identity.cookieName}=${t}`;

describe("029 AC-10 cổng phiên", () => {
  it("route không public: không cookie / token sai → 401 unauthenticated; cookie đúng → không 401", async () => {
    const guarded = table.filter((r) => !r.public);
    expect(guarded.length).toBeGreaterThan(20);
    for (const r of guarded) {
      for (const c of [undefined, cookie("sai")]) {
        const res = await req(r, c, LAN); // từ máy khác: ngoại lệ probe (loopback) không áp dụng
        expect([r.method, r.path, res.status]).toEqual([r.method, r.path, 401]);
        expect(await res.json()).toEqual({ error: "unauthenticated" });
      }
      if (r.method === "DELETE" && r.path === "/api/session") continue; // đăng xuất thu hồi chính phiên đang dùng (identity-api.test.ts)
      expect((await req(r, cookie(token))).status, `${r.method} ${r.path}`).not.toBe(401);
    }
  });

  it("route public trả lời khi không cookie", async () => {
    for (const r of table.filter((x) => x.public && x.method === "GET")) expect((await req(r)).status, r.path).not.toBe(401);
    expect((await app.request("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }, LOOPBACK)).status).toBe(400);
  });

  it("phiên hết hạn (đặt đồng hồ) → 401", async () => {
    deps.harness!.clock.set("2027-02-01T00:00:00.000Z");
    const res = await app.request("/api/issues", { headers: { cookie: cookie(token) } }, LOOPBACK);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
  });

  it("chưa có tài khoản → route không public 401 setup_required", async () => {
    deps.storage.raw.exec("DELETE FROM user_session; DELETE FROM user_account");
    const res = await app.request("/api/issues", {}, LOOPBACK);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "setup_required" });
  });

  it("/api/khong-co: 401 không cookie, 404 not_found có cookie; trang và file tĩnh không bị chặn", async () => {
    expect((await app.request("/api/khong-co", {}, LOOPBACK)).status).toBe(401);
    const res = await app.request("/api/khong-co", { headers: { cookie: cookie(token) } }, LOOPBACK);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
    for (const p of ["/", "/issues/x", "/assets/khong-co.js"]) expect((await app.request(p, {}, LOOPBACK)).status, p).not.toBe(401);
  });

  it("route write có cookie hợp lệ mà thiếu Content-Type JSON → 415", async () => {
    const res = await app.request("/api/queue/pause", { method: "POST", headers: { cookie: cookie(token) }, body: "a=b" }, LOOPBACK);
    expect(res.status).toBe(415);
  });

  it("Authorization, X-Forwarded-For, cookie tên khác không thay được phiên", async () => {
    const headers = { authorization: `Bearer ${token}`, "x-forwarded-for": "127.0.0.1" };
    expect((await app.request("/api/issues", { headers: { ...headers, cookie: `khac=${token}` } }, LAN)).status).toBe(401);
    expect((await app.request("/api/issues", { headers: { cookie: `bt_session_1=${token}` } }, LOOPBACK)).status).toBe(401);
  });
});

describe("029 AC-15 người xem theo người dùng", () => {
  it("A và B giữ project đang xem riêng", async () => {
    deps.harness!.projects.sync([
      { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] },
      { owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [] },
    ]);
    await deps.harness!.identity.routes.request("/accounts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "dong-nghiep", password: PASSWORD }) });
    const b = (await (await deps.harness!.identity.routes.request("/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "dong-nghiep" }) })).json()) as { token: string };
    const put = await app.request("/api/viewing-project", { method: "PUT", headers: { cookie: cookie(token), "content-type": "application/json" }, body: JSON.stringify({ project: 2 }) }, LOOPBACK);
    expect(put.status).toBe(200);
    const seq = async (t: string) => ((await (await app.request("/api/viewing-project", { headers: { cookie: cookie(t) } }, LOOPBACK)).json()) as { project: { seq: number } }).project.seq;
    expect(await seq(token)).toBe(2);
    expect(await seq(b.token)).toBe(1);
  });
});

describe("029 AC-16 probe vận hành", () => {
  it("/api/health công khai; hai route probe không cần phiên từ loopback, từ máy khác qua cổng; route GET khác vẫn 401", async () => {
    expect((await app.request("/api/health", {}, LAN)).status).toBe(200);
    for (const p of ["/api/status/summary", "/api/status"]) {
      expect((await app.request(p, {}, LOOPBACK)).status, p).toBe(200);
      expect((await app.request(p, {}, { incoming: { socket: { remoteAddress: "::ffff:127.0.0.1" } } })).status, p).toBe(200);
      const remote = await app.request(p, { headers: { "x-forwarded-for": "127.0.0.1", host: "localhost" } }, LAN);
      expect(remote.status, p).toBe(401);
      expect(await remote.json()).toEqual({ error: "unauthenticated" });
    }
    for (const r of table.filter((x) => x.method === "GET" && !x.public && !["/api/status", "/api/status/summary"].includes(x.path))) {
      expect((await req(r)).status, r.path).toBe(401);
    }
  });

  it("probe loopback vẫn chạy khi app chưa có tài khoản (deploy lên 029)", async () => {
    deps.storage.raw.exec("DELETE FROM user_session; DELETE FROM user_account");
    expect((await app.request("/api/status/summary", {}, LOOPBACK)).status).toBe(200);
    expect((await app.request("/api/status", {}, LOOPBACK)).status).toBe(200);
  });
});
