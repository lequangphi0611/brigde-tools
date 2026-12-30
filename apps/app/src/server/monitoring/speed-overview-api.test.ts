import { beforeEach, describe, expect, it } from "vitest";
import type { ErrorOverview } from "../../contexts/monitoring/application/error-overview.ts";
import type { SpeedOverview } from "../../contexts/monitoring/application/speed-overview.ts";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const PAGE = "/api/admin/speed";
const THRESHOLDS = "/api/admin/speed/thresholds";
const DEFAULTS = { slowMs: 2_000, slowPercent: 5, failedPercent: 5, waitMinutes: 15 };
let deps: Deps;
let app: ReturnType<typeof createApp>;

const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(path, { method, headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const harness = (method: string, path: string, body?: unknown) => app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const seed = (body: unknown) => harness("POST", "/speed", body);
async function account(username: string, role: "admin" | "member" = "member"): Promise<{ id: number; cookie: string }> {
  const { id } = (await (await harness("POST", "/identity/accounts", { username, password: "mat-khau-dong-nghiep", role })).json()) as { id: number };
  const { token } = (await (await harness("POST", "/identity/sessions", { username })).json()) as { token: string };
  return { id, cookie: `${deps.identity.cookieName}=${token}` };
}
const read = async (): Promise<SpeedOverview> => (await (await send("GET", PAGE, admin())).json()) as SpeedOverview;
const JIRA = { tool: "worklog-assistant", kind: "external", name: "jira", at: "2026-12-01T03:00:00Z", ms: 300 };
const READING = { at: "2026-12-01T03:00:00Z", cpuPercent: 34, ramUsedBytes: 7_300, ramTotalBytes: 16_000, appRamBytes: 500, diskFreeBytes: 212, diskTotalBytes: 256 };

beforeEach(() => {
  deps = buildDeps("fake");
  app = createApp(deps);
  deps.harness!.clock.set("2026-12-01T03:20:00Z");
});

describe("trang Tốc độ (226)", () => {
  it("số đo thật của route và lượt dùng thật hiện ra, không cache; app fake không đọc máy", async () => {
    const an = await account("an");
    await harness("PUT", "/identity/access", { username: "an", tools: [{ tool: "todo" }] });
    expect((await send("POST", "/api/usage", an.cookie, { tool: "todo" })).status).toBe(200);
    expect((await send("GET", "/api/todo/board", an.cookie)).status).toBe(200);
    await harness("GET", "/speed"); // ghi ngay số đang gộp trong RAM
    const res = await send("GET", PAGE, admin());
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const view = (await res.json()) as SpeedOverview;
    expect(view).toMatchObject({ today: "2026-12-01", thresholds: DEFAULTS, app: { over: false }, queue: { over: false, paused: false, waiting: 0, later: 0, failed: 0, longestWaitMs: null }, machine: { recent: { users: 1, together: 1, measuredDays: 0 }, before: null } });
    expect(view.app.days.at(-1)!.requests).toBeGreaterThan(0);
  });

  it("AC-5 hệ đang có sự cố kèm đúng sự cố của trang Lỗi", async () => {
    await account("an");
    await account("binh");
    const failed = { tool: "worklog-assistant", kind: "external", code: "jira_failed", detail: "http" };
    await harness("POST", "/errors", { events: [{ ...failed, username: "an", at: "2026-12-01T03:00:00Z" }, { ...failed, username: "binh", at: "2026-12-01T03:10:00Z" }, { ...failed, code: "github_failed", username: "an", at: "2026-12-01T00:00:00Z", until: "2026-12-01T00:06:00Z" }] });
    await seed({ timings: [{ ...JIRA, times: 91 }, { ...JIRA, outcome: "failed", times: 9 }] });
    const [jira, ...rest] = (await read()).services;
    const errors = (await (await send("GET", "/api/admin/errors", admin())).json()) as ErrorOverview;
    expect(jira).toMatchObject({ service: "jira", attention: true, over: true, now: { from: "2026-12-01T03:00:00.000Z", calls: 100, failed: 9, percent: 9 } });
    expect(jira!.outage).toEqual(errors.outages.find((o) => o.service === "jira"));
    expect(jira!.outage!.people.map((p) => p.username)).toEqual(["an", "binh"]);
    expect(rest).toEqual([]);
  });

  it("AC-8 đổi ngưỡng: tính lại cho mọi admin; sai → 400, ngưỡng cũ giữ nguyên", async () => {
    const boss = await account("sep", "admin");
    await seed({ timings: [{ ...JIRA, times: 91 }, { ...JIRA, outcome: "failed", times: 9 }] });
    expect((await read()).services[0]!.over).toBe(true);
    const next = { slowMs: 3_000, slowPercent: 10, failedPercent: 10, waitMinutes: 30 };
    const saved = await send("PUT", THRESHOLDS, boss.cookie, next);
    expect([saved.status, saved.headers.get("cache-control"), await saved.json()]).toEqual([200, "no-store", next]);
    for (const bad of [{ slowMs: 3_000 }, { ...next, slowMs: 4_000 }, { ...next, waitMinutes: 1.5 }, { ...next, x: 1 }, [], { ...next, slowMs: "x".repeat(300) }]) {
      const res = await send("PUT", THRESHOLDS, admin(), bad);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await read()).toMatchObject({ thresholds: next, services: [{ over: false }] });
  });

  it("AC-9 member 403, chưa đăng nhập 401, không ghi gì", async () => {
    const an = await account("an");
    for (const [cookie, status] of [[an.cookie, 403], [null, 401]] as const) {
      expect((await send("GET", PAGE, cookie)).status).toBe(status);
      expect((await send("PUT", THRESHOLDS, cookie, { ...DEFAULTS, waitMinutes: 60 })).status).toBe(status);
    }
    expect((await read()).thresholds).toEqual(DEFAULTS);
  });
});

describe("harness POST /__test__/speed (226)", () => {
  it("dòng sai thì 400 và không ghi gì; dòng đúng có ở số đo và số của máy; /reset xoá", async () => {
    for (const bad of [{ ...JIRA, tool: "la" }, { ...JIRA, name: "zalo" }, { ...JIRA, kind: "khac" }, { ...JIRA, at: "hôm nay" }, { ...JIRA, ms: -1 }, { ...JIRA, times: 0 }, { ...JIRA, x: 1 }, { ...JIRA, kind: "wait" }]) {
      expect((await seed({ timings: [JIRA, bad], machine: [READING] })).status).toBe(400);
    }
    expect((await seed({ timings: [JIRA], machine: [{ ...READING, cpuPercent: 101 }] })).status).toBe(400);
    expect((await read()).services).toEqual([]);
    expect((await seed({ timings: [JIRA, { ...JIRA, tool: "app", kind: "wait", name: "stall", ms: 2_500 }], machine: [READING, { ...READING, at: "2026-12-01T02:00:00Z", cpuPercent: 10, diskFreeBytes: 230 }] })).status).toBe(200);
    const view = await read();
    expect(view.services[0]!.now).toMatchObject({ calls: 1, averageMs: 300 });
    expect(view.app.days.at(-1)).toMatchObject({ longestStallMs: 2_500, stalls: 1 });
    expect(view.machine.recent).toMatchObject({ measuredDays: 1, cpuPercent: 34, cpuPeakAt: "2026-12-01T03:00:00.000Z", ramBytes: 7_300, diskFreeBytes: 212 });
    await harness("POST", "/reset");
    expect(await read()).toMatchObject({ services: [], machine: { recent: { measuredDays: 0 } } });
  });
});
