import { describe, expect, it } from "vitest";
import { autoLogDayPlanOf, autoLogLinesOf, isCleanLine, type AutoLogJiraFacts } from "./auto-log-plan.ts";
import type { ExistingWorklog } from "./duplicate-check.ts";
import type { VnDate } from "./vn-date.ts";
import type { DraftEntry, DraftRuleSet } from "./worklog-draft.ts";

const DAY = "2026-12-29" as VnDate;
const RULES: DraftRuleSet = {
  ruleSetId: 1, version: 1, instruction: "",
  rows: [{ project: "Sao Mai", kind: "B", defaultLogTicket: "SM-1", workTypeTickets: [{ workType: "họp", ticket: "SM-2" }], signals: { jiraPrefixes: [], repos: [], keywords: [] } }],
};
const e = (id: number, over: Partial<DraftEntry> = {}): DraftEntry => ({
  id, date: DAY, position: id, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: `việc ${id}`, ticketSource: "rules", aiOrigin: null, dateGuessed: false, held: false, uncertain: false, ...over,
});
/** Worklog đã có trong ngày, giờ VN. */
const w = (id: string, issueKey: string, start: string, minutes: number): ExistingWorklog => ({ id, issueKey, startedAt: new Date(`${DAY}T${start}:00+07:00`).toISOString(), timeSpentSeconds: minutes * 60 });
const jira = (over: Partial<AutoLogJiraFacts> = {}): AutoLogJiraFacts => ({ worklogs: [], toolComments: new Map(), tickets: new Map([["SM-1", "ok"], ["SM-2", "ok"]]), ...over });
const linesOf = (entries: readonly DraftEntry[], facts = jira(), ruleSet: DraftRuleSet | null = RULES) => autoLogLinesOf(entries, { today: DAY, ruleSet, jira: facts });
const reasons = (...args: Parameters<typeof linesOf>) => linesOf(...args).map((l) => l.reasons);

describe("autoLogLinesOf (205 \"Dòng sạch\")", () => {
  it("dòng đủ dữ liệu, trong rule, ticket đọc được → sạch, có giờ bắt đầu nối tiếp nhau", () => {
    const lines = linesOf([e(1), e(2, { logTicket: "SM-2", durationMinutes: 90 })]);
    expect(lines.map((l) => [isCleanLine(l), l.start])).toEqual([[true, 540], [true, 600]]);
  });

  it("mỗi lý do một ca, đúng mã", () => {
    const tickets = new Map([["SM-1", "ok"], ["SM-2", "not_found"], ["SM-3", "forbidden"], ["XX-1", "ok"]] as const);
    expect(
      reasons(
        [
          e(1, { logTicket: null, ticketSource: null }),
          e(2, { durationMinutes: null }),
          e(3, { description: "  " }),
          e(4, { logTicket: "SM-2" }),
          e(5, { logTicket: "SM-3" }),
          e(6, { logTicket: "XX-1", ticketSource: "user" }),
          e(7, { ticketSource: "outside" }),
          e(8, { held: true }),
        ],
        jira({ tickets }),
      ),
    ).toEqual([["ticket_missing"], ["duration_missing"], ["description_missing"], ["ticket_not_found"], ["ticket_forbidden", "outside_rules"], ["outside_rules"], ["ticket_from_ai_outside"], ["held"]]);
  });

  it("một dòng nhiều lý do: đủ cả, đúng thứ tự", () => {
    expect(reasons([e(1, { logTicket: "XX-9", durationMinutes: 30, description: "", ticketSource: "outside", held: true })], jira({ worklogs: [w("9", "XX-9", "09:00", 30)], tickets: new Map([["XX-9", "not_found"]]) }))).toEqual([
      ["description_missing", "ticket_not_found", "outside_rules", "ticket_from_ai_outside", "possible_duplicate", "held"],
    ]);
  });

  it("có thể trùng: cùng ticket và giờ gần bằng, hoặc cùng mô tả tool đã gửi", () => {
    expect(reasons([e(1)], jira({ worklogs: [w("9", "SM-1", "09:00", 70)] }))).toEqual([["possible_duplicate"]]);
    expect(reasons([e(1)], jira({ worklogs: [w("9", "SM-1", "09:00", 300)], toolComments: new Map([["9", "Việc 1"]]) }))).toEqual([["possible_duplicate"]]);
    expect(reasons([e(1)], jira({ worklogs: [w("9", "SM-1", "09:00", 300)] }))).toEqual([[]]);
  });

  it("chưa có bộ rule: mọi dòng có ticket ở lại (AC-7)", () => {
    expect(reasons([e(1), e(2, { ticketSource: "user" })], jira(), null)).toEqual([["outside_rules"], ["outside_rules"]]);
  });

  it("dòng do tool tự để ngày vẫn sạch (AC-11)", () => {
    expect(linesOf([e(1, { dateGuessed: true })]).map(isCleanLine)).toEqual([true]);
  });

  it("chồng giờ chỉ xét với worklog đã có và dòng thật sự sẽ log", () => {
    const busy = [w("9", "SM-2", "09:00", 480)]; // 09:00–17:00, hết chỗ bắt đầu trước 16:00
    expect(reasons([e(1)], jira({ worklogs: busy }))).toEqual([["time_overlap"]]);
    // Dòng 1 (8 giờ) bị giữ nên không chiếm chỗ của dòng 2.
    const [held, next] = linesOf([e(1, { durationMinutes: 480, held: true }), e(2)]);
    expect([held?.reasons, held?.start, next?.reasons, next?.start]).toEqual([["held"], null, [], 540]);
    // Dòng 1 kín ngày; dòng 2 chồng giờ thì ở lại, không làm dòng 3 đổi kết quả.
    expect(reasons([e(1, { durationMinutes: 440 }), e(2), e(3)])).toEqual([[], ["time_overlap"], ["time_overlap"]]);
  });

  it("chưa đọc được worklog hay ticket: không coi là sạch dù chưa thấy lý do", () => {
    for (const facts of [jira({ worklogs: null }), jira({ tickets: new Map() })]) {
      const [line] = linesOf([e(1)], facts);
      expect([line?.reasons, line?.checked, line?.start, isCleanLine(line!)]).toEqual([[], false, null, false]);
    }
  });
});

describe("autoLogDayPlanOf (205 AC-4, AC-7, AC-8, AC-9)", () => {
  const ctx = (over: Partial<Parameters<typeof autoLogDayPlanOf>[1]> = {}) => ({ hasRules: true, thresholdMinutes: 360, loggedSeconds: 0, ...over });
  const plan = (entries: readonly DraftEntry[], over = {}, facts = jira()) => autoLogDayPlanOf(linesOf(entries, facts), ctx(over));

  it("đúng ngưỡng là đủ; giữ lại một dòng thì thiếu đúng phần đó", () => {
    const five = [e(1, { durationMinutes: 240 }), e(2)];
    expect(plan(five, { loggedSeconds: 3600 })).toEqual({ outlook: "ready", cleanLines: 2, cleanMinutes: 300, missingMinutes: 0 });
    expect(plan([five[0]!, e(2, { held: true })], { loggedSeconds: 3600 })).toEqual({ outlook: "below_threshold", cleanLines: 1, cleanMinutes: 240, missingMinutes: 60 });
  });

  it("giờ đã log lẻ giây: còn thiếu làm tròn lên, không bao giờ báo đủ khi còn thiếu", () => {
    expect(plan([e(1, { durationMinutes: 300 })], { loggedSeconds: 3599 })).toMatchObject({ outlook: "below_threshold", missingMinutes: 1 });
  });

  it("đã log quá ngưỡng mà không có dòng sạch → no_clean_line", () => {
    expect(plan([e(1, { durationMinutes: null })], { loggedSeconds: 8 * 3600 })).toMatchObject({ outlook: "no_clean_line", cleanLines: 0 });
  });

  it("trống, chưa có bộ rule, giữ cả ngày", () => {
    expect(plan([]).outlook).toBe("empty");
    expect(plan([e(1)], { hasRules: false }).outlook).toBe("no_rules");
    expect(plan([e(1, { held: true }), e(2, { held: true, durationMinutes: null })]).outlook).toBe("all_held");
  });

  it("chưa đọc được Jira: điều chắc chắn vẫn nói, còn lại là unchecked", () => {
    const unread = jira({ worklogs: null, tickets: new Map() });
    expect(plan([e(1)], { loggedSeconds: null }, unread)).toEqual({ outlook: "unchecked", cleanLines: 0, cleanMinutes: 0, missingMinutes: null });
    expect(plan([e(1, { held: true })], { loggedSeconds: null }, unread).outlook).toBe("all_held");
    expect(plan([e(1, { logTicket: null, ticketSource: null })], { loggedSeconds: null }, unread).outlook).toBe("no_clean_line");
    // Một dòng đã kiểm sạch, một dòng chưa đọc được ticket: chưa kết luận.
    expect(plan([e(1, { durationMinutes: 400 }), e(2, { logTicket: "SM-2" })], {}, jira({ tickets: new Map([["SM-1", "ok"]]) })).outlook).toBe("unchecked");
  });
});
