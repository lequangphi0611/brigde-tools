import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import type { Attention } from "../../contexts/monitoring/application/attention.ts";
import type { ErrorOverview } from "../../contexts/monitoring/application/error-overview.ts";
import type { SpeedOverview } from "../../contexts/monitoring/application/speed-overview.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const PAGE = "/api/admin/attention";
const COUNT = "/api/admin/attention/count";
let deps: Deps;
let app: ReturnType<typeof createApp>;

const get = (path: string, cookie: string | null) => app.request(path, { headers: cookie ? { cookie } : {} });
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const harness = async (method: string, path: string, body?: unknown): Promise<unknown> => {
  const res = await app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  expect(res.status, path).toBeLessThan(300);
  return res.json();
};
async function member(username: string): Promise<string> {
  await harness("POST", "/identity/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" });
  const { token } = (await harness("POST", "/identity/sessions", { username })) as { token: string };
  return `${deps.identity.cookieName}=${token}`;
}
const open = async (): Promise<Attention> => (await (await get(PAGE, admin())).json()) as Attention;
const counts = async (): Promise<unknown> => (await get(COUNT, admin())).json();
const check = () => harness("POST", "/attention/check");
const toasts = async () => (await harness("GET", "/toasts")) as { title: string; body: string; openUrl: string }[];

/** 11:20 VN: Jira hỏng với hai người từ 10:40 tới 11:15, 6 trong 10 lần gọi không được. */
async function breakJira(): Promise<void> {
  const failed = { tool: "worklog-assistant", kind: "external", code: "jira_failed", detail: "http" };
  await harness("POST", "/errors", { events: [{ ...failed, username: "an", at: "2026-12-01T03:40:00Z" }, { ...failed, username: "binh", at: "2026-12-01T04:15:00Z" }] });
  const call = { tool: "worklog-assistant", kind: "external", name: "jira", at: "2026-12-01T04:05:00Z", ms: 300 };
  await harness("POST", "/speed", { timings: [{ ...call, times: 4 }, { ...call, outcome: "failed", times: 6 }] });
}

beforeEach(async () => {
  deps = buildDeps("fake");
  app = createApp(deps);
  deps.harness!.clock.set("2026-12-01T04:20:00Z");
  await member("an");
  await member("binh");
});

describe("trang Cần xử lý (227)", () => {
  it("AC-1, AC-6 gom từ số liệu thật của các trang kia, không cache; số ở menu khớp", async () => {
    expect(await open()).toEqual({ today: "2026-12-01", checkedAt: "2026-12-01T04:20:00.000Z", count: 0, severe: 0, items: [] });
    await breakJira();
    await harness("POST", "/backup-status", { reason: "busy", lastGoodAt: "2026-12-01T00:00:00Z", folder: "C:\\bi-mat" });
    const tokenRejected = { tool: "worklog-assistant", kind: "input", code: "worklog_refused", username: "an" };
    await harness("POST", "/errors", { events: [{ ...tokenRejected, at: "2026-12-01T01:00:00Z", count: 3 }] });
    const res = await get(PAGE, admin());
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const text = await res.text();
    expect(text).not.toContain("bi-mat");
    const view = JSON.parse(text) as Attention;
    expect(view.items.map((i) => [i.id, i.level])).toEqual([["service:jira", "now"], ["backup", "look"], ["stuck:worklog-assistant:worklog_refused", "look"]]);
    const speed = (await (await get("/api/admin/speed", admin())).json()) as SpeedOverview;
    expect(view.items[0]).toMatchObject({ service: "jira", outage: speed.services[0]!.outage });
    const count = await get(COUNT, admin());
    expect([count.status, count.headers.get("cache-control"), await count.json()]).toEqual([200, "no-store", { count: 3, severe: 1 }]);
  });

  it("AC-2 chỉ một người gặp Jira hỏng, người kia nhập sai trùng giờ: chưa phải việc nặng, không thông báo", async () => {
    const row = { tool: "worklog-assistant", at: "2026-12-01T03:40:00Z", until: "2026-12-01T04:15:00Z", count: 6 };
    await harness("POST", "/errors", { events: [{ ...row, kind: "external", code: "jira_failed", detail: "timeout", username: "an" }, { tool: row.tool, kind: "input", code: "invalid_input", username: "binh", at: "2026-12-01T04:00:00Z" }] });
    await harness("POST", "/speed", { timings: [{ tool: row.tool, kind: "external", name: "jira", at: "2026-12-01T04:05:00Z", ms: 300, outcome: "failed", times: 6 }] });
    const [jira] = (await open()).items;
    expect(jira).toMatchObject({ kind: "service", level: "look", outage: { directPeople: 1, people: [{ username: "an" }, { username: "binh" }] } });
    expect(await check()).toEqual({ notified: 0 });
  });

  it("AC-1 tài khoản GitHub chung thiếu quyền lúc người dùng bấm: cả trang Lỗi và trang này nói là GitHub, không phải lỗi của app hay người bị kẹt", async () => {
    for (const at of ["2026-12-01T04:20:00Z", "2026-12-01T04:32:00Z", "2026-12-01T04:44:00Z"]) {
      deps.harness!.clock.set(at);
      await harness("POST", "/github/failures", { count: 1, reason: "scope_missing" });
      const body = JSON.stringify({ url: "https://ghes.example/orgs/fake/projects/9" });
      expect((await app.request("/api/projects/inspect", { method: "POST", headers: { ...JSON_HEADERS, cookie: admin() }, body })).status).toBe(502);
    }
    await harness("GET", "/errors"); // ghi ngay các lỗi đang chờ
    const errors = (await (await get("/api/admin/errors", admin())).json()) as ErrorOverview;
    expect(errors.sources.filter((s) => s.today > 0).map((s) => [s.source, s.today])).toEqual([["github", 3]]);
    expect(errors.repeated).toEqual([]);
    expect(errors.outages).toMatchObject([{ service: "github", codes: [{ code: "github_failed:scope_missing", count: 3 }] }]);
    expect((await open()).items.map((i) => [i.id, i.level])).toEqual([["service:github", "look"]]);
  });

  it("AC-9 member 403, chưa đăng nhập 401", async () => {
    const an = await member("cam");
    for (const path of [PAGE, COUNT]) expect([(await get(path, an)).status, (await get(path, null)).status]).toEqual([403, 401]);
  });

  it("AC-7 thông báo đi qua đúng bộ gửi của máy, mở trang trên localhost, một lần; /reset quên hết", async () => {
    await breakJira();
    expect([await counts(), await check(), await check()]).toEqual([{ count: 1, severe: 1 }, { notified: 1 }, { notified: 0 }]);
    expect(await toasts()).toEqual([{ title: "Jira lỗi từ 10:40", body: "2 người bị ảnh hưởng, lần lỗi gần nhất lúc 11:15.", openUrl: `${deps.addresses.local()}/admin/attention` }]);
    await harness("POST", "/reset");
    deps.harness!.clock.set("2026-12-01T04:20:00Z");
    expect(await check()).toEqual({ notified: 0 });
    await member("an");
    await member("binh");
    await breakJira();
    expect(await check()).toEqual({ notified: 1 });
  });
});
