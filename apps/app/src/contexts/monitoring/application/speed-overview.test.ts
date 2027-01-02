import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { MemorySettingStore } from "../../../shared/testing/memory-setting-store.ts";
import { addVnDays, type VnDate } from "../../../shared/vn-date.ts";
import type { MachineDay } from "../domain/machine.ts";
import { addTiming, hourOf, NO_TIMINGS, raiseMax, type SpeedKind, type SpeedOutcome } from "../domain/speed.ts";
import { SqliteSpeedRepository } from "../infrastructure/sqlite-speed-repository.ts";
import { SqliteUsageRepository } from "../infrastructure/sqlite-usage-repository.ts";
import type { OutageView } from "./error-overview.ts";
import { GetSpeedOverview } from "./speed-overview.ts";
import { SPEED_THRESHOLDS_SETTING_KEY, SpeedThresholdSetting } from "./speed-thresholds.ts";
import type { TranslateQueueNow } from "./translate-queue.port.ts";

const TODAY = "2026-12-10" as VnDate;
const IDLE: TranslateQueueNow = { paused: false, waiting: 0, later: 0, failed: 0, failedOwnKey: 0, longestWaitMs: null, idleBoards: [] };
const MINUTE = 60_000;

let db: Database;
let speed: SqliteSpeedRepository;
let usage: SqliteUsageRepository;
let clock: ControllableClock;
let settings: MemorySettingStore;
let queue: TranslateQueueNow;
let outages: OutageView[];
let overview: GetSpeedOverview;

/** `time` là giờ VN `YYYY-MM-DDTHH:mm`. */
const vn = (time: string): string => new Date(`${time}:00+07:00`).toISOString();
const add = (time: string, kind: SpeedKind, name: string, ms: number, times = 1, outcome: SpeedOutcome = "ok", tool = "todo") => {
  let totals = NO_TIMINGS;
  for (let i = 0; i < times; i++) totals = addTiming(totals, ms, outcome);
  speed.add({ hour: hourOf(new Date(vn(time))), kind, tool, name, ...totals });
};
const jira = (time: string, ok: number, failed: number, tool = "worklog-assistant") => {
  add(time, "external", "jira", 200, ok, "ok", tool);
  add(time, "external", "jira", 400, failed, "failed", tool);
};
const machine = (day: VnDate, over: Partial<MachineDay> = {}) =>
  speed.addMachine({ day, cpuPeakPercent: 20, cpuPeakAt: `${day}T03:00:00.000Z`, ramPeakBytes: 7_000, ramTotalBytes: 16_000, appRamPeakBytes: 400, diskFreeBytes: 213, diskTotalBytes: 256, dbBytes: 30, readAt: `${day}T03:00:00.000Z`, ...over });
const uses = (day: VnDate, ...userIds: number[]) => userIds.forEach((userId) => ["todo", "translator"].forEach((tool) => usage.addUse(day, { userId, tool, kind: "open" })));
const ago = (days: number): VnDate => addVnDays(TODAY, -days);
const service = (name: string) => overview.execute().services.find((s) => s.service === name);

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  speed = new SqliteSpeedRepository(db);
  usage = new SqliteUsageRepository(db);
  clock = new ControllableClock();
  clock.set(vn("2026-12-10T17:20"));
  settings = new MemorySettingStore();
  queue = IDLE;
  outages = [];
  overview = new GetSpeedOverview({ speed, usage, thresholds: new SpeedThresholdSetting(settings), queue: { now: () => queue }, outages: { execute: () => outages }, unitOfWork: new SqliteUnitOfWork(db), clock });
});

describe("GetSpeedOverview (226): app", () => {
  it("AC-1 tỷ lệ chậm theo ngày VN, bảy ngày, hôm nay ở cuối; chỉ tính request; đổi mốc thì ngày cũ tính lại", () => {
    add("2026-12-10T00:10", "request", "GET /a", 100, 940);
    add("2026-12-10T09:00", "request", "GET /b", 2_500, 60, "ok", "translator");
    add("2026-12-10T09:00", "external", "jira", 9_000, 500);
    add("2026-12-04T23:59", "request", "GET /a", 6_000, 20);
    add("2026-12-03T23:59", "request", "GET /a", 6_000, 20);
    const { app, today } = overview.execute();
    expect([today, app.over, app.days.map((d) => d.day)]).toEqual([TODAY, true, [6, 5, 4, 3, 2, 1, 0].map(ago)]);
    expect(app.days.at(-1)).toEqual({ day: TODAY, requests: 1_000, slow: 60, percent: 6, over: true, longestStallMs: null, stalls: 0 });
    expect(app.days[0]).toMatchObject({ requests: 20, slow: 20, percent: 100, over: true });
    expect(app.days[1]).toEqual({ day: ago(5), requests: 0, slow: 0, percent: null, over: false, longestStallMs: null, stalls: 0 });

    new SpeedThresholdSetting(settings).write({ slowMs: 5_000, slowPercent: 5, failedPercent: 5, waitMinutes: 15 });
    const after = overview.execute().app;
    expect([after.over, after.days.at(-1)!.slow, after.days[0]!.over]).toEqual([false, 0, true]);
  });

  it("app đứng: lần lâu nhất và số nhịp đứng dài hơn mốc chậm của ngày", () => {
    for (const ms of [40, 2_500, 3_500]) add("2026-12-10T09:00", "wait", "stall", ms, 1, "ok", "app");
    expect(overview.execute().app.days.at(-1)).toMatchObject({ requests: 0, percent: null, longestStallMs: 3_500, stalls: 2 });
  });

  it("AC-2 route chậm nhiều nhất trong bảy ngày, tối đa 10; route tự vượt ngưỡng dù app chưa vượt", () => {
    add("2026-12-10T09:00", "request", "GET /poll", 20, 5_000);
    add("2026-12-05T09:00", "request", "POST /heavy", 3_000, 6);
    add("2026-12-10T09:00", "request", "POST /heavy", 5_000, 6);
    for (let i = 0; i < 11; i++) add("2026-12-09T09:00", "request", `GET /r${i}`, 2_100 + i, 1);
    const { app } = overview.execute();
    expect([app.over, app.routes.length, app.moreRoutes]).toEqual([false, 10, 2]);
    expect(app.routes[0]).toEqual({ tool: "todo", route: "POST /heavy", requests: 12, slow: 12, percent: 100, over: true, averageMs: 4_000, longestMs: 5_000 });
    expect(app.routes[1]).toMatchObject({ route: "GET /r10", slow: 1, over: false });
    expect(app.routes.map((r) => r.route)).not.toContain("GET /poll");
  });
});

describe("GetSpeedOverview (226): hệ ngoài", () => {
  it("AC-3 lúc này gồm giờ đang chạy và giờ trước, cộng mọi tool; qua giờ thì hết vượt", () => {
    jira("2026-12-10T15:59", 0, 50);
    jira("2026-12-10T16:00", 50, 5);
    jira("2026-12-10T16:30", 21, 3, "todo");
    jira("2026-12-10T17:10", 20, 1);
    expect(service("jira")).toMatchObject({ over: true, attention: true, now: { from: vn("2026-12-10T16:00"), calls: 100, failed: 9, limited: 0, percent: 9, averageMs: 218, longestMs: 400 }, outage: null });
    clock.set(vn("2026-12-10T18:01"));
    expect(service("jira")).toMatchObject({ over: false, attention: false, now: { from: vn("2026-12-10T17:00"), calls: 21, failed: 1, percent: 4.8 } });
    clock.set(vn("2026-12-10T20:00"));
    expect(service("jira")!.now).toEqual({ from: vn("2026-12-10T19:00"), calls: 0, failed: 0, limited: 0, percent: null, averageMs: null, longestMs: null });
  });

  it("AC-3 giờ trước chạy tốt không che sự cố vừa bắt đầu", () => {
    jira("2026-12-10T16:00", 300, 0);
    jira("2026-12-10T17:00", 0, 12);
    expect(service("jira")).toMatchObject({ over: true, now: { from: vn("2026-12-10T17:00"), calls: 12, percent: 100 } });
  });

  it("AC-3 ít lần gọi, hay chỉ bị bảo gọi chậm lại, thì chưa vượt", () => {
    jira("2026-12-10T17:00", 2, 2);
    add("2026-12-10T17:00", "external", "slack", 100, 20, "limited", "slack-catchup");
    expect(service("jira")).toMatchObject({ over: false, now: { calls: 4, failed: 2, percent: 50 } });
    expect(service("slack")).toMatchObject({ over: false, now: { calls: 20, failed: 0, limited: 20, percent: 0 } });
  });

  it("AC-4 ngày lấy giờ tệ nhất; hệ gọi thưa lấy cả ngày; hỏng lẻ tẻ là 0; không gọi là trống", () => {
    jira("2026-12-09T09:30", 10, 30);
    jira("2026-12-09T14:00", 1_960, 0);
    for (let h = 0; h < 24; h++) add(`2026-12-08T${String(h).padStart(2, "0")}:00`, "external", "github", 100, 1, "failed", "translator");
    jira("2026-12-07T09:00", 3, 1);
    jira("2026-12-07T11:00", 3, 1);
    const days = service("jira")!.days;
    expect(days.map((d) => d.day)).toEqual([6, 5, 4, 3, 2, 1, 0].map(ago));
    expect(days[5]).toEqual({ day: ago(1), calls: 2_000, failed: 30, limited: 0, averageMs: 203, percent: 75, worstHour: vn("2026-12-09T09:00"), over: true });
    expect(days[3]).toMatchObject({ calls: 8, failed: 2, percent: 0, worstHour: null, over: false });
    expect(days[6]).toEqual({ day: TODAY, calls: 0, failed: 0, limited: 0, averageMs: null, percent: null, worstHour: null, over: false });
    expect(service("github")!.days[4]).toMatchObject({ calls: 24, failed: 24, percent: 100, worstHour: null, over: true });
  });

  it("AC-4 hôm nay không nói khác tình trạng lúc này: hỏng 2 lần ở mỗi giờ trong hai giờ liền", () => {
    jira("2026-12-10T09:00", 1_000, 0);
    jira("2026-12-10T16:00", 5, 2);
    jira("2026-12-10T17:00", 5, 2);
    expect(service("jira")).toMatchObject({ over: true, now: { percent: 28.6 } });
    expect(service("jira")!.days.at(-1)).toMatchObject({ percent: 28.6, worstHour: vn("2026-12-10T16:00"), over: true });
  });

  it("AC-4 ngay sau nửa đêm: lần hỏng của hôm qua ở lại hôm qua", () => {
    jira("2026-12-10T23:10", 0, 5);
    clock.set(vn("2026-12-11T00:05"));
    const now = service("jira")!;
    expect([now.over, now.days.at(-1)!.over, now.days.at(-1)!.percent, now.days.at(-2)!.over]).toEqual([true, false, null, true]);
  });

  it("chỉ có hệ ngoài: route và hàng chờ cùng giờ không lẫn vào, vì đó là số theo giờ của route (ADR-0087)", () => {
    jira("2026-12-10T17:00", 1, 0);
    add("2026-12-10T17:00", "request", "PUT /api/messages/seen", 20, 1, "ok", "app");
    add("2026-12-10T17:00", "wait", "translate", 20, 1, "ok", "translator");
    expect(overview.execute().services.map((s) => s.service)).toEqual(["jira"]);
    expect(speed.hoursSince("", "external").map((h) => h.name)).toEqual(["jira"]);
    expect(speed.hoursSince("").map((h) => h.kind)).toEqual(["external", "request", "wait"]);
  });

  it("AC-4 bảy ngày tính từ 0 giờ VN của ngày cũ nhất; hệ chỉ được gọi trước đó thì không có", () => {
    jira("2026-12-04T00:30", 5, 0);
    add("2026-12-03T23:30", "external", "slack", 100, 5);
    const { services } = overview.execute();
    expect(services.map((s) => [s.service, s.days[0]!.calls])).toEqual([["jira", 5]]);
  });

  it("vượt ngưỡng đứng trước hệ chỉ có sự cố, dù tỷ lệ thấp hơn", () => {
    jira("2026-12-10T17:00", 1, 2);
    add("2026-12-10T17:00", "external", "slack", 100, 90, "ok", "slack-catchup");
    add("2026-12-10T17:00", "external", "slack", 100, 10, "failed", "slack-catchup");
    outages = [{ service: "jira", from: vn("2026-12-10T17:00"), to: vn("2026-12-10T17:15"), ongoing: true, failures: 2, unattributed: 0, codes: [], directPeople: 2, people: [], told: [] }];
    expect(overview.execute().services.map((s) => [s.service, s.now.percent])).toEqual([["slack", 10], ["jira", 66.7]]);
  });

  it("AC-5 sự cố đang diễn ra thì cần để ý dù chưa vượt ngưỡng hay chưa có số đo; hệ cần để ý đứng trước", () => {
    const outage = (name: OutageView["service"]): OutageView => ({ service: name, from: vn("2026-12-10T16:20"), to: vn("2026-12-10T17:15"), ongoing: true, failures: 2, unattributed: 0, codes: [], directPeople: 2, people: [{ userId: 1, username: "an", locked: false, toldAt: null }], told: [] });
    add("2026-12-10T17:00", "external", "ai", 100, 10);
    jira("2026-12-10T17:00", 10, 1);
    add("2026-12-10T17:00", "external", "slack", 100, 5, "failed", "slack-catchup");
    outages = [outage("github"), outage("jira")];
    const { services } = overview.execute();
    expect(services.map((s) => [s.service, s.attention, s.over, s.outage !== null])).toEqual([["slack", true, true, false], ["jira", true, false, true], ["github", true, false, true], ["ai", false, false, false]]);
    expect(services[2]!.days.every((d) => d.percent === null)).toBe(true);
    expect(services[1]!.outage).toEqual(outages[1]);
  });
});

describe("GetSpeedOverview (226): hàng đợi dịch", () => {
  it("AC-6 job đang chờ quá mốc thì vượt, và có trong số của hôm nay dù số đo chưa kịp ghi", () => {
    speed.add({ hour: vn("2026-12-10T09:00"), kind: "wait", tool: "translator", name: "translate", ...raiseMax(NO_TIMINGS, 5 * MINUTE) });
    add("2026-12-08T09:00", "wait", "translate", 40 * MINUTE, 1, "ok", "translator");
    queue = { paused: false, waiting: 9, later: 2, failed: 1, failedOwnKey: 0, longestWaitMs: 22 * MINUTE, idleBoards: [{ seq: 2, title: "Portal cũ", idleDays: 34, waiting: 6 }] };
    add("2026-12-10T09:00", "wait", "stall", 30 * MINUTE, 1, "ok", "app"); // chuỗi khác cùng loại, cùng ngày
    const { queue: view, app } = overview.execute();
    expect(app.days.at(-1)!.longestStallMs).toBe(30 * MINUTE);
    expect(view).toMatchObject({ ...queue, over: true });
    expect(view.days.slice(-3)).toEqual([{ day: ago(2), longestWaitMs: 40 * MINUTE, over: true }, { day: ago(1), longestWaitMs: null, over: false }, { day: TODAY, longestWaitMs: 22 * MINUTE, over: true }]);
    queue = { ...queue, longestWaitMs: 1 * MINUTE };
    expect(overview.execute().queue).toMatchObject({ over: false });
    expect(overview.execute().queue.days.at(-1)).toEqual({ day: TODAY, longestWaitMs: 5 * MINUTE, over: false });
  });

  it("AC-6 tạm dừng thì không vượt", () => {
    queue = { paused: true, waiting: 9, later: 0, failed: 0, failedOwnKey: 0, longestWaitMs: null, idleBoards: [] };
    expect(overview.execute().queue).toMatchObject({ paused: true, waiting: 9, over: false });
  });
});

describe("GetSpeedOverview (226): máy chủ", () => {
  it("AC-7 ngày cao nhất của tuần này, cạnh bảy ngày kết thúc 30 ngày trước", () => {
    for (let d = 40; d >= 0; d--) machine(ago(d));
    machine(ago(6), { cpuPeakPercent: 34, cpuPeakAt: "2026-12-04T08:00:00.000Z", ramPeakBytes: 7_300, diskFreeBytes: 215 });
    machine(ago(0), { appRamPeakBytes: 500, diskFreeBytes: 212 });
    for (const d of [7, 29, 37]) machine(ago(d), { cpuPeakPercent: 99, ramPeakBytes: 15_000 });
    machine(ago(30), { cpuPeakPercent: 22, ramPeakBytes: 7_100, diskFreeBytes: 220 });
    uses(ago(3), 1, 2, 3);
    uses(ago(0), 1);
    uses(ago(33), 1, 2);
    uses(ago(20), 1, 2, 3, 4, 5);
    usage.raisePeak({ day: ago(4), users: 11, at: vn("2026-12-06T09:00") });
    usage.raisePeak({ day: ago(36), users: 7, at: vn("2026-11-04T09:00") });
    expect(overview.execute().machine).toEqual({
      recent: { from: ago(6), to: TODAY, measuredDays: 7, users: 3, together: 11, cpuPercent: 34, cpuPeakAt: "2026-12-04T08:00:00.000Z", cpuUsualPercent: 20, ramBytes: 7_300, appRamBytes: 500, ramTotalBytes: 16_000, diskFreeBytes: 212, diskTotalBytes: 256 },
      before: { from: ago(36), to: ago(30), measuredDays: 7, users: 2, together: 7, cpuPercent: 22, cpuPeakAt: expect.any(String), cpuUsualPercent: 20, ramBytes: 7_100, appRamBytes: 400, ramTotalBytes: 16_000, diskFreeBytes: 220, diskTotalBytes: 256 },
    });
  });

  it("AC-7 mới đo được ít ngày: so với bảy ngày đầu tiên khi có đủ 14 ngày", () => {
    for (let d = 12; d >= 0; d--) machine(ago(d));
    expect(overview.execute().machine.before).toBeNull();
    machine(ago(13));
    expect(overview.execute().machine.before).toMatchObject({ from: ago(13), to: ago(7), measuredDays: 7 });
    machine(ago(20), { cpuPeakPercent: null, cpuPeakAt: null, diskFreeBytes: null, diskTotalBytes: null });
    expect(overview.execute().machine.before).toMatchObject({ from: ago(20), to: ago(14), measuredDays: 1, cpuPercent: null, cpuPeakAt: null, cpuUsualPercent: null, diskFreeBytes: null, ramTotalBytes: 16_000 });
  });

  it("AC-7 máy tắt đúng ngày đầu khoảng thì khoảng không dời; tắt cả khoảng thì số ngày đo là 0, không phải chưa đủ số đo", () => {
    machine(ago(60));
    for (let d = 34; d >= 0; d--) machine(ago(d));
    expect(overview.execute().machine.before).toMatchObject({ from: ago(36), to: ago(30), measuredDays: 5 });
    db.raw.exec(`DELETE FROM machine_day WHERE day > '${ago(60)}' AND day <= '${ago(13)}'`);
    expect(overview.execute().machine.before).toMatchObject({ from: ago(36), to: ago(30), measuredDays: 0, cpuPercent: null, ramTotalBytes: null });
  });

  it("app chuyển máy: giới hạn lấy lần đọc mới nhất của khoảng", () => {
    machine(ago(5));
    machine(ago(1), { ramTotalBytes: 24_000, diskTotalBytes: 512 });
    expect(overview.execute().machine.recent).toMatchObject({ ramTotalBytes: 24_000, diskTotalBytes: 512 });
  });

  it("AC-7 chưa đọc được máy: số của máy trống, số người dùng vẫn có", () => {
    uses(ago(0), 1, 2);
    expect(overview.execute()).toMatchObject({
      machine: { recent: { measuredDays: 0, users: 2, together: 0, cpuPercent: null, cpuPeakAt: null, cpuUsualPercent: null, ramBytes: null, appRamBytes: null, ramTotalBytes: null, diskFreeBytes: null, diskTotalBytes: null }, before: null },
      services: [],
      app: { over: false, routes: [], moreRoutes: 0 },
    });
  });
});

describe("SpeedThresholdSetting (226)", () => {
  it("chưa đặt hay giá trị hỏng thì mặc định", () => {
    const setting = new SpeedThresholdSetting(settings);
    const defaults = { slowMs: 2_000, slowPercent: 5, failedPercent: 5, waitMinutes: 15 };
    expect(setting.read()).toEqual(defaults);
    for (const raw of ["{", "null", '{"slowMs":4000,"slowPercent":5,"failedPercent":5,"waitMinutes":15}']) {
      settings.set(SPEED_THRESHOLDS_SETTING_KEY, raw);
      expect(setting.read()).toEqual(defaults);
    }
  });
});
