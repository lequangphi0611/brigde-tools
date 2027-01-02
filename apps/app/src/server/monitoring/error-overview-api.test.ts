import { beforeEach, describe, expect, it } from "vitest";
import type { ErrorOverview, PersonErrors } from "../../contexts/monitoring/application/error-overview.ts";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const PAGE = "/api/admin/errors";
let deps: Deps;
let app: ReturnType<typeof createApp>;

const get = (path: string, cookie: string | null) => app.request(path, { headers: cookie ? { cookie } : {} });
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const harness = (method: string, path: string, body?: unknown) => app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const seed = (...events: Record<string, unknown>[]) => harness("POST", "/errors", { events });
async function account(username: string): Promise<{ id: number; cookie: string }> {
  const { id } = (await (await harness("POST", "/identity/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" })).json()) as { id: number };
  expect((await harness("PUT", "/identity/access", { username, tools: [{ tool: "todo" }] })).ok).toBe(true);
  const { token } = (await (await harness("POST", "/identity/sessions", { username })).json()) as { token: string };
  return { id, cookie: `${deps.identity.cookieName}=${token}` };
}
const read = async (): Promise<ErrorOverview> => (await (await get(PAGE, admin())).json()) as ErrorOverview;

beforeEach(() => {
  deps = buildDeps("fake");
  app = createApp(deps);
  deps.harness!.clock.set("2026-12-01T03:00:00Z");
});

describe("trang Lỗi (225)", () => {
  it("lỗi thật của một route hiện ở hai trang với tên thật, không cache", async () => {
    const an = await account("an");
    for (let i = 0; i < 3; i++) expect((await app.request("/api/todo/stickies", { method: "POST", headers: { ...JSON_HEADERS, cookie: an.cookie }, body: "{}" })).status).toBe(400);
    await harness("GET", "/errors"); // ghi ngay lỗi đang chờ trong RAM
    const res = await get(PAGE, admin());
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const view = (await res.json()) as ErrorOverview;
    const person = { userId: an.id, username: "an", locked: false };
    expect(view).toMatchObject({ today: "2026-12-01", total: 3, sources: [{ source: "input", today: 3, people: [person] }], repeated: [{ person, tool: "todo", code: "invalid_input", count: 3, outage: null }] });
    const one = await get(`${PAGE}/people/${an.id}`, admin());
    expect([one.status, one.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect((await one.json()) as PersonErrors).toMatchObject({ person, total: 3, errors: [{ source: "POST /api/todo/stickies", count: 3 }] });
  });

  it("chu kỳ quét của app giả (5 phút) được dùng cho sự cố GitHub", async () => {
    const poll = { username: null, tool: "translator", kind: "external", code: "github_failed", detail: "network" };
    await seed({ ...poll, at: "2026-12-01T01:00:00Z" }, { ...poll, at: "2026-12-01T01:20:00Z" }, { ...poll, at: "2026-12-01T02:00:00Z", until: "2026-12-01T02:06:00Z" });
    expect((await read()).outages.map((o) => o.from)).toEqual(["2026-12-01T02:00:00.000Z", "2026-12-01T01:00:00.000Z"]);
  });

  it("AC-8 id lạ hay sai dạng → 404 member_not_found", async () => {
    for (const id of ["9999", "0", "-1", "1.5", "abc", "1e3"]) {
      const res = await get(`${PAGE}/people/${id}`, admin());
      expect([res.status, await res.json()]).toEqual([404, { error: "member_not_found" }]);
    }
  });

  it("AC-9 member 403, chưa đăng nhập 401", async () => {
    const an = await account("an");
    for (const path of [PAGE, `${PAGE}/people/${an.id}`]) {
      expect([(await get(path, an.cookie)).status, (await get(path, null)).status]).toEqual([403, 401]);
    }
  });
});

describe("harness POST /__test__/errors (225)", () => {
  it("dòng sai thì 400 và không ghi gì; dòng đúng có ở chi tiết và số đếm ngày; /reset xoá", async () => {
    const an = await account("an");
    const good = { username: "an", tool: "todo", kind: "input", code: "invalid_input", at: "2026-11-30T17:30:00Z", until: "2026-11-30T17:40:00Z", count: 4 };
    for (const bad of [{ ...good, username: "la" }, { ...good, tool: "la" }, { ...good, code: "Câu lỗi" }, { ...good, detail: "a b" }, { ...good, at: "hôm nay" }, { ...good, until: "2026-11-30T17:29:00Z" }, { ...good, until: "2026-12-01T17:30:00Z" }, { ...good, count: 0 }, { ...good, x: 1 }]) {
      expect((await seed(good, bad)).status).toBe(400);
    }
    expect((await read()).weekTotal).toBe(0);
    expect((await seed(good)).status).toBe(200);
    expect((await read()).total).toBe(4);
    expect(await (await harness("GET", "/errors")).json()).toEqual({
      events: [{ day: "2026-12-01", userId: an.id, tool: "todo", kind: "input", code: "invalid_input", source: "harness", firstAt: "2026-11-30T17:30:00.000Z", lastAt: "2026-11-30T17:40:00.000Z", count: 4 }],
      days: [{ day: "2026-12-01", userId: an.id, tool: "todo", kind: "input", code: "invalid_input", count: 4 }],
    });
    await harness("POST", "/reset");
    expect((await read()).weekTotal).toBe(0);
  });
});
