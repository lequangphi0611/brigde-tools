import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp, createAppWithApiTable } from "../app.ts";
import { USAGE_TOOLS } from "../tool-catalog.ts";
import { USAGE_MAX_BODY_BYTES } from "./usage-api.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const KEY = "0123456789abcdef0123456789abcdef";
interface Counts {
  days: { day: string; userId: number; tool: string; opens: number; actions: number }[];
  peaks: { day: string; users: number; at: string }[];
}

let deps: Deps;
let app: ReturnType<typeof createApp>;
const send = (method: string, path: string, cookie: string | null, body?: unknown, headers: Record<string, string> = JSON_HEADERS) =>
  app.request(path, {
    method,
    headers: { ...(body === undefined ? {} : headers), ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const opened = (cookie: string | null, body: unknown = { tool: "todo" }) => send("POST", "/api/usage", cookie, body);
const counts = async (): Promise<Counts> => (await (await app.request("/__test__/usage")).json()) as Counts;
const rows = async () => (await counts()).days.map((d) => [d.userId, d.tool, d.opens, d.actions]);
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;

async function member(username: string, tools: string[]): Promise<{ id: number; cookie: string }> {
  const post = (path: string, body: unknown, method = "POST") => app.request(`/__test__/identity${path}`, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
  const { id } = (await (await post("/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" })).json()) as { id: number };
  const granted = await post("/access", { username, tools: tools.map((tool) => (tool === "translator" ? { tool, projects: [] } : { tool })) }, "PUT");
  expect(granted.ok).toBe(true);
  const { token } = (await (await post("/sessions", { username })).json()) as { token: string };
  return { id, cookie: `${deps.identity.cookieName}=${token}` };
}

beforeEach(() => {
  deps = buildDeps("fake");
  app = createApp(deps);
});

describe("POST /api/usage (220)", () => {
  it("AC-1 đếm lượt mở theo người gọi; harness đọc được, reset xoá", async () => {
    const an = await member("an", ["todo", "translator"]);
    const binh = await member("binh", ["todo"]);
    const res = await opened(an.cookie);
    expect([res.status, res.headers.get("cache-control"), await res.json()]).toEqual([200, "no-store", { ok: true }]);
    await opened(an.cookie);
    await opened(an.cookie, { tool: "translator" });
    await opened(binh.cookie);
    expect(await counts()).toEqual({
      days: [
        { day: "2026-12-01", userId: an.id, tool: "todo", opens: 2, actions: 0 },
        { day: "2026-12-01", userId: an.id, tool: "translator", opens: 1, actions: 0 },
        { day: "2026-12-01", userId: binh.id, tool: "todo", opens: 1, actions: 0 },
      ],
      peaks: [{ day: "2026-12-01", users: 2, at: "2026-12-01T03:00:00.000Z" }],
    });
    await app.request("/__test__/reset", { method: "POST" });
    expect(await counts()).toEqual({ days: [], peaks: [] });
    await opened(admin());
    expect((await counts()).peaks.map((p) => p.users)).toEqual([1]);
  });

  it("AC-4 id lạ, `app`, `admin`, trường thừa, thân sai hay quá dài → 400; tool không được cấp → 200; đều không ghi gì", async () => {
    const an = await member("an", ["todo"]);
    for (const body of [{ tool: "khong-co" }, { tool: "app" }, { tool: "admin" }, {}, { tool: 1 }, { tool: "todo", userId: 1 }, "{", { tool: "x".repeat(USAGE_MAX_BODY_BYTES) }]) {
      const res = await opened(an.cookie, body);
      expect([body, res.status, await res.json()]).toEqual([body, 400, { error: "invalid_input" }]);
    }
    const denied = await opened(an.cookie, { tool: "worklog-assistant" });
    expect([denied.status, await denied.json()]).toEqual([200, { ok: true }]);
    expect((await opened(an.cookie, { tool: "slack-catchup" })).status).toBe(200);
    expect((await opened(null)).status).toBe(401);
    expect((await send("POST", "/api/usage", an.cookie, "{}", { "content-type": "text/plain" })).status).toBe(415);
    expect(await counts()).toEqual({ days: [], peaks: [] });
  });

  it("AC-8 không phát tín hiệu đẩy, không kiểm lại kết nối", async () => {
    const signal = vi.spyOn(deps.pushHub, "signal");
    const revalidate = vi.spyOn(deps.pushHub, "revalidate");
    expect((await opened(admin())).status).toBe(200);
    expect([signal.mock.calls, revalidate.mock.calls]).toEqual([[], []]);
  });

  it("route khai đúng metadata; tool có đo không gồm app và khu Quản trị", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.filter((r) => r.path === "/api/usage")).toEqual([{ method: "POST", path: "/api/usage", tool: "app", access: "self", maxBodyBytes: 256 }]);
    expect(USAGE_TOOLS).toEqual(["translator", "worklog-assistant", "todo", "slack-catchup"]);
  });
});

describe("đếm lượt thao tác (220)", () => {
  const addSticky = (cookie: string, name = "Việc nhà") => send("POST", "/api/todo/stickies", cookie, { name, color: 1, clientKey: KEY });

  it("AC-2 route ghi 2xx của tool cộng một lượt thao tác", async () => {
    const an = await member("an", ["todo"]);
    await opened(an.cookie);
    expect((await addSticky(an.cookie)).ok).toBe(true);
    expect(await rows()).toEqual([[an.id, "todo", 1, 1]]);
  });

  it("AC-3 GET, route ghi lỗi, route của app và admin không đếm", async () => {
    const an = await member("an", ["todo"]);
    expect((await send("GET", "/api/todo/board", an.cookie)).status).toBe(200);
    expect((await addSticky(an.cookie, "")).status).toBe(400);
    expect((await send("PUT", "/api/whats-new/seen", an.cookie, { batchIds: ["2026-12-20-a"] })).status).toBe(200);
    expect((await send("PUT", "/api/admin/ai-settings/provider", admin(), { provider: "claude-cli" })).status).toBe(200);
    expect(await rows()).toEqual([]);
  });

  it("AC-3 route web tự gọi không đếm: chọn project đang xem trả 2xx mà không có lượt nào", async () => {
    expect((await send("PUT", "/api/viewing-project", admin(), { project: 1 })).status).toBe(200);
    expect(await rows()).toEqual([]);
  });

  it("AC-3 danh sách route ghi không tính là thao tác", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.filter((r) => r.notUserAction).map((r) => `${r.method} ${r.path}`)).toEqual([
      "POST /api/issues/:id/read",
      "PUT /api/issues/:id/read",
      "POST /api/status/checks",
      "PUT /api/projects/member-owners",
      "PUT /api/projects/manage/seen",
      "DELETE /api/projects/:seq",
      "POST /api/projects/:seq/close-rule/inspect",
      "PUT /api/projects/:seq/close-rule",
      "PUT /api/projects/:seq/restricted",
      "PUT /api/projects/:seq/scan",
      "PUT /api/viewing-project",
      "PUT /api/issue-cleanup",
      "PUT /api/worklog-assistant/admin/jira",
      "POST /api/worklog-assistant/admin/jira/check",
      "DELETE /api/worklog-assistant/admin/links/:userId",
      "PUT /api/slack-catchup/admin/domain",
      "POST /api/slack-catchup/admin/workspaces",
      "DELETE /api/slack-catchup/admin/workspaces/:id",
      "PUT /api/slack-catchup/admin/gateway-confirmation",
    ]);
  });

  it("AC-7 không ghi được số đo: sticky vẫn được thêm, báo mở vẫn 200", async () => {
    deps.storage.raw.exec("DROP TABLE usage_day");
    expect((await addSticky(admin())).ok).toBe(true);
    expect((await opened(admin())).status).toBe(200);
    const board = await (await send("GET", "/api/todo/board", admin())).text();
    expect(board).toContain("Việc nhà");
  });
});
