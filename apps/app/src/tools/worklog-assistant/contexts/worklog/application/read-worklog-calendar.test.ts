import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { afterEach, describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import type { JiraGateway, JqlWindow } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway, type FakeJiraIssueSeed } from "../../../test-harness/fake-jira-gateway.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { SqliteDayOffRepository } from "../infrastructure/sqlite-day-off-repository.ts";
import type { DayOffRepository } from "./day-off-repository.port.ts";
import { SetDayOff } from "./day-off.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { GetJiraConnection, SaveJiraToken } from "./jira-connection.ts";
import { ReadMyWorklogs } from "./read-my-worklogs.ts";
import { ReadWorklogCalendar, type WorklogCalendarDto } from "./read-worklog-calendar.ts";

const URL_A = "https://jira.e2e.test";
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
const AN_AUTHOR = { key: "JIRAUSER10102", name: "an.jira-zq" };
const MAI = 7;
const AN = 8;
const NOW = "2026-12-11T03:00:00Z"; // 10:00 thứ Sáu 11/12 giờ VN

const wl = (id: string, author: typeof MAI_AUTHOR, started: string, timeSpentSeconds: number) => ({ id, author, started, timeSpentSeconds });
/** DATA_CAL của spec 091. */
const DATA_CAL: FakeJiraIssueSeed[] = [
  { key: "CAL-3", summary: "Chuẩn bị sprint mới", worklogs: [wl("50001", MAI_AUTHOR, "2026-11-30T23:30:00.000+0700", 3600)] },
  {
    key: "CAL-1",
    summary: "Lịch họp tuần với khách",
    worklogs: [
      wl("50002", MAI_AUTHOR, "2026-12-01T09:00:00.000+0700", 25200),
      wl("50004", MAI_AUTHOR, "2026-12-05T10:00:00.000+0700", 7200),
      wl("50005", MAI_AUTHOR, "2026-12-07T09:00:00.000+0700", 14400),
      wl("50010", MAI_AUTHOR, "2026-12-10T09:00:00.000+0700", 27000),
      wl("50011", MAI_AUTHOR, "2026-12-11T09:00:00.000+0700", 10800),
      wl("50012", MAI_AUTHOR, "2026-12-12T00:30:00.000+0700", 1800),
    ],
  },
  {
    key: "CAL-2",
    summary: "Báo cáo tiến độ tháng",
    worklogs: [wl("50003", MAI_AUTHOR, "2026-12-02T09:00:00.000+0700", 25140), wl("50008", MAI_AUTHOR, "2026-12-08T09:00:00.000+0700", 14400), wl("50009", MAI_AUTHOR, "2026-12-08T23:30:00.000+0700", 10800)],
  },
  { key: "OPS-7", summary: "Log work chung", worklogs: [wl("50006", MAI_AUTHOR, "2026-12-07T14:00:00.000+0700", 14400), wl("50007", AN_AUTHOR, "2026-12-07T08:00:00.000+0700", 28800)] },
];

const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

function setup(opts: { gateway?: JiraGateway; dayOffs?: DayOffRepository } = {}) {
  const masterKeys = new InMemoryMasterKeyStore();
  const f = jiraConnectionFixture({ masterKeys, cipher: new AesGcmSecretCipher(masterKeys) });
  const jira = new FakeJiraGateway();
  jira.setMyself(T_MAI, { user: J_MAI });
  f.setJiraUrl(URL_A);
  f.clock.set(NOW);
  const credentials = new JiraCredentials(f.deps);
  const readMyWorklogs = new ReadMyWorklogs({ credentials, gateway: opts.gateway ?? jira, clock: f.clock, log: f.deps.log, elapsedMs: () => 0 });
  const dayOffs = opts.dayOffs ?? new SqliteDayOffRepository(f.db);
  const calendar = new ReadWorklogCalendar({ readMyWorklogs, dayOffs, credentials, clock: f.clock });
  const setDayOff = new SetDayOff({ dayOffs, claims: { whileChanging: (_userId, change) => change() }, unitOfWork: new SqliteUnitOfWork(f.db), clock: f.clock });
  const connect = async () => {
    expect(await new SaveJiraToken({ ...f.deps, gateway: jira }).save(MAI, T_MAI)).toMatchObject({ ok: true });
    f.lines.length = 0;
  };
  return { ...f, jira, calendar, setDayOff, connect, connection: () => new GetJiraConnection(f.deps).read(MAI) };
}

const dto = (r: Awaited<ReturnType<ReadWorklogCalendar["read"]>>): WorklogCalendarDto => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.calendar;
};

describe("ReadWorklogCalendar (091 D-2, D-5, AC-16)", () => {
  it("không query → tháng của hôm nay; đúng một listWorklogs với [01/12, 11/12] (cửa sổ ±1 ngày); DTO như spec", async () => {
    for (const zone of ["UTC", "Asia/Ho_Chi_Minh", "America/Los_Angeles"]) {
      process.env["TZ"] = zone;
      const s = setup();
      await s.connect();
      s.jira.setWorklogs(T_MAI, { issues: DATA_CAL });
      const cal = dto(await s.calendar.read(MAI, {}));
      expect(s.jira.stats().worklogReads).toBe(1);
      expect(s.jira.lastWorklogWindow()).toEqual({ baseUrl: URL_A, token: T_MAI, window: { from: "2026-11-30", to: "2026-12-12" } });
      expect(Object.keys(cal).sort()).toEqual(["days", "from", "maxDate", "read", "to", "today", "totalSeconds", "view", "weeks"]);
      expect(cal).toMatchObject({ view: "month", from: "2026-12-01", to: "2026-12-31", today: "2026-12-11", maxDate: "2027-12-12", read: { readAt: "2026-12-11T03:00:00.000Z", readTime: "10:00" }, totalSeconds: 149_340 });
      expect(cal.days).toHaveLength(31);
      expect(Object.keys(cal.days[0]!).sort()).toEqual(["baseStatus", "date", "dayOff", "status", "totalSeconds", "weekday"]);
      expect(cal.days.filter((d) => d.status === "short").map((d) => d.date)).toEqual(["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-09"]);
      expect(cal.weeks).toEqual([
        { from: "2026-12-01", to: "2026-12-06", totalSeconds: 57_540 },
        { from: "2026-12-07", to: "2026-12-13", totalSeconds: 91_800 },
        { from: "2026-12-14", to: "2026-12-20", totalSeconds: null },
        { from: "2026-12-21", to: "2026-12-27", totalSeconds: null },
        { from: "2026-12-28", to: "2026-12-31", totalSeconds: null },
      ]);
      const text = JSON.stringify(cal);
      expect(text).not.toMatch(/author|JIRAUSER|mai\.jira|Mai Nguyen|0123456789abcdef|jira\.e2e\.test|CAL-|OPS-|Lịch họp|Báo cáo|sprint|Log work/);
      expect(s.lines).toEqual(["[jira] WORKLOG_READ by=7 days=11 result=ok requests=5 ms=0 issues=4 worklogs=12 mine=9"]);
    }
  });

  it("tháng đã qua đọc cả tháng; tuần chứa hôm nay đọc [T2, hôm nay]; tuần vắt tháng", async () => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, { issues: DATA_CAL });
    const nov = dto(await s.calendar.read(MAI, { month: "2026-11" }));
    expect(s.jira.lastWorklogWindow()?.window).toEqual({ from: "2026-10-31", to: "2026-12-01" });
    expect([nov.totalSeconds, nov.days.filter((d) => d.status === "short").length]).toEqual([3600, 21]);
    const week = dto(await s.calendar.read(MAI, { week: "2026-12-09" }));
    expect(s.jira.lastWorklogWindow()?.window).toEqual({ from: "2026-12-06", to: "2026-12-12" });
    expect(week).toMatchObject({ view: "week", from: "2026-12-07", to: "2026-12-13", totalSeconds: 91_800, weeks: [{ from: "2026-12-07", to: "2026-12-13", totalSeconds: 91_800 }] });
    const cross = dto(await s.calendar.read(MAI, { week: "2026-12-03" }));
    expect(cross).toMatchObject({ from: "2026-11-30", to: "2026-12-06", totalSeconds: 61_140 });
    expect(cross.days.filter((d) => d.status === "short")).toHaveLength(4);
    expect(s.jira.stats().worklogReads).toBe(3);
  });

  it("kỳ toàn tương lai: không gọi Jira (read null, tổng null) nhưng vẫn báo lỗi kết nối 409; ngày nghỉ tương lai có", async () => {
    const s = setup();
    expect(await s.calendar.read(MAI, { month: "2027-01" })).toEqual({ ok: false, error: "not_connected" });
    await s.connect();
    expect(s.setDayOff.mark(MAI, "2027-01-01")).toEqual({ ok: true, date: "2027-01-01", dayOff: true });
    const jan = dto(await s.calendar.read(MAI, { month: "2027-01" }));
    expect(jan).toMatchObject({ view: "month", from: "2027-01-01", to: "2027-01-31", today: "2026-12-11", maxDate: "2027-12-12", read: null, totalSeconds: null });
    expect(jan.weeks.every((w) => w.totalSeconds === null)).toBe(true);
    expect(jan.days[0]).toEqual({ date: "2027-01-01", weekday: 5, totalSeconds: null, dayOff: true, baseStatus: "future", status: "day_off" });
    expect(dto(await s.calendar.read(MAI, { week: "2026-12-31" }))).toMatchObject({ read: null, from: "2026-12-28", to: "2027-01-03" });
    expect(dto(await s.calendar.read(MAI, { month: "2027-12" }))).toMatchObject({ read: null });
    s.masterKeys.lose();
    expect(await s.calendar.read(MAI, { month: "2027-01" })).toEqual({ ok: false, error: "needs_reentry" });
    s.settings.values.clear();
    expect(await s.calendar.read(MAI, { month: "2027-01" })).toEqual({ ok: false, error: "jira_url_not_set" });
    expect(s.jira.stats().worklogReads).toBe(0);
    expect(s.lines).toEqual([]);
  });

  it.each([[{ month: "2026-13" }], [{ month: "1999-12" }], [{ month: "2028-01" }], [{ week: "2026-02-30" }], [{ week: "2000-01-01" }]])(
    "kỳ không hợp lệ %j → invalid_period kèm today, maxDate; không gọi Jira, không cần kết nối",
    async (q) => {
      const s = setup();
      expect(await s.calendar.read(MAI, q)).toEqual({ ok: false, error: "invalid_period", today: "2026-12-11", maxDate: "2027-12-12" });
      expect(s.jira.stats().worklogReads).toBe(0);
      expect(s.lines).toEqual([]);
    },
  );

  it("lỗi đọc map nguyên kèm today, maxDate; không có tổng; không đọc DayOffRepository", async () => {
    let listed = 0;
    const dayOffs: DayOffRepository = { listBetween: () => ((listed += 1), []), mark: () => undefined, unmark: () => undefined };
    const s = setup({ dayOffs });
    await s.connect();
    s.jira.setWorklogs(T_MAI, { limit: "too_many_issues" });
    expect(await s.calendar.read(MAI, { month: "2026-12" })).toEqual({ ok: false, error: "jira_read_failed", read: { kind: "too_many_issues" }, today: "2026-12-11", maxDate: "2027-12-12" });
    s.jira.setWorklogs(T_MAI, { status: 429 });
    expect(await s.calendar.read(MAI, {})).toEqual({ ok: false, error: "jira_read_failed", read: { kind: "http", status: 429 }, today: "2026-12-11", maxDate: "2027-12-12" });
    s.jira.setWorklogs(T_MAI, { unreachable: "timeout" });
    expect(await s.calendar.read(MAI, { week: "2026-12-11" })).toEqual({ ok: false, error: "jira_read_failed", read: { kind: "unreachable", reason: "timeout" }, today: "2026-12-11", maxDate: "2027-12-12" });
    expect(listed).toBe(0);
  });

  it("401 → kết nối thành needs_reentry; lần sau 409 needs_reentry không gọi Jira", async () => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, { status: 401 });
    expect(await s.calendar.read(MAI, {})).toEqual({ ok: false, error: "jira_read_failed", read: { kind: "unauthorized" }, today: "2026-12-11", maxDate: "2027-12-12" });
    expect(s.connection()).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "jira_rejected" } });
    expect(await s.calendar.read(MAI, {})).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.jira.stats().worklogReads).toBe(1);
    expect(s.lines).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=jira_rejected", "[jira] WORKLOG_READ by=7 days=11 result=unauthorized requests=1 ms=0"]);
  });

  it("ngày nghỉ của chính mình áp vào status; ngày nghỉ của người khác không ảnh hưởng; tổng không đổi", async () => {
    const s = setup();
    await s.connect();
    s.jira.setWorklogs(T_MAI, { issues: DATA_CAL });
    s.setDayOff.mark(AN, "2026-12-03");
    s.setDayOff.mark(MAI, "2026-12-04");
    s.setDayOff.mark(MAI, "2026-12-11");
    s.setDayOff.mark(MAI, "2026-11-30"); // ngoài kỳ tháng 12
    const cal = dto(await s.calendar.read(MAI, { month: "2026-12" }));
    expect(cal.days.filter((d) => d.dayOff).map((d) => d.date)).toEqual(["2026-12-04", "2026-12-11"]);
    expect(cal.days.find((d) => d.date === "2026-12-03")).toMatchObject({ dayOff: false, status: "short" });
    expect(cal.days.find((d) => d.date === "2026-12-04")).toMatchObject({ dayOff: true, baseStatus: "short", status: "day_off" });
    expect(cal.days.find((d) => d.date === "2026-12-11")).toMatchObject({ dayOff: true, baseStatus: "today", status: "day_off", totalSeconds: 10_800 });
    expect([cal.totalSeconds, cal.days.filter((d) => d.status === "short").length]).toEqual([149_340, 3]);
  });

  it("today của response là today của lần đọc; signal của request tới cổng", async () => {
    let seen: { window: JqlWindow; signal: AbortSignal | undefined } | null = null;
    const s = setup({
      gateway: { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), 
        checkServer: async () => ({ kind: "not_jira" }),
        whoAmI: async () => ({ kind: "not_jira" }),
        listWorklogs: async (_b, _t, window, opts) => ((seen = { window, signal: opts.signal }), { kind: "ok", issues: 0, worklogs: [], requests: 1 }),
      },
    });
    await s.connect();
    const ac = new AbortController();
    s.clock.set("2026-12-31T16:59:00Z"); // 23:59 ngày 31/12 giờ VN
    const cal = dto(await s.calendar.read(MAI, {}, { signal: ac.signal }));
    expect(cal).toMatchObject({ today: "2026-12-31", maxDate: "2028-01-01", read: { readTime: "23:59" } });
    expect(seen).toEqual({ window: { from: "2026-11-30", to: "2027-01-01" }, signal: ac.signal });
    expect(cal.days.filter((d) => d.status === "today").map((d) => d.date)).toEqual(["2026-12-31"]);
  });
});
