import http from "node:http";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import type { ErrorDay, ErrorEvent } from "../../contexts/monitoring/domain/app-error.ts";
import { createApp, createAppWithApiTable } from "../app.ts";
import type { AppError } from "../../contexts/monitoring/domain/app-error.ts";
import type { ErrorReport, ErrorReporter } from "../../shared/ports/error-reporter.port.ts";
import { createApiRouter } from "../api-route.ts";
import { setCurrentUser } from "../identity/current-user.ts";
import { CLIENT_ERROR_MAX_BODY_BYTES, createErrorWatch } from "./error-api.ts";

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

  it("AC-2 tài khoản GitHub chung thiếu quyền: người dùng bấm hay lúc quét đều là lỗi của GitHub, cùng một mã", async () => {
    await harness("/github/failures", { count: 1, reason: "scope_missing" });
    await harness("/poll", {});
    await harness("/github/failures", { count: 1, reason: "scope_missing" });
    const res = await send("POST", "/api/projects/inspect", admin(), { url: "https://ghes.example/orgs/fake/projects/9" });
    expect([res.status, await res.json()]).toEqual([502, { error: "github_failed", reason: "scope_missing" }]);
    expect((await seen()).map((r) => r.slice(1))).toEqual([
      ["translator", "external", "github_failed:scope_missing", "poll", 1],
      ["translator", "external", "github_failed:scope_missing", "POST /api/projects/inspect", 1],
    ]);
  });
});

describe("log lô lên Jira (221)", () => {
  it("AC-3 route trả 200: dòng Jira từ chối là lỗi thao tác, Jira mất mạng là lỗi của Jira; mỗi lỗi một lần dù nhiều dòng cùng gặp", async () => {
    const an = await member("an", ["worklog-assistant"]);
    expect((await send("PUT", "/api/worklog-assistant/admin/jira", admin(), { baseUrl: "https://jira.example.test" })).status).toBe(200);
    await harness("/worklog-assistant/jira/myself", { token: TOKEN, user: { key: "u1", name: "u1" } });
    expect((await send("PUT", "/api/worklog-assistant/connection", an.cookie, { token: TOKEN })).status).toBe(200);
    await harness("/worklog-assistant/jira/issues", { token: TOKEN, issues: [{ key: "SM-1" }] });
    const row = { id: null, logTicket: "SM-1", workRef: null, durationMinutes: 30, description: "Sửa form" };
    const saved = (await (await send("PUT", `/api/worklog-assistant/drafts/${TODAY}`, an.cookie, { baseVersion: 0, entries: [row, row, row] })).json()) as { version: number; entries: { id: number }[] };
    await harness("/worklog-assistant/jira/writes", { token: TOKEN, steps: [{ status: 400, errorMessages: ["Kỳ này đã khoá"] }, { status: 400, errorMessages: ["Kỳ này đã khoá"] }, { unreachable: "network" }] });
    const res = await send("POST", "/api/worklog-assistant/log-batch", an.cookie, { days: [{ date: TODAY, version: saved.version }], entryIds: saved.entries.map((e) => e.id) });
    expect([res.status, ((await res.json()) as { results: { status: string }[] }).results.map((r) => r.status)]).toEqual([200, ["failed", "failed", "uncertain"]]);
    const source = "POST /api/worklog-assistant/log-batch";
    expect(await seen()).toEqual([
      [an.id, "worklog-assistant", "input", "worklog_refused:rejected", source, 1],
      [an.id, "worklog-assistant", "external", "jira_failed:network", source, 1],
    ]);
    expect(JSON.stringify(await log())).not.toMatch(/khoá|SM-1|Sửa form/);
  });
});

describe("createErrorWatch: response và lỗi tự báo của cùng một request (221)", () => {
  /** Một route `POST /api/x` của tool Todo: tự báo `reports` rồi trả `status` + `body`. */
  function watched(reports: readonly ErrorReport[], status: 400 | 409 | 500 | 502, body: object) {
    const recorded: AppError[] = [];
    const hono = new Hono();
    const watch = createErrorWatch({ record: { record: (e) => void recorded.push(e) }, sqliteCodeOf: () => undefined });
    const api = createApiRouter(hono, { around: watch.around });
    const reporter: ErrorReporter = watch.reporter;
    api.route("POST", "/api/x", { tool: "todo", access: "self", maxBodyBytes: 1000 }, (c) => {
      setCurrentUser(c, { userId: 7 } as Parameters<typeof setCurrentUser>[1]);
      for (const r of reports) reporter.report(r);
      return c.json(body, status);
    });
    return { hono, codes: () => recorded.map((e) => `${e.kind} ${e.code}`) };
  }
  const jira: ErrorReport = { kind: "external", tool: "todo", code: "jira_failed", detail: "timeout" };
  const run = async (reports: readonly ErrorReport[], status: 400 | 409 | 500 | 502, body: object) => {
    const w = watched(reports, status, body);
    await w.hono.request("/api/x", { method: "POST", headers: JSON_HEADERS, body: "{}" });
    return w.codes();
  };

  it("206: việc nền chạy trong `within` thì lỗi thuộc về người và chỗ đã khai, mỗi lỗi như nhau một lần; lần chạy sau tính lại", async () => {
    const recorded: AppError[] = [];
    const watch = createErrorWatch({ record: { record: (e) => void recorded.push(e) }, sqliteCodeOf: () => undefined });
    const round = () =>
      watch.within({ source: "auto-log", userId: 7 }, async () => {
        watch.reporter.report(jira);
        await Promise.resolve();
        watch.reporter.report(jira);
        watch.reporter.report({ kind: "input", tool: "todo", code: "worklog_refused", detail: "rejected", userId: 7 });
        return "xong";
      });
    expect(await round()).toBe("xong");
    const once = [
      { userId: 7, tool: "todo", kind: "external", code: "jira_failed:timeout", source: "auto-log" },
      { userId: 7, tool: "todo", kind: "input", code: "worklog_refused:rejected", source: "auto-log" },
    ];
    expect(recorded).toEqual(once);
    await round();
    expect(recorded).toEqual([...once, ...once]);
  });

  it("cùng hệ ngoài thì không ghi lại; hệ ngoài khác hỏng trong cùng request thì ghi cả hai", async () => {
    expect(await run([jira], 502, { error: "jira_read_failed", read: { kind: "unreachable", reason: "timeout" } })).toEqual(["external jira_failed:timeout"]);
    expect(await run([jira], 502, { error: "ai_failed", reason: "bad_output" })).toEqual(["external jira_failed:timeout", "external ai_failed:bad_output"]);
  });

  it("nơi tự báo biết rõ hơn response: `ai_failed` do giới hạn của app vẫn là lỗi hệ thống", async () => {
    expect(await run([{ kind: "system", tool: "todo", code: "ai_failed", detail: "drafts_too_large" }], 502, { error: "ai_failed", reason: "failed" })).toEqual(["system ai_failed:drafts_too_large"]);
  });

  it("người dùng bị từ chối vì hệ ngoài hỏng thì không phải lỗi thao tác; app tự hỏng thì luôn ghi", async () => {
    expect(await run([jira], 409, { error: "selection_invalid" })).toEqual(["external jira_failed:timeout"]);
    expect(await run([jira], 500, { error: "internal" })).toEqual(["external jira_failed:timeout", "system internal"]);
  });

  it("server thật: thân quá trần bị từ chối thì các request sau trên cùng kết nối vẫn chạy", async () => {
    const w = watched([], 400, { error: "invalid_input" });
    const server = serve({ fetch: w.hono.fetch, hostname: "127.0.0.1", port: 0 }) as http.Server;
    await new Promise<void>((resolve) => (server.listening ? resolve() : server.once("listening", resolve)));
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const post = () =>
      new Promise<number | string>((resolve) => {
        const req = http.request({ agent, host: "127.0.0.1", port: (server.address() as AddressInfo).port, path: "/api/x", method: "POST", headers: JSON_HEADERS }, (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode ?? 0));
        });
        req.on("error", (e: NodeJS.ErrnoException) => resolve(e.code ?? "error"));
        const body = Buffer.alloc(400_000, "x");
        req.setHeader("content-length", body.length);
        req.end(body);
      });
    try {
      const statuses: (number | string)[] = [];
      for (let i = 0; i < 4; i++) statuses.push(await post());
      expect(statuses).toEqual([400, 400, 400, 400]);
    } finally {
      agent.destroy();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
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
