import { describe, expect, it } from "vitest";
import { JIRA_UNREACHABLE_REASONS, type JiraBaseUrl, type JiraGateway, type JiraPat, type JiraWorklogStarted, type JqlDate, type JqlWindow } from "../shared/ports/jira-gateway.port.ts";
import {
  CONTRACT_CLOUD_AUTH,
  CONTRACT_CLOUD_ME,
  CONTRACT_LOG_KEY,
  CONTRACT_WORKLOG_ME,
  CONTRACT_ENTRY,
  runJiraCloudContract,
  runJiraEntryContract,
  runJiraGatewayContract,
  runJiraLogContract,
  runJiraWhoAmIContract,
  runJiraWorklogsContract,
} from "../shared/ports/testing/jira-gateway.contract.ts";
import { adfDocOf } from "../contexts/worklog/infrastructure/jira-http/jira-adf.ts";
import { DEFAULT_FAKE_JIRA_SCRIPT, FakeJiraGateway } from "./fake-jira-gateway.ts";

const BASE = "https://jira.contract-test.example/jira" as JiraBaseUrl;
const opts = { timeoutMs: 10_000 };

runJiraGatewayContract("FakeJiraGateway", {
  unreachable: JIRA_UNREACHABLE_REASONS,
  create: (scenario) => {
    const gateway = new FakeJiraGateway();
    gateway.setScript(scenario);
    return { gateway, baseUrl: BASE, calls: () => gateway.stats().calls };
  },
});

describe("FakeJiraGateway (088 D-4, AC-18)", () => {
  it("mặc định: serverInfo 9.12.0 [9,12,0] Server", async () => {
    expect(DEFAULT_FAKE_JIRA_SCRIPT).toEqual({ serverInfo: { version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" } });
    expect(await new FakeJiraGateway().checkServer(BASE, opts)).toEqual({ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" });
  });

  it("đếm mọi lần gọi; đặt kịch bản không xoá bộ đếm; ghi URL lần cuối (chỉ unit); reset về mặc định", async () => {
    const g = new FakeJiraGateway();
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(g.lastBaseUrl()).toBeNull();
    await g.checkServer(BASE, opts);
    g.setScript({ status: 500 });
    expect(g.stats()).toEqual({ calls: 1, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    const other = "http://127.0.0.1:9/x" as JiraBaseUrl;
    expect(await g.checkServer(other, opts)).toEqual({ kind: "http", status: 500 });
    expect(g.stats()).toEqual({ calls: 2, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(g.lastBaseUrl()).toBe(other);
    g.reset();
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(g.lastBaseUrl()).toBeNull();
    expect((await g.checkServer(BASE, opts)).kind).toBe("ok");
  });

  it("serverInfo version sai dạng, không versionNumbers → versionNumbers rỗng", async () => {
    const g = new FakeJiraGateway();
    g.setScript({ serverInfo: { version: "abc" } });
    expect(await g.checkServer(BASE, opts)).toEqual({ kind: "ok", version: "abc", versionNumbers: [], deploymentType: null });
  });

  it("(102) version có hậu tố như adapter (serverInfoOf): chỉ ok khi deploymentType Cloud, không thì not_jira", async () => {
    const g = new FakeJiraGateway();
    g.setScript({ serverInfo: { version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud" } });
    expect(await g.checkServer(BASE, opts)).toEqual({ kind: "ok", version: "1001.0.0-SNAPSHOT", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" });
    g.setScript({ serverInfo: { version: "1001.0.0-SNAPSHOT", deploymentType: "Server" } });
    expect(await g.checkServer(BASE, opts)).toEqual({ kind: "not_jira" });
    g.setScript({ serverInfo: { version: "1001.0.0-SNAPSHOT" } });
    expect(await g.checkServer(BASE, opts)).toEqual({ kind: "not_jira" });
  });

  it("signal đã huỷ → unreachable/timeout, vẫn đếm", async () => {
    const g = new FakeJiraGateway();
    const ac = new AbortController();
    ac.abort();
    expect(await g.checkServer(BASE, { ...opts, signal: ac.signal })).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(g.stats().calls).toBe(1);
  });
});

const TOKEN = "fake-pat-0123456789abcdefWXYZ" as JiraPat;

runJiraWhoAmIContract("FakeJiraGateway", {
  unreachable: JIRA_UNREACHABLE_REASONS,
  create: (scenario) => {
    const gateway = new FakeJiraGateway();
    gateway.setMyself(TOKEN, scenario);
    return { gateway, baseUrl: BASE, token: TOKEN, calls: () => gateway.stats().myselfCalls };
  },
});

describe("FakeJiraGateway.whoAmI (089 D-2, D-9, AC-19, AC-24)", () => {
  const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };

  it("bảng token → kịch bản; token chưa có → unauthorized; đặt lại cùng token thay kịch bản cũ", async () => {
    const g = new FakeJiraGateway();
    const other = "fake-pat-other-0123456789abcdef" as JiraPat;
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "unauthorized" });
    g.setMyself(TOKEN, { user: J_MAI });
    g.setMyself(other, { status: 503 });
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "ok", identity: J_MAI });
    expect(await g.whoAmI(BASE, other, opts)).toEqual({ kind: "http", status: 503 });
    g.setMyself(TOKEN, { status: 401 });
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "unauthorized" });
    expect(await g.whoAmI(BASE, other, opts)).toEqual({ kind: "http", status: 503 });
  });

  it("myselfCalls đếm riêng mọi lần whoAmI (mọi token); calls chỉ đếm checkServer; đặt kịch bản không xoá bộ đếm", async () => {
    const g = new FakeJiraGateway();
    await g.whoAmI(BASE, TOKEN, opts);
    g.setMyself(TOKEN, { user: J_MAI });
    await g.whoAmI(BASE, "x-0123456789" as JiraPat, opts);
    await g.checkServer(BASE, opts);
    expect(g.stats()).toEqual({ calls: 1, myselfCalls: 2, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
  });

  it("ghi địa chỉ + token của lần whoAmI cuối (chỉ unit đọc); checkServer không ghi đè", async () => {
    const g = new FakeJiraGateway();
    expect(g.lastWhoAmI()).toBeNull();
    const other = "http://127.0.0.1:9/x" as JiraBaseUrl;
    await g.whoAmI(other, TOKEN, opts);
    await g.checkServer(BASE, opts);
    expect(g.lastWhoAmI()).toEqual({ baseUrl: other, token: TOKEN });
  });

  it("displayName sai dạng → null; key có ký tự điều khiển → not_jira (như adapter)", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: { key: "k", name: "n", displayName: "" } });
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "ok", identity: { key: "k", name: "n", displayName: null } });
    g.setMyself(TOKEN, { user: { key: "k\u0001", name: "n" } });
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "not_jira" });
  });

  it("signal đã huỷ → unreachable/timeout, vẫn đếm", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: J_MAI });
    const ac = new AbortController();
    ac.abort();
    expect(await g.whoAmI(BASE, TOKEN, { ...opts, signal: ac.signal })).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(g.stats().myselfCalls).toBe(1);
  });

  it("reset: bảng token rỗng, myselfCalls = 0, xoá lần gọi cuối", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: J_MAI });
    await g.whoAmI(BASE, TOKEN, opts);
    g.reset();
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(g.lastWhoAmI()).toBeNull();
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "unauthorized" });
  });
});

// ---- 090: listWorklogs (D-10) ----

runJiraWorklogsContract("FakeJiraGateway", {
  unreachable: JIRA_UNREACHABLE_REASONS,
  create: (scenario) => {
    const fake = new FakeJiraGateway();
    fake.setMyself(TOKEN, { user: CONTRACT_WORKLOG_ME });
    fake.setWorklogs(TOKEN, scenario);
    let requests = 0;
    // Fake không có server: số request "nhận được" là `requests` nó báo.
    const gateway: JiraGateway = {
      checkServer: (u, o) => fake.checkServer(u, o),
      whoAmI: (u, t, o) => fake.whoAmI(u, t, o),
      readIssue: (u, t, k, o) => fake.readIssue(u, t, k, o),
      addWorklog: (u, t, k, r, o) => fake.addWorklog(u, t, k, r, o),
      readWorklog: (u, t, k, id, o) => fake.readWorklog(u, t, k, id, o),
      updateWorklogStarted: (u, t, k, id, s, o) => fake.updateWorklogStarted(u, t, k, id, s, o),
      deleteWorklog: (u, t, k, id, o) => fake.deleteWorklog(u, t, k, id, o),
      listWorklogs: async (u, t, w, o) => {
        const r = await fake.listWorklogs(u, t, w, o);
        requests += r.requests;
        return r;
      },
    };
    return { gateway, baseUrl: BASE, token: TOKEN, calls: () => requests };
  },
});

describe("FakeJiraGateway.listWorklogs (090 D-10, AC-16, AC-19)", () => {
  const ME = { key: "JIRAUSER10101", name: "mai.jira-zq" };
  const AN = { key: "JIRAUSER10102", name: "an.jira-zq" };
  const W = (from: string, to: string): JqlWindow => ({ from: from as JqlDate, to: to as JqlDate });
  const DAY11 = W("2026-12-10", "2026-12-12");

  function fake() {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: { ...ME, displayName: "Mai" } });
    return g;
  }

  it("token không có myself dạng user → unauthorized (kể cả có dữ liệu); không gọi myself", async () => {
    const g = new FakeJiraGateway();
    g.setWorklogs(TOKEN, { issues: [] });
    expect(await g.listWorklogs(BASE, TOKEN, DAY11, opts)).toEqual({ kind: "unauthorized", requests: 1 });
    g.setMyself(TOKEN, { status: 503 });
    expect(await g.listWorklogs(BASE, TOKEN, DAY11, opts)).toEqual({ kind: "unauthorized", requests: 1 });
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 2, issueReads: 0, worklogWrites: 0 });
  });

  it("mặc định rỗng; jqlOffsetMinutes giả hồ sơ Jira giờ Nhật: ngày Jira lệch ngày VN gần nửa đêm", async () => {
    const g = fake();
    expect(await g.listWorklogs(BASE, TOKEN, DAY11, opts)).toEqual({ kind: "ok", issues: 0, worklogs: [], requests: 1 });
    const issues = [{ key: "BND-2", worklogs: [{ author: ME, started: "2026-12-12T01:30:00.000+0900", timeSpentSeconds: 2700 }] }];
    // Ngày Jira (UTC+9) = 12/12: cửa sổ của ngày 10/12 (09…11) không thấy, cửa sổ của 11/12 (10…12) thấy.
    g.setWorklogs(TOKEN, { issues, jqlOffsetMinutes: 540 });
    expect(await g.listWorklogs(BASE, TOKEN, W("2026-12-09", "2026-12-11"), opts)).toEqual({ kind: "ok", issues: 0, worklogs: [], requests: 1 });
    expect(await g.listWorklogs(BASE, TOKEN, DAY11, opts)).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    // Mặc định 420: ngày Jira = 11/12 → cửa sổ 09…11 thấy.
    g.setWorklogs(TOKEN, { issues });
    expect(await g.listWorklogs(BASE, TOKEN, W("2026-12-09", "2026-12-11"), opts)).toMatchObject({ kind: "ok", issues: 1 });
  });

  it("id vắng → đánh số tăng dần, ổn định giữa các lần đọc; id có sẵn giữ nguyên", async () => {
    const g = fake();
    g.setWorklogs(TOKEN, {
      issues: [{ key: "ABC-1", summary: "S", worklogs: [{ author: ME, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 60 }, { id: "777", author: AN, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 60 }, { author: ME, started: "2026-12-11T10:00:00.000+0700", timeSpentSeconds: 60 }] }],
    });
    const ids = async () => {
      const r = await g.listWorklogs(BASE, TOKEN, DAY11, opts);
      return r.kind === "ok" ? r.worklogs.map((w) => w.id) : [];
    };
    expect(await ids()).toEqual(["1", "777", "2"]);
    expect(await ids()).toEqual(["1", "777", "2"]);
  });

  it("dữ liệu theo token: đặt lại cùng token thay dữ liệu cũ; token khác giữ nguyên", async () => {
    const g = fake();
    const T2 = "fake-pat-other-0123456789abcdef" as JiraPat;
    g.setMyself(T2, { user: AN });
    g.setWorklogs(TOKEN, { status: 503 });
    g.setWorklogs(T2, { status: 429 });
    g.setWorklogs(TOKEN, { notJira: true });
    expect(await g.listWorklogs(BASE, TOKEN, DAY11, opts)).toEqual({ kind: "not_jira", requests: 1 });
    expect(await g.listWorklogs(BASE, T2, DAY11, opts)).toEqual({ kind: "http", status: 429, requests: 1 });
  });

  it.each([
    [{ status: 401 }, { kind: "unauthorized" }],
    [{ status: 403 }, { kind: "forbidden" }],
    [{ status: 400 }, { kind: "http", status: 400 }],
    [{ redirect: 302 }, { kind: "redirect", status: 302 }],
    [{ notJira: true as const }, { kind: "not_jira" }],
    [{ unreachable: "dns" as const }, { kind: "unreachable", reason: "dns" }],
    [{ limit: "too_large" as const }, { kind: "too_large" }],
    [{ limit: "too_many_issues" as const }, { kind: "too_many_issues" }],
    [{ limit: "too_many_worklogs" as const }, { kind: "too_many_worklogs" }],
    [{ limit: "incomplete" as const }, { kind: "incomplete" }],
  ])("kịch bản %j → %j", async (script, expected) => {
    const g = fake();
    g.setWorklogs(TOKEN, script);
    expect(await g.listWorklogs(BASE, TOKEN, DAY11, opts)).toMatchObject(expected);
  });

  it("đếm worklogReads mọi lần (mọi token, mọi kết quả); ghi lần cuối (chỉ unit); signal huỷ → timeout; reset", async () => {
    const g = fake();
    g.setWorklogs(TOKEN, { issues: [{ key: "ABC-1", worklogs: [{ author: ME, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 60 }] }] });
    expect(g.lastWorklogWindow()).toBeNull();
    await g.listWorklogs(BASE, TOKEN, DAY11, opts);
    await g.listWorklogs(BASE, "x-0123456789" as JiraPat, W("2026-12-01", "2026-12-03"), opts);
    const ac = new AbortController();
    ac.abort();
    expect(await g.listWorklogs(BASE, TOKEN, DAY11, { ...opts, signal: ac.signal })).toEqual({ kind: "unreachable", reason: "timeout", requests: 0 });
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 3, issueReads: 0, worklogWrites: 0 });
    expect(g.lastWorklogWindow()).toEqual({ baseUrl: BASE, token: TOKEN, window: DAY11 });
    g.reset();
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(g.lastWorklogWindow()).toBeNull();
    g.setMyself(TOKEN, { user: ME });
    expect(await g.listWorklogs(BASE, TOKEN, DAY11, opts)).toEqual({ kind: "ok", issues: 0, worklogs: [], requests: 1 });
  });
});

runJiraLogContract("FakeJiraGateway", {
  unreachable: JIRA_UNREACHABLE_REASONS,
  create: (scenario) => {
    const fake = new FakeJiraGateway();
    fake.setMyself(TOKEN, { user: CONTRACT_WORKLOG_ME });
    if ("issue" in scenario) fake.addIssues(TOKEN, [scenario.issue]);
    else {
      fake.addIssues(TOKEN, [{ key: CONTRACT_LOG_KEY }]);
      fake.setIssueRead(TOKEN, { key: CONTRACT_LOG_KEY, ...("status" in scenario ? { status: scenario.status } : scenario) });
      fake.setWrites(TOKEN, { steps: [], perIssue: { [CONTRACT_LOG_KEY]: scenario } });
    }
    const counts = () => fake.stats().issueReads + fake.stats().worklogWrites;
    return { gateway: fake, baseUrl: BASE, token: TOKEN, calls: counts, received: () => fake.writes().map(({ issueKey, query, body }) => ({ issueKey, query, body })) };
  },
});

describe("FakeJiraGateway.readIssue, addWorklog (096 Harness, AC-13)", () => {
  const ME = { key: "mai.k", name: "mai.jira-zq" };
  const OTHER = "fake-pat-other-0123456789abcdef" as JiraPat;
  const req = (started: string, minutes = 60, comment = "c") => ({ comment, started: started as JiraWorklogStarted, timeSpentSeconds: minutes * 60 });
  const DAY = { from: "2026-12-11" as JqlDate, to: "2026-12-11" as JqlDate };
  function fake() {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: ME });
    return g;
  }

  it("ticket tồn tại = tập thêm hoặc dữ liệu worklog (kể cả worklogs rỗng); /jira/worklogs sau không xoá tập thêm", async () => {
    const g = fake();
    g.setWorklogs(TOKEN, { issues: [{ key: "SM-1", summary: "Sao Mai dev", worklogs: [] }] });
    g.addIssues(TOKEN, [{ key: "QQ-5", summary: "Khác" }]);
    expect(await g.readIssue(BASE, TOKEN, "SM-1", opts)).toEqual({ kind: "ok", key: "SM-1", summary: "Sao Mai dev" });
    expect(await g.readIssue(BASE, TOKEN, "QQ-5", opts)).toEqual({ kind: "ok", key: "QQ-5", summary: "Khác" });
    g.setWorklogs(TOKEN, { issues: [] });
    expect(await g.readIssue(BASE, TOKEN, "QQ-5", opts)).toEqual({ kind: "ok", key: "QQ-5", summary: "Khác" });
    expect(await g.readIssue(BASE, TOKEN, "SM-1", opts)).toEqual({ kind: "not_found" });
    expect(await g.readIssue(BASE, OTHER, "QQ-5", opts)).toEqual({ kind: "unauthorized" });
    expect(g.stats().issueReads).toBe(5);
  });

  it("kịch bản đọc thay kết quả mặc định; addIssues cùng khoá bỏ kịch bản và thay summary", async () => {
    const g = fake();
    g.addIssues(TOKEN, [{ key: "SM-1" }]);
    g.setIssueRead(TOKEN, { key: "SM-1", status: 403 });
    expect(await g.readIssue(BASE, TOKEN, "SM-1", opts)).toEqual({ kind: "forbidden" });
    g.setIssueRead(TOKEN, { key: "SM-1", unreachable: "refused" });
    expect(await g.readIssue(BASE, TOKEN, "SM-1", opts)).toEqual({ kind: "unreachable", reason: "refused" });
    g.addIssues(TOKEN, [{ key: "SM-1", summary: "Mới" }]);
    expect(await g.readIssue(BASE, TOKEN, "SM-1", opts)).toEqual({ kind: "ok", key: "SM-1", summary: "Mới" });
  });

  it("ghi thành công: id tự tăng chung mọi token từ 700001; tác giả = myself; worklog xuất hiện trong listWorklogs", async () => {
    const g = fake();
    g.setMyself(OTHER, { user: { key: "an.k", name: "an.jira" } });
    g.setWorklogs(TOKEN, { issues: [{ key: "SM-1", summary: "Sao Mai dev", worklogs: [] }] });
    g.addIssues(OTHER, [{ key: "AB-1" }]);
    const a = await g.addWorklog(BASE, TOKEN, "SM-1", req("2026-12-11T09:00:00.000+0700", 90), opts);
    const b = await g.addWorklog(BASE, OTHER, "AB-1", req("2026-12-11T09:00:00.000+0700"), opts);
    expect(a).toEqual({ kind: "created", worklog: { id: "700001", startedAt: "2026-12-11T02:00:00.000Z", author: ME, timeSpentSeconds: 5400 } });
    expect(b).toMatchObject({ kind: "created", worklog: { id: "700002", author: { key: "an.k" } } });
    const listed = await g.listWorklogs(BASE, TOKEN, DAY, opts);
    expect(listed).toMatchObject({ kind: "ok", issues: 1, worklogs: [{ id: "700001", issueKey: "SM-1", issueSummary: "Sao Mai dev", timeSpentSeconds: 5400, comment: "c" }] });
    expect(await g.listWorklogs(BASE, OTHER, DAY, opts)).toMatchObject({ kind: "ok", issues: 1, worklogs: [{ id: "700002", issueKey: "AB-1" }] });
    g.reset();
    g.setMyself(TOKEN, { user: ME });
    g.addIssues(TOKEN, [{ key: "SM-1" }]);
    expect(await g.addWorklog(BASE, TOKEN, "SM-1", req("2026-12-11T09:00:00.000+0700"), opts)).toMatchObject({ worklog: { id: "700001" } });
  });

  it("perIssue không lấy bước hàng đợi; hàng đợi theo thứ tự rồi thành công; 401/404 mặc định không lấy bước; bước lỗi không tạo worklog", async () => {
    const g = fake();
    g.addIssues(TOKEN, [{ key: "SM-1" }, { key: "SM-2" }]);
    g.setWrites(TOKEN, { steps: [{ status: 400, errorMessages: ["Ticket đang ở kỳ đã khoá"] }, { unreachable: "timeout" }], perIssue: { "SM-2": { status: 403 } } });
    const r = (key: string, token: JiraPat = TOKEN) => g.addWorklog(BASE, token, key, req("2026-12-11T09:00:00.000+0700"), opts);
    expect(await r("SM-404")).toEqual({ kind: "not_found" });
    expect(await r("SM-1", OTHER)).toEqual({ kind: "unauthorized" });
    expect(await r("SM-2")).toEqual({ kind: "forbidden", messages: [] });
    expect(await r("SM-1")).toEqual({ kind: "rejected", status: 400, messages: ["Ticket đang ở kỳ đã khoá"] });
    expect(await r("SM-1")).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(await r("SM-1")).toMatchObject({ kind: "created", worklog: { id: "700001" } });
    expect(await r("SM-2")).toEqual({ kind: "forbidden", messages: [] });
    expect(g.stats().worklogWrites).toBe(7);
    expect(await g.listWorklogs(BASE, TOKEN, DAY, opts)).toMatchObject({ kind: "ok", worklogs: [{ id: "700001" }] });
  });

  it("override chỉ đổi response (và worklog lưu); started override sai dạng → not_jira, không tạo", async () => {
    const g = fake();
    g.addIssues(TOKEN, [{ key: "SM-1" }]);
    g.setWrites(TOKEN, { steps: [{ ok: true, startedOverride: "2026-12-10T09:00:00.000+0700", authorOverride: { key: "khac.k", name: "khac" } }, { ok: true, startedOverride: "hỏng" }] });
    expect(await g.addWorklog(BASE, TOKEN, "SM-1", req("2026-12-11T09:00:00.000+0700"), opts)).toEqual({
      kind: "created",
      worklog: { id: "700001", startedAt: "2026-12-10T02:00:00.000Z", author: { key: "khac.k", name: "khac" }, timeSpentSeconds: 3600 },
    });
    expect(await g.addWorklog(BASE, TOKEN, "SM-1", req("2026-12-11T09:00:00.000+0700"), opts)).toEqual({ kind: "not_jira" });
  });

  it("ghi lại mọi lần gọi (thân như adapter, query rỗng, asKey của token hay null); reset xoá tất cả", async () => {
    const g = fake();
    g.addIssues(TOKEN, [{ key: "SM-1" }]);
    await g.addWorklog(BASE, TOKEN, "SM-1", req("2026-12-11T09:00:00.000+0700", 30, "Họp"), opts);
    await g.addWorklog(BASE, OTHER, "SM-1", req("2026-12-11T09:30:00.000+0700", 30), opts);
    expect(g.writes()).toEqual([
      { issueKey: "SM-1", body: { comment: "Họp", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 1800 }, query: "", asKey: "mai.k" },
      { issueKey: "SM-1", body: { comment: "c", started: "2026-12-11T09:30:00.000+0700", timeSpentSeconds: 1800 }, query: "", asKey: null },
    ]);
    expect(JSON.stringify(g.writes())).not.toContain(TOKEN);
    g.reset();
    expect(g.writes()).toEqual([]);
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    g.setMyself(TOKEN, { user: ME });
    expect(await g.readIssue(BASE, TOKEN, "SM-1", opts)).toEqual({ kind: "not_found" });
  });

  it("signal đã huỷ → unreachable/timeout, vẫn đếm", async () => {
    const g = fake();
    g.addIssues(TOKEN, [{ key: "SM-1" }]);
    const ac = new AbortController();
    ac.abort();
    expect(await g.readIssue(BASE, TOKEN, "SM-1", { timeoutMs: 1, signal: ac.signal })).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(await g.addWorklog(BASE, TOKEN, "SM-1", req("2026-12-11T09:00:00.000+0700"), { timeoutMs: 1, signal: ac.signal })).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(g.stats()).toMatchObject({ issueReads: 1, worklogWrites: 1 });
  });
});

// ---- 102: biến thể Cloud (mục "Harness") ----

runJiraCloudContract("FakeJiraGateway", {
  unreachable: JIRA_UNREACHABLE_REASONS,
  create: (scenario) => {
    const token = CONTRACT_CLOUD_AUTH.apiToken;
    // Hai fake: `myself` lỗi theo kịch bản cho whoAmI; fake dữ liệu có người Cloud thật để kịch bản lỗi của đọc/ghi áp dụng (như Jira).
    const who = new FakeJiraGateway();
    const data = new FakeJiraGateway();
    if ("site" in scenario) {
      const me = { cloudUser: scenario.site.me ?? CONTRACT_CLOUD_ME };
      who.setMyself(token, me);
      data.setMyself(token, me);
      // (113) Như Jira Cloud: comment chữ của contract thành tài liệu ADF bằng hàm ghi của adapter; giá trị khác giữ nguyên.
      const issues = scenario.site.issues.map((i) => ({
        ...i,
        worklogs: i.worklogs.map((w) => (typeof w.comment === "string" ? { ...w, comment: adfDocOf(w.comment) } : w)),
      }));
      data.setWorklogs(token, { issues });
    } else {
      who.setMyself(token, scenario);
      data.setMyself(token, { cloudUser: CONTRACT_CLOUD_ME });
      data.setWorklogs(token, scenario);
      data.addIssues(token, [{ key: CONTRACT_LOG_KEY }]);
      data.setIssueRead(token, { key: CONTRACT_LOG_KEY, ...scenario });
      data.setWrites(token, { steps: [], perIssue: { [CONTRACT_LOG_KEY]: scenario } });
    }
    let requests = 0;
    // Fake không có server: số request "nhận được" của listWorklogs là `requests` nó báo.
    const gateway: JiraGateway = {
      checkServer: (u, o) => data.checkServer(u, o),
      whoAmI: (u, t, o) => who.whoAmI(u, t, o),
      readIssue: (u, t, k, o) => data.readIssue(u, t, k, o),
      addWorklog: (u, t, k, r, o) => data.addWorklog(u, t, k, r, o),
      readWorklog: (u, t, k, id, o) => data.readWorklog(u, t, k, id, o),
      updateWorklogStarted: (u, t, k, id, s, o) => data.updateWorklogStarted(u, t, k, id, s, o),
      deleteWorklog: (u, t, k, id, o) => data.deleteWorklog(u, t, k, id, o),
      listWorklogs: async (u, t, w, o) => {
        const r = await data.listWorklogs(u, t, w, o);
        requests += r.requests;
        return r;
      },
    };
    const calls = () => who.stats().myselfCalls + requests + data.stats().issueReads + data.stats().worklogWrites;
    return { gateway, baseUrl: BASE, calls, received: () => data.writes().map(({ issueKey, query, body }) => ({ issueKey, query, body })) };
  },
});

describe("FakeJiraGateway Cloud (102 mục Harness)", () => {
  const CLOUD = CONTRACT_CLOUD_AUTH;
  const MAI = { accountId: "712020:e2e-mai-0001", email: CLOUD.email as string, displayName: "Mai Nguyễn" };
  const req = { comment: "Họp\nsao-mai/web#1", started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 1800 };
  const W11: JqlWindow = { from: "2026-12-10" as JqlDate, to: "2026-12-12" as JqlDate };

  it("bảng tra theo apiToken; token user (Server) với JiraCloudAuth → unauthorized; PAT tới token cloudUser → unauthorized", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(CLOUD.apiToken, { cloudUser: MAI });
    expect(await g.whoAmI(BASE, CLOUD, opts)).toEqual({ kind: "ok", identity: { key: MAI.accountId, name: MAI.accountId, displayName: "Mai Nguyễn" } });
    expect(await g.whoAmI(BASE, CLOUD.apiToken as string as JiraPat, opts)).toEqual({ kind: "unauthorized" });
    g.setMyself(CLOUD.apiToken, { user: { key: "k", name: "n" } });
    expect(await g.whoAmI(BASE, CLOUD, opts)).toEqual({ kind: "unauthorized" });
    expect(g.lastWhoAmI()).toEqual({ baseUrl: BASE, token: CLOUD });
    expect(g.stats().myselfCalls).toBe(3);
  });

  it("worklog tạo bằng token Cloud: tác giả accountId, hiện ở listWorklogs; bản ghi thân ba khoá thuần, asKey = accountId", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(CLOUD.apiToken, { cloudUser: MAI });
    g.addIssues(CLOUD.apiToken, [{ key: "SM-1", summary: "Sao Mai" }]);
    const r = await g.addWorklog(BASE, CLOUD, "SM-1", req, opts);
    expect(r).toEqual({ kind: "created", worklog: { id: "700001", startedAt: "2026-12-11T02:00:00.000Z", author: { key: MAI.accountId, name: null }, timeSpentSeconds: 1800 } });
    expect(g.writes()).toEqual([{ issueKey: "SM-1", body: { comment: req.comment, started: req.started, timeSpentSeconds: 1800 }, query: "", asKey: MAI.accountId }]);
    const read = await g.listWorklogs(BASE, CLOUD, W11, opts);
    expect(read).toMatchObject({ kind: "ok", issues: 1, worklogs: [{ id: "700001", issueKey: "SM-1", issueSummary: "Sao Mai", author: { key: MAI.accountId, name: null } }] });
    // (113 D-6) Comment lưu dạng ADF như Jira Cloud, đọc lại qua ADF → chữ: khứ hồi giữ xuống dòng.
    expect(read.kind === "ok" ? read.worklogs[0]?.comment : undefined).toBe("Họp\nsao-mai/web#1");
  });

  it("(113 D-6) seed comment: token Cloud đọc ADF → chữ (chuỗi thô → null); token Server đọc chuỗi (object → null)", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(CLOUD.apiToken, { cloudUser: MAI });
    const at = "2026-12-11T09:00:00.000+0700";
    const author = { accountId: MAI.accountId };
    g.setWorklogs(CLOUD.apiToken, {
      issues: [
        {
          key: "SM-1",
          worklogs: [
            { id: "20001", author, started: at, timeSpentSeconds: 3600, comment: adfDocOf("Sửa form\nsao-mai/web#12") },
            { id: "20002", author, started: at, timeSpentSeconds: 3600, comment: "chuỗi thô không phải ADF" },
            { id: "20003", author, started: at, timeSpentSeconds: 3600, comment: 42 },
            { id: "20004", author, started: at, timeSpentSeconds: 3600 },
          ],
        },
      ],
    });
    const cloud = await g.listWorklogs(BASE, CLOUD, W11, opts);
    expect(cloud.kind === "ok" ? Object.fromEntries(cloud.worklogs.map((w) => [w.id, w.comment])) : null).toEqual({ "20001": "Sửa form\nsao-mai/web#12", "20002": null, "20003": null, "20004": null });

    const pat = "fake-pat-113-0123456789abcdef" as JiraPat;
    const me = { key: "mai.k", name: "mai" };
    g.setMyself(pat, { user: me });
    g.setWorklogs(pat, {
      issues: [
        {
          key: "ABC-1",
          worklogs: [
            { id: "10001", author: me, started: at, timeSpentSeconds: 3600, comment: "  Review\r\nQA  " },
            { id: "10002", author: me, started: at, timeSpentSeconds: 3600, comment: adfDocOf("ADF với token Server") },
          ],
        },
      ],
    });
    const server = await g.listWorklogs(BASE, pat, W11, opts);
    expect(server.kind === "ok" ? Object.fromEntries(server.worklogs.map((w) => [w.id, w.comment])) : null).toEqual({ "10001": "Review\nQA", "10002": null });
  });

  it("authorOverride với token Cloud → accountId khác (không còn là của mình)", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(CLOUD.apiToken, { cloudUser: MAI });
    g.addIssues(CLOUD.apiToken, [{ key: "SM-1" }]);
    g.setWrites(CLOUD.apiToken, { steps: [{ ok: true, authorOverride: { key: "712020:khac", name: "x" } }] });
    expect(await g.addWorklog(BASE, CLOUD, "SM-1", req, opts)).toMatchObject({ kind: "created", worklog: { author: { key: "712020:khac", name: null } } });
  });

  it("checkServer: version Cloud có hậu tố không versionNumbers → phần số đầu", async () => {
    const g = new FakeJiraGateway();
    g.setScript({ serverInfo: { version: "1001.0.0-SNAPSHOT", deploymentType: "Cloud" } });
    expect(await g.checkServer(BASE, opts)).toEqual({ kind: "ok", version: "1001.0.0-SNAPSHOT", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" });
  });
});

// ---- 204: đọc và sửa một worklog ----

for (const cloud of [false, true]) {
  runJiraEntryContract(`FakeJiraGateway (${cloud ? "Cloud" : "Server"})`, {
    unreachable: JIRA_UNREACHABLE_REASONS,
    create: (scenario) => {
      const fake = new FakeJiraGateway();
      const token = cloud ? CONTRACT_CLOUD_AUTH.apiToken : TOKEN;
      fake.setMyself(token, cloud ? { cloudUser: CONTRACT_CLOUD_ME } : { user: CONTRACT_WORKLOG_ME });
      const { id, started, timeSpentSeconds, comment } = CONTRACT_ENTRY;
      const restricted = "entry" in scenario && scenario.entry.restricted === true;
      const worklog = {
        id,
        started,
        timeSpentSeconds,
        author: cloud ? { accountId: CONTRACT_CLOUD_ME.accountId } : CONTRACT_WORKLOG_ME,
        comment: cloud ? adfDocOf(comment) : comment,
        ...(restricted ? { visibility: { type: "role", value: "Developers" } } : {}),
      };
      fake.setWorklogs(token, { issues: [{ key: CONTRACT_LOG_KEY, worklogs: [worklog] }] });
      if (!("entry" in scenario)) fake.setEdits(token, { reads: ["status" in scenario ? { status: scenario.status } : scenario], steps: [scenario], deletes: [scenario] });
      return {
        gateway: fake,
        baseUrl: BASE,
        auth: cloud ? CONTRACT_CLOUD_AUTH : TOKEN,
        otherAuth: cloud ? { ...CONTRACT_CLOUD_AUTH, apiToken: "khac-api-token-0123456789" as typeof CONTRACT_CLOUD_AUTH.apiToken } : ("khac-pat-0123456789abcdef" as JiraPat),
        author: cloud ? { key: CONTRACT_CLOUD_ME.accountId, name: null } : CONTRACT_WORKLOG_ME,
        calls: () => fake.edits().reads + fake.edits().edits.length + fake.deletes().length,
        received: () => fake.edits().edits.map(({ issueKey, worklogId, body }) => ({ issueKey, worklogId, body })),
      };
    },
  });
}

describe("FakeJiraGateway.updateWorklogStarted: kịch bản (204)", () => {
  const NEXT = "2026-12-10T09:15:00.000+0700" as JiraWorklogStarted;
  function fake() {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: CONTRACT_WORKLOG_ME });
    g.setWorklogs(TOKEN, { issues: [{ key: "SM-1", worklogs: [{ id: "5", author: CONTRACT_WORKLOG_ME, started: "2026-12-11T09:15:00.000+0700", timeSpentSeconds: 3600, comment: "a" }] }] });
    return g;
  }
  const startedAt = async (g: FakeJiraGateway) => {
    const r = await g.readWorklog(BASE, TOKEN, "SM-1", "5", opts);
    return r.kind === "ok" ? r.worklog.startedAt : r.kind;
  };

  it("applied: Jira đã sửa rồi mới lỗi; không applied thì chưa sửa", async () => {
    const g = fake();
    g.setEdits(TOKEN, { steps: [{ unreachable: "timeout" }, { unreachable: "timeout", applied: true }] });
    expect(await g.updateWorklogStarted(BASE, TOKEN, "SM-1", "5", NEXT, opts)).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(await startedAt(g)).toBe("2026-12-11T02:15:00.000Z");
    expect(await g.updateWorklogStarted(BASE, TOKEN, "SM-1", "5", NEXT, opts)).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(await startedAt(g)).toBe("2026-12-10T02:15:00.000Z");
  });

  it("keepStarted, timeSpentSeconds, comment: Jira trả 2xx với giá trị khác mong đợi; reset xoá kịch bản và bản ghi", async () => {
    const g = fake();
    g.setEdits(TOKEN, { steps: [{ ok: true, keepStarted: true }, { ok: true, timeSpentSeconds: 60, comment: "b" }] });
    expect(await g.updateWorklogStarted(BASE, TOKEN, "SM-1", "5", NEXT, opts)).toMatchObject({ kind: "updated", worklog: { startedAt: "2026-12-11T02:15:00.000Z", timeSpentSeconds: 3600 } });
    expect(await g.updateWorklogStarted(BASE, TOKEN, "SM-1", "5", NEXT, opts)).toMatchObject({ kind: "updated", worklog: { startedAt: "2026-12-10T02:15:00.000Z", timeSpentSeconds: 60, comment: "b" } });
    expect(g.edits().edits).toHaveLength(2);
    g.reset();
    expect(g.edits()).toEqual({ reads: 0, edits: [] });
  });
});

describe("FakeJiraGateway: Jira không gọi được (205 AC-8)", () => {
  it("kịch bản worklog unreachable thì đọc ticket cũng unreachable, không phải not_found", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: { key: "k", name: "n", displayName: "N" } });
    g.setWorklogs(TOKEN, { unreachable: "timeout" });
    expect(await g.readIssue(BASE, TOKEN, "SM-1", opts)).toEqual({ kind: "unreachable", reason: "timeout" });
  });
});
