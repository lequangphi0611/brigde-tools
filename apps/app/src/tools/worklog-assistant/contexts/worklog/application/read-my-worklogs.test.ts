import { afterEach, describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import type { JiraBaseUrl, JiraCallOptions, JiraAuth, JiraGateway, JiraWorklogRead, JqlWindow } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway, type FakeJiraIssueSeed } from "../../../test-harness/fake-jira-gateway.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { GetJiraConnection, SaveJiraToken } from "./jira-connection.ts";
import { JiraReadCache } from "./jira-read-cache.ts";
import { JIRA_WORKLOG_READ_TIMEOUT_MS, ReadMyWorklogs } from "./read-my-worklogs.ts";
import { JIRA_FLAVOR_SETTING_KEY } from "./jira-setup.ts";

const URL_A = "https://jira.example.test/jira";
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
const AN_AUTHOR = { key: "JIRAUSER10102", name: "an.jira-zq" };
const MAI = 7;
const NOW = "2026-12-11T03:00:00Z"; // 10:00 ngày 11/12 giờ VN

/** DATA_MAI của spec 090. */
const DATA_MAI: FakeJiraIssueSeed[] = [
  {
    key: "ABC-1",
    summary: "Sửa lỗi đăng nhập",
    worklogs: [
      { id: "10001", author: MAI_AUTHOR, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200 },
      { id: "10002", author: MAI_AUTHOR, started: "2026-12-11T13:00:00.000+0700", timeSpentSeconds: 5400 },
      { id: "10003", author: AN_AUTHOR, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 10800 },
    ],
  },
  {
    key: "OPS-7",
    summary: "Log work chung",
    worklogs: [
      { id: "10004", author: MAI_AUTHOR, started: "2026-12-11T15:00:00.000+0700", timeSpentSeconds: 10800 },
      { id: "10005", author: AN_AUTHOR, started: "2026-12-11T08:00:00.000+0700", timeSpentSeconds: 28800 },
      { id: "10006", author: MAI_AUTHOR, started: "2026-12-10T10:00:00.000+0700", timeSpentSeconds: 7200 },
    ],
  },
];

const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

function setup(opts: { gateway?: JiraGateway; onDayTotals?: ConstructorParameters<typeof ReadMyWorklogs>[0]["onDayTotals"] } = {}) {
  const masterKeys = new InMemoryMasterKeyStore();
  const f = jiraConnectionFixture({ masterKeys, cipher: new AesGcmSecretCipher(masterKeys) });
  const jira = new FakeJiraGateway();
  jira.setMyself(T_MAI, { user: J_MAI });
  f.setJiraUrl(URL_A);
  f.clock.set(NOW);
  const credentials = new JiraCredentials(f.deps);
  let tick = 0;
  const reader = new ReadMyWorklogs({ credentials, gateway: opts.gateway ?? jira, clock: f.clock, log: f.deps.log, elapsedMs: () => (tick += 125), ...(opts.onDayTotals ? { onDayTotals: opts.onDayTotals } : {}) });
  const connect = async () => {
    expect(await new SaveJiraToken({ ...f.deps, gateway: jira }).save(MAI, T_MAI)).toMatchObject({ ok: true });
    f.lines.length = 0;
  };
  return { ...f, jira, credentials, reader, connect, connection: () => new GetJiraConnection(f.deps).read(MAI) };
}

describe("ReadMyWorklogs.day (090 D-5, AC-17)", () => {
  it("hôm nay (date vắng): tổng + worklog của mình, sắp theo started; giờ VN do server tính; issueUrl; không tác giả", async () => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, { issues: DATA_MAI });
    const r = await s.reader.day(MAI, undefined);
    expect(r).toEqual({
      ok: true,
      day: {
        date: "2026-12-11",
        today: "2026-12-11",
        readAt: "2026-12-11T03:00:00.000Z",
        readTime: "10:00",
        totalSeconds: 23400,
        worklogs: [
          { id: "10001", issueKey: "ABC-1", issueSummary: "Sửa lỗi đăng nhập", startedAt: "2026-12-11T02:00:00.000Z", startTime: "09:00", timeSpentSeconds: 7200, issueUrl: `${URL_A}/browse/ABC-1`, description: null },
          { id: "10002", issueKey: "ABC-1", issueSummary: "Sửa lỗi đăng nhập", startedAt: "2026-12-11T06:00:00.000Z", startTime: "13:00", timeSpentSeconds: 5400, issueUrl: `${URL_A}/browse/ABC-1`, description: null },
          { id: "10004", issueKey: "OPS-7", issueSummary: "Log work chung", startedAt: "2026-12-11T08:00:00.000Z", startTime: "15:00", timeSpentSeconds: 10800, issueUrl: `${URL_A}/browse/OPS-7`, description: null },
        ],
      },
    });
    expect(JSON.stringify(r)).not.toMatch(/author|JIRAUSER|mai\.jira|an\.jira|Mai Nguyen|0123456789abcdef/);
    expect(s.lines).toEqual(["[jira] WORKLOG_READ by=7 days=1 result=ok requests=3 ms=125 issues=2 worklogs=6 mine=3"]);
  });

  it("(113 D-3, AC-10) description = comment của worklog của mình (Server chuỗi đã chuẩn hoá); comment của worklog người khác không rời use case, không vào log", async () => {
    const s = setup();
    await s.connect();
    const at = "2026-12-11T09:00:00.000+0700";
    s.jira.setWorklogs(T_MAI, {
      issues: [
        {
          key: "ABC-1",
          summary: "Form đăng nhập",
          worklogs: [
            { id: "10001", author: MAI_AUTHOR, started: at, timeSpentSeconds: 7200, comment: "Sửa form đăng nhập sao-mai/web#12" },
            { id: "10002", author: MAI_AUTHOR, started: "2026-12-11T13:00:00.000+0700", timeSpentSeconds: 5400, comment: "  Review PR\r\nvà họp  " },
            { id: "10003", author: MAI_AUTHOR, started: "2026-12-11T15:00:00.000+0700", timeSpentSeconds: 1800, comment: "   " },
            { id: "10005", author: AN_AUTHOR, started: at, timeSpentSeconds: 3600, comment: "Ghi chú riêng của an" },
          ],
        },
      ],
    });
    const r = await s.reader.day(MAI, "2026-12-11");
    expect(r.ok && r.day.worklogs.map((w) => [w.id, w.description])).toEqual([
      ["10001", "Sửa form đăng nhập sao-mai/web#12"],
      ["10002", "Review PR\nvà họp"],
      ["10003", null],
    ]);
    const range = await s.reader.range(MAI, "2026-12-11", "2026-12-11");
    expect(range.ok && range.days[0]?.worklogs.map((w) => w.description)).toEqual(["Sửa form đăng nhập sao-mai/web#12", "Review PR\nvà họp", null]);
    expect(JSON.stringify([r, range, s.lines])).not.toContain("Ghi chú riêng của an");
    expect(s.lines.join("\n")).not.toMatch(/Sửa form|Review PR/);
  });

  it("gửi listWorklogs tới địa chỉ đã gắn với token của JiraCredentials.forUser, cửa sổ ±1 ngày, hạn tổng 30 giây, signal của request", async () => {
    let seen: { baseUrl: JiraBaseUrl; token: JiraAuth; window: JqlWindow; opts: JiraCallOptions } | null = null;
    const gateway: JiraGateway = { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), 
      checkServer: async () => ({ kind: "not_jira" }),
      whoAmI: async () => ({ kind: "not_jira" }),
      listWorklogs: async (baseUrl, token, window, opts) => ((seen = { baseUrl, token, window, opts }), { kind: "ok", issues: 0, worklogs: [], requests: 1 }),
    };
    const s = setup({ gateway });
    await s.connect();
    const ac = new AbortController();
    await s.reader.day(MAI, "2026-12-01", { signal: ac.signal });
    expect(seen).toEqual({ baseUrl: URL_A, token: T_MAI, window: { from: "2026-11-30", to: "2026-12-02" }, opts: { timeoutMs: 30_000, signal: ac.signal } });
    expect(JIRA_WORKLOG_READ_TIMEOUT_MS).toBe(30_000);
  });

  it("ranh giới ngày theo giờ VN (UTC+7) của started, không theo TZ của tiến trình; worklog 00:00 ngày sau không thuộc ngày này", async () => {
    for (const zone of ["UTC", "America/Los_Angeles", "Asia/Ho_Chi_Minh"]) {
      process.env["TZ"] = zone;
      const s = setup();
      await s.connect();
      s.jira.setWorklogs(T_MAI, {
        jqlOffsetMinutes: 540,
        issues: [
          {
            key: "BND-1",
            worklogs: [
              { id: "20001", author: MAI_AUTHOR, started: "2026-12-11T00:15:00.000+0700", timeSpentSeconds: 1800 },
              { id: "20002", author: MAI_AUTHOR, started: "2026-12-10T17:30:00.000+0000", timeSpentSeconds: 3600 },
              { id: "20003", author: MAI_AUTHOR, started: "2026-12-12T00:00:00.000+0700", timeSpentSeconds: 600 },
            ],
          },
          { key: "BND-2", worklogs: [{ id: "20004", author: MAI_AUTHOR, started: "2026-12-12T01:30:00.000+0900", timeSpentSeconds: 2700 }] },
          { key: "BND-3", worklogs: [{ id: "20005", author: MAI_AUTHOR, started: "2026-12-10T23:30:00.000+0700", timeSpentSeconds: 3600 }] },
        ],
      });
      const d11 = await s.reader.day(MAI, "2026-12-11");
      expect(d11.ok && d11.day.worklogs.map((w) => [w.id, w.startTime])).toEqual([["20001", "00:15"], ["20002", "00:30"], ["20004", "23:30"]]);
      expect(d11.ok && d11.day.totalSeconds).toBe(8100);
      const d10 = await s.reader.day(MAI, "2026-12-10");
      expect(d10.ok && d10.day.worklogs.map((w) => [w.id, w.startTime, w.issueSummary])).toEqual([["20005", "23:30", null]]);
    }
  });

  it("hôm nay lấy từ Clock: 2026-12-10T17:30Z → 2026-12-11; sau khi đồng hồ qua nửa đêm VN → 2026-12-12; readTime theo lúc đọc xong", async () => {
    const s = setup();
    await s.connect();
    s.clock.set("2026-12-10T17:30:00Z");
    expect(await s.reader.day(MAI, undefined)).toMatchObject({ ok: true, day: { date: "2026-12-11", today: "2026-12-11", readTime: "00:30", totalSeconds: 0, worklogs: [] } });
    s.clock.set("2026-12-11T17:00:00Z");
    expect(await s.reader.day(MAI, undefined)).toMatchObject({ ok: true, day: { date: "2026-12-12", today: "2026-12-12", readTime: "00:00" } });
    expect(await s.reader.day(MAI, "2026-12-12")).toMatchObject({ ok: true, day: { date: "2026-12-12" } });
  });

  it.each(["2026-12-12", "2026-02-30", "hom-nay", "1999-12-31", "", "2026-12-1"])("ngày %j → invalid_date (kèm today), không gọi Jira, không log", async (raw) => {
    const s = setup();
    await s.connect();
    expect(await s.reader.day(MAI, raw)).toEqual({ ok: false, error: "invalid_date", today: "2026-12-11" });
    expect(s.jira.stats().worklogReads).toBe(0);
    expect(s.lines).toEqual([]);
  });

  it("chưa đặt địa chỉ / chưa kết nối / cần nhập lại → lỗi tương ứng, không gọi Jira, không log", async () => {
    const s = setup();
    expect(await s.reader.day(MAI, undefined)).toEqual({ ok: false, error: "not_connected" });
    await s.connect();
    s.masterKeys.lose();
    expect(await s.reader.day(MAI, undefined)).toEqual({ ok: false, error: "needs_reentry" });
    s.settings.values.clear();
    expect(await s.reader.day(MAI, undefined)).toEqual({ ok: false, error: "jira_url_not_set" });
    expect(s.jira.stats()).toEqual({ calls: 0, myselfCalls: 1, worklogReads: 0, issueReads: 0, worklogWrites: 0 });
    expect(s.lines).toEqual([]);
  });

  it("401 → reportUnauthorized (jira_rejected) rồi jira_read_failed unauthorized; lần sau needs_reentry không gọi Jira", async () => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, { status: 401 });
    expect(await s.reader.day(MAI, undefined)).toEqual({ ok: false, error: "jira_read_failed", read: { kind: "unauthorized" } });
    expect(s.connection()).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "jira_rejected" } });
    expect(s.lines).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=jira_rejected", "[jira] WORKLOG_READ by=7 days=1 result=unauthorized requests=1 ms=125"]);
    expect(await s.reader.day(MAI, undefined)).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.jira.stats().worklogReads).toBe(1);
  });

  it.each([
    [{ status: 403 }, { kind: "forbidden" }, "result=forbidden requests=1"],
    [{ status: 429 }, { kind: "http", status: 429 }, "result=http status=429 requests=1"],
    [{ redirect: 302 }, { kind: "redirect" }, "result=redirect status=302 requests=1"],
    [{ notJira: true as const }, { kind: "not_jira" }, "result=not_jira requests=1"],
    [{ unreachable: "timeout" as const }, { kind: "unreachable", reason: "timeout" }, "result=unreachable cause=timeout requests=1"],
    [{ limit: "too_large" as const }, { kind: "too_large" }, "result=too_large requests=1"],
    [{ limit: "too_many_issues" as const }, { kind: "too_many_issues" }, "result=too_many_issues requests=1"],
    [{ limit: "too_many_worklogs" as const }, { kind: "too_many_worklogs" }, "result=too_many_worklogs requests=6"],
    [{ limit: "incomplete" as const }, { kind: "incomplete" }, "result=incomplete requests=2"],
  ])("%j → jira_read_failed %j, không tổng, không đổi kết nối", async (script, read, line) => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, script);
    expect(await s.reader.day(MAI, undefined)).toEqual({ ok: false, error: "jira_read_failed", read });
    expect(s.connection()).toMatchObject({ ok: true, view: { state: "connected" } });
    expect(s.lines).toEqual([`[jira] WORKLOG_READ by=7 days=1 ${line} ms=125`]);
  });

  it("cổng ném (lỗi lắp ráp) → unreachable/network, message không đi tiếp", async () => {
    const gateway: JiraGateway = { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), 
      checkServer: async () => ({ kind: "not_jira" }),
      whoAmI: async () => ({ kind: "not_jira" }),
      listWorklogs: async (): Promise<JiraWorklogRead> => Promise.reject(new Error(`boom ${URL_A} ${T_MAI}`)),
    };
    const s = setup({ gateway });
    await s.connect();
    const r = await s.reader.day(MAI, undefined);
    expect(r).toEqual({ ok: false, error: "jira_read_failed", read: { kind: "unreachable", reason: "network" } });
    expect(s.lines).toEqual(["[jira] WORKLOG_READ by=7 days=1 result=unreachable cause=network requests=0 ms=125"]);
  });

  it("dòng log không chứa token, ngày, khoá ticket, summary, tác giả, địa chỉ", async () => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, { issues: DATA_MAI });
    await s.reader.day(MAI, "2026-12-10");
    expect(s.lines).toHaveLength(1);
    expect(s.lines[0]).not.toMatch(/2026|ABC|OPS|Sửa|Log work|JIRAUSER|mai\.jira|jira\.example|0123456789abcdef/);
  });
});

describe("ReadMyWorklogs.range (090 D-5, 091 dùng lại)", () => {
  it("1–31 ngày: mỗi ngày một phần tử (ngày rỗng = 0); một lần gọi Jira với cửa sổ nới", async () => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, { issues: DATA_MAI });
    const r = await s.reader.range(MAI, "2026-12-09", "2026-12-11");
    expect(r.ok && r.days.map((d) => [d.date, d.totalSeconds, d.worklogs.length])).toEqual([
      ["2026-12-09", 0, 0],
      ["2026-12-10", 7200, 1],
      ["2026-12-11", 23400, 3],
    ]);
    expect(s.jira.lastWorklogWindow()?.window).toEqual({ from: "2026-12-08", to: "2026-12-12" });
    expect(s.lines).toEqual(["[jira] WORKLOG_READ by=7 days=3 result=ok requests=3 ms=125 issues=2 worklogs=6 mine=4"]);
    expect((await s.reader.range(MAI, "2026-11-11", "2026-12-11")).ok).toBe(true);
  });

  it.each([
    ["2026-11-10", "2026-12-11"],
    ["2026-12-11", "2026-12-10"],
    ["2026-12-10", "2026-12-12"],
    ["x", "2026-12-11"],
    ["2026-12-11", "1999-12-31"],
  ])("%s … %s → invalid_date, không gọi Jira", async (from, to) => {
    const s = setup();
    await s.connect();
    expect(await s.reader.range(MAI, from, to)).toEqual({ ok: false, error: "invalid_date", today: "2026-12-11" });
    expect(s.jira.stats().worklogReads).toBe(0);
  });
});

describe("ReadMyWorklogs onDayTotals (092 D-4, AC-15)", () => {
  type Call = { userId: number; patRef: string; today: string; days: Array<{ date: string; totalSeconds: number }> };
  const recording = () => {
    const calls: Call[] = [];
    return { calls, onDayTotals: (c: { userId: number; patRef: string }, today: string, days: readonly { date: string; totalSeconds: number }[]) => calls.push({ userId: c.userId, patRef: c.patRef, today, days: [...days] }) };
  };

  it("gọi sau mỗi lần đọc thành công (day và range) với credential, hôm nay và tổng mọi ngày của khoảng", async () => {
    const rec = recording();
    const s = setup({ onDayTotals: rec.onDayTotals });
    await s.connect();
    s.jira.setWorklogs(T_MAI, { issues: DATA_MAI });
    await s.reader.day(MAI, "2026-12-10");
    await s.reader.range(MAI, "2026-12-09", "2026-12-11");
    const cred = s.credentials.forUser(MAI);
    if (!cred.ok) throw new Error("connected");
    expect(rec.calls).toEqual([
      { userId: MAI, patRef: cred.patRef, today: "2026-12-11", days: [{ date: "2026-12-10", totalSeconds: 7200 }] },
      {
        userId: MAI,
        patRef: cred.patRef,
        today: "2026-12-11",
        days: [
          { date: "2026-12-09", totalSeconds: 0 },
          { date: "2026-12-10", totalSeconds: 7200 },
          { date: "2026-12-11", totalSeconds: 23400 },
        ],
      },
    ]);
  });

  it("không gọi khi lỗi (Jira lỗi, invalid_date, chưa kết nối); lỗi của onDayTotals không làm hỏng lần đọc", async () => {
    const rec = recording();
    const s = setup({ onDayTotals: rec.onDayTotals });
    expect((await s.reader.day(MAI, undefined)).ok).toBe(false);
    await s.connect();
    expect((await s.reader.range(MAI, "2026-12-11", "2026-12-10")).ok).toBe(false);
    s.jira.setWorklogs(T_MAI, { status: 500 });
    expect((await s.reader.day(MAI, undefined)).ok).toBe(false);
    expect(rec.calls).toEqual([]);

    const t = setup({ onDayTotals: () => { throw new Error("boom"); } });
    await t.connect();
    t.jira.setWorklogs(T_MAI, { issues: DATA_MAI });
    expect(await t.reader.day(MAI, undefined)).toMatchObject({ ok: true, day: { totalSeconds: 23400 } });
  });
});

describe("ReadMyWorklogs trên Jira Cloud (102 D-6, AC-10)", () => {
  const API = "cloud-api-mai-0123456789abcdefWXYZ";
  const EMAIL = "mai@example.test";
  const ACC = "712020:e2e-mai-0001";
  const ACC_AN = "712020:e2e-an-0002";

  it("cùng code nghiệp vụ: listWorklogs với JiraCloudAuth đã lưu; chỉ worklog của accountId mình; log không có email/token/accountId", async () => {
    const seen: JiraAuth[] = [];
    const jira = new FakeJiraGateway();
    const gateway: JiraGateway = {
      checkServer: (u, o) => jira.checkServer(u, o),
      whoAmI: (u, a, o) => jira.whoAmI(u, a, o),
      listWorklogs: (u: JiraBaseUrl, a: JiraAuth, w: JqlWindow, o: JiraCallOptions): Promise<JiraWorklogRead> => (seen.push(a), jira.listWorklogs(u, a, w, o)),
      readIssue: (u, a, k, o) => jira.readIssue(u, a, k, o),
      addWorklog: (u, a, k, r, o) => jira.addWorklog(u, a, k, r, o),
      readWorklog: (u, a, k, id, o) => jira.readWorklog(u, a, k, id, o),
      updateWorklogStarted: (u, a, k, id, s, o) => jira.updateWorklogStarted(u, a, k, id, s, o),
      deleteWorklog: (u, a, k, id, o) => jira.deleteWorklog(u, a, k, id, o),
    };
    const s = setup({ gateway });
    s.settings.set(JIRA_FLAVOR_SETTING_KEY, "cloud");
    jira.setMyself(API, { cloudUser: { accountId: ACC, email: EMAIL, displayName: "Mai Nguyễn" } });
    jira.setWorklogs(API, {
      issues: [
        {
          key: "SM-1",
          summary: "Sao Mai",
          worklogs: [
            { id: "1", author: { accountId: ACC }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 },
            { id: "2", author: { accountId: ACC_AN }, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 7200 },
          ],
        },
        { key: "SM-2", worklogs: [{ id: "3", author: { accountId: ACC }, started: "2026-12-11T13:00:00.000+0700", timeSpentSeconds: 3600 }] },
      ],
    });
    expect((await new SaveJiraToken({ ...s.deps, gateway: jira }).save(MAI, { email: EMAIL, apiToken: API })).ok).toBe(true);
    s.lines.length = 0;
    const r = await s.reader.day(MAI, "2026-12-11");
    expect(r).toMatchObject({ ok: true, day: { totalSeconds: 9000, worklogs: [{ id: "1", issueKey: "SM-1" }, { id: "3", issueKey: "SM-2" }] } });
    expect(seen).toEqual([{ flavor: "cloud", email: EMAIL, apiToken: API }]);
    expect(s.lines).toEqual(["[jira] WORKLOG_READ by=7 days=1 result=ok requests=3 ms=125 issues=2 worklogs=3 mine=2"]);
    const text = JSON.stringify([r, s.lines]);
    for (const secret of [EMAIL, API, ACC, ACC_AN]) expect(text).not.toContain(secret);
  });

  it("đổi loại sau khi kết nối → needs_reentry, không gọi Jira", async () => {
    const s = setup();
    await s.connect();
    s.settings.set(JIRA_FLAVOR_SETTING_KEY, "cloud");
    expect(await s.reader.day(MAI, "2026-12-11")).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.jira.stats().worklogReads).toBe(0);
  });
});

describe("ReadMyWorklogs nạp JiraReadCache (205)", () => {
  it("đọc xong thì nhớ worklog của mình; app ghi worklog trong lúc đang đọc thì bỏ kết quả đó", async () => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, { issues: DATA_MAI });
    const cache = new JiraReadCache(s.clock);
    let duringRead = () => {};
    const gateway = new Proxy(s.jira, {
      get: (target, key) => {
        if (key === "listWorklogs") return async (...args: Parameters<JiraGateway["listWorklogs"]>) => (duringRead(), target.listWorklogs(...args));
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const reader = new ReadMyWorklogs({ credentials: s.credentials, gateway, clock: s.clock, log: s.deps.log, cache });
    const remembered = () => {
      const credential = s.credentials.forUser(MAI);
      if (!credential.ok) throw new Error(credential.reason);
      return cache.dayOf(credential, "2026-12-11" as Parameters<JiraReadCache["dayOf"]>[1])?.map((w) => w.id) ?? null;
    };
    duringRead = () => cache.forgetDays(MAI);
    expect((await reader.day(MAI, undefined)).ok).toBe(true);
    expect(remembered()).toBeNull();
    duringRead = () => {};
    await reader.day(MAI, undefined);
    expect(remembered()).toEqual(["10001", "10002", "10004"]);
  });
});
