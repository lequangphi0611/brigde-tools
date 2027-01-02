import { beforeEach, describe, expect, it } from "vitest";
import type { UsageOverview } from "../../contexts/monitoring/application/usage-overview.ts";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";
import { USAGE_TOOLS } from "../tool-catalog.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const PAGE = "/api/admin/usage";
const THRESHOLDS = "/api/admin/usage/thresholds";
let deps: Deps;
let app: ReturnType<typeof createApp>;

const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(path, { method, headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const harness = (method: string, path: string, body: unknown) => app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
const clock = (now: string) => deps.harness!.clock.set(now);
const seed = (...days: Record<string, unknown>[]) => harness("POST", "/usage", { days });
async function account(username: string, tools: string[], role: "admin" | "member" = "member"): Promise<{ id: number; cookie: string }> {
  const { id } = (await (await harness("POST", "/identity/accounts", { username, password: "mat-khau-dong-nghiep", role })).json()) as { id: number };
  if (tools.length > 0) expect((await harness("PUT", "/identity/access", { username, tools: tools.map((tool) => (tool === "translator" ? { tool, projects: [] } : { tool })) })).ok).toBe(true);
  const { token } = (await (await harness("POST", "/identity/sessions", { username })).json()) as { token: string };
  return { id, cookie: `${deps.identity.cookieName}=${token}` };
}
const read = async (): Promise<UsageOverview> => (await (await send("GET", PAGE, admin())).json()) as UsageOverview;
const groups = async () => Object.fromEntries((await read()).people.map((p) => [p.username, p.group]));

beforeEach(() => {
  deps = buildDeps("fake");
  app = createApp(deps);
});

describe("GET /api/admin/usage (224)", () => {
  it("ghép số đếm, quyền và ngày được cấp thật của Identity; sửa quyền không làm mới ngày cấp", async () => {
    clock("2026-10-01T03:00:00Z");
    const an = await account("an", ["todo", "translator"]);
    await account("binh", ["worklog-assistant"]);
    clock("2026-10-20T03:00:00Z");
    const chi = await account("chi", ["todo"]);
    expect((await seed({ username: "an", tool: "todo", day: "2026-10-05", opens: 2 }, { username: "an", tool: "todo", day: "2026-11-30", opens: 1, actions: 4 })).status).toBe(200);
    clock("2026-12-01T03:00:00Z");
    expect((await harness("PUT", "/identity/access", { username: "chi", tools: [{ tool: "todo" }, { tool: "worklog-assistant" }] })).ok).toBe(true);
    const res = await send("GET", PAGE, admin());
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const view = (await res.json()) as UsageOverview;
    expect(view).toMatchObject({ today: "2026-12-01", countedSince: "2026-10-05", thresholds: { startDays: 7, idleDays: 30 }, regularDays: 10 });
    expect(view.tools.map((t) => [t.tool, t.adminOnly])).toEqual(USAGE_TOOLS.map((t) => [t, t === "slack-catchup"]));
    expect(view.people.find((p) => p.username === "an")).toEqual({
      userId: an.id, username: "an", isAdmin: false, group: "active", lastUsedDaysAgo: 1,
      tools: [
        { tool: "translator", state: "idle", lastUsedDaysAgo: null, grantedDaysAgo: 61, uses: new Array(30).fill(0) },
        { tool: "todo", state: "active", lastUsedDaysAgo: 1, grantedDaysAgo: 61, uses: [...new Array<number>(28).fill(0), 5, 0] },
      ],
    });
    expect(view.people.find((p) => p.userId === chi.id)).toMatchObject({ group: "not_started", tools: [{ tool: "worklog-assistant", state: "new", grantedDaysAgo: 0 }, { tool: "todo", state: "not_started", grantedDaysAgo: 42 }] });
    expect(await groups()).toMatchObject({ an: "active", binh: "idle", chi: "not_started" });
  });

  it("AC-6 khoá một người thì họ rời danh sách", async () => {
    const an = await account("an", ["todo"]);
    expect(Object.keys(await groups())).toContain("an");
    expect((await send("POST", `/api/admin/members/${an.id}/lock`, admin(), {})).status).toBe(200);
    expect(Object.keys(await groups())).not.toContain("an");
  });

  it("AC-6 vai trò lấy từ Identity: admin có đủ ô mọi tool, không có ngày cấp, và được tính là được cấp", async () => {
    await account("sep", [], "admin");
    await account("an", ["todo"]);
    const view = await read();
    const boss = view.people.find((p) => p.username === "sep");
    expect(boss).toMatchObject({ isAdmin: true, group: "undecided", lastUsedDaysAgo: null });
    expect(boss?.tools.map((t) => [t.tool, t.state, t.grantedDaysAgo])).toEqual(USAGE_TOOLS.map((t) => [t, "unused", null]));
    const admins = view.people.filter((p) => p.isAdmin).length;
    expect(admins).toBe(2);
    expect(view.tools.map((t) => t.granted)).toEqual(USAGE_TOOLS.map((t) => (t === "todo" ? admins + 1 : admins)));
  });

  it("AC-9 đổi mốc: tính lại cho mọi admin; sai → 400, mốc cũ giữ nguyên", async () => {
    clock("2026-10-01T03:00:00Z");
    await account("an", ["todo"]);
    clock("2026-12-01T03:00:00Z");
    const boss = await account("sep", [], "admin");
    await seed({ username: "an", tool: "todo", day: "2026-11-11", opens: 1 });
    expect(await groups()).toMatchObject({ an: "active" });
    const saved = await send("PUT", THRESHOLDS, boss.cookie, { startDays: 14, idleDays: 20 });
    expect([saved.status, saved.headers.get("cache-control"), await saved.json()]).toEqual([200, "no-store", { startDays: 14, idleDays: 20 }]);
    expect((await read()).thresholds).toEqual({ startDays: 14, idleDays: 20 });
    expect(await groups()).toMatchObject({ an: "idle" });
    for (const bad of [{ startDays: 14 }, { startDays: 14, idleDays: 6 }, { startDays: 1.5, idleDays: 30 }, { startDays: 14, idleDays: 20, x: 1 }, [], { startDays: 14, idleDays: "x".repeat(300) }]) {
      const res = await send("PUT", THRESHOLDS, admin(), bad);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    expect((await read()).thresholds).toEqual({ startDays: 14, idleDays: 20 });
  });

  it("AC-10 member 403, chưa đăng nhập 401, không ghi gì", async () => {
    const an = await account("an", ["todo"]);
    for (const [cookie, status] of [[an.cookie, 403], [null, 401]] as const) {
      expect((await send("GET", PAGE, cookie)).status).toBe(status);
      expect((await send("PUT", THRESHOLDS, cookie, { startDays: 14, idleDays: 20 })).status).toBe(status);
    }
    expect((await read()).thresholds).toEqual({ startDays: 7, idleDays: 30 });
  });
});

describe("harness POST /__test__/usage (224)", () => {
  it("dòng sai thì 400 và không ghi gì; /reset xoá", async () => {
    await account("an", ["todo"]);
    const good = { username: "an", tool: "todo", day: "2026-11-11", opens: 1 };
    for (const bad of [{ ...good, username: "la" }, { ...good, tool: "la" }, { ...good, day: "11/11" }, { ...good, opens: 0 }, { ...good, x: 1 }]) expect((await seed(good, bad)).status).toBe(400);
    expect((await read()).countedSince).toBeNull();
    expect((await seed(good)).status).toBe(200);
    expect((await read()).countedSince).toBe("2026-11-11");
    await app.request("/__test__/reset", { method: "POST" });
    expect((await read()).countedSince).toBeNull();
  });
});
