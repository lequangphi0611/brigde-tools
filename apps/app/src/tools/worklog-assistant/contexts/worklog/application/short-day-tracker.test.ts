import { afterEach, describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import type { ChangeTopic, SignalTarget } from "../../../../../shared/ports/change-signals.port.ts";
import type { JiraBaseUrl, JiraCallOptions, JiraGateway, JiraPat, JiraWorklogRead, JqlWindow } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway, type FakeJiraIssueSeed } from "../../../test-harness/fake-jira-gateway.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { SqliteDayOffRepository } from "../infrastructure/sqlite-day-off-repository.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { DeleteJiraToken, SaveJiraToken } from "./jira-connection.ts";
import { ReadMyWorklogs } from "./read-my-worklogs.ts";
import { SHORT_DAY_COUNT_TTL_MS, ShortDayTracker, WORKLOG_REMINDER_TOPIC, type ShortDayStatus } from "./short-day-tracker.ts";

const URL_A = "https://jira.e2e.test";
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_MAI2 = "e2e-pat-mai2-0123456789abcdefMNOP";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI_AUTHOR = { key: J_MAI.key, name: J_MAI.name };
const MAI = 7;
const LINK_AT = "2026-09-15T03:00:00Z";
const NOW = "2026-12-11T03:00:00Z"; // 10:00 thứ Sáu 11/12 giờ VN

const wl = (id: string, started: string, timeSpentSeconds: number) => ({ id, author: MAI_AUTHOR, started, timeSpentSeconds });
/** DATA_CAL của spec 091 (chỉ worklog của mai). */
const DATA_CAL: FakeJiraIssueSeed[] = [
  { key: "CAL-3", summary: "Chuẩn bị sprint mới", worklogs: [wl("50001", "2026-11-30T23:30:00.000+0700", 3600)] },
  {
    key: "CAL-1",
    summary: "Lịch họp tuần với khách",
    worklogs: [
      wl("50002", "2026-12-01T09:00:00.000+0700", 25200),
      wl("50004", "2026-12-05T10:00:00.000+0700", 7200),
      wl("50005", "2026-12-07T09:00:00.000+0700", 14400),
      wl("50010", "2026-12-10T09:00:00.000+0700", 27000),
      wl("50011", "2026-12-11T09:00:00.000+0700", 10800),
    ],
  },
  { key: "CAL-2", summary: "Báo cáo tiến độ tháng", worklogs: [wl("50003", "2026-12-02T09:00:00.000+0700", 25140), wl("50008", "2026-12-08T09:00:00.000+0700", 25200)] },
  { key: "OPS-7", summary: "Log work chung", worklogs: [wl("50006", "2026-12-07T14:00:00.000+0700", 14400)] },
];

const originalTz = process.env["TZ"];
afterEach(() => {
  if (originalTz === undefined) delete process.env["TZ"];
  else process.env["TZ"] = originalTz;
});

/** Cổng Jira bọc `FakeJiraGateway`: ghi cửa sổ, đếm số lần đọc đang chạy cùng lúc, giữ lời đọc tới khi `release` (khi `hold`). */
class GatedGateway implements JiraGateway {
  hold = false;
  throwNext = false;
  /** Lời đọc thứ `n` (đếm từ 1) trả `read` thay vì hỏi fake. */
  failCall: { n: number; read: JiraWorklogRead } | null = null;
  readonly windows: JqlWindow[] = [];
  inFlight = 0;
  maxInFlight = 0;
  private readonly waiting: Array<() => void> = [];
  constructor(private readonly inner: FakeJiraGateway) {}
  checkServer: JiraGateway["checkServer"] = (b, o) => this.inner.checkServer(b, o);
  whoAmI: JiraGateway["whoAmI"] = (b, t, o) => this.inner.whoAmI(b, t, o);
  readIssue: JiraGateway["readIssue"] = (b, t, k, o) => this.inner.readIssue(b, t, k, o);
  addWorklog: JiraGateway["addWorklog"] = (b, t, k, r, o) => this.inner.addWorklog(b, t, k, r, o);
  readWorklog: JiraGateway["readWorklog"] = (b, t, k, id, o) => this.inner.readWorklog(b, t, k, id, o);
  updateWorklogStarted: JiraGateway["updateWorklogStarted"] = (b, t, k, id, s, o) => this.inner.updateWorklogStarted(b, t, k, id, s, o);
  deleteWorklog: JiraGateway["deleteWorklog"] = (b, t, k, id, o) => this.inner.deleteWorklog(b, t, k, id, o);
  async listWorklogs(baseUrl: JiraBaseUrl, token: JiraPat, window: JqlWindow, opts: JiraCallOptions): Promise<JiraWorklogRead> {
    this.windows.push(window);
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      if (this.hold) await new Promise<void>((resolve) => this.waiting.push(resolve));
      if (this.failCall !== null && this.failCall.n === this.windows.length) return this.failCall.read;
      if (this.throwNext) {
        this.throwNext = false;
        throw new Error("boom");
      }
      return await this.inner.listWorklogs(baseUrl, token, window, opts);
    } finally {
      this.inFlight -= 1;
    }
  }
  /** Thả mọi lời đọc đang giữ và chờ chúng chạy xong. */
  async release(): Promise<void> {
    this.hold = false;
    for (const resolve of this.waiting.splice(0)) resolve();
    await settle();
  }
}

/** Chờ mọi việc nền (microtask + setImmediate) chạy xong. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

function setup(opts: { autoRefresh?: boolean } = {}) {
  const masterKeys = new InMemoryMasterKeyStore();
  const f = jiraConnectionFixture({ masterKeys, cipher: new AesGcmSecretCipher(masterKeys) });
  const fake = new FakeJiraGateway();
  fake.setMyself(T_MAI, { user: J_MAI });
  fake.setMyself(T_MAI2, { user: J_MAI });
  fake.setWorklogs(T_MAI, { issues: DATA_CAL });
  fake.setWorklogs(T_MAI2, { issues: DATA_CAL });
  const gateway = new GatedGateway(fake);
  f.setJiraUrl(URL_A);
  const credentials = new JiraCredentials(f.deps);
  const signals: Array<{ topics: readonly ChangeTopic[]; target?: SignalTarget }> = [];
  const signalSink = { signal: (topics: readonly ChangeTopic[], target?: SignalTarget) => signals.push({ topics: [...topics], ...(target ? { target } : {}) }) };
  let auto = opts.autoRefresh ?? true;
  let refreshes = 0;
  const holder: { tracker?: ShortDayTracker } = {};
  const readMyWorklogs = new ReadMyWorklogs({
    credentials, gateway, clock: f.clock, log: f.deps.log, elapsedMs: () => 0,
    onDayTotals: (c, today, days) => holder.tracker?.record(c, today, days),
  });
  const dayOffs = new SqliteDayOffRepository(f.db);
  const tracker = new ShortDayTracker({
    credentials, readMyWorklogs, dayOffs, clock: f.clock, signals: signalSink, log: f.deps.log, autoRefresh: () => auto, elapsedMs: () => 0,
    onRefreshed: () => (refreshes += 1),
  });
  holder.tracker = tracker;
  const save = new SaveJiraToken({ ...f.deps, gateway: fake });
  const connect = async (at = LINK_AT, token = T_MAI) => {
    f.clock.set(at);
    expect(await save.save(MAI, token)).toMatchObject({ ok: true });
    f.clock.set(NOW);
    f.lines.length = 0;
  };
  return {
    ...f, fake, gateway, tracker, readMyWorklogs, dayOffs, signals, connect,
    reads: () => fake.stats().worklogReads,
    refreshes: () => refreshes,
    setAuto: (on: boolean) => (auto = on),
    jiraLines: () => f.lines.filter((l) => l.startsWith("[jira] REMINDER_COUNT")),
  };
}

const OK_25: ShortDayStatus = { state: "ok", count: 25, from: "2026-11-01" as VnDate, to: "2026-12-10" as VnDate, readAt: "2026-12-11T03:00:00.000Z", refreshing: false };

describe("ShortDayTracker (092 D-3, AC-14)", () => {
  it("lần hỏi đầu → counting và đúng một lần làm mới; hỏi lại khi đang làm mới không khởi động lần thứ hai; xong → ok 25, mọi TZ", async () => {
    for (const zone of ["UTC", "Asia/Ho_Chi_Minh", "America/Los_Angeles"]) {
      process.env["TZ"] = zone;
      const s = setup();
      await s.connect();
      s.gateway.hold = true;
      expect(s.tracker.statusOf(MAI)).toEqual({ state: "counting" });
      expect(s.tracker.statusOf(MAI)).toEqual({ state: "counting" });
      await settle();
      expect(s.gateway.windows).toHaveLength(1); // tuần tự: khoảng thứ hai chưa bắt đầu
      await s.gateway.release();
      expect(s.gateway.maxInFlight).toBe(1);
      expect(s.reads()).toBe(2);
      expect(s.refreshes()).toBe(1);
      expect(s.tracker.statusOf(MAI)).toEqual(OK_25);
      expect(s.reads()).toBe(2);
    }
  });

  it("làm mới đọc tuần tự hai khoảng [01/11..30/11], [01/12..10/12] qua ReadMyWorklogs.range (cửa sổ JQL ±1 ngày); tháng 10 không tính", async () => {
    const s = setup();
    await s.connect();
    s.fake.setWorklogs(T_MAI, { issues: [...DATA_CAL, { key: "CAL-10", worklogs: [wl("50100", "2026-10-15T09:00:00.000+0700", 28800)] }] });
    s.tracker.statusOf(MAI);
    await settle();
    expect(s.gateway.windows).toEqual([
      { from: "2026-10-31", to: "2026-12-01" },
      { from: "2026-11-30", to: "2026-12-11" },
    ]);
    expect(s.tracker.statusOf(MAI)).toEqual(OK_25);
  });

  it("xong phát tín hiệu worklog-assistant.reminder tới đúng người và một dòng REMINDER_COUNT (không số ngày thiếu)", async () => {
    const s = setup();
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    expect(s.signals).toEqual([{ topics: [WORKLOG_REMINDER_TOPIC], target: { userId: MAI } }]);
    expect(WORKLOG_REMINDER_TOPIC).toBe("worklog-assistant.reminder");
    expect(s.jiraLines()).toEqual(["[jira] REMINDER_COUNT by=7 result=ok reads=2 ms=0 days=40"]);
    expect(s.lines.filter((l) => l.includes("WORKLOG_READ"))).toHaveLength(2);
    expect(s.lines.join("\n")).not.toMatch(/count=|25|CAL-|JIRAUSER|jira\.e2e|e2e-pat/);
  });

  it("còn tươi khi cùng today, PAT, đầu cửa sổ và tuổi < 30 phút; 30 phút → làm mới, bản đếm cũ vẫn trả kèm refreshing", async () => {
    const s = setup();
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    s.clock.set("2026-12-11T03:29:59Z");
    expect(s.tracker.statusOf(MAI)).toEqual(OK_25);
    expect(s.reads()).toBe(2);
    s.clock.set(new Date(Date.parse(NOW) + SHORT_DAY_COUNT_TTL_MS).toISOString());
    s.gateway.hold = true;
    expect(s.tracker.statusOf(MAI)).toEqual({ ...OK_25, refreshing: true });
    expect(s.tracker.statusOf(MAI)).toEqual({ ...OK_25, refreshing: true });
    await s.gateway.release();
    expect(s.reads()).toBe(4);
    expect(s.refreshes()).toBe(2);
    expect(s.tracker.statusOf(MAI)).toEqual({ ...OK_25, readAt: "2026-12-11T03:30:00.000Z" });
  });

  it("sang ngày VN mới → làm mới (cửa sổ mới tới hôm qua); đồng hồ lùi → làm mới", async () => {
    const s = setup();
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    s.clock.set("2026-12-12T01:00:00Z"); // 08:00 thứ Bảy 12/12
    s.gateway.hold = true;
    expect(s.tracker.statusOf(MAI)).toMatchObject({ state: "ok", count: 25, to: "2026-12-10", refreshing: true }); // bản cũ trong lúc làm mới
    await s.gateway.release();
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "ok", count: 26, from: "2026-11-01", to: "2026-12-11", readAt: "2026-12-12T01:00:00.000Z", refreshing: false });
    expect(s.reads()).toBe(4);
    s.clock.set("2026-12-12T00:59:00Z");
    s.tracker.statusOf(MAI);
    await settle();
    expect(s.reads()).toBe(6);
  });

  it("lần làm mới bị bỏ (đồng hồ lùi giữa chừng): không ghi, giữ bản cũ, tính refreshes, KHÔNG tín hiệu (không thể thành vòng lặp đọc lại → làm mới → bỏ)", async () => {
    const s = setup();
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    s.signals.length = 0;
    s.clock.set("2026-12-11T03:31:00Z"); // hết hạn → làm mới
    s.gateway.hold = true;
    expect(s.tracker.statusOf(MAI)).toEqual({ ...OK_25, refreshing: true });
    await settle();
    s.clock.set("2026-12-09T03:00:00Z"); // lùi 2 ngày: khoảng [01/12..10/12] giờ ở sau "hôm nay" → range invalid_date
    await s.gateway.release();
    expect(s.refreshes()).toBe(2);
    expect(s.signals).toEqual([]);
    expect(s.jiraLines()).toHaveLength(1); // chỉ dòng của lần đầu
    s.clock.set("2026-12-11T03:31:00Z"); // đồng hồ về lại: bản cũ vẫn còn (hết hạn) → lần hỏi sau khởi động một lần làm mới mới
    s.gateway.hold = true;
    expect(s.tracker.statusOf(MAI)).toEqual({ ...OK_25, refreshing: true });
    await s.gateway.release();
    expect(s.tracker.statusOf(MAI)).toEqual({ ...OK_25, readAt: "2026-12-11T03:31:00.000Z" });
    expect(s.refreshes()).toBe(3);
    expect(s.signals).toEqual([{ topics: [WORKLOG_REMINDER_TOPIC], target: { userId: MAI } }]);
  });

  it("thay PAT → bản đếm của PAT cũ không dùng lại (counting, làm mới mới); linkedAt giữ nên cửa sổ vẫn từ 01/11", async () => {
    const s = setup();
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    s.clock.set("2026-12-11T03:05:00Z");
    expect(await new SaveJiraToken({ ...s.deps, gateway: s.fake }).save(MAI, T_MAI2)).toMatchObject({ ok: true });
    s.gateway.hold = true;
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "counting" });
    await s.gateway.release();
    expect(s.tracker.statusOf(MAI)).toMatchObject({ state: "ok", count: 25, from: "2026-11-01" });
    expect(s.refreshes()).toBe(2);
  });

  it("liên kết 03/12 → một lần đọc, 3; hôm nay 01/12 → một lần đọc, 21", async () => {
    const a = setup();
    await a.connect("2026-12-03T03:00:00Z");
    a.tracker.statusOf(MAI);
    await settle();
    expect(a.reads()).toBe(1);
    expect(a.tracker.statusOf(MAI)).toMatchObject({ state: "ok", count: 3, from: "2026-12-03", to: "2026-12-10" });

    const b = setup();
    await b.connect();
    b.clock.set("2026-12-01T03:00:00Z");
    b.tracker.statusOf(MAI);
    await settle();
    expect(b.reads()).toBe(1);
    expect(b.tracker.statusOf(MAI)).toMatchObject({ state: "ok", count: 21, from: "2026-11-01", to: "2026-11-30" });
  });

  it("cửa sổ rỗng (liên kết hôm nay) → một lần làm mới xong ngay, không gọi Jira, ok 0 không cửa sổ, dòng result=empty", async () => {
    const s = setup();
    await s.connect(NOW);
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "ok", count: 0, from: null, to: null, readAt: null, refreshing: false });
    expect(s.reads()).toBe(0);
    expect(s.refreshes()).toBe(1);
    expect(s.jiraLines()).toEqual(["[jira] REMINDER_COUNT by=7 result=empty reads=0 ms=0"]);
    expect(s.signals).toEqual([{ topics: [WORKLOG_REMINDER_TOPIC], target: { userId: MAI } }]);
    s.tracker.statusOf(MAI);
    expect(s.refreshes()).toBe(1);
  });

  it("ngày nghỉ đọc mới mỗi lần hỏi (không cần làm mới); T7 không đổi gì", async () => {
    const s = setup();
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    s.dayOffs.mark(MAI, "2026-12-04" as VnDate, NOW);
    expect(s.tracker.statusOf(MAI)).toMatchObject({ count: 24 });
    s.dayOffs.mark(MAI, "2026-12-05" as VnDate, NOW);
    expect(s.tracker.statusOf(MAI)).toMatchObject({ count: 24 });
    s.dayOffs.unmark(MAI, "2026-12-04" as VnDate);
    expect(s.tracker.statusOf(MAI)).toMatchObject({ count: 25 });
    expect(s.reads()).toBe(2);
  });

  it("khoảng lỗi → dừng (khoảng sau không đọc), bản đếm lỗi, giữ 30 phút; không đếm một phần", async () => {
    const s = setup();
    await s.connect();
    s.fake.setWorklogs(T_MAI, { limit: "too_many_issues" });
    s.tracker.statusOf(MAI);
    await settle();
    expect(s.reads()).toBe(1);
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "error", kind: "too_many_issues", refreshing: false });
    expect(s.jiraLines()).toEqual(["[jira] REMINDER_COUNT by=7 result=too_many_issues reads=1 ms=0"]);
    expect(s.signals).toHaveLength(1);
    s.fake.setWorklogs(T_MAI, { issues: DATA_CAL });
    s.clock.set("2026-12-11T03:29:00Z");
    expect(s.tracker.statusOf(MAI)).toMatchObject({ state: "error" });
    expect(s.reads()).toBe(1);
    s.clock.set("2026-12-11T03:31:00Z");
    s.gateway.hold = true;
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "error", kind: "too_many_issues", refreshing: true });
    await s.gateway.release();
    expect(s.tracker.statusOf(MAI)).toMatchObject({ state: "ok", count: 25 });
  });

  it("lỗi ở khoảng thứ hai cũng không giữ tổng của khoảng đầu (đã đọc 2 lần, bản đếm lỗi)", async () => {
    const s = setup();
    await s.connect();
    s.gateway.failCall = { n: 2, read: { kind: "http", status: 429, requests: 1 } };
    s.tracker.statusOf(MAI);
    await settle();
    expect(s.reads()).toBe(1); // lời thứ hai do cổng bọc trả lỗi, không tới fake
    expect(s.gateway.windows).toHaveLength(2);
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "error", kind: "http", refreshing: false });
    expect(s.jiraLines()).toEqual(["[jira] REMINDER_COUNT by=7 result=http reads=2 ms=0"]);
  });

  it("401 → ReadMyWorklogs đã báo reportUnauthorized; lần hỏi sau needs_reentry, không đọc Jira", async () => {
    const s = setup();
    await s.connect();
    s.fake.setMyself(T_MAI, { status: 401 }); // listWorklogs: token lạ → unauthorized
    s.tracker.statusOf(MAI);
    await settle();
    expect(s.reads()).toBe(1);
    expect(s.jiraLines()).toEqual(["[jira] REMINDER_COUNT by=7 result=unauthorized reads=1 ms=0"]);
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "needs_reentry" });
    expect(s.reads()).toBe(1);
  });

  it("lỗi bất ngờ từ range → failure unreachable, không ném", async () => {
    const s = setup();
    await s.connect();
    const tracker = new ShortDayTracker({
      credentials: new JiraCredentials(s.deps),
      readMyWorklogs: { range: () => Promise.reject(new Error("boom")) },
      dayOffs: s.dayOffs, clock: s.clock, signals: { signal: () => {} }, log: s.deps.log, autoRefresh: () => true, elapsedMs: () => 0,
    });
    tracker.statusOf(MAI);
    await settle();
    expect(tracker.statusOf(MAI)).toEqual({ state: "error", kind: "unreachable", refreshing: false });
    s.gateway.throwNext = true;
    s.tracker.statusOf(MAI);
    await settle();
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "error", kind: "unreachable", refreshing: false }); // ReadMyWorklogs: cổng ném → unreachable/network
  });

  it("autoRefresh false → không bao giờ gọi range: counting; bật lại → làm mới; tắt khi đã có bản tươi → vẫn trả bản tươi", async () => {
    const s = setup({ autoRefresh: false });
    await s.connect();
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "counting" });
    await settle();
    expect(s.reads()).toBe(0);
    expect(s.refreshes()).toBe(0);
    s.setAuto(true);
    s.tracker.statusOf(MAI);
    await settle();
    s.setAuto(false);
    expect(s.tracker.statusOf(MAI)).toEqual(OK_25);
    s.clock.set("2026-12-11T04:00:00Z");
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "counting" }); // cũ và không tự đếm
    await settle();
    expect(s.reads()).toBe(2);
  });

  it("chưa đặt địa chỉ / chưa kết nối / cần nhập lại → trạng thái đó, không gọi range, bỏ bản đếm cũ", async () => {
    const s = setup();
    s.settings.values.clear();
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "unset" });
    s.setJiraUrl(URL_A);
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "not_connected" });
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    s.masterKeys.replaceWithOtherKey();
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "needs_reentry" });
    await settle();
    expect(s.reads()).toBe(2);
    expect(new DeleteJiraToken(s.deps).delete(MAI)).toMatchObject({ ok: true });
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "not_connected" });
    expect(s.reads()).toBe(2);
  });
});

describe("ShortDayTracker.record (092 D-4, AC-14)", () => {
  it("lần đọc thành công của trang ngày/lịch vá tổng trong cửa sổ, không đổi readAt, phát tín hiệu khi đổi; không đọc thêm", async () => {
    const s = setup();
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    s.signals.length = 0;
    s.fake.setWorklogs(T_MAI, { issues: [...DATA_CAL, { key: "CAL-9", worklogs: [wl("50200", "2026-12-09T09:00:00.000+0700", 28800)] }] });
    s.clock.set("2026-12-11T03:10:00Z");
    expect(await s.readMyWorklogs.day(MAI, "2026-12-09")).toMatchObject({ ok: true });
    expect(s.reads()).toBe(3);
    expect(s.tracker.statusOf(MAI)).toEqual({ ...OK_25, count: 24 });
    expect(s.signals).toEqual([{ topics: [WORKLOG_REMINDER_TOPIC], target: { userId: MAI } }]);
    await s.readMyWorklogs.day(MAI, "2026-12-09"); // không đổi → không tín hiệu
    expect(s.signals).toHaveLength(1);
    await s.readMyWorklogs.day(MAI, undefined); // hôm nay ngoài cửa sổ → bỏ qua
    expect(s.signals).toHaveLength(1);
    expect(s.reads()).toBe(5);
    expect(s.refreshes()).toBe(1);
  });

  it("chỉ vá khi có bản đếm thành công cùng today và cùng PAT; không tạo bản đếm một phần", async () => {
    const s = setup({ autoRefresh: false });
    await s.connect();
    await s.readMyWorklogs.range(MAI, "2026-12-01", "2026-12-10");
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "counting" });

    const t = setup();
    await t.connect();
    t.tracker.statusOf(MAI);
    await settle();
    const cred = new JiraCredentials(t.deps).forUser(MAI);
    if (!cred.ok) throw new Error("connected");
    t.signals.length = 0;
    t.tracker.record({ userId: MAI, patRef: "khác" }, "2026-12-11" as VnDate, [{ date: "2026-12-09" as VnDate, totalSeconds: 28800 }]);
    t.tracker.record(cred, "2026-12-12" as VnDate, [{ date: "2026-12-09" as VnDate, totalSeconds: 28800 }]);
    expect(t.tracker.statusOf(MAI)).toMatchObject({ count: 25 });
    expect(t.signals).toEqual([]);
    t.tracker.record(cred, "2026-12-11" as VnDate, [{ date: "2026-12-09" as VnDate, totalSeconds: 28800 }]);
    expect(t.tracker.statusOf(MAI)).toMatchObject({ count: 24 });
  });
});

describe("ShortDayTracker.forgetAll (092 D-11, AC-18)", () => {
  it("xoá bản đếm; kết quả của lần làm mới đang chạy bị bỏ (không ghi, không đếm refreshes, không tín hiệu)", async () => {
    const s = setup();
    await s.connect();
    s.gateway.hold = true;
    s.tracker.statusOf(MAI);
    await settle();
    s.tracker.forgetAll();
    await s.gateway.release();
    expect(s.refreshes()).toBe(0);
    expect(s.signals).toEqual([]);
    expect(s.jiraLines()).toEqual([]);
    s.setAuto(false);
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "counting" });
  });
});

describe("ShortDayTracker.invalidate (096 D-9, AC-12)", () => {
  it("bản đếm thành cũ: lần hỏi sau làm mới (bản cũ hiện kèm refreshing), không tự gọi Jira, không tín hiệu", async () => {
    const s = setup();
    await s.connect();
    s.tracker.statusOf(MAI);
    await settle();
    expect(s.reads()).toBe(2);
    s.signals.length = 0;
    s.tracker.invalidate(MAI);
    await settle();
    expect(s.reads()).toBe(2);
    expect(s.signals).toEqual([]);
    s.gateway.hold = true;
    expect(s.tracker.statusOf(MAI)).toEqual({ ...OK_25, refreshing: true });
    await s.gateway.release();
    expect(s.reads()).toBe(4);
    expect(s.tracker.statusOf(MAI)).toEqual(OK_25);
  });

  it("bỏ kết quả của lần làm mới đang chạy (đọc trước lần ghi); người khác không bị ảnh hưởng; chưa có bản đếm → không lỗi", async () => {
    const s = setup();
    await s.connect();
    s.tracker.invalidate(99);
    s.gateway.hold = true;
    s.tracker.statusOf(MAI);
    await settle();
    s.tracker.invalidate(MAI);
    await s.gateway.release();
    expect(s.refreshes()).toBe(0);
    expect(s.jiraLines()).toEqual([]);
    s.setAuto(false);
    expect(s.tracker.statusOf(MAI)).toEqual({ state: "counting" });
  });
});
