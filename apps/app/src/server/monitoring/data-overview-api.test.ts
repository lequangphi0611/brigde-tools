import { beforeEach, describe, expect, it } from "vitest";
import type { Attention } from "../../contexts/monitoring/application/attention.ts";
import type { DataOverview } from "../../contexts/monitoring/application/data-overview.ts";
import type { SpeedOverview } from "../../contexts/monitoring/application/speed-overview.ts";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const MB = 1024 ** 2;
const READING = { cpuPercent: 10, ramUsedBytes: 1, ramTotalBytes: 2, appRamBytes: 1, diskFreeBytes: 212 * 1024 ** 3, diskTotalBytes: 256 * 1024 ** 3 };
let deps: Deps;
let app: ReturnType<typeof createApp>;

const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(path, { method, headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const harness = (path: string, body: unknown, method = "POST") => app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
async function member(username: string, tools: unknown[]): Promise<string> {
  await harness("/identity/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" });
  expect((await harness("/identity/access", { username, tools }, "PUT")).ok).toBe(true);
  const { token } = (await (await harness("/identity/sessions", { username })).json()) as { token: string };
  return `${deps.identity.cookieName}=${token}`;
}
const opened = async (cookie: string, body: object) => {
  const res = await send("POST", "/api/usage", cookie, body);
  return [res.status, await res.json()];
};
const OK = [200, { ok: true }];
const marks = () => (deps.storage.raw.prepare("SELECT project_id p, day FROM project_open_day ORDER BY day, p").all() as { p: string; day: string }[]).map((r) => `${r.day} ${r.p}`);
const read = async <T = DataOverview>(path = "/api/admin/data"): Promise<T> => (await (await send("GET", path, admin())).json()) as T;
const at = (day: string) => deps.harness!.clock.set(`${day}T03:00:00Z`);

beforeEach(async () => {
  deps = buildDeps("fake");
  app = createApp(deps);
  at("2026-12-01");
  await harness("/projects", { projects: [{ owner: "fake", number: 1 }, { owner: "fake", number: 2 }] });
});

describe("POST /api/usage kèm board (228)", () => {
  it("AC-4 board đang xem, board theo số, issue; lượt mở vẫn đếm như cũ", async () => {
    await harness("/github/board", { project: { owner: "fake", number: 2 }, title: "Portal cũ", issues: [] });
    const an = await member("an", [{ tool: "translator", projects: ["org:fake/2"] }]);
    expect(await opened(an, { tool: "translator", board: "viewing" })).toEqual(OK);
    expect(marks()).toEqual(["2026-12-01 org:fake/2"]);
    expect(await opened(admin(), { tool: "translator", board: 1 })).toEqual(OK);
    expect(marks()).toEqual(["2026-12-01 org:fake/1", "2026-12-01 org:fake/2"]);
    const usage = (await (await app.request("/__test__/usage")).json()) as { days: { tool: string; opens: number }[] };
    expect(usage.days.map((d) => [d.tool, d.opens])).toEqual([["translator", 1], ["translator", 1]]);
  });

  it("AC-5 ngoài phạm vi, không được cấp tool, không có thật: 200 như nhau và không ghi", async () => {
    const an = await member("an", [{ tool: "translator", projects: ["org:fake/2"] }]);
    const binh = await member("binh", [{ tool: "todo" }]);
    for (const [cookie, body] of [[an, { board: 1 }], [an, { board: 99 }], [an, { issue: "khong-co" }], [binh, { board: 1 }], [binh, { board: "viewing" }]] as const) {
      expect(await opened(cookie, { tool: "translator", ...body })).toEqual(OK);
    }
    expect(marks()).toEqual([]);
  });

  it("AC-5 tool không có board, số board sai, issue dài hay rỗng: 400, không đếm lượt mở", async () => {
    for (const body of [{ tool: "todo", board: "viewing" }, { tool: "todo", issue: "A" }, { tool: "translator", board: 0 }, { tool: "translator", board: 1.5 }, { tool: "translator", board: "1" }, { tool: "translator", issue: "" }, { tool: "translator", issue: "x".repeat(151) }, { tool: "translator", board: null }]) {
      expect([body, ...(await opened(admin(), body))]).toEqual([body, 400, { error: "invalid_input" }]);
    }
    expect(await opened(admin(), { tool: "translator", issue: "x".repeat(150) })).toEqual(OK);
    expect(deps.storage.raw.prepare("SELECT opens FROM usage_day").all()).toEqual([{ opens: 1 }]);
  });

  it("AC-5 không ghi được dấu thì vẫn 200 và lượt mở vẫn đếm", async () => {
    deps.storage.raw.exec("DROP TABLE project_open_day");
    expect(await opened(admin(), { tool: "translator", board: 1 })).toEqual(OK);
    expect(deps.storage.raw.prepare("SELECT opens FROM usage_day").all()).toEqual([{ opens: 1 }]);
  });
});

describe("GET /api/admin/data (228)", () => {
  it("AC-1 đủ loại, cộng lại bằng tổng, không cache; app fake không đọc máy và không có thư mục sao lưu", async () => {
    const res = await send("GET", "/api/admin/data", admin());
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const view = (await res.json()) as DataOverview;
    expect(view).toMatchObject({ today: "2026-12-01", growth: null, disk: null, backups: null, monthsLeft: null, tight: false, boards: { countedSince: null, idleAfterDays: 30, idle: [] } });
    expect(view.kinds!.map((k) => k.kind).sort()).toEqual(["free", "issue_content", "issue_list", "issue_translation", "metrics", "other", "personal", "translation_cache"]);
    expect(view.kinds!.reduce((n, k) => n + k.bytes, 0)).toBe(view.totalBytes);
    expect(view.kinds!.find((k) => k.kind === "metrics")!.bytes).toBeGreaterThan(0);
  });

  it("AC-2, AC-3 tốc độ tăng từ số của máy", async () => {
    const machine = Array.from({ length: 30 }, (_, i) => ({ ...READING, at: new Date(Date.parse("2026-11-02T03:00:00Z") + i * 86_400_000).toISOString(), dbBytes: (10 + i) * MB }));
    await harness("/speed", { machine });
    expect(await read()).toMatchObject({ growth: { from: "2026-11-03", to: "2026-11-30", perMonthBytes: 30 * MB }, disk: { freeBytes: READING.diskFreeBytes, totalBytes: READING.diskTotalBytes }, monthsLeft: 7_065, tight: false });
  });

  it("AC-6 – AC-9 board không ai mở: có ở cả ba trang, không đổi số ở menu; mở lại thì hết", async () => {
    const issue = { nodeId: "I_9", repo: "acme/web", number: 9, url: "https://ghes.example/acme/web/issues/9", title: "件名", body: "本文", updatedAt: "2026-12-01T02:00:00Z", assignees: [] };
    await harness("/poll", {});
    expect((await harness("/github/board", { project: { owner: "fake", number: 2 }, title: "Portal cũ", issues: [issue] })).status).toBe(200);
    expect((await harness("/poll", {})).status).toBe(200);
    await member("an", [{ tool: "translator", projects: ["org:fake/2"] }]);
    await opened(admin(), { tool: "translator", board: 1 });
    await opened(admin(), { tool: "translator", issue: "I_9" });
    expect(marks()).toEqual(["2026-12-01 org:fake/1", "2026-12-01 org:fake/2"]);
    at("2026-12-30");
    await opened(admin(), { tool: "translator", board: 1 });
    expect((await read()).boards.idle).toEqual([]);

    at("2026-12-31");
    const { boards } = await read();
    expect(boards).toMatchObject({ countedSince: "2026-12-01", idle: [{ seq: 2, title: "Portal cũ", owner: "fake", number: 2, removable: false, lastOpenedOn: "2026-12-01", idleDays: 30, issues: 1, members: ["an"] }] });
    expect(boards.idle[0]!.bytes).toBeGreaterThanOrEqual(new TextEncoder().encode("件名本文").length);
    const speed = await read<SpeedOverview>("/api/admin/speed");
    expect([speed.queue.waiting, speed.queue.idleBoards]).toEqual([1, [{ seq: 2, title: "Portal cũ", idleDays: 30, waiting: 1 }]]);
    const attention = await read<Attention>("/api/admin/attention");
    expect(attention.items.find((i) => i.kind === "idle_board")).toEqual({ id: "idle_board", kind: "idle_board", level: "info", idleAfterDays: 30, boards: [{ seq: 2, title: "Portal cũ", owner: "fake", number: 2, lastOpenedOn: "2026-12-01", idleDays: 30 }] });
    expect(attention.count).toBe(attention.items.filter((i) => i.level !== "info").length);

    await opened(admin(), { tool: "translator", issue: "I_9" });
    expect((await read()).boards.idle).toEqual([]);
    expect((await read<SpeedOverview>("/api/admin/speed")).queue.idleBoards).toEqual([]);
    expect((await read<Attention>("/api/admin/attention")).items.some((i) => i.kind === "idle_board")).toBe(false);
  });

  it("AC-10 member 403, chưa đăng nhập 401", async () => {
    const an = await member("an", [{ tool: "translator", projects: ["org:fake/2"] }]);
    expect([(await send("GET", "/api/admin/data", an)).status, (await send("GET", "/api/admin/data", null)).status]).toEqual([403, 401]);
  });
});
