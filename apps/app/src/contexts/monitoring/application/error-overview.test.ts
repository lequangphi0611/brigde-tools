import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { vnDateOf } from "../../../shared/vn-date.ts";
import { MAX_ERROR_EVENTS_PER_DAY, type AppError } from "../domain/app-error.ts";
import { SqliteErrorLogRepository } from "../infrastructure/sqlite-error-log-repository.ts";
import type { Account } from "./account-directory.port.ts";
import { GetErrorOverview, GetPersonErrors, MAX_ERROR_GROUPS, MAX_GROUP_TIMES, type ErrorInsightDeps, type ErrorOverview, type ErrorSource, type PersonErrors } from "./error-overview.ts";

const TODAY = "2026-12-30";
const TOKEN = { tool: "worklog", kind: "input", code: "jira_check_failed:unauthorized", source: "POST /check" } as const;
const JIRA = { tool: "worklog", kind: "external", code: "jira_failed:timeout", source: "GET /day" } as const;
const TODO = { tool: "todo", kind: "input", code: "invalid_input", source: "POST /todo" } as const;
let errors: SqliteErrorLogRepository;
let clock: ControllableClock;
let accounts: Account[];
let deps: ErrorInsightDeps;

const iso = (day: string, time: string): string => new Date(`${day}T${time}:00+07:00`).toISOString();
/** Một dòng lỗi mỗi giờ (giờ VN, hôm nay). */
const hit = (userId: number | null, e: Omit<AppError, "userId">, ...times: string[]): void => times.forEach((t) => row(userId, e, TODAY, t));
function row(userId: number | null, e: Omit<AppError, "userId">, day: string, from: string, to = from, count = 1): void {
  const firstAt = iso(day, from);
  errors.addEvent({ userId, ...e, day: vnDateOf(new Date(firstAt)), firstAt, lastAt: iso(day, to), count });
}
const account = (userId: number, username: string, extra: Partial<Account> = {}): Account => ({ userId, username, isAdmin: false, locked: false, tools: [], ...extra });
const overview = (): ErrorOverview => new GetErrorOverview(deps).execute();
const personErrors = (userId: number): PersonErrors | null => new GetPersonErrors(deps).execute(userId);
const source = (id: ErrorSource, view = overview()) => view.sources.find((s) => s.source === id);
const names = (people: readonly { username: string }[] | undefined) => people?.map((p) => p.username);

beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  errors = new SqliteErrorLogRepository(db);
  clock = new ControllableClock();
  clock.set(iso(TODAY, "17:20"));
  accounts = [account(1, "hoa-le"), account(2, "an-pham"), account(3, "Binh-do"), account(4, "da-khoa", { locked: true })];
  deps = { errors, accounts: { list: () => accounts }, told: { since: () => [] }, unitOfWork: new SqliteUnitOfWork(db), clock, pollIntervalMin: 5 };
});

describe("GetErrorOverview (225)", () => {
  it("chưa có lỗi nào", () => {
    expect(overview()).toMatchObject({ today: TODAY, total: 0, weekTotal: 0, repeated: [], sources: [], outages: [], incomplete: false });
  });

  it("AC-3, AC-5 sai token trong lúc Jira hỏng: tính cho Jira, có thể vì Jira", () => {
    hit(2, JIRA, "16:20", "16:50", "17:12");
    hit(1, TOKEN, "16:25", "16:41", "16:58", "17:05", "17:12");
    hit(3, TODO, "16:30");
    const view = overview();
    expect(view.outages).toEqual([
      { service: "jira", from: iso(TODAY, "16:20"), to: iso(TODAY, "17:12"), ongoing: true, failures: 3, unattributed: 0, codes: [{ code: "jira_failed:timeout", count: 3 }], people: [{ userId: 2, username: "an-pham", locked: false, toldAt: null }, { userId: 1, username: "hoa-le", locked: false, toldAt: null }], directPeople: 1, told: [] },
    ]);
    expect([source("jira", view)?.today, names(source("jira", view)?.people)]).toEqual([8, ["an-pham", "hoa-le"]]);
    expect([source("input", view)?.today, names(source("input", view)?.people)]).toEqual([1, ["Binh-do"]]);
    expect(view.repeated).toEqual([
      { person: { userId: 1, username: "hoa-le", locked: false }, tool: "worklog", kind: "input", code: TOKEN.code, count: 5, firstAt: iso(TODAY, "16:25"), lastAt: iso(TODAY, "17:12"), duringOutage: 5, outage: "jira", othersToday: 0, toldAt: null },
    ]);
  });

  it("AC-5 3 lần từ trước sự cố thì không đổ cho Jira, dù là ba dòng hay một dòng gộp", () => {
    hit(2, JIRA, "16:20", "16:50");
    hit(1, TOKEN, "10:00", "11:00", "12:00", "16:30", "16:45");
    row(3, TOKEN, TODAY, "15:50", "16:30", 5);
    expect(overview().repeated.map((r) => [r.person.username, r.count, r.duringOutage, r.outage, r.othersToday])).toEqual([["Binh-do", 5, 0, null, 1], ["hoa-le", 5, 2, null, 1]]);
    expect(source("jira")?.today).toBe(4);
    expect(source("input")?.today).toBe(8);
  });

  it("AC-4 từ 3 lần cùng mã, cùng tool, trong hôm nay; không tính lỗi hệ ngoài, việc nền, tài khoản khoá", () => {
    row(1, TODO, TODAY, "09:00", "09:10", 3);
    hit(2, TODO, "09:00", "10:00");
    hit(2, { ...TODO, code: "too_many" }, "09:00");
    row(2, TODO, "2026-12-29", "09:00", "09:00", 9);
    hit(3, JIRA, "08:00", "10:00", "12:00", "14:00");
    hit(4, TODO, "09:00", "10:00", "11:00");
    hit(null, { ...TODO, kind: "system" }, "09:00", "10:00", "11:00");
    hit(2, { tool: "todo", kind: "web", code: "render_failed", source: "a.js" }, "09:00", "10:00", "11:00");
    expect(overview().repeated.map((r) => [r.person.username, r.kind, r.code, r.count, r.othersToday])).toEqual([["an-pham", "web", "render_failed", 3, 0], ["hoa-le", "input", "invalid_input", 3, 2]]);
  });

  it("AC-5 ngoài sự cố còn dưới 3 lần thì vẫn có thể vì Jira", () => {
    hit(2, JIRA, "16:20", "16:50");
    hit(1, TOKEN, "09:00", "10:00", "16:30", "16:45");
    expect(overview().repeated).toMatchObject([{ count: 4, duringOutage: 2, outage: "jira" }]);
  });

  it("repeated: không do sự cố trước dù ít lần hơn, rồi nhiều lần trước", () => {
    hit(2, JIRA, "16:20", "16:50");
    hit(1, TOKEN, "16:21", "16:30", "16:40", "16:50", "16:55");
    hit(3, TODO, "09:00", "10:00", "11:00");
    hit(3, { ...TODO, code: "too_many" }, "09:00", "10:00", "11:00", "12:00");
    expect(overview().repeated.map((r) => [r.person.username, r.count, r.outage])).toEqual([["Binh-do", 4, null], ["Binh-do", 3, null], ["hoa-le", 5, "jira"]]);
  });

  it("AC-6 mỗi lỗi thuộc đúng một nguồn; hôm nay và 7 ngày; việc nền đếm riêng", () => {
    hit(1, JIRA, "09:00");
    row(2, JIRA, "2026-12-24", "09:00", "09:00", 2);
    row(2, JIRA, "2026-12-23", "09:00", "09:00", 50);
    row(null, { tool: "app", kind: "system", code: "backup_failed:storage", source: "backup" }, TODAY, "03:00");
    row(2, { tool: "translator", kind: "web", code: "render_failed", source: "translator-AbCd1234.js:1:2" }, TODAY, "08:14", "08:20", 2);
    row(3, TODO, "2026-12-29", "09:00", "09:00", 4);
    const view = overview();
    expect(view.sources.map((s) => [s.source, s.today, s.week, names(s.people), s.unattributed])).toEqual([["app", 3, 3, ["an-pham"], 1], ["jira", 1, 3, ["hoa-le"], 0], ["input", 0, 4, [], 0]]);
    expect([view.total, view.weekTotal]).toEqual([4, 10]);
    expect(source("app", view)?.errors).toEqual([
      { tool: "translator", kind: "web", code: "render_failed", source: "translator-AbCd1234.js:1:2", count: 2, people: [{ userId: 2, username: "an-pham", locked: false }], times: [iso(TODAY, "08:14")], lastAt: iso(TODAY, "08:20") },
      { tool: "app", kind: "system", code: "backup_failed:storage", source: "backup", count: 1, people: [], times: [iso(TODAY, "03:00")], lastAt: iso(TODAY, "03:00") },
    ]);
    expect(source("input", view)).toMatchObject({ errors: [], moreErrors: 0 });
    expect(view.outages).toEqual([]);
  });

  it("nguồn có số hôm nay bằng nhau: nhiều lần trong 7 ngày trước", () => {
    row(1, JIRA, "2026-12-28", "09:00", "09:00", 2);
    row(1, TODO, "2026-12-28", "09:00", "09:00", 5);
    row(1, { ...JIRA, code: "slack_failed:timeout" }, "2026-12-28", "09:00", "09:00", 9);
    expect(overview().sources.map((s) => s.source)).toEqual(["slack", "input", "jira"]);
  });

  it("nhóm mã và giờ có trần, giữ nhóm nhiều lần nhất và giờ gần nhất", () => {
    for (let i = 0; i < MAX_ERROR_GROUPS + 3; i++) row(1, { ...TODO, source: `s${i}` }, TODAY, "09:00", "09:00", i + 1);
    for (let i = 0; i < MAX_GROUP_TIMES + 2; i++) hit(2, { ...TODO, source: "s0" }, `10:${10 + i}`);
    const { errors: groups, moreErrors } = source("input")!;
    expect([groups.length, moreErrors, groups[0]!.count]).toEqual([MAX_ERROR_GROUPS, 3, MAX_ERROR_GROUPS + 3]);
    const { times, people } = groups.find((g) => g.source === "s0")!;
    expect([times.length, times[0], times.at(-1), names(people)]).toEqual([MAX_GROUP_TIMES, iso(TODAY, "10:12"), iso(TODAY, "10:21"), ["an-pham", "hoa-le"]]);
  });

  it("AC-7 theo giờ VN trong 7 ngày, ngày cũ trước", () => {
    row(1, TODO, TODAY, "00:10");
    row(1, TODO, TODAY, "16:50", "17:10", 6);
    row(1, TODO, "2026-12-24", "23:59", "23:59", 2);
    const { hours } = overview();
    expect(hours.map((h) => h.day)).toEqual(["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", TODAY]);
    expect(hours.map((h) => h.counts.length)).toEqual(new Array(7).fill(24));
    expect([hours[6]!.counts[0], hours[6]!.counts[16], hours[6]!.counts[17], hours[0]!.counts[23]]).toEqual([1, 6, 0, 2]);
    expect(hours.flatMap((h) => h.counts).reduce((a, b) => a + b)).toBe(9);
  });

  it("sự cố kéo từ hôm qua sang còn trong hôm nay; sự cố đã xong hôm qua thì không", () => {
    row(1, JIRA, "2026-12-29", "10:00", "10:30", 3);
    row(1, JIRA, "2026-12-29", "23:50");
    row(1, JIRA, TODAY, "00:05");
    expect(overview().outages.map((o) => [o.from, o.to, o.ongoing])).toEqual([[iso("2026-12-29", "23:50"), iso(TODAY, "00:05"), false]]);
  });

  it("sự cố hỏng lần cuối trước nửa đêm vẫn có ở cả hai trang khi còn diễn ra, hoặc khi lỗi hôm nay được tính cho nó", () => {
    row(1, JIRA, "2026-12-29", "23:30");
    row(2, JIRA, "2026-12-29", "23:55");
    clock.set(iso(TODAY, "00:20"));
    expect(overview().outages).toMatchObject([{ service: "jira", ongoing: true }]);
    clock.set(iso(TODAY, "08:00"));
    expect(overview().outages).toEqual([]);
    hit(3, TOKEN, "00:02", "00:03", "00:05");
    const view = overview();
    expect(view.outages).toMatchObject([{ service: "jira", from: iso("2026-12-29", "23:30"), ongoing: false }]);
    expect(names(view.outages[0]!.people)).toEqual(["an-pham", "Binh-do", "hoa-le"]);
    expect(view.repeated).toMatchObject([{ count: 3, outage: "jira" }]);
    expect(personErrors(3)?.outages).toEqual(view.outages);
  });

  it("báo thiếu khi có người chạm trần dòng chi tiết trong một ngày", () => {
    const fill = (n: number) => { for (let i = 0; i < n; i++) row(1, { ...TODO, source: `s${i}` }, TODAY, "09:00"); };
    fill(MAX_ERROR_EVENTS_PER_DAY - 1);
    row(1, TODO, "2026-12-29", "09:00");
    expect(overview().incomplete).toBe(false);
    fill(1);
    expect(overview().incomplete).toBe(true);
  });
});

describe("GetPersonErrors (225 AC-8)", () => {
  it("từng dòng hôm nay theo giờ, cạnh sự cố cùng lúc", () => {
    hit(2, JIRA, "16:20", "16:50");
    hit(2, { ...JIRA, code: "ai_failed:timeout" }, "10:00", "10:20");
    row(1, TOKEN, TODAY, "16:25", "16:31", 3);
    hit(1, TODO, "09:00");
    row(1, TODO, "2026-12-29", "09:00");
    expect(personErrors(1)).toEqual({
      today: TODAY, person: { userId: 1, username: "hoa-le", locked: false }, total: 4, duringOutage: 3,
      errors: [
        { ...TODO, firstAt: iso(TODAY, "09:00"), lastAt: iso(TODAY, "09:00"), count: 1, outage: null },
        { ...TOKEN, firstAt: iso(TODAY, "16:25"), lastAt: iso(TODAY, "16:31"), count: 3, outage: "jira" },
      ],
      outages: [overview().outages.find((o) => o.service === "jira")],
      told: [],
    });
  });

  it("không có lỗi thì danh sách trống; id lạ thì null; tài khoản khoá vẫn xem được", () => {
    expect(personErrors(1)).toMatchObject({ person: { username: "hoa-le" }, total: 0, errors: [], outages: [] });
    expect(personErrors(99)).toBeNull();
    expect(personErrors(4)).toMatchObject({ person: { locked: true } });
  });
});
