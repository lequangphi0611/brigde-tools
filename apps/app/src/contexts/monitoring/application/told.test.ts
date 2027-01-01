import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { vnDateOf } from "../../../shared/vn-date.ts";
import type { AppError } from "../domain/app-error.ts";
import type { ToldAbout, ToldMessage } from "../domain/told.ts";
import { SqliteErrorLogRepository } from "../infrastructure/sqlite-error-log-repository.ts";
import type { Account } from "./account-directory.port.ts";
import { GetErrorOverview, GetOngoingOutages, GetPersonErrors, type ErrorInsightDeps, type ErrorSource } from "./error-overview.ts";

const TODAY = "2026-12-30";
const YESTERDAY = "2026-12-29";
const JIRA = { tool: "worklog", kind: "external", code: "jira_failed:timeout", source: "GET /day" } as const;
const AI = { tool: "worklog", kind: "external", code: "ai_failed:timeout", source: "POST /chat" } as const;
const TOKEN = { tool: "worklog", kind: "input", code: "jira_check_failed:unauthorized", source: "POST /check" } as const;
const [AN, BINH, HOA, SEP] = [1, 2, 3, 4];
let errors: SqliteErrorLogRepository;
let clock: ControllableClock;
let sent: ToldMessage[];
let askedSince: string[];
let deps: ErrorInsightDeps;

const iso = (time: string, day = TODAY): string => new Date(`${day}T${time}:00+07:00`).toISOString();
function hit(userId: number | null, e: Omit<AppError, "userId">, times: string[], day = TODAY): void {
  for (const time of times) errors.addEvent({ userId, ...e, day: vnDateOf(new Date(iso(time, day))), firstAt: iso(time, day), lastAt: iso(time, day), count: 1 });
}
/** Gửi một tin; tin mới đứng đầu như kho tin nhắn thật. */
const tell = (sentAt: string, about: ToldAbout, recipientIds: number[], sentBy = SEP): void => void sent.unshift({ id: sent.length + 1, sentAt, sentBy, about, recipientIds });
const jiraFrom = (from: string, to: string | null = null): ToldAbout => ({ kind: "outage", service: "jira", from, to });
const askedToken: ToldAbout = { kind: "error", tool: TOKEN.tool, code: TOKEN.code };

const overview = () => new GetErrorOverview(deps).execute();
const toldAt = (people: readonly { username: string; toldAt: string | null }[] | undefined) => Object.fromEntries((people ?? []).map((p) => [p.username, p.toldAt]));
const source = (id: ErrorSource) => toldAt(overview().sources.find((s) => s.source === id)?.people);

beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  errors = new SqliteErrorLogRepository(db);
  clock = new ControllableClock();
  clock.set(iso("17:20"));
  sent = [];
  askedSince = [];
  const accounts = ["an", "binh", "hoa-le", "sep"].map((username, i): Account => ({ userId: i + 1, username, isAdmin: i === 3, locked: false, tools: [] }));
  deps = { errors, accounts: { list: () => accounts }, told: { since: (since) => (askedSince.push(since), sent) }, unitOfWork: new SqliteUnitOfWork(db), clock, pollIntervalMin: 5 };
});

describe("đã báo về sự cố (234)", () => {
  it("AC-1 ai đã được báo, mấy lần, lúc nào, ai gửi; ba trang đọc cùng một kết quả", () => {
    hit(AN, JIRA, ["16:20", "16:50"]);
    hit(BINH, JIRA, ["16:30"]);
    tell(iso("16:40"), jiraFrom(iso("16:20")), [AN]);
    const [outage] = overview().outages;
    expect(outage!.told).toEqual([{ messageId: 1, sentAt: iso("16:40"), sentBy: "sep", recipients: 1 }]);
    expect(toldAt(outage!.people)).toEqual({ an: iso("16:40"), binh: null });
    tell(iso("16:55"), jiraFrom(iso("16:20")), [BINH, HOA]);
    const after = overview();
    expect(after.outages[0]!.told.map((t) => [t.messageId, t.recipients])).toEqual([[2, 2], [1, 1]]);
    expect(toldAt(after.outages[0]!.people)).toEqual({ an: iso("16:40"), binh: iso("16:55") });
    expect(new GetOngoingOutages(deps).execute()).toEqual(after.outages);
    expect(new GetPersonErrors(deps).execute(AN)!.outages).toEqual(after.outages);
  });

  it("AC-1 báo hai lần thì lấy lần gần nhất; người gửi không còn tài khoản thì tên là null", () => {
    hit(AN, JIRA, ["16:20", "16:50"]);
    tell(iso("16:40"), jiraFrom(iso("16:20")), [AN]);
    tell(iso("17:00"), jiraFrom(iso("16:20")), [AN], 99);
    expect(toldAt(overview().outages[0]!.people)).toEqual({ an: iso("17:00") });
    expect(overview().outages[0]!.told.map((t) => t.sentBy)).toEqual([null, "sep"]);
  });

  it("AC-2 sự cố kéo dài thêm vẫn là đã báo; đợt sau và hệ khác thì chưa, và tin về đợt sau không tính cho đợt trước", () => {
    hit(AN, JIRA, ["09:00", "09:20", "09:50"]);
    hit(AN, JIRA, ["14:00", "14:20"]);
    hit(AN, AI, ["09:00", "09:20"]);
    tell(iso("09:20"), jiraFrom(iso("09:00")), [AN]);
    const told = () => Object.fromEntries(overview().outages.map((o) => [`${o.service} ${o.from}`, o.told.map((t) => t.messageId)]));
    expect(told()).toEqual({ [`jira ${iso("14:00")}`]: [], [`jira ${iso("09:00")}`]: [1], [`ai ${iso("09:00")}`]: [] });
    tell(iso("14:10"), jiraFrom(iso("14:00")), [AN]);
    expect(told()).toMatchObject({ [`jira ${iso("14:00")}`]: [2], [`jira ${iso("09:00")}`]: [1] });
  });

  it("AC-3 tin nói về đợt đã qua không tính cho đợt đang hỏng, dù gửi lúc đang hỏng", () => {
    hit(AN, JIRA, ["09:00", "09:30", "14:00", "14:20"]);
    tell(iso("14:05"), jiraFrom(iso("09:00"), iso("09:30")), [AN]);
    expect(overview().outages.map((o) => toldAt(o.people).an)).toEqual([null, iso("14:05")]);
  });

  it("AC-5 người gửi cũng bị ảnh hưởng thì tính là đã biết", () => {
    hit(SEP, JIRA, ["16:20", "16:50"]);
    hit(AN, JIRA, ["16:30"]);
    tell(iso("16:40"), jiraFrom(iso("16:20")), [AN]);
    expect(toldAt(overview().outages[0]!.people)).toEqual({ an: iso("16:40"), sep: iso("16:40") });
    expect(source("jira")).toEqual({ an: iso("16:40"), sep: iso("16:40") });
  });

  it("AC-6 bảng nguồn: tính theo đợt gần nhất từng người gặp, và tin về đợt sau tính cho người chỉ gặp đợt trước", () => {
    hit(AN, JIRA, ["09:00", "14:00"]);
    hit(BINH, JIRA, ["09:20"]);
    hit(HOA, JIRA, ["14:20"]);
    tell(iso("09:40"), jiraFrom(iso("09:00")), [AN, BINH]);
    expect(source("jira")).toEqual({ an: null, binh: iso("09:40"), "hoa-le": null });
    tell(iso("14:30"), jiraFrom(iso("14:00")), [AN]);
    expect(source("jira")).toEqual({ an: iso("14:30"), binh: iso("09:40"), "hoa-le": null });
    sent = [];
    tell(iso("14:30"), jiraFrom(iso("14:00")), [AN, BINH, HOA]);
    expect(source("jira")).toEqual({ an: iso("14:30"), binh: iso("14:30"), "hoa-le": iso("14:30") });
  });

  it("AC-6 người chỉ có lỗi lẻ thì tính theo đợt gần nhất của hệ; hôm nay không có đợt nào thì là chưa, dù đầu tuần đã báo", () => {
    hit(AN, JIRA, ["09:00", "09:20"]);
    hit(BINH, JIRA, ["12:00"]);
    tell(iso("09:30"), jiraFrom(iso("09:00")), [BINH]);
    expect(source("jira")).toEqual({ an: null, binh: iso("09:30") });

    hit(AN, AI, ["10:00", "10:20"], "2026-12-28");
    hit(AN, AI, ["10:00"]);
    tell(iso("10:30", "2026-12-28"), { kind: "outage", service: "ai", from: iso("10:00", "2026-12-28"), to: null }, [AN]);
    expect(source("ai")).toEqual({ an: null });
  });

  it("AC-6 nhập sai trùng sự cố thuộc dòng của hệ ngoài nên cũng theo sự cố đó; nguồn không phải hệ ngoài luôn là null", () => {
    hit(AN, JIRA, ["16:20", "16:50"]);
    hit(HOA, TOKEN, ["16:30"]);
    hit(BINH, { ...TOKEN, tool: "todo", code: "invalid_input" }, ["16:30"]);
    tell(iso("16:40"), jiraFrom(iso("16:20")), [AN, BINH, HOA]);
    expect(source("jira")).toEqual({ an: iso("16:40"), "hoa-le": iso("16:40") });
    expect(source("input")).toEqual({ binh: null });
  });

  it("đọc tin từ đầu ngày VN đầu tiên của 7 ngày", () => {
    overview();
    expect(askedSince).toEqual([iso("00:00", "2026-12-24")]);
  });
});

describe("đã hỏi về một lỗi (234 AC-7, AC-8)", () => {
  it("AC-7 đúng người, đúng tool và mã, trong hôm nay", () => {
    hit(HOA, TOKEN, ["09:00", "10:00", "11:00"]);
    hit(HOA, { ...TOKEN, code: "invalid_input" }, ["09:00", "10:00", "11:00"]);
    hit(HOA, { ...TOKEN, tool: "todo" }, ["09:00", "10:00", "11:00"]);
    hit(AN, TOKEN, ["09:00", "10:00", "11:00"]);
    tell(iso("23:59", YESTERDAY), askedToken, [AN, HOA]);
    const asked = () => Object.fromEntries(overview().repeated.map((r) => [`${r.person.username} ${r.tool} ${r.code}`, r.toldAt]));
    expect(Object.values(asked())).toEqual([null, null, null, null]);
    tell(iso("00:00"), askedToken, [HOA]);
    expect(asked()[`hoa-le worklog ${TOKEN.code}`]).toBe(iso("00:00"));
    tell(iso("10:05"), askedToken, [HOA]);
    expect(asked()).toEqual({ [`hoa-le worklog ${TOKEN.code}`]: iso("10:05"), "hoa-le worklog invalid_input": null, [`hoa-le todo ${TOKEN.code}`]: null, [`an worklog ${TOKEN.code}`]: null });
  });

  it("AC-7 người gửi không phải là người được hỏi", () => {
    hit(SEP, TOKEN, ["09:00", "10:00", "11:00"]);
    tell(iso("10:05"), askedToken, [HOA]);
    expect(overview().repeated).toMatchObject([{ person: { username: "sep" }, toldAt: null }]);
  });

  it("AC-8 trang của một người: tin hôm nay hỏi đúng người đó, mới nhất trước, kể cả khi hôm nay họ không có lỗi", () => {
    tell(iso("09:00", YESTERDAY), askedToken, [HOA]);
    tell(iso("09:00"), askedToken, [HOA, AN]);
    tell(iso("09:30"), askedToken, [AN]);
    tell(iso("10:00"), { kind: "error", tool: "todo", code: "x" }, [HOA]);
    tell(iso("10:30"), jiraFrom(iso("10:00")), [HOA]);
    const told = (userId: number) => new GetPersonErrors(deps).execute(userId)!.told;
    expect(told(HOA)).toEqual([
      { messageId: 4, sentAt: iso("10:00"), sentBy: "sep", recipients: 1, tool: "todo", code: "x" },
      { messageId: 2, sentAt: iso("09:00"), sentBy: "sep", recipients: 2, tool: TOKEN.tool, code: TOKEN.code },
    ]);
    expect(told(SEP)).toEqual([]);
  });
});
