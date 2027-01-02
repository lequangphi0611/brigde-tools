import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../../../shared/vn-date.ts";
import { DISK_NOW_BYTES } from "../domain/attention.ts";
import { DEFAULT_SPEED_THRESHOLDS } from "../domain/bottleneck.ts";
import { AttentionBoard, COUNT_MAX_AGE_MS, GetAttention, type AttentionItem } from "./attention.ts";
import type { BackupFailure } from "./backup-health.port.ts";
import type { AffectedPerson, ErrorGroup, ErrorOverview, RepeatedError } from "./error-overview.ts";
import type { IdleBoard } from "./idle-boards.port.ts";
import type { MachinePeriod, ServiceSpeed, SlowRoute, SpeedOverview } from "./speed-overview.ts";
import type { PersonUsage, UsageOverview } from "./usage-overview.ts";

const TODAY = "2026-12-30" as VnDate;
const at = (time: string): string => new Date(`${TODAY}T${time}:00+07:00`).toISOString();
const person = (userId: number, username: string): AffectedPerson => ({ userId, username, locked: false });
const [an, binh, hoa] = [person(1, "an-pham"), person(2, "Binh-do"), person(3, "hoa-le")];

const PERIOD: MachinePeriod = { from: TODAY, to: TODAY, measuredDays: 1, users: 0, together: 0, cpuPercent: null, cpuPeakAt: null, cpuUsualPercent: null, ramBytes: null, appRamBytes: null, ramTotalBytes: null, diskFreeBytes: 200e9, diskTotalBytes: 256e9 };
const QUIET_APP: SpeedOverview["app"] = { over: false, days: [{ day: TODAY, requests: 100, slow: 1, percent: 1, over: false, longestStallMs: null, stalls: 0 }], routes: [], moreRoutes: 0 };
const QUIET_QUEUE: SpeedOverview["queue"] = { over: false, paused: false, waiting: 0, later: 0, failed: 0, failedOwnKey: 0, longestWaitMs: null, idleBoards: [], days: [] };
const jira = (over: Partial<ServiceSpeed> = {}): ServiceSpeed => ({
  service: "jira", attention: true, over: true, now: { from: at("16:00"), calls: 100, failed: 60, limited: 0, percent: 60, averageMs: 400, longestMs: 900 }, days: [],
  outage: { service: "jira", from: at("16:20"), to: at("16:55"), ongoing: true, failures: 60, unattributed: 0, codes: [], directPeople: 2, people: [{ ...an, toldAt: null }, { ...hoa, toldAt: null }], told: [] },
  ...over,
});
const group = (over: Partial<ErrorGroup> = {}): ErrorGroup => ({ tool: "todo", kind: "system", code: "unexpected", source: "GET /x", count: 3, people: [an], times: [at("09:00")], lastAt: at("09:30"), ...over });
const source = (name: "app" | "input", ...errors: ErrorGroup[]) => ({ source: name, today: 1, week: 1, people: [], unattributed: 0, errors, moreErrors: 0 });
const repeated = (who: AffectedPerson, over: Partial<RepeatedError> = {}): RepeatedError => ({ person: who, tool: "worklog", kind: "input", code: "jira_check_failed:unauthorized", count: 5, firstAt: at("16:00"), lastAt: at("16:40"), duringOutage: 0, outage: null, othersToday: 0, toldAt: null, ...over });
const usage = (userId: number, username: string, over: Partial<PersonUsage>): PersonUsage => ({ userId, username, isAdmin: false, group: "active", lastUsedDaysAgo: 0, tools: [], ...over });

let speed: SpeedOverview;
let errors: ErrorOverview;
let people: PersonUsage[];
let failure: BackupFailure | null;
let idleBoards: IdleBoard[];
let clock: ControllableClock;
let reads: number;
let attention: GetAttention;
const read = (): readonly AttentionItem[] => attention.execute().items;

beforeEach(() => {
  speed = { today: TODAY, thresholds: DEFAULT_SPEED_THRESHOLDS, app: QUIET_APP, queue: QUIET_QUEUE, services: [], machine: { recent: PERIOD, before: null } };
  errors = { today: TODAY, total: 0, weekTotal: 0, repeated: [], sources: [], outages: [], hours: [], incomplete: false };
  people = [];
  failure = null;
  idleBoards = [];
  reads = 0;
  clock = new ControllableClock();
  clock.set(at("17:00"));
  const usageView = (): UsageOverview => ({ today: TODAY, countedSince: TODAY, thresholds: { startDays: 7, idleDays: 30 }, regularDays: 10, tools: [], people });
  attention = new GetAttention({ speed: { execute: () => (reads++, speed) }, errors: { execute: () => errors }, usage: { execute: usageView }, backup: { failure: () => failure }, boards: { list: () => ({ countedSince: TODAY, idleAfterDays: 30, idle: idleBoards }) }, clock });
});

describe("GetAttention (227)", () => {
  it("AC-1 không có gì đáng nêu", () => {
    people = [usage(1, "an-pham", {}), usage(2, "Binh-do", { group: "undecided" })];
    speed = { ...speed, services: [jira({ attention: false, over: false, outage: null })] };
    errors = { ...errors, sources: [source("app", group({ count: 2 }))] };
    expect(attention.execute()).toEqual({ today: TODAY, checkedAt: at("17:00"), count: 0, severe: 0, items: [] });
  });

  it("AC-1, AC-6 mức trước rồi thứ tự loại; việc để biết không tính vào số", () => {
    speed = {
      ...speed,
      app: { ...QUIET_APP, over: true },
      queue: { ...QUIET_QUEUE, over: true, waiting: 9, longestWaitMs: 22 * 60_000 },
      services: [jira({ service: "slack", outage: null }), jira()],
      machine: { recent: { ...PERIOD, diskFreeBytes: DISK_NOW_BYTES - 1 }, before: null },
    };
    failure = { reason: "busy", lastGoodAt: at("03:00") };
    errors = { ...errors, repeated: [repeated(hoa)], sources: [source("app", group())] };
    people = [usage(1, "an-pham", { group: "idle", lastUsedDaysAgo: 40 }), usage(2, "Binh-do", { group: "not_started" })];
    const view = attention.execute();
    expect(view.items.map((i) => `${i.level} ${i.id}`)).toEqual([
      "now service:jira", "now disk",
      "look service:slack", "look backup", "look stuck:worklog:jira_check_failed:unauthorized", "look queue", "look app_slow", "look app_error",
      "info not_started", "info idle",
    ]);
    expect([view.count, view.severe]).toEqual([8, 2]);
  });

  it("AC-2 dòng hệ ngoài mang ngưỡng, số lúc này và sự cố của trang Tốc độ", () => {
    speed = { ...speed, services: [jira()] };
    expect(read()).toEqual([{ id: "service:jira", kind: "service", level: "now", service: "jira", over: true, failedPercent: 5, now: { from: at("16:00"), calls: 100, failed: 60, limited: 0, percent: 60 }, outage: jira().outage }]);
    speed = { ...speed, services: [jira({ outage: { ...jira().outage!, directPeople: 1 } })] };
    expect(read()).toMatchObject([{ level: "look" }]); // hai người trong danh sách, nhưng chỉ một người thật sự gặp Jira hỏng
  });

  it("AC-3 ổ đĩa và sao lưu", () => {
    speed = { ...speed, machine: { recent: { ...PERIOD, diskFreeBytes: 4e9 }, before: null } };
    failure = { reason: "corrupt", lastGoodAt: null };
    expect(read()).toEqual([
      { id: "backup", kind: "backup", level: "now", reason: "corrupt", lastGoodAt: null },
      { id: "disk", kind: "disk", level: "look", freeBytes: 4e9, totalBytes: 256e9, limitBytes: 5 * 1024 ** 3 },
    ]);
  });

  it("AC-4 người bị kẹt: gộp theo tool và mã, kèm người khác cùng gặp; trùng sự cố hay lỗi của app thì không", () => {
    const TOKEN = { tool: "worklog", kind: "input", code: "jira_check_failed:unauthorized" } as const;
    errors = {
      ...errors,
      repeated: [repeated(hoa), repeated(binh, { count: 3 }), repeated(an, { tool: "todo", code: "invalid_input", count: 4 }), repeated(an, { code: "worklog_refused", outage: "jira" }), repeated(an, { kind: "system", code: "unexpected" })],
      sources: [source("input", group({ ...TOKEN, source: "POST /a", people: [hoa, person(9, "z-an")] }), group({ ...TOKEN, source: "POST /b", people: [person(8, "Cam"), binh, person(9, "z-an")] }), group({ ...TOKEN, tool: "todo", people: [an] }))],
    };
    expect(read()).toEqual([
      {
        id: "stuck:worklog:jira_check_failed:unauthorized", kind: "stuck", level: "look", tool: "worklog", code: TOKEN.code,
        people: [{ person: hoa, count: 5, firstAt: at("16:00"), lastAt: at("16:40"), toldAt: null }, { person: binh, count: 3, firstAt: at("16:00"), lastAt: at("16:40"), toldAt: null }],
        others: [person(8, "Cam"), person(9, "z-an")],
      },
      { id: "stuck:todo:invalid_input", kind: "stuck", level: "look", tool: "todo", code: "invalid_input", people: [{ person: an, count: 4, firstAt: at("16:00"), lastAt: at("16:40"), toldAt: null }], others: [] },
    ]);
  });

  it("AC-5 lỗi của app: từ 3 lần của cùng một lỗi, dù của ai; bỏ loại đã có dòng riêng hoặc admin không làm gì được", () => {
    errors = { ...errors, sources: [source("app", group({ count: 5, people: [hoa] }), group({ code: "translate_failed:storage", people: [], tool: "translator" }), group({ code: "backup_failed:busy", count: 9 }), group({ kind: "web", code: "asset_failed", count: 9 }), group({ code: "x", count: 2, people: [binh] }))] };
    const row = { kind: "system", source: "GET /x", lastAt: at("09:30") };
    expect(read()).toEqual([
      { id: "app_error", kind: "app_error", level: "look", count: 8, people: [hoa], errors: [{ ...row, tool: "todo", code: "unexpected", count: 5 }, { ...row, tool: "translator", code: "translate_failed:storage", count: 3 }] },
    ]);
  });

  it("hàng đợi: nêu khi chờ quá ngưỡng, hoặc có job hỏng mà không phải vì key riêng của người yêu cầu", () => {
    const queue = (over: Partial<SpeedOverview["queue"]>) => {
      speed = { ...speed, queue: { ...QUIET_QUEUE, ...over } };
      return read();
    };
    expect(queue({ failed: 4, failedOwnKey: 4, later: 7 })).toEqual([]);
    expect(queue({ failed: 4, failedOwnKey: 3, paused: true, waiting: 2 })).toEqual([{ id: "queue", kind: "queue", level: "look", over: false, paused: true, waiting: 2, longestWaitMs: null, waitMinutes: 15, failed: 1, later: 0 }]);
    expect(queue({ over: true, waiting: 9, longestWaitMs: 960_000 })).toMatchObject([{ over: true, waiting: 9, longestWaitMs: 960_000, failed: 0 }]);
  });

  it("app chậm: chỉ có route của 7 ngày vượt ngưỡng thì để biết; chỉ kèm route vượt", () => {
    const route = (name: string, over: boolean): SlowRoute => ({ tool: "todo", route: name, requests: 100, slow: 20, percent: 20, over, averageMs: 900, longestMs: 4_000 });
    speed = { ...speed, app: { ...QUIET_APP, routes: [route("GET /a", true), route("GET /b", false)] } };
    expect(read()).toEqual([{ id: "app_slow", kind: "app_slow", level: "info", over: false, percent: 1, slowMs: 2_000, slowPercent: 5, routes: [route("GET /a", true)] }]);
    speed = { ...speed, app: { ...speed.app, routes: [route("GET /b", false)] } };
    expect(read()).toEqual([]);
  });

  it("228 AC-8 board không ai mở: một dòng để biết ở cuối, không tính vào số", () => {
    const board: IdleBoard = { seq: 2, title: "Portal cũ", owner: "acme", number: 7, removable: true, lastOpenedOn: "2026-11-26" as VnDate, idleDays: 34 };
    idleBoards = [board, { ...board, seq: 3, title: null, lastOpenedOn: null, idleDays: 31 }];
    people = [usage(1, "an-pham", { group: "idle", lastUsedDaysAgo: 40 })];
    const view = attention.execute();
    expect([view.count, view.severe, view.items.map((i) => i.id)]).toEqual([0, 0, ["idle", "idle_board"]]);
    expect(view.items[1]).toEqual({
      id: "idle_board", kind: "idle_board", level: "info", idleAfterDays: 30,
      boards: [{ seq: 2, title: "Portal cũ", owner: "acme", number: 7, lastOpenedOn: "2026-11-26", idleDays: 34 }, { seq: 3, title: null, owner: "acme", number: 7, lastOpenedOn: null, idleDays: 31 }],
    });
  });

  it("người chưa bắt đầu và lâu không dùng lấy đúng nhóm của trang Mức sử dụng", () => {
    people = [usage(1, "an-pham", { group: "idle", lastUsedDaysAgo: null }), usage(2, "Binh-do", { group: "not_started", lastUsedDaysAgo: null }), usage(3, "hoa-le", {})];
    expect(read()).toEqual([
      { id: "not_started", kind: "not_started", level: "info", startDays: 7, people: [binh] },
      { id: "idle", kind: "idle", level: "info", idleDays: 30, people: [{ person: an, lastUsedDaysAgo: null }] },
    ]);
  });
});

describe("AttentionBoard (227 AC-6)", () => {
  const later = (ms: number) => clock.set(new Date(Date.parse(at("17:00")) + ms).toISOString());

  it("số ở menu giữ 2 phút; mở trang thì luôn tính lại và số theo luôn", () => {
    const board = new AttentionBoard({ attention, clock });
    expect([board.counts(), reads]).toEqual([{ count: 0, severe: 0 }, 1]);
    speed = { ...speed, services: [jira()] };
    later(COUNT_MAX_AGE_MS - 1);
    expect([board.counts(), reads]).toEqual([{ count: 0, severe: 0 }, 1]);
    expect(board.open().items).toHaveLength(1);
    expect([board.counts(), reads]).toEqual([{ count: 1, severe: 1 }, 2]);
    speed = { ...speed, services: [] };
    later(2 * COUNT_MAX_AGE_MS - 1);
    expect([board.counts(), reads]).toEqual([{ count: 0, severe: 0 }, 3]);
  });

  it("đồng hồ bị chỉnh lùi thì không giữ số cũ", () => {
    const board = new AttentionBoard({ attention, clock });
    board.counts();
    later(-3_600_000);
    board.counts();
    expect(reads).toBe(2);
  });
});
