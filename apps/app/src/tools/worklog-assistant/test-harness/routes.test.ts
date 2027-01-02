import { describe, expect, it } from "vitest";
import type { JiraApiToken, JiraBaseUrl, JiraCloudAuth, JiraEmail, JiraPat, JiraWorklogStarted, JqlDate, WorklogWriteRequest } from "../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway } from "./fake-jira-gateway.ts";
import { ReminderAutoRefreshSwitch } from "./reminder-auto-refresh.ts";
import { worklogAssistantHarness } from "./routes.ts";
import { worklogWriteBodyOf } from "../contexts/worklog/domain/log-batch.ts";
import { WorklogAiScript } from "./worklog-ai-script.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { SqliteEditExampleRepository } from "../contexts/worklog/infrastructure/sqlite-edit-example-repository.ts";
import type { DraftRuleSet } from "../contexts/worklog/domain/worklog-draft.ts";
import { MAX_EDIT_EXAMPLE_SEED_BODY_BYTES, type EditExampleSeedDeps } from "./edit-example-seed.ts";

const BASE = "https://jira.example.test" as JiraBaseUrl;
const opts = { timeoutMs: 10_000 };

/** Kho ví dụ thật (SQLite trong bộ nhớ) + bộ rule giả: mai (7) có bộ 3 phiên bản 1–2 đang dùng ở phiên bản 2; lan (8) chưa có bộ. */
function seedDeps() {
  const db = openAppStorage({ path: ":memory:" });
  const examples = new SqliteEditExampleRepository(db);
  const clock = new ControllableClock();
  clock.set("2026-12-11T03:00:00.000Z");
  const rules = (version: number): DraftRuleSet => ({ ruleSetId: 3, version, instruction: "", rows: [] });
  let activeReads = 0;
  const deps: EditExampleSeedDeps = {
    userIdOf: (u) => ({ mai: 7, lan: 8 })[u.toLowerCase()] ?? null,
    rules: {
      current: (userId) => {
        activeReads += 1;
        return userId === 7 ? rules(2) : null;
      },
    },
    ruleVersions: { of: (userId, setId, version) => (userId === 7 && setId === 3 && (version === 1 || version === 2) ? rules(version) : null) },
    examples,
    unitOfWork: new SqliteUnitOfWork(db),
    clock,
  };
  return { deps, examples, clock, activeReads: () => activeReads };
}

function setup() {
  const jira = new FakeJiraGateway();
  const reminder = new ReminderAutoRefreshSwitch();
  let forgets = 0;
  let gateClears = 0;
  let readForgets = 0;
  let rounds = 0;
  const ai = new WorklogAiScript();
  const seed = seedDeps();
  const h = worklogAssistantHarness({ jira, reminder, shortDays: { forgetAll: () => (forgets += 1) }, ai, logBatchGate: { clear: () => (gateClears += 1) }, jiraReads: { forgetAll: () => (readForgets += 1) }, autoLog: { round: async () => void (rounds += 1) }, editExamples: seed.deps });
  const post = (body: unknown) => h.routes.request("/jira", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { jira, h, post, reminder, ai, seed, forgets: () => forgets, gateClears: () => gateClears, readForgets: () => readForgets, rounds: () => rounds };
}

describe("harness Worklog Assistant (088, hợp đồng testing-harness.md)", () => {
  it.each([
    [{ serverInfo: { version: "8.13.5" } }, { kind: "ok", version: "8.13.5", versionNumbers: [8, 13, 5], deploymentType: null }],
    [{ serverInfo: { version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" } }, { kind: "ok", version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" }],
    [{ status: 401 }, { kind: "auth_required", status: 401 }],
    [{ status: 403 }, { kind: "auth_required", status: 403 }],
    [{ status: 400 }, { kind: "http", status: 400 }],
    [{ status: 599 }, { kind: "http", status: 599 }],
    [{ redirect: 300 }, { kind: "redirect", status: 300 }],
    [{ redirect: 399 }, { kind: "redirect", status: 399 }],
    [{ notJira: true }, { kind: "not_jira" }],
    [{ unreachable: "tls" }, { kind: "unreachable", reason: "tls" }],
  ])("POST %j → 200 { ok: true }, fake trả %j", async (body, probe) => {
    const s = setup();
    const res = await s.post(body);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: true });
    expect(await s.jira.checkServer(BASE, opts)).toEqual(probe);
  });

  it.each([
    ["{oops"],
    [{}],
    [{ status: 399 }],
    [{ status: 600 }],
    [{ status: 404.5 }],
    [{ redirect: 299 }],
    [{ redirect: 400 }],
    [{ notJira: false }],
    [{ unreachable: "proxy" }],
    [{ serverInfo: { version: "" } }],
    [{ serverInfo: { version: "9", versionNumbers: [-1] } }],
    [{ serverInfo: { version: "9", versionNumbers: [1.5] } }],
    [{ serverInfo: { version: "9", extra: 1 } }],
    [{ serverInfo: { version: "9" }, extra: 1 }],
    [{ status: 500, notJira: true }],
  ])("body sai %j → 400 invalid_body, kịch bản cũ giữ", async (body) => {
    const s = setup();
    await s.post({ status: 500 });
    const res = await s.post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
    expect(await s.jira.checkServer(BASE, opts)).toEqual({ kind: "http", status: 500 });
  });

  it("GET → { calls } (không URL); đặt kịch bản không xoá bộ đếm; reset() về mặc định và 0", async () => {
    const s = setup();
    await s.jira.checkServer(BASE, opts);
    await s.post({ notJira: true });
    const res = await s.h.routes.request("/jira");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ calls: 1, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    s.h.reset();
    expect(await (await s.h.routes.request("/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(await s.jira.checkServer(BASE, opts)).toEqual({ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" });
  });
});

const T = "e2e-pat-mai-0123456789abcdefWXYZ";
const J = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };

describe("harness myself (089 D-9, AC-24)", () => {
  const postMyself = (s: ReturnType<typeof setup>, body: unknown) =>
    s.h.routes.request("/jira/myself", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const who = (s: ReturnType<typeof setup>, token = T) => s.jira.whoAmI(BASE, token as JiraPat, opts);

  it.each([
    [{ token: T, user: J }, { kind: "ok", identity: J }],
    [{ token: T, user: { key: J.key, name: J.name } }, { kind: "ok", identity: { key: J.key, name: J.name, displayName: null } }],
    [{ token: T, status: 401 }, { kind: "unauthorized" }],
    [{ token: T, status: 403 }, { kind: "forbidden" }],
    [{ token: T, status: 400 }, { kind: "http", status: 400 }],
    [{ token: T, status: 503 }, { kind: "http", status: 503 }],
    [{ token: T, status: 599 }, { kind: "http", status: 599 }],
    [{ token: T, redirect: 300 }, { kind: "redirect", status: 300 }],
    [{ token: T, redirect: 399 }, { kind: "redirect", status: 399 }],
    [{ token: T, notJira: true }, { kind: "not_jira" }],
    [{ token: T, unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }],
  ])("POST %j → 200 { ok: true }, whoAmI trả %j", async (body, result) => {
    const s = setup();
    const res = await postMyself(s, body);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: true });
    expect(await who(s)).toEqual(result);
  });

  it("đặt theo từng token: token khác không đổi; token chưa có → unauthorized", async () => {
    const s = setup();
    await postMyself(s, { token: T, user: J });
    await postMyself(s, { token: "other-token-1234", status: 500 });
    expect(await who(s)).toEqual({ kind: "ok", identity: J });
    expect(await who(s, "other-token-1234")).toEqual({ kind: "http", status: 500 });
    expect(await who(s, "nobody-0123456789")).toEqual({ kind: "unauthorized" });
  });

  it.each([
    ["{oops"],
    [{}],
    [{ token: T }],
    [{ user: J }],
    [{ token: "", user: J }],
    [{ token: "x".repeat(513), user: J }],
    [{ token: 1, user: J }],
    [{ token: T, user: { key: "", name: "n" } }],
    [{ token: T, user: { key: "k".repeat(256), name: "n" } }],
    [{ token: T, user: { key: "k", name: "" } }],
    [{ token: T, user: { key: "k", name: "n".repeat(256) } }],
    [{ token: T, user: { key: "k", name: "n", displayName: "d".repeat(256) } }],
    [{ token: T, user: { key: "k", name: "n", extra: 1 } }],
    [{ token: T, status: 399 }],
    [{ token: T, status: 600 }],
    [{ token: T, status: 401.5 }],
    [{ token: T, redirect: 299 }],
    [{ token: T, redirect: 400 }],
    [{ token: T, notJira: false }],
    [{ token: T, unreachable: "proxy" }],
    [{ token: T, status: 500, notJira: true }],
    [{ token: T, user: J, extra: 1 }],
  ])("body sai %j → 400 invalid_body, bảng giữ nguyên", async (body) => {
    const s = setup();
    await postMyself(s, { token: T, user: J });
    const res = await postMyself(s, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
    expect(await who(s)).toEqual({ kind: "ok", identity: J });
  });

  it("GET /jira → { calls, myselfCalls } (không token, không URL); đặt myself không xoá bộ đếm; reset() làm bảng rỗng, đếm 0", async () => {
    const s = setup();
    await postMyself(s, { token: T, user: J });
    await who(s);
    await who(s, "nobody-0123456789");
    await s.jira.checkServer(BASE, opts);
    await postMyself(s, { token: T, status: 401 });
    const res = await s.h.routes.request("/jira");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ calls: 1, myselfCalls: 2, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(text).not.toContain(T);
    s.h.reset();
    expect(await (await s.h.routes.request("/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(await who(s)).toEqual({ kind: "unauthorized" });
  });
});

describe("harness /jira/worklogs (090 D-10, AC-19)", () => {
  const T = "e2e-pat-mai-0123456789abcdefWXYZ";
  const ME = { key: "JIRAUSER10101", name: "mai.jira-zq" };
  const DAY11 = { from: "2026-12-10" as JqlDate, to: "2026-12-12" as JqlDate };
  const DATA = {
    token: T,
    issues: [
      {
        key: "ABC-1",
        summary: "Sửa lỗi đăng nhập",
        worklogs: [
          { id: "10001", author: ME, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200 },
          { author: { key: "JIRAUSER10102" }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 10800 },
        ],
      },
    ],
  };
  const post = (s: ReturnType<typeof setup>, body: unknown) =>
    s.h.routes.request("/jira/worklogs", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const read = (s: ReturnType<typeof setup>, token = T) => s.jira.listWorklogs(BASE, token as JiraPat, DAY11, opts);
  function ready() {
    const s = setup();
    s.jira.setMyself(T, { user: ME });
    return s;
  }

  it("issues (+ jqlOffsetMinutes) → 200 { ok: true }; fake trả mọi worklog của ứng viên, id vắng được đánh số", async () => {
    const s = ready();
    const res = await post(s, { ...DATA, jqlOffsetMinutes: 540 });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    const r = await read(s);
    expect(r).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    expect(r.kind === "ok" ? r.worklogs.map((w) => [w.id, w.author.key, w.issueSummary, w.startedAt]) : null).toEqual([
      ["10001", ME.key, "Sửa lỗi đăng nhập", "2026-12-11T02:00:00.000Z"],
      ["1", "JIRAUSER10102", "Sửa lỗi đăng nhập", "2026-12-11T02:00:00.000Z"],
    ]);
  });

  it.each([
    [{ status: 401 }, { kind: "unauthorized" }],
    [{ status: 403 }, { kind: "forbidden" }],
    [{ status: 429 }, { kind: "http", status: 429 }],
    [{ status: 599 }, { kind: "http", status: 599 }],
    [{ redirect: 302 }, { kind: "redirect", status: 302 }],
    [{ notJira: true }, { kind: "not_jira" }],
    [{ unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }],
    [{ limit: "too_large" }, { kind: "too_large" }],
    [{ limit: "too_many_issues" }, { kind: "too_many_issues" }],
    [{ limit: "too_many_worklogs" }, { kind: "too_many_worklogs" }],
    [{ limit: "incomplete" }, { kind: "incomplete" }],
    [{ issues: [] }, { kind: "ok", issues: 0, worklogs: [] }],
  ])("POST %j → 200, fake trả %j", async (script, expected) => {
    const s = ready();
    const res = await post(s, { token: T, ...script });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    expect(await read(s)).toMatchObject(expected);
  });

  const worklog = { author: ME, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 60 };
  it.each([
    ["{oops"],
    [{}],
    [{ token: T }],
    [{ token: "", issues: [] }],
    [{ token: "t".repeat(513), issues: [] }],
    [{ issues: [] }],
    [{ token: T, issues: [], extra: 1 }],
    [{ token: T, issues: [], status: 500 }],
    [{ token: T, issues: [], jqlOffsetMinutes: 841 }],
    [{ token: T, issues: [], jqlOffsetMinutes: -721 }],
    [{ token: T, issues: [], jqlOffsetMinutes: 1.5 }],
    [{ token: T, issues: [{ key: "", worklogs: [] }] }],
    [{ token: T, issues: [{ key: "K".repeat(256), worklogs: [] }] }],
    [{ token: T, issues: [{ key: "ABC-1", summary: "s".repeat(256), worklogs: [] }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [], extra: 1 }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, id: "a1" }] }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, started: "" }] }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, started: "x".repeat(65) }] }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, timeSpentSeconds: 604_801 }] }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, timeSpentSeconds: -1 }] }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, author: { key: "k", email: "x" } }] }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, comment: "c".repeat(4001) }] }] }],
    [{ token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, comment: { text: "x".repeat(64 * 1024) } }] }] }],
    [{ token: T, issues: Array.from({ length: 101 }, (_, i) => ({ key: `ABC-${i + 1}`, worklogs: [] })) }],
    [{ token: T, status: 399 }],
    [{ token: T, status: 600 }],
    [{ token: T, redirect: 400 }],
    [{ token: T, notJira: false }],
    [{ token: T, unreachable: "proxy" }],
    [{ token: T, limit: "partial" }],
  ])("body sai %j → 400 invalid_body, dữ liệu cũ giữ", async (body) => {
    const s = ready();
    await post(s, { token: T, status: 503 });
    const res = await post(s, body);
    expect([res.status, await res.json()]).toEqual([400, { error: "invalid_body" }]);
    expect(await read(s)).toEqual({ kind: "http", status: 503, requests: 1 });
  });

  it.each([
    ["chuỗi", "Sửa form đăng nhập sao-mai/web#12"],
    ["chuỗi 4000 ký tự", "c".repeat(4000)],
    ["chuỗi rỗng", ""],
    ["object (ADF)", { type: "doc", version: 1, content: [] }],
    ["số", 42],
    ["null", null],
  ])("(113 D-6) worklog có comment %s → 200; dữ liệu đọc được như trước", async (_label, comment) => {
    const s = ready();
    const res = await post(s, { token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, id: "10001", comment }] }] });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    const r = await read(s);
    expect(r).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    expect(r.kind === "ok" ? r.worklogs.map((w) => [w.id, w.author.key, w.timeSpentSeconds]) : null).toEqual([["10001", ME.key, 60]]);
  });

  it("(113 D-6) comment object ≤ 64 KiB khi JSON.stringify → 200", async () => {
    const s = ready();
    const comment = { t: "x".repeat(64 * 1024 - 8) }; // {"t":"…"} = 8 byte khung
    expect(Buffer.byteLength(JSON.stringify(comment), "utf8")).toBe(64 * 1024);
    expect((await post(s, { token: T, issues: [{ key: "ABC-1", worklogs: [{ ...worklog, comment }] }] })).status).toBe(200);
  });

  it("3000 worklog mỗi ticket, 100 ticket là giới hạn nhận", async () => {
    const s = ready();
    const many = { token: T, issues: [{ key: "ABC-1", worklogs: Array.from({ length: 3000 }, () => worklog) }, ...Array.from({ length: 99 }, (_, i) => ({ key: `X-${i + 1}`, worklogs: [] }))] };
    expect((await post(s, many)).status).toBe(200);
    const tooMany = { token: T, issues: [{ key: "ABC-1", worklogs: Array.from({ length: 3001 }, () => worklog) }] };
    expect((await post(s, tooMany)).status).toBe(400);
  });

  it("đặt theo token; GET /jira có worklogReads (mọi token, mọi kết quả); đặt dữ liệu không xoá bộ đếm; reset() về rỗng, 0", async () => {
    const s = ready();
    await post(s, DATA);
    await read(s);
    await read(s, "other-0123456789");
    await post(s, { token: "other-0123456789", status: 500 });
    const res = await s.h.routes.request("/jira");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 2, issueReads: 0, worklogWrites: 0 });
    expect(text).not.toContain(T);
    expect(await read(s)).toMatchObject({ kind: "ok", issues: 1 });
    s.h.reset();
    expect(await (await s.h.routes.request("/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    s.jira.setMyself(T, { user: ME });
    expect(await read(s)).toEqual({ kind: "ok", issues: 0, worklogs: [], requests: 1 });
  });
});

describe("harness /reminder (092 D-11, AC-18)", () => {
  const postReminder = (s: ReturnType<typeof setup>, body: unknown) =>
    s.h.routes.request("/reminder", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

  it("mặc định tắt, refreshes 0; POST bật/tắt → 200 { ok: true } JSON; GET → { autoRefresh, refreshes }", async () => {
    const s = setup();
    expect(await (await s.h.routes.request("/reminder")).json()).toEqual({ autoRefresh: false, refreshes: 0 });
    const res = await postReminder(s, { autoRefresh: true });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: true });
    expect(s.reminder.autoRefresh()).toBe(true);
    s.reminder.recordRefresh();
    s.reminder.recordRefresh();
    expect(await (await s.h.routes.request("/reminder")).json()).toEqual({ autoRefresh: true, refreshes: 2 });
    await postReminder(s, { autoRefresh: false });
    expect(await (await s.h.routes.request("/reminder")).json()).toEqual({ autoRefresh: false, refreshes: 2 });
  });

  it.each([["{oops"], [{}], [{ autoRefresh: "true" }], [{ autoRefresh: true, extra: 1 }], [null]])("POST %j → 400 invalid_body, công tắc giữ", async (body) => {
    const s = setup();
    await postReminder(s, { autoRefresh: true });
    const res = await postReminder(s, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
    expect(s.reminder.autoRefresh()).toBe(true);
  });

  it("reset(): tự đếm tắt, refreshes 0, xoá bản đếm và kết quả đọc Jira trong bộ nhớ (forgetAll); fake Jira về mặc định", async () => {
    const s = setup();
    await postReminder(s, { autoRefresh: true });
    s.reminder.recordRefresh();
    s.h.reset();
    expect(s.reminder.state()).toEqual({ autoRefresh: false, refreshes: 0 });
    expect([s.forgets(), s.readForgets()]).toEqual([1, 1]);
    expect(s.jira.stats()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
  });
});

describe("harness /ai (095 D-10)", () => {
  const postAi = (h: ReturnType<typeof setup>["h"], body: unknown) =>
    h.routes.request("/ai", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

  it("POST thay cả hàng đợi, không xoá bộ đếm; next() đếm lần gọi + model; hết hàng → null; GET trả { calls, lastModel }", async () => {
    const { h, ai } = setup();
    expect(await (await h.routes.request("/ai")).json()).toEqual({ calls: 0, lastModel: null, lastExamples: null });
    const res = await postAi(h, { steps: [{ output: { kind: "clarify" } }, { fail: "timeout" }, { output: null }] });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    expect(ai.next("claude-mai", "")).toEqual({ output: { kind: "clarify" } });
    await postAi(h, { steps: [{ fail: "rate_limited" }, { output: null }] });
    expect(ai.next("claude-mai", "")).toEqual({ fail: "rate_limited" });
    expect(ai.next(null, "")).toEqual({ output: null });
    expect(ai.next("claude-an", "")).toBeNull();
    expect(await (await h.routes.request("/ai")).json()).toEqual({ calls: 4, lastModel: "claude-an", lastExamples: null });
  });

  it.each([
    ["{}", {}],
    ["steps không phải mảng", { steps: 1 }],
    ["bước rỗng", { steps: [{}] }],
    ["hai khoá", { steps: [{ output: 1, fail: "timeout" }] }],
    ["fail lạ", { steps: [{ fail: "aborted" }] }],
    ["khoá lạ", { steps: [], extra: 1 }],
    ["JSON hỏng", "{"],
  ])("thân sai (%s) → 400 invalid_body, hàng đợi giữ", async (_n, body) => {
    const { h, ai } = setup();
    await postAi(h, { steps: [{ output: 7 }] });
    const res = await postAi(h, body);
    expect([res.status, await res.json()]).toEqual([400, { error: "invalid_body" }]);
    expect(ai.next(null, "")).toEqual({ output: 7 });
  });

  it("reset: hàng đợi rỗng, calls 0, lastModel null", async () => {
    const { h, ai } = setup();
    await postAi(h, { steps: [{ output: 1 }] });
    ai.next("m", "");
    h.reset();
    expect(ai.stats()).toEqual({ calls: 0, lastModel: null, lastExamples: null });
    expect(ai.next(null, "")).toBeNull();
  });
});

describe("harness lastExamples, POST /edit-examples (099 D-8, AC-11)", () => {
  const seedPost = (h: ReturnType<typeof setup>["h"], body: unknown) =>
    h.routes.request("/edit-examples", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const EX = {
    userText: "họp sprint 1 tiếng",
    aiEntry: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Họp sprint" },
    logged: { date: "2026-12-10", logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" },
  };

  it("lastExamples: null sau reset, khi content không phải JSON object / không có khoá examples / examples không phải mảng; = mảng nguyên văn", () => {
    const { ai, h } = setup();
    expect(ai.stats().lastExamples).toBeNull();
    ai.next("m", JSON.stringify({ now: "x", examples: [{ message: "a", aiDraft: { logTicket: null } }] }));
    expect(ai.stats().lastExamples).toEqual([{ message: "a", aiDraft: { logTicket: null } }]);
    ai.next("m", JSON.stringify({ ruleSet: {}, instruction: "098" }));
    expect(ai.stats().lastExamples).toBeNull();
    ai.next("m", JSON.stringify({ examples: [] }));
    expect(ai.stats().lastExamples).toEqual([]);
    for (const content of ["không phải JSON", "[1]", "null", JSON.stringify({ examples: {} })]) {
      ai.next("m", JSON.stringify({ examples: [1] }));
      ai.next("m", content);
      expect(ai.stats().lastExamples, content).toBeNull();
    }
    ai.next("m", JSON.stringify({ examples: [2] }));
    h.reset();
    expect(ai.stats()).toEqual({ calls: 0, lastModel: null, lastExamples: null });
  });

  it("gieo: bộ đang dùng + phiên bản hiện hành (đọc một lần), createdAt = đồng hồ + i giây; id theo thứ tự; ruleSetId/ruleVersion tường minh", async () => {
    const s = setup();
    const res = await seedPost(s.h, { username: "MAI", examples: [EX, { ...EX, userText: "b" }, { ...EX, userText: "c", ruleSetId: 3, ruleVersion: 1, createdAt: "2026-12-01T00:00:00Z" }] });
    expect(res.status).toBe(200);
    const { ids } = (await res.json()) as { ids: number[] };
    expect(ids).toEqual([1, 2, 3]);
    expect(s.seed.activeReads()).toBe(1);
    const saved = s.seed.examples.listForRuleSet(7, 3);
    expect(saved.map((e) => [e.id, e.ruleVersion, e.createdAt])).toEqual([
      [2, 2, "2026-12-11T03:00:01.000Z"],
      [1, 2, "2026-12-11T03:00:00.000Z"],
      [3, 1, "2026-12-01T00:00:00.000Z"],
    ]);
    expect(saved[1]).toMatchObject({ userText: "họp sprint 1 tiếng", aiEntry: EX.aiEntry, logged: EX.logged });
  });

  it("cắt 50 mỗi người ngay trong lần gieo; ids gồm cả id đã bị cắt", async () => {
    const s = setup();
    const examples = Array.from({ length: 55 }, (_, i) => ({ ...EX, userText: `câu ${i}` }));
    const res = await seedPost(s.h, { username: "mai", examples });
    const { ids } = (await res.json()) as { ids: number[] };
    expect(ids).toHaveLength(55);
    expect(s.seed.examples.countOf(7)).toBe(50);
    expect(s.seed.examples.listForRuleSet(7, 3).at(-1)?.id).toBe(6);
  });

  it.each([
    ["{}", {}],
    ["thiếu username", { examples: [EX] }],
    ["examples rỗng", { username: "mai", examples: [] }],
    ["61 phần tử", { username: "mai", examples: Array.from({ length: 61 }, () => EX) }],
    ["khoá lạ", { username: "mai", examples: [EX], x: 1 }],
    ["khoá lạ phần tử", { username: "mai", examples: [{ ...EX, x: 1 }] }],
    ["userText trắng", { username: "mai", examples: [{ ...EX, userText: "   " }] }],
    ["logTicket sai", { username: "mai", examples: [{ ...EX, aiEntry: { ...EX.aiEntry, logTicket: "sm-1" } }] }],
    ["logged.logTicket null", { username: "mai", examples: [{ ...EX, logged: { ...EX.logged, logTicket: null } }] }],
    ["ngày không có thật", { username: "mai", examples: [{ ...EX, logged: { ...EX.logged, date: "2026-02-30" } }] }],
    ["phút 0", { username: "mai", examples: [{ ...EX, logged: { ...EX.logged, durationMinutes: 0 } }] }],
    ["chỉ ruleSetId", { username: "mai", examples: [{ ...EX, ruleSetId: 3 }] }],
    ["phiên bản không có", { username: "mai", examples: [EX, { ...EX, ruleSetId: 3, ruleVersion: 9 }] }],
    ["bộ của người khác", { username: "lan", examples: [{ ...EX, ruleSetId: 3, ruleVersion: 1 }] }],
    ["createdAt hỏng", { username: "mai", examples: [{ ...EX, createdAt: "hôm qua" }] }],
    ["JSON hỏng", "{"],
  ])("thân sai (%s) → 400 invalid_body, không ghi gì", async (_n, body) => {
    const s = setup();
    const res = await seedPost(s.h, body);
    expect([res.status, await res.json()]).toEqual([400, { error: "invalid_body" }]);
    expect(s.seed.examples.countOf(7) + s.seed.examples.countOf(8)).toBe(0);
  });

  it("404 user_not_found; 409 no_rule_set; 413 payload_too_large (thân > 2 MiB): không ghi gì", async () => {
    const s = setup();
    expect([(await seedPost(s.h, { username: "an", examples: [EX] })).status]).toEqual([404]);
    const res = await seedPost(s.h, { username: "lan", examples: [EX] });
    expect([res.status, await res.json()]).toEqual([409, { error: "no_rule_set" }]);
    const big = JSON.stringify({ username: "mai", examples: [{ ...EX, userText: "x".repeat(MAX_EDIT_EXAMPLE_SEED_BODY_BYTES) }] });
    const tooLarge = await seedPost(s.h, big);
    expect([tooLarge.status, await tooLarge.json()]).toEqual([413, { error: "payload_too_large" }]);
    expect(s.seed.examples.countOf(7) + s.seed.examples.countOf(8)).toBe(0);
  });
});

describe("harness đọc issue, ghi worklog (096 Harness 1, 3, 4, 5)", () => {
  const T = "e2e-pat-mai-0123456789abcdefWXYZ" as JiraPat;
  const json = (s: ReturnType<typeof setup>, path: string, body: unknown) =>
    s.h.routes.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const req: WorklogWriteRequest = { started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 5400, comment: "Sửa form" };

  it("POST /jira/issues: thêm ticket hoặc kịch bản đọc; body sai → 400 invalid_body, giữ nguyên", async () => {
    const s = setup();
    s.jira.setMyself(T, { user: { key: "mai.k", name: "mai" } });
    let res = await json(s, "/jira/issues", { token: T, issues: [{ key: "QQ-5", summary: "Việc QQ" }, { key: "AB-1" }] });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: true });
    expect(await s.jira.readIssue(BASE, T, "QQ-5", opts)).toEqual({ kind: "ok", key: "QQ-5", summary: "Việc QQ" });
    expect(await s.jira.readIssue(BASE, T, "AB-1", opts)).toEqual({ kind: "ok", key: "AB-1", summary: null });
    res = await json(s, "/jira/issues", { token: T, script: { key: "QQ-5", status: 403 } });
    expect(res.status).toBe(200);
    expect(await s.jira.readIssue(BASE, T, "QQ-5", opts)).toEqual({ kind: "forbidden" });
    for (const bad of [
      "{",
      {},
      { token: T },
      { token: T, issues: [{ key: "" }] },
      { token: T, issues: [{ key: "A-1", extra: 1 }] },
      { token: T, script: { key: "A-1" } },
      { token: T, script: { key: "A-1", status: 200 } },
      { token: T, script: { key: "A-1", status: 404, redirect: 301 } },
      { token: T, issues: [], script: { key: "A-1", notJira: true } },
    ]) {
      const r = await json(s, "/jira/issues", bad);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: "invalid_body" });
    }
    expect(await s.jira.readIssue(BASE, T, "QQ-5", opts)).toEqual({ kind: "forbidden" });
    expect((await (await s.h.routes.request("/jira")).json()).issueReads).toBe(4);
  });

  it("POST /jira/writes + GET /jira/writes: kịch bản ghi theo hàng đợi/perIssue; bản ghi mọi lần; GET /jira đếm; reset về 700001", async () => {
    const s = setup();
    s.jira.setMyself(T, { user: { key: "mai.k", name: "mai" } });
    expect((await json(s, "/jira/issues", { token: T, issues: [{ key: "SM-1" }, { key: "SM-2" }] })).status).toBe(200);
    const res = await json(s, "/jira/writes", { token: T, steps: [{ status: 400, errorMessages: ["Ticket đang ở kỳ đã khoá"] }], perIssue: { "SM-2": { ok: true, startedOverride: "2026-12-10T09:00:00.000+0700" } } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(await s.jira.addWorklog(BASE, T, "SM-2", req, opts)).toMatchObject({ kind: "created", worklog: { id: "700001", startedAt: "2026-12-10T02:00:00.000Z" } });
    expect(await s.jira.addWorklog(BASE, T, "SM-1", req, opts)).toEqual({ kind: "rejected", status: 400, messages: ["Ticket đang ở kỳ đã khoá"] });
    expect(await s.jira.addWorklog(BASE, T, "SM-1", req, opts)).toMatchObject({ kind: "created", worklog: { id: "700002" } });
    const writes = await (await s.h.routes.request("/jira/writes")).json();
    expect(writes).toEqual({
      writes: [
        { issueKey: "SM-2", body: JSON.parse(worklogWriteBodyOf(req)), query: "", asKey: "mai.k" },
        { issueKey: "SM-1", body: JSON.parse(worklogWriteBodyOf(req)), query: "", asKey: "mai.k" },
        { issueKey: "SM-1", body: JSON.parse(worklogWriteBodyOf(req)), query: "", asKey: "mai.k" },
      ],
    });
    expect(JSON.stringify(writes)).not.toContain(T);
    expect(await (await s.h.routes.request("/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 3 });
    for (const bad of [
      "{",
      { token: T },
      { token: T, steps: [{}] },
      { token: T, steps: [{ ok: false }] },
      { token: T, steps: [{ ok: true, extra: 1 }] },
      { token: T, steps: [{ ok: true, authorOverride: { key: "k" } }] },
      { token: T, steps: [{ status: 302 }] },
      { token: T, steps: [], perIssue: { "SM-1": { redirect: 500 } } },
      { token: T, steps: [{ unreachable: "nope" }] },
    ]) {
      const r = await json(s, "/jira/writes", bad);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: "invalid_body" });
    }
    s.h.reset();
    expect(s.gateClears()).toBe(1);
    expect(await (await s.h.routes.request("/jira/writes")).json()).toEqual({ writes: [] });
    expect(await (await s.h.routes.request("/jira")).json()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    s.jira.setMyself(T, { user: { key: "mai.k", name: "mai" } });
    s.jira.addIssues(T, [{ key: "SM-1" }]);
    expect(await s.jira.addWorklog(BASE, T, "SM-1", req, opts)).toMatchObject({ kind: "created", worklog: { id: "700001" } });
  });
});

describe("harness Jira Cloud (102 mục \"Harness\", AC-12)", () => {
  const API = "cloud-api-mai-0123456789abcdefWXYZ";
  const EMAIL = "mai@example.test";
  const ACC = "712020:e2e-mai-0001";
  const ACC_AN = "712020:e2e-an-0002";
  const auth = (apiToken = API, email = EMAIL): JiraCloudAuth => ({ flavor: "cloud", email: email as JiraEmail, apiToken: apiToken as JiraApiToken });
  const DAY11 = { from: "2026-12-10" as JqlDate, to: "2026-12-12" as JqlDate };
  const json = (s: ReturnType<typeof setup>, path: string, body: unknown) =>
    s.h.routes.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

  it("POST /jira/myself { token, cloudUser }: khớp khi email đúng; email khác, PAT, token lạ → unauthorized; displayName vắng → null", async () => {
    const s = setup();
    const res = await json(s, "/jira/myself", { token: API, cloudUser: { accountId: ACC, email: EMAIL, displayName: "Mai Nguyễn" } });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    expect(await s.jira.whoAmI(BASE, auth(), opts)).toEqual({ kind: "ok", identity: { key: ACC, name: ACC, displayName: "Mai Nguyễn" } });
    expect(await s.jira.whoAmI(BASE, auth(API, "MAI@example.test"), opts)).toEqual({ kind: "unauthorized" });
    expect(await s.jira.whoAmI(BASE, API as JiraPat, opts)).toEqual({ kind: "unauthorized" });
    expect(await s.jira.whoAmI(BASE, auth("nobody-0123456789"), opts)).toEqual({ kind: "unauthorized" });
    await json(s, "/jira/myself", { token: API, cloudUser: { accountId: ACC, email: EMAIL } });
    expect(await s.jira.whoAmI(BASE, auth(), opts)).toEqual({ kind: "ok", identity: { key: ACC, name: ACC, displayName: null } });
    // Kịch bản lỗi áp cho cả hai loại, không xét email.
    await json(s, "/jira/myself", { token: API, status: 403 });
    expect(await s.jira.whoAmI(BASE, auth(API, "khac@example.test"), opts)).toEqual({ kind: "forbidden" });
  });

  it.each([
    [{ token: API, cloudUser: { accountId: "có dấu", email: EMAIL } }],
    [{ token: API, cloudUser: { accountId: "a".repeat(129), email: EMAIL } }],
    [{ token: API, cloudUser: { accountId: ACC, email: "ab" } }],
    [{ token: API, cloudUser: { accountId: ACC, email: "e".repeat(255) } }],
    [{ token: API, cloudUser: { accountId: ACC } }],
    [{ token: API, cloudUser: { accountId: ACC, email: EMAIL, displayName: "d".repeat(256) } }],
    [{ token: API, cloudUser: { accountId: ACC, email: EMAIL, extra: 1 } }],
    [{ token: API, cloudUser: { accountId: ACC, email: EMAIL }, user: { key: "k", name: "n" } }],
  ])("POST /jira/myself body Cloud sai %j → 400 invalid_body, bảng giữ nguyên", async (body) => {
    const s = setup();
    await json(s, "/jira/myself", { token: API, cloudUser: { accountId: ACC, email: EMAIL } });
    const res = await json(s, "/jira/myself", body);
    expect([res.status, await res.json()]).toEqual([400, { error: "invalid_body" }]);
    expect((await s.jira.whoAmI(BASE, auth(), opts)).kind).toBe("ok");
  });

  it("POST /jira/worklogs nhận author.accountId: token Cloud so accountId; author sai/rỗng → 400", async () => {
    const s = setup();
    s.jira.setMyself(API, { cloudUser: { accountId: ACC, email: EMAIL } });
    const res = await json(s, "/jira/worklogs", {
      token: API,
      issues: [
        {
          key: "SM-1",
          worklogs: [
            { id: "1", author: { accountId: ACC }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 },
            { id: "2", author: { accountId: ACC_AN }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200 },
          ],
        },
      ],
    });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    const r = await s.jira.listWorklogs(BASE, auth(), DAY11, opts);
    expect(r).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    expect(r.kind === "ok" && r.worklogs.map((w) => w.author)).toEqual([{ key: ACC, name: null }, { key: ACC_AN, name: null }]);
    expect(await s.jira.listWorklogs(BASE, auth(API, "khac@example.test"), DAY11, opts)).toMatchObject({ kind: "unauthorized" });
    for (const bad of [
      { token: API, issues: [{ key: "SM-1", worklogs: [{ author: { accountId: "có dấu" }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 1 }] }] },
      { token: API, issues: [{ key: "SM-1", worklogs: [{ author: {}, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 1 }] }] },
      { token: API, issues: [{ key: "SM-1", worklogs: [{ author: { accountId: ACC, extra: 1 }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 1 }] }] },
    ]) {
      const b = await json(s, "/jira/worklogs", bad);
      expect([b.status, await b.json()]).toEqual([400, { error: "invalid_body" }]);
    }
    expect((await s.jira.listWorklogs(BASE, auth(), DAY11, opts)).kind).toBe("ok");
  });

  it("ghi bằng token Cloud: bản ghi giữ bốn khoá, thân ba khoá thuần, asKey = accountId; worklog tạo ra đọc lại được theo accountId", async () => {
    const s = setup();
    s.jira.setMyself(API, { cloudUser: { accountId: ACC, email: EMAIL } });
    expect((await json(s, "/jira/issues", { token: API, issues: [{ key: "SM-1" }] })).status).toBe(200);
    const req: WorklogWriteRequest = { started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 5400, comment: "Dòng 1\nDòng 2" };
    expect(await s.jira.addWorklog(BASE, auth(), "SM-1", req, opts)).toMatchObject({ kind: "created", worklog: { id: "700001", author: { key: ACC, name: null } } });
    const writes = await (await s.h.routes.request("/jira/writes")).json();
    expect(writes).toEqual({ writes: [{ issueKey: "SM-1", body: { comment: "Dòng 1\nDòng 2", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 }, query: "", asKey: ACC }] });
    expect(JSON.stringify(writes)).not.toContain(API);
    expect(JSON.stringify(writes)).not.toContain(EMAIL);
    const r = await s.jira.listWorklogs(BASE, auth(), DAY11, opts);
    expect(r.kind === "ok" && r.worklogs.map((w) => [w.id, w.author.key])).toEqual([["700001", ACC]]);
  });
});

describe("harness 204: /jira/worklog-edits", () => {
  const T = "e2e-pat-204-0123456789abcdef";
  const ME204 = { key: "mai.k", name: "mai" };
  const NEXT = "2026-12-28T09:15:00.000+0700" as JiraWorklogStarted;
  const post = (s: ReturnType<typeof setup>, path: string, body: unknown) =>
    s.h.routes.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const seeded = async () => {
    const s = setup();
    s.jira.setMyself(T, { user: ME204 });
    const worklog = { id: "5", author: ME204, started: "2026-12-29T09:15:00.000+0700", timeSpentSeconds: 60, visibility: { type: "role", value: "Developers" } };
    expect((await post(s, "/jira/worklogs", { token: T, issues: [{ key: "SM-1", worklogs: [worklog] }] })).status).toBe(200);
    return s;
  };

  it("POST đặt hai hàng đợi; GET trả số lần đọc và mọi lần sửa; visibility → restricted; GET /jira giữ hình dạng cũ; reset xoá", async () => {
    const s = await seeded();
    const res = await post(s, "/jira/worklog-edits", { token: T, reads: [{ ok: true }, { status: 503 }], steps: [{ unreachable: "timeout", applied: true }, { status: 400, errorMessages: ["Khoá"] }] });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    const read = () => s.jira.readWorklog(BASE, T as JiraPat, "SM-1", "5", opts);
    const edit = () => s.jira.updateWorklogStarted(BASE, T as JiraPat, "SM-1", "5", NEXT, opts);
    expect(await read()).toMatchObject({ kind: "ok", restricted: true });
    expect(await read()).toEqual({ kind: "http", status: 503 });
    expect(await edit()).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(await edit()).toEqual({ kind: "rejected", status: 400, messages: ["Khoá"] });
    expect(await read()).toMatchObject({ kind: "ok", worklog: { startedAt: "2026-12-28T02:15:00.000Z" } });
    const record = { issueKey: "SM-1", worklogId: "5", body: { started: NEXT }, asKey: "mai.k" };
    expect(await (await s.h.routes.request("/jira/worklog-edits")).json()).toEqual({ reads: 3, edits: [record, record] });
    expect(Object.keys((await (await s.h.routes.request("/jira")).json()) as object)).toEqual(["calls", "myselfCalls", "worklogReads", "issueReads", "worklogWrites"]);
    s.h.reset();
    expect(await (await s.h.routes.request("/jira/worklog-edits")).json()).toEqual({ reads: 0, edits: [] });
  });

  it("207: hàng đợi `deletes` của cùng route; GET /jira/worklog-deletes trả mọi lần xoá; reset xoá", async () => {
    const s = await seeded();
    expect((await post(s, "/jira/worklog-edits", { token: T, deletes: [{ status: 403, errorMessages: ["Khoá"] }, { unreachable: "timeout", applied: true }] })).status).toBe(200);
    const remove = () => s.jira.deleteWorklog(BASE, T as JiraPat, "SM-1", "5", opts);
    expect([await remove(), await remove(), await remove()]).toEqual([{ kind: "forbidden", messages: ["Khoá"] }, { kind: "unreachable", reason: "timeout" }, { kind: "not_found" }]);
    const record = { issueKey: "SM-1", worklogId: "5", asKey: "mai.k" };
    expect(await (await s.h.routes.request("/jira/worklog-deletes")).json()).toEqual({ deletes: [record, record, record] });
    s.h.reset();
    expect(await (await s.h.routes.request("/jira/worklog-deletes")).json()).toEqual({ deletes: [] });
  });

  it.each([{}, { token: T, deletes: [{ ok: true, applied: true }] }, { token: T, steps: [{}] }, { token: T, steps: [{ ok: true, applied: true }] }, { token: T, reads: [{ status: 200 }] }, { token: T, reads: [{ unreachable: "timeout", applied: true }] }, { token: T, extra: 1 }])(
    "thân sai %j → 400 invalid_body",
    async (bad) => {
      const res = await post(setup(), "/jira/worklog-edits", bad);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_body" }]);
    },
  );
});

describe("206 harness tự log", () => {
  it("POST /auto-log/run chạy đúng một vòng rồi mới trả", async () => {
    const s = setup();
    const res = await s.h.routes.request("/auto-log/run", { method: "POST" });
    expect([res.status, await res.json(), s.rounds()]).toEqual([200, { ok: true }, 1]);
  });
});
