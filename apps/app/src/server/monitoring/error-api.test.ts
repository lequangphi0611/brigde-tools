import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import type { ErrorDay, ErrorEvent } from "../../contexts/monitoring/domain/app-error.ts";
import { createApp, createAppWithApiTable } from "../app.ts";
import { CLIENT_ERROR_MAX_BODY_BYTES } from "./error-api.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const KEY = "0123456789abcdef0123456789abcdef";
const TOKEN = "e2e-pat-mai-0123456789abcdefWXYZ";
const TODAY = "2026-12-01";

let deps: Deps;
let app: ReturnType<typeof createApp>;
const send = (method: string, path: string, cookie: string | null, body?: unknown, over: RequestInit = {}) =>
  app.request(path, {
    method,
    headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    ...over,
  });
const log = async () => (await (await app.request("/__test__/errors")).json()) as { events: ErrorEvent[]; days: ErrorDay[] };
/** Chi tiết theo thứ tự xảy ra, bỏ giờ. */
const seen = async () => (await log()).events.reverse().map((e) => [e.userId, e.tool, e.kind, e.code, e.source, e.count]);
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const harness = async (path: string, body: unknown, method = "POST") => {
  const res = await app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
  expect(res.ok, path).toBe(true);
  return (await res.json()) as Record<string, unknown>;
};
async function member(username: string, tools: string[]): Promise<{ id: number; cookie: string }> {
  const { id } = await harness("/identity/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" });
  await harness("/identity/access", { username, tools: tools.map((tool) => (tool === "translator" ? { tool, projects: [] } : { tool })) }, "PUT");
  const { token } = await harness("/identity/sessions", { username });
  return { id: id as number, cookie: `${deps.identity.cookieName}=${token as string}` };
}
const addSticky = (cookie: string, name = "Việc nhà") => send("POST", "/api/todo/stickies", cookie, { name, color: 1, clientKey: KEY });

beforeEach(() => {
  deps = buildDeps("fake");
  app = createApp(deps);
});

describe("lỗi của route (221)", () => {
  it("AC-1 không ghi được DB: lỗi hệ thống của đúng người, tool, route; response như cũ", async () => {
    const an = await member("an", ["todo"]);
    deps.storage.raw.exec("DROP TABLE todo_sticky");
    const res = await addSticky(an.cookie);
    expect([res.status, await res.json()]).toEqual([500, { error: "internal" }]);
    expect(await seen()).toEqual([[an.id, "todo", "system", "internal", "POST /api/todo/stickies", 1]]);
    expect((await log()).days).toEqual([{ day: TODAY, userId: an.id, tool: "todo", kind: "system", code: "internal", count: 1 }]);
  });

  it("AC-1 route hay cổng ném lỗi bất ngờ: ghi mã SQLite nếu có, lỗi vẫn được ném như cũ", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(deps.whatsNew.getUnseen, "execute").mockImplementation(() => {
      throw new Error("nội dung không được ghi");
    });
    expect((await send("GET", "/api/whats-new", admin())).status).toBe(500);
    vi.spyOn(deps.identity.resolveSession, "resolve").mockImplementation(() => {
      throw Object.assign(new Error("locked"), { code: "ERR_SQLITE_ERROR", errcode: 5 });
    });
    expect((await send("GET", "/api/todo/board", admin())).status).toBe(500);
    const rows = await seen();
    expect(rows.map((r) => r.slice(1))).toEqual([
      ["app", "system", "unhandled", "GET /api/whats-new", 1],
      ["todo", "system", "unhandled:sqlite_5", "GET /api/todo/board", 1],
    ]);
    expect(rows[1]![0]).toBeNull();
  });

  it("AC-4 route ghi trả 4xx là lỗi thao tác; GET 4xx, chưa đăng nhập, không có quyền, route công khai không có người thì không ghi", async () => {
    const an = await member("an", ["todo", "worklog-assistant"]);
    expect((await addSticky(an.cookie, "")).status).toBe(400);
    expect((await send("GET", "/api/worklog-assistant/connection", an.cookie)).status).toBe(409);
    expect((await addSticky("")).status).toBe(401);
    expect((await send("GET", "/api/admin/members", an.cookie)).status).toBe(403);
    expect((await send("POST", "/api/session", null, {})).status).toBe(400);
    expect((await addSticky(an.cookie)).ok).toBe(true);
    const rows = await seen();
    expect(rows.map((r) => [r[0], r[1], r[2], r[4], r[5]])).toEqual([[an.id, "todo", "input", "POST /api/todo/stickies", 1]]);
  });

  it("người dùng bỏ request giữa chừng thì không tính, trừ khi app tự hỏng", async () => {
    const gone = AbortSignal.abort();
    expect((await send("POST", "/api/todo/stickies", admin(), { name: "", color: 1, clientKey: KEY }, { signal: gone })).status).toBe(400);
    expect(await seen()).toEqual([]);
    deps.storage.raw.exec("DROP TABLE todo_sticky");
    expect((await send("POST", "/api/todo/stickies", admin(), { name: "A", color: 1, clientKey: KEY }, { signal: gone })).status).toBe(500);
    expect((await seen()).map((r) => r[2])).toEqual(["system"]);
  });

  it("AC-8 không ghi được sổ lỗi: response giữ nguyên", async () => {
    deps.storage.raw.exec("DROP TABLE error_event; DROP TABLE error_day");
    const res = await addSticky(admin(), "");
    expect(res.status).toBe(400);
  });

  it("reset xoá sổ lỗi và cả lỗi đang chờ ghi", async () => {
    await addSticky(admin(), "");
    await app.request("/__test__/reset", { method: "POST" });
    expect(await log()).toEqual({ events: [], days: [] });
  });
});

describe("hệ ngoài hỏng (221)", () => {
  async function connectJira(cookie: string) {
    expect((await send("PUT", "/api/worklog-assistant/admin/jira", admin(), { baseUrl: "https://jira.example.test" })).status).toBe(200);
    await harness("/worklog-assistant/jira/myself", { token: TOKEN, user: { key: "u1", name: "u1" } });
    expect((await send("PUT", "/api/worklog-assistant/connection", cookie, { token: TOKEN })).status).toBe(200);
  }

  it("AC-2 Jira hết giờ lúc đọc worklog: một lỗi của Jira, không ghi hai lần cho cùng response", async () => {
    const an = await member("an", ["worklog-assistant"]);
    await connectJira(an.cookie);
    await harness("/worklog-assistant/jira/worklogs", { token: TOKEN, unreachable: "timeout" });
    expect((await send("GET", "/api/worklog-assistant/worklogs", an.cookie)).status).toBe(422);
    expect(await seen()).toEqual([[an.id, "worklog-assistant", "external", "jira_failed:timeout", "GET /api/worklog-assistant/worklogs", 1]]);
  });

  it("AC-2 Jira hỏng mà route vẫn trả 200 (kiểm kết nối) cũng được ghi; token bị từ chối thì không phải Jira hỏng", async () => {
    const an = await member("an", ["worklog-assistant"]);
    await connectJira(an.cookie);
    await harness("/worklog-assistant/jira/myself", { token: TOKEN, status: 503 });
    expect((await send("POST", "/api/worklog-assistant/connection/check", an.cookie, {})).status).toBe(200);
    expect(await seen()).toEqual([[an.id, "worklog-assistant", "external", "jira_failed:http_503", "POST /api/worklog-assistant/connection/check", 1]]);
    await harness("/worklog-assistant/jira/myself", { token: TOKEN, status: 401 });
    expect((await send("PUT", "/api/worklog-assistant/connection", an.cookie, { token: TOKEN })).status).toBe(422);
    expect((await seen()).slice(1)).toEqual([[an.id, "worklog-assistant", "input", "jira_check_failed:unauthorized", "PUT /api/worklog-assistant/connection", 1]]);
  });

  it("AC-2 GitHub lỗi: lúc quét board thì không của ai, lúc người dùng thêm board thì của người đó", async () => {
    await harness("/github/failures", { count: 1, reason: "network" });
    await harness("/poll", {});
    await harness("/github/failures", { count: 1, reason: "timeout" });
    expect((await send("POST", "/api/projects/inspect", admin(), { url: "https://ghes.example/orgs/fake/projects/9" })).status).toBe(502);
    const rows = await seen();
    expect(rows.map((r) => r.slice(1))).toEqual([
      ["translator", "external", "github_failed:network", "poll", 1],
      ["translator", "external", "github_failed:timeout", "POST /api/projects/inspect", 1],
    ]);
    expect([rows[0]![0], typeof rows[1]![0]]).toEqual([null, "number"]);
  });
});

describe("việc chạy nền (221)", () => {
  it("AC-2 AI không trả lời lúc app tự dịch: lỗi của AI, không của ai", async () => {
    const issue = { nodeId: "I_A", repo: "acme/web", number: 12, url: "https://ghes.example/acme/web/issues/12", title: "題名", body: "本文", assignees: [], updatedAt: "2026-11-20T10:00:00Z" };
    await harness("/github/issues", []);
    await harness("/poll", {});
    await harness("/github/issues", [issue]);
    await harness("/poll", {});
    await harness("/translator/failures", { count: 1, reason: "process_failed", detail: "rate_limited" });
    await harness("/translate", {});
    expect(await seen()).toEqual([[null, "translator", "external", "ai_failed:rate_limited", "translate", 1]]);
  });
});

describe("POST /api/client-errors (221)", () => {
  const AT = "tool-todo-Ab3_x-9Z.js:12:3456";
  const report = (cookie: string | null, body: unknown = { tool: "todo", code: "render_failed", at: AT }) => send("POST", "/api/client-errors", cookie, body);

  it("AC-5 ghi lỗi trang web của người gọi; không có vị trí vẫn nhận; nhận cả khu Tài khoản và Quản trị", async () => {
    const an = await member("an", ["todo"]);
    const res = await report(an.cookie);
    expect([res.status, res.headers.get("cache-control"), await res.json()]).toEqual([200, "no-store", { ok: true }]);
    for (const [tool, code] of [["app", "script_error"], ["admin", "promise_rejected"], ["slack-catchup", "asset_failed"]]) expect((await report(an.cookie, { tool, code })).status).toBe(200);
    expect(await seen()).toEqual([
      [an.id, "todo", "web", "render_failed", AT, 1],
      [an.id, "app", "web", "script_error", "web", 1],
      [an.id, "admin", "web", "promise_rejected", "web", 1],
      [an.id, "slack-catchup", "web", "asset_failed", "web", 1],
    ]);
  });

  it("AC-5 thân sai → 400 và không ghi gì, kể cả chính lỗi 400 này; chưa đăng nhập → 401", async () => {
    const ok = { tool: "todo", code: "render_failed" };
    const bad = [
      { ...ok, tool: "khong-co" }, { ...ok, code: "loi khac" }, { tool: "todo" }, { ...ok, message: "nội dung" }, { ...ok, userId: 1 }, "{",
      { ...ok, at: "TypeError: x is undefined" }, { ...ok, at: "https://bridge/assets/index-Ab3_x-9Z.js:1:2" }, { ...ok, at: "index.js:1:2" }, { ...ok, at: `${AT}\nthêm` },
      { ...ok, at: `${"a".repeat(CLIENT_ERROR_MAX_BODY_BYTES)}-Ab3_x-9Z.js:1:2` },
    ];
    for (const body of bad) {
      const res = await report(admin(), body);
      expect([body, res.status, await res.json()]).toEqual([body, 400, { error: "invalid_input" }]);
    }
    expect((await report(null)).status).toBe(401);
    expect(await log()).toEqual({ events: [], days: [] });
  });

  it("không phát tín hiệu đẩy, không kiểm lại kết nối, không tính là lượt dùng", async () => {
    const signal = vi.spyOn(deps.pushHub, "signal");
    const revalidate = vi.spyOn(deps.pushHub, "revalidate");
    expect((await report(admin())).status).toBe(200);
    expect([signal.mock.calls, revalidate.mock.calls]).toEqual([[], []]);
    expect(await (await app.request("/__test__/usage")).json()).toEqual({ days: [], peaks: [] });
  });

  it("route khai đúng metadata", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.filter((r) => r.path === "/api/client-errors")).toEqual([{ method: "POST", path: "/api/client-errors", tool: "app", access: "self", maxBodyBytes: CLIENT_ERROR_MAX_BODY_BYTES }]);
  });
});
