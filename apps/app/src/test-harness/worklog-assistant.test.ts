import { describe, expect, it, vi } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApp } from "../server/app.ts";
import { DEFAULT_SESSION_TOKEN, DEFAULT_USERNAME } from "./identity.ts";

const JSON_HEADERS = { "content-type": "application/json" };

describe("088 AC-18 harness Worklog Assistant qua app fake", () => {
  it("route mount ở /__test__/worklog-assistant/jira; /reset xoá địa chỉ Jira, kịch bản về mặc định, calls = 0", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

    expect((await api("PUT", "/api/worklog-assistant/admin/jira", { baseUrl: "https://jira.example.test" })).status).toBe(200);
    const set = await app.request("/__test__/worklog-assistant/jira", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ status: 500 }) });
    expect([set.status, await set.json()]).toEqual([200, { ok: true }]);
    expect(await (await api("POST", "/api/worklog-assistant/admin/jira/check", {})).json()).toEqual({ result: { kind: "http", status: 500 } });
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 1, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(await (await api("GET", "/api/worklog-assistant/admin/jira")).json()).toEqual({ baseUrl: null, insecure: false });
    expect(await (await api("POST", "/api/worklog-assistant/admin/jira/check", { baseUrl: "https://jira.example.test" })).json()).toEqual({
      result: { kind: "ok", version: "9.12.0", pat: "supported" },
    });
  });

  it("089 AC-24 /jira/myself mount qua app fake; /reset làm bảng token rỗng và myselfCalls = 0", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const token = "e2e-pat-mai-0123456789abcdefWXYZ";
    const set = await app.request("/__test__/worklog-assistant/jira/myself", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ token, user: { key: "JIRAUSER10101", name: "mai" } }) });
    expect([set.status, await set.json()]).toEqual([200, { ok: true }]);
    const bad = await app.request("/__test__/worklog-assistant/jira/myself", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ token }) });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_body" }]);
    const jira = deps.harness!.worklogAssistant.jira;
    expect((await jira.whoAmI("https://jira.example.test" as never, token as never, { timeoutMs: 1000 })).kind).toBe("ok");
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 1, worklogReads: 0, issueReads: 0, worklogWrites: 0 });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(await jira.whoAmI("https://jira.example.test" as never, token as never, { timeoutMs: 1000 })).toEqual({ kind: "unauthorized" });
  });

  it("089 nối hai nhánh: kết nối qua app fake dùng kernel bí mật chung (harness master-key áp cả PAT), tên tài khoản qua Identity; /reset xoá hai bảng mới", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const token = "e2e-pat-mai-0123456789abcdefWXYZ";
    const harness = (path: string, body: unknown) => app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    const count = (table: string) => (deps.storage.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

    expect((await api("PUT", "/api/worklog-assistant/admin/jira", { baseUrl: "https://jira.example.test" })).status).toBe(200);
    expect((await harness("/worklog-assistant/jira/myself", { token, user: { key: "JIRAUSER10101", name: "mai.jira", displayName: "Mai (Jira)" } })).status).toBe(200);
    const put = await api("PUT", "/api/worklog-assistant/connection", { token });
    expect(put.status).toBe(200);
    expect(put.headers.get("cache-control")).toBe("no-store");
    expect(await put.json()).toMatchObject({ state: "connected", masked: "…WXYZ", link: { displayName: "Mai (Jira)" } });
    const links = (await (await api("GET", "/api/worklog-assistant/admin/links")).json()) as { links: Array<{ username: string; token: string }> };
    expect(links.links).toEqual([expect.objectContaining({ username: "fake-user", token: "connected" })]);
    expect([count("worklog_jira_link"), count("worklog_jira_pat")]).toEqual([1, 1]);

    expect((await harness("/ai-secrets/master-key", { state: "lost" })).status).toBe(200);
    expect(await (await api("GET", "/api/worklog-assistant/connection")).json()).toMatchObject({ state: "needs_reentry", reason: "secret_unreadable" });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect([count("worklog_jira_link"), count("worklog_jira_pat")]).toEqual([0, 0]);
  });

  it("090 AC-19 /jira/worklogs mount qua app fake; GET /jira có worklogReads; /reset làm dữ liệu worklog rỗng và worklogReads = 0", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const token = "e2e-pat-mai-0123456789abcdefWXYZ";
    const post = (path: string, body: unknown) => app.request(`/__test__/worklog-assistant${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    expect((await post("/jira/myself", { token, user: { key: "JIRAUSER10101", name: "mai" } })).status).toBe(200);
    const set = await post("/jira/worklogs", { token, issues: [{ key: "ABC-1", worklogs: [{ author: { key: "JIRAUSER10101" }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 60 }] }] });
    expect([set.status, await set.json()]).toEqual([200, { ok: true }]);
    const bad = await post("/jira/worklogs", { token, issues: [], limit: "incomplete" });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_body" }]);
    const jira = deps.harness!.worklogAssistant.jira;
    const window = { from: "2026-12-10", to: "2026-12-12" } as never;
    expect(await jira.listWorklogs("https://jira.example.test" as never, token as never, window, { timeoutMs: 1000 })).toMatchObject({ kind: "ok", issues: 1 });
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 1, issueReads: 0, worklogWrites: 0 });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect((await post("/jira/myself", { token, user: { key: "JIRAUSER10101", name: "mai" } })).status).toBe(200);
    expect(await jira.listWorklogs("https://jira.example.test" as never, token as never, window, { timeoutMs: 1000 })).toEqual({ kind: "ok", issues: 0, worklogs: [], requests: 1 });
  });

  it("090 nối hai nhánh: GET /api/worklog-assistant/worklogs qua app fake dùng FakeJiraGateway của harness và đồng hồ /__test__/clock", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const harness = (path: string, body: unknown) => app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    const token = "e2e-pat-mai-0123456789abcdefWXYZ";
    const me = { key: "JIRAUSER10101", name: "mai.jira" };

    expect((await api("PUT", "/api/worklog-assistant/admin/jira", { baseUrl: "https://jira.e2e.test" })).status).toBe(200);
    expect((await harness("/worklog-assistant/jira/myself", { token, user: me })).status).toBe(200);
    expect((await api("PUT", "/api/worklog-assistant/connection", { token })).status).toBe(200);
    expect((await harness("/clock", { now: "2026-12-10T17:30:00Z" })).status).toBe(200);
    const issues = [{ key: "ABC-1", worklogs: [{ id: "10001", author: me, started: "2026-12-11T00:15:00.000+0700", timeSpentSeconds: 2700 }, { author: { key: "JIRAUSER10102" }, started: "2026-12-11T01:00:00.000+0700", timeSpentSeconds: 60 }] }];
    expect((await harness("/worklog-assistant/jira/worklogs", { token, issues })).status).toBe(200);

    const res = await api("GET", "/api/worklog-assistant/worklogs");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect([res.status, await res.json()]).toEqual([
      200,
      {
        date: "2026-12-11",
        today: "2026-12-11",
        readAt: "2026-12-10T17:30:00.000Z",
        readTime: "00:30",
        totalSeconds: 2700,
        worklogs: [{ id: "10001", issueKey: "ABC-1", issueSummary: null, issueUrl: "https://jira.e2e.test/browse/ABC-1", startTime: "00:15", startedAt: "2026-12-10T17:15:00.000Z", timeSpentSeconds: 2700 }],
      },
    ]);
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 1, worklogReads: 1, issueReads: 0, worklogWrites: 0 });
    expect(await (await api("GET", "/api/worklog-assistant/worklogs?date=2026-12-12")).json()).toEqual({ error: "invalid_date", today: "2026-12-11" });
  });

  it("091 AC-18, AC-20 nối hai nhánh: /calendar và /days-off qua app fake (cổng phiên, PUT/DELETE không thân thiếu Content-Type); /reset xoá ngày nghỉ", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const bare = (method: string, path: string) => app.request(path, { method, headers: { cookie } });
    const harness = (path: string, body: unknown) => app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    const count = () => (deps.storage.raw.prepare("SELECT COUNT(*) AS n FROM worklog_day_off").get() as { n: number }).n;
    const token = "e2e-pat-mai-0123456789abcdefWXYZ";
    const me = { key: "JIRAUSER10101", name: "mai.jira" };

    expect((await harness("/clock", { now: "2026-12-11T03:00:00Z" })).status).toBe(200);
    // Ngày nghỉ không cần địa chỉ Jira hay kết nối.
    const put = await bare("PUT", "/api/worklog-assistant/days-off/2026-12-03");
    expect(put.headers.get("cache-control")).toBe("no-store");
    expect([put.status, await put.json()]).toEqual([200, { date: "2026-12-03", dayOff: true }]);
    expect([(await bare("DELETE", "/api/worklog-assistant/days-off/2026-12-09")).status, count()]).toEqual([200, 1]);
    expect(await (await api("GET", "/api/worklog-assistant/calendar")).json()).toEqual({ error: "jira_url_not_set" });

    expect((await api("PUT", "/api/worklog-assistant/admin/jira", { baseUrl: "https://jira.e2e.test" })).status).toBe(200);
    expect((await harness("/worklog-assistant/jira/myself", { token, user: me })).status).toBe(200);
    expect((await api("PUT", "/api/worklog-assistant/connection", { token })).status).toBe(200);
    const issues = [{ key: "ABC-1", worklogs: [{ id: "10001", author: me, started: "2026-12-01T09:00:00.000+0700", timeSpentSeconds: 25200 }] }];
    expect((await harness("/worklog-assistant/jira/worklogs", { token, issues })).status).toBe(200);
    const res = await api("GET", "/api/worklog-assistant/calendar?month=2026-12");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { totalSeconds: number; read: unknown; days: Array<{ date: string; status: string }> };
    expect([res.status, body.totalSeconds, body.read]).toEqual([200, 25200, { readAt: "2026-12-11T03:00:00.000Z", readTime: "10:00" }]);
    expect(body.days.filter((d) => d.status === "day_off").map((d) => d.date)).toEqual(["2026-12-03"]);
    expect((await api("GET", "/api/worklog-assistant/calendar?month=2027-01")).status).toBe(200);
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 1, worklogReads: 1, issueReads: 0, worklogWrites: 0 });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(count()).toBe(0);
  });

  it("092 AC-16, AC-18 nối hai nhánh: /reminder qua app fake; tự đếm tắt mặc định, bật bằng harness; route self phát chủ đề tới chính người gọi; /reset xoá bản đếm và giờ nhắc", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const harness = (path: string, body: unknown) => app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    const state = async () => (await app.request("/__test__/worklog-assistant/reminder")).json();
    const reads = async () => ((await (await app.request("/__test__/worklog-assistant/jira")).json()) as { worklogReads: number }).worklogReads;
    const settle = async () => {
      for (let i = 0; i < 20; i += 1) await new Promise<void>((resolve) => setImmediate(resolve));
    };
    const token = "e2e-pat-mai-0123456789abcdefWXYZ";
    const me = { key: "JIRAUSER10101", name: "mai.jira" };
    const signal = vi.spyOn(deps.pushHub, "signal");

    expect(await state()).toEqual({ autoRefresh: false, refreshes: 0 });
    expect((await api("PUT", "/api/worklog-assistant/admin/jira", { baseUrl: "https://jira.e2e.test" })).status).toBe(200);
    expect((await harness("/worklog-assistant/jira/myself", { token, user: me })).status).toBe(200);
    expect((await harness("/clock", { now: "2026-09-15T03:00:00Z" })).status).toBe(200);
    expect((await api("PUT", "/api/worklog-assistant/connection", { token })).status).toBe(200);
    expect((await harness("/clock", { now: "2026-12-11T03:00:00Z" })).status).toBe(200);
    const issues = [{ key: "ABC-1", worklogs: [{ id: "10001", author: me, started: "2026-12-01T09:00:00.000+0700", timeSpentSeconds: 25200 }] }];
    expect((await harness("/worklog-assistant/jira/worklogs", { token, issues })).status).toBe(200);

    // Tự đếm tắt: không đọc Jira, counting.
    const off = await api("GET", "/api/worklog-assistant/reminder");
    expect(off.headers.get("cache-control")).toBe("no-store");
    expect(((await off.json()) as { shortDays: unknown }).shortDays).toEqual({ state: "counting" });
    await settle();
    expect([await reads(), (await state()) as unknown]).toEqual([0, { autoRefresh: false, refreshes: 0 }]);

    expect([(await harness("/worklog-assistant/reminder", { autoRefresh: true })).status]).toEqual([200]);
    signal.mockClear();
    await api("GET", "/api/worklog-assistant/reminder");
    await settle();
    expect(await state()).toEqual({ autoRefresh: true, refreshes: 1 });
    expect(await reads()).toBe(2);
    expect(signal).toHaveBeenCalledWith(["worklog-assistant.reminder"], { userId: 1 });
    expect(((await (await api("GET", "/api/worklog-assistant/reminder")).json()) as { shortDays: unknown }).shortDays).toEqual({
      state: "ok", count: 28, from: "2026-11-01", to: "2026-12-10", readAt: "2026-12-11T03:00:00.000Z", refreshing: false,
    });

    // Route self của tool (PUT giờ nhắc, PUT ngày nghỉ) phát chủ đề của tool tới chính người gọi.
    signal.mockClear();
    const put = await api("PUT", "/api/worklog-assistant/reminder/times", { times: ["17:30", "09:00"] });
    expect([put.status, await put.json()]).toEqual([200, { times: ["09:00", "17:30"] }]);
    expect(signal).toHaveBeenCalledWith(["worklog-assistant.reminder"], { userId: 1 });
    expect((await api("PUT", "/api/worklog-assistant/days-off/2026-12-04")).status).toBe(200);
    expect(((await (await api("GET", "/api/worklog-assistant/reminder")).json()) as { shortDays: { count: number } }).shortDays.count).toBe(27);

    // Route harness /reminder không phát tín hiệu đẩy; /clock phát mọi chủ đề (gồm reminder).
    signal.mockClear();
    await harness("/worklog-assistant/reminder", { autoRefresh: true });
    expect(signal).not.toHaveBeenCalled();
    await harness("/clock", { now: "2026-12-11T03:05:00Z" });
    expect(signal.mock.calls.some(([topics]) => topics.includes("worklog-assistant.reminder"))).toBe(true);

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await state()).toEqual({ autoRefresh: false, refreshes: 0 });
    expect((deps.storage.raw.prepare("SELECT COUNT(*) AS n FROM worklog_reminder_time").get() as { n: number }).n).toBe(0);
    deps.harness!.worklogAssistant.reminder.set(true);
    // Bản đếm đã bị xoá: không còn trả bản cũ (chưa kết nối sau reset).
    expect(deps.harness!.worklogAssistant.shortDays.statusOf(1)).toEqual({ state: "unset" });
  });

  it("093 AC-13, AC-15 nối nhánh fake: GET/PUT /rules qua app fake (savedAt từ đồng hồ harness, không gọi Jira), PUT phát chủ đề của tool tới chính người gọi; /reset làm rỗng hai bảng và đặt lại ID; route harness /worklog-assistant/* giữ nguyên", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const count = (table: string) => (deps.storage.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    const rows = [{ project: "Core API", kind: "A", defaultLogTicket: "", workTypeTickets: [], signals: { jiraPrefixes: ["core"], repos: [], keywords: [] }, referencePatterns: ["CORE-{so}"] }];
    const signal = vi.spyOn(deps.pushHub, "signal");

    expect((await app.request("/__test__/clock", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ now: "2026-12-11T03:00:00Z" }) })).status).toBe(200);
    const empty = await api("GET", "/api/worklog-assistant/rules");
    expect([empty.status, empty.headers.get("cache-control"), await empty.json()]).toEqual([200, "no-store", { ruleSet: null }]);
    signal.mockClear();
    const put = await api("PUT", "/api/worklog-assistant/rules", { baseVersion: null, rows });
    expect([put.status, await put.json()]).toEqual([
      200,
      {
        changed: true,
        ruleSet: { id: 1, version: 1, savedAt: "2026-12-11T03:00:00.000Z", rows: [{ project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] }] },
      },
    ]);
    expect(signal).toHaveBeenCalledWith(["worklog-assistant.reminder"], { userId: 1 });
    expect((await api("PUT", "/api/worklog-assistant/rules", { baseVersion: 1, rows: [] })).status).toBe(200);
    expect([count("logging_rule_set"), count("logging_rule_set_version")]).toEqual([1, 2]);
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect([count("logging_rule_set"), count("logging_rule_set_version")]).toEqual([0, 0]);
    expect(await (await api("GET", "/api/worklog-assistant/rules")).json()).toEqual({ ruleSet: null });
    const again = await api("PUT", "/api/worklog-assistant/rules", { baseVersion: null, rows: [] });
    expect(((await again.json()) as { ruleSet: { id: number; version: number } }).ruleSet).toMatchObject({ id: 1, version: 1 });
    for (const path of ["/__test__/worklog-assistant/jira", "/__test__/worklog-assistant/reminder"]) expect((await app.request(path)).status).toBe(200);
  });

  it("094 AC-10, AC-11 nối nhánh fake: /rule-sets, /active-rule-set qua app fake (cookie phiên, route self phát chủ đề tool, DELETE không thân); /reset làm rỗng cả bộ đã xoá và đặt lại ID", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(body === undefined ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const count = (table: string) => (deps.storage.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    const signal = vi.spyOn(deps.pushHub, "signal");
    expect((await app.request("/__test__/clock", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ now: "2026-12-11T03:00:00Z" }) })).status).toBe(200);

    expect((await api("PUT", "/api/worklog-assistant/rules", { baseVersion: null, rows: [], instruction: " Họp " })).status).toBe(200);
    signal.mockClear();
    const created = await api("POST", "/api/worklog-assistant/rule-sets", { name: "Dự án ngoài giờ" });
    expect([created.status, await created.json()]).toEqual([201, { ruleSet: { id: 2, name: "Dự án ngoài giờ", active: false, version: null, savedAt: null } }]);
    expect(signal).toHaveBeenCalledWith(["worklog-assistant.reminder"], { userId: 1 });
    expect((await api("PATCH", "/api/worklog-assistant/rule-sets/2", { name: "Ngoài giờ" })).status).toBe(200);
    expect((await api("PUT", "/api/worklog-assistant/active-rule-set", { ruleSetId: 2 })).status).toBe(200);
    expect((await api("PUT", "/api/worklog-assistant/active-rule-set", { ruleSetId: 1 })).status).toBe(200);
    const del = await api("DELETE", "/api/worklog-assistant/rule-sets/2");
    expect(del.status).toBe(204);
    const detail = await api("GET", "/api/worklog-assistant/rule-sets/1");
    expect([detail.status, detail.headers.get("cache-control"), await detail.json()]).toEqual([
      200,
      "no-store",
      { ruleSet: { id: 1, name: "Bộ rule 1", active: true, version: 1, savedAt: "2026-12-11T03:00:00.000Z", rows: [], instruction: "Họp" } },
    ]);
    expect([count("logging_rule_set"), count("logging_rule_set_version")]).toEqual([2, 1]);

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect([count("logging_rule_set"), count("logging_rule_set_version")]).toEqual([0, 0]);
    expect(await (await api("GET", "/api/worklog-assistant/rule-sets")).json()).toEqual({ ruleSets: [] });
    const again = await api("POST", "/api/worklog-assistant/rule-sets", { name: "Mới" });
    expect(await again.json()).toEqual({ ruleSet: { id: 1, name: "Mới", active: true, version: null, savedAt: null } });
    expect(await (await app.request("/__test__/worklog-assistant/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
  });
  it("095 AC-11, AC-15 nối nhánh fake: /chat, /drafts qua app fake; FakeAiProvider theo kịch bản /__test__/worklog-assistant/ai qua adapter key cá nhân; /reset xoá nháp, chat, kịch bản và bộ đếm", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const harness = (path: string, body: unknown) => app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    const aiStats = async () => (await app.request("/__test__/worklog-assistant/ai")).json();
    const count = (table: string) => (deps.storage.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect((await harness("/clock", { now: "2026-12-11T03:00:00Z" })).status).toBe(200);

    // Chưa có key cá nhân: ai_unavailable, provider không được gọi.
    expect(await (await api("GET", "/api/worklog-assistant/chat")).json()).toEqual({ ai: "key_not_set", ruleSet: null, messages: [] });
    const blocked = await api("POST", "/api/worklog-assistant/chat/messages", { text: "x", boardDate: "2026-12-11" });
    expect([blocked.status, await blocked.json()]).toEqual([409, { error: "ai_unavailable", reason: "key_not_set" }]);
    expect(await aiStats()).toEqual({ calls: 0, lastModel: null, lastExamples: null });

    expect(deps.aiSettings.saveBaseUrl.save("https://litellm.e2e.test", 1)).toEqual({ ok: true });
    expect((await api("PUT", "/api/account/ai-key", { token: "sk-mai-0123456789abcdefWXYZ", model: "claude-mai-e2e" })).status).toBe(200);
    expect(await (await api("GET", "/api/worklog-assistant/chat")).json()).toMatchObject({ ai: "ready" });

    const op = { op: "add", entryId: null, entry: { date: "2026-12-11", logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form" } };
    expect((await harness("/worklog-assistant/ai", { steps: [{ output: { kind: "operations", message: "Đã ghi.", operations: [op] } }, { fail: "rate_limited" }] })).status).toBe(200);
    const ok = await api("POST", "/api/worklog-assistant/chat/messages", { text: "sửa form SM-1 1h30", boardDate: "2026-12-11" });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ focusDate: "2026-12-11", changedDates: ["2026-12-11"] });
    expect(await aiStats()).toEqual({ calls: 1, lastModel: "claude-mai-e2e", lastExamples: [] });
    const failed = await api("POST", "/api/worklog-assistant/chat/messages", { text: "y", boardDate: "2026-12-11" });
    expect([failed.status, await failed.json()]).toEqual([502, { error: "ai_failed", reason: "rate_limited" }]);
    const empty = await api("POST", "/api/worklog-assistant/chat/messages", { text: "z", boardDate: "2026-12-11" });
    expect([empty.status, await empty.json()]).toEqual([502, { error: "ai_failed", reason: "failed" }]);
    expect(await aiStats()).toEqual({ calls: 3, lastModel: "claude-mai-e2e", lastExamples: [] });
    expect(await (await api("GET", "/api/worklog-assistant/drafts?date=2026-12-11")).json()).toMatchObject({ version: 1, entries: [{ logTicket: "SM-1", fromAi: true }] });
    const put = await api("PUT", "/api/worklog-assistant/drafts/2026-12-11", { baseVersion: 1, entries: [] });
    expect([put.status, await put.json()]).toEqual([200, { changed: true, date: "2026-12-11", today: "2026-12-11", version: 2, entries: [] }]);
    expect((await api("POST", "/api/worklog-assistant/chat/new", {})).status).toBe(200);

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await aiStats()).toEqual({ calls: 0, lastModel: null, lastExamples: null });
    expect([count("worklog_draft_day"), count("worklog_draft_entry"), count("worklog_chat_thread"), count("worklog_chat_message")]).toEqual([0, 0, 0, 0]);
  });

  it("098 AC-10 nối nhánh fake: POST /rules/instruction-review qua app fake dùng CHUNG FakeAiProvider và hàng đợi /__test__/worklog-assistant/ai của 095 (calls, lastModel); /reset về 0", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const harness = (path: string, body: unknown) => app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    const aiStats = async () => (await app.request("/__test__/worklog-assistant/ai")).json();
    const count = (table: string) => (deps.storage.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    const PATH = "/api/worklog-assistant/rules/instruction-review";
    const rows = [{ project: "Core API", kind: "A", defaultLogTicket: null, workTypeTickets: [], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] }];

    // Chưa có key: 409, provider không được gọi.
    const noKey = await api("POST", PATH, { instruction: "Họp log vào ticket họp", rows });
    expect([noKey.status, await noKey.json()]).toEqual([409, { error: "ai_unavailable", reason: "key_not_set" }]);
    expect(await aiStats()).toEqual({ calls: 0, lastModel: null, lastExamples: null });

    expect(deps.aiSettings.saveBaseUrl.save("https://litellm.e2e.test", 1)).toEqual({ ok: true });
    expect((await api("PUT", "/api/account/ai-key", { token: "sk-mai-0123456789abcdefWXYZ", model: "claude-mai-e2e" })).status).toBe(200);
    const output = { findings: [{ kind: "table_gap", text: "Chưa có ticket họp.", project: "core api" }], rewrite: "Họp: log vào ticket họp." };
    expect((await harness("/worklog-assistant/ai", { steps: [{ output }, { fail: "timeout" }] })).status).toBe(200);
    const ok = await api("POST", PATH, { instruction: "Họp log vào ticket họp", rows });
    expect([ok.status, await ok.json()]).toEqual([
      200,
      { instruction: "Họp log vào ticket họp", findings: [{ kind: "table_gap", text: "Chưa có ticket họp.", project: "Core API" }], rewrite: "Họp: log vào ticket họp." },
    ]);
    expect(await aiStats()).toEqual({ calls: 1, lastModel: "claude-mai-e2e", lastExamples: null });
    const failed = await api("POST", PATH, { instruction: "Họp", rows });
    expect([failed.status, await failed.json()]).toEqual([502, { error: "ai_failed", reason: "timeout" }]);
    const empty = await api("POST", PATH, { instruction: "Họp", rows });
    expect([empty.status, await empty.json()]).toEqual([502, { error: "ai_failed", reason: "failed" }]);
    expect(await aiStats()).toEqual({ calls: 3, lastModel: "claude-mai-e2e", lastExamples: null });
    // Không trạng thái: không có bộ rule nào được tạo.
    expect([count("logging_rule_set"), count("logging_rule_set_version")]).toEqual([0, 0]);

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await aiStats()).toEqual({ calls: 0, lastModel: null, lastExamples: null });
  });

  it("099 AC-11 nối nhánh fake: gieo ví dụ qua /__test__/worklog-assistant/edit-examples, GET /edit-examples thấy, lượt chat gửi few-shot (lastExamples); /reset xoá bảng và lastExamples", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const harness = (path: string, body: unknown) => app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    const aiStats = async () => (await app.request("/__test__/worklog-assistant/ai")).json();
    const count = (table: string) => (deps.storage.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect((await harness("/clock", { now: "2026-12-11T03:00:00Z" })).status).toBe(200);
    const EX = {
      userText: "họp sprint 1 tiếng",
      aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Họp sprint" },
      logged: { date: "2026-12-10", logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" },
    };

    // Chưa có bộ rule: 409 no_rule_set, không ghi gì.
    const none = await harness("/worklog-assistant/edit-examples", { username: DEFAULT_USERNAME, examples: [EX] });
    expect([none.status, await none.json()]).toEqual([409, { error: "no_rule_set" }]);
    const rows = [{ project: "Sao Mai", kind: "A", defaultLogTicket: "SM-1", workTypeTickets: [{ workType: "Họp", ticket: "SM-2" }], signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] }, referencePatterns: ["SM-{số}"] }];
    const saved = await api("PUT", "/api/worklog-assistant/rules", { baseVersion: null, rows });
    const savedBody = (await saved.json()) as { ruleSet: { id: number } };
    expect(saved.status, JSON.stringify(savedBody)).toBe(200);
    const setId = savedBody.ruleSet.id;
    const seeded = await harness("/worklog-assistant/edit-examples", { username: DEFAULT_USERNAME, examples: [EX] });
    expect([seeded.status, await seeded.json()]).toEqual([200, { ids: [1] }]);
    const list = await api("GET", `/api/worklog-assistant/edit-examples?ruleSetId=${setId}`);
    expect(await list.json()).toMatchObject({ max: 50, perPrompt: 10, examples: [{ id: 1, createdTime: "10:00 11/12/2026", changed: ["logTicket"], usable: true }] });

    expect(deps.aiSettings.saveBaseUrl.save("https://litellm.e2e.test", 1)).toEqual({ ok: true });
    expect((await api("PUT", "/api/account/ai-key", { token: "sk-mai-0123456789abcdefWXYZ", model: "claude-mai-e2e" })).status).toBe(200);
    expect((await harness("/worklog-assistant/ai", { steps: [{ output: { kind: "operations", message: "Đã ghi.", operations: [] } }] })).status).toBe(200);
    expect((await api("POST", "/api/worklog-assistant/chat/messages", { text: "họp 1 tiếng", boardDate: "2026-12-11" })).status).toBe(200);
    expect(await aiStats()).toEqual({
      calls: 1,
      lastModel: "claude-mai-e2e",
      lastExamples: [{ message: "họp sprint 1 tiếng", aiDraft: EX.aiEntry, logged: { logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" } }],
    });

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await aiStats()).toEqual({ calls: 0, lastModel: null, lastExamples: null });
    expect(count("worklog_edit_example")).toBe(0);
  });

  it("102 nối nhánh fake: Jira Cloud qua app fake (loại, /jira/myself cloudUser, PUT /connection email + API token niêm phong jira/cloud); /reset đưa loại về server", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const cookie = `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
    const api = (method: string, path: string, body?: unknown) =>
      app.request(path, { method, headers: { ...(method === "GET" ? {} : JSON_HEADERS), cookie }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const harness = (path: string, body: unknown) => app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    const email = "mai@example.test";
    const apiToken = "cloud-api-mai-0123456789abcdefWXYZ";
    const accountId = "712020:e2e-mai-0001";

    expect(await (await api("GET", "/api/worklog-assistant/jira-flavor")).json()).toEqual({ flavor: "server" });
    expect(await (await api("PUT", "/api/worklog-assistant/admin/jira", { baseUrl: "https://e2e-cloud.example.test", flavor: "cloud" })).json()).toEqual({ baseUrl: "https://e2e-cloud.example.test", insecure: false });
    expect(await (await api("GET", "/api/worklog-assistant/jira-flavor")).json()).toEqual({ flavor: "cloud" });
    expect((await harness("/worklog-assistant/jira/myself", { token: apiToken, cloudUser: { accountId, email, displayName: "Mai Nguyễn" } })).status).toBe(200);
    const put = await api("PUT", "/api/worklog-assistant/connection", { email, apiToken });
    const text = await put.text();
    expect([put.status, JSON.parse(text)]).toMatchObject([200, { state: "connected", masked: "…WXYZ", link: { displayName: "Mai Nguyễn" } }]);
    for (const secret of [email, apiToken, accountId]) expect(text).not.toContain(secret);
    const row = deps.storage.raw.prepare("SELECT flavor FROM worklog_jira_pat").get() as { flavor: string | null };
    expect(row.flavor).toBe("cloud");

    expect((await app.request("/__test__/reset", { method: "POST" })).status).toBe(200);
    expect(await (await api("GET", "/api/worklog-assistant/jira-flavor")).json()).toEqual({ flavor: "server" });
    expect(deps.settings.get("worklog.jiraFlavor")).toBeNull();
  });
});
