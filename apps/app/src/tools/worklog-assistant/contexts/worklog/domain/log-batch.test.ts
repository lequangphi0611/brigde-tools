import { describe, expect, it } from "vitest";
import type { JiraWorklogStarted, JiraWorklogWrite } from "../../../shared/ports/jira-gateway.port.ts";
import { batchMetricsOf, batchSummaryOf, busySlotOf, parseStartTime, placeStarts, startTimeOf, jiraMessagesOf, jiraMessagesOfText, verifyLogged, worklogRequestsOf, worklogWriteBodyOf, writeFailureOf, type CheckedLine } from "./log-batch.ts";
import type { LogBlock } from "./log-check.ts";
import type { VnDate } from "./vn-date.ts";
import type { AiOrigin } from "./worklog-draft.ts";

const D10 = "2026-12-10" as VnDate;
const D11 = "2026-12-11" as VnDate;

const checked = (id: number, date: VnDate, logTicket: string | null, minutes: number | null, blocks: LogBlock[] = []): CheckedLine => ({
  entry: { id, date, logTicket, durationMinutes: minutes },
  check: { blocks, warnings: [] },
});

describe("batchSummaryOf (096 D-5, AC-11)", () => {
  it("giờ theo ngày chỉ cộng dòng loggable; ngày tăng dần; ticket sắp theo phút giảm dần rồi khoá", () => {
    const s = batchSummaryOf({
      versions: new Map([[D11, 3], [D10, 1]]),
      lines: [
        checked(1, D11, "SM-1", 60),
        checked(2, D11, "SM-1", 30, ["description_missing"]),
        checked(3, D11, null, 30, ["ticket_missing"]),
        checked(4, D11, "SM-2", 30),
        checked(5, D11, "QQ-5", 45),
        checked(6, D10, "SM-1", 30),
        checked(7, D10, "AA-1", 30),
      ],
      summaries: new Map([["SM-1", "Sao Mai dev"], ["SM-2", null]]),
    });
    expect(s.days).toEqual([
      { date: D10, version: 1, loggableMinutes: 60, loggableLines: 2, blockedLines: 0 },
      { date: D11, version: 3, loggableMinutes: 135, loggableLines: 3, blockedLines: 2 },
    ]);
    expect(s.tickets).toEqual([
      { ticket: "SM-1", summary: "Sao Mai dev", lines: 2, minutes: 90 },
      { ticket: "QQ-5", summary: null, lines: 1, minutes: 45 },
      { ticket: "AA-1", summary: null, lines: 1, minutes: 30 },
      { ticket: "SM-2", summary: null, lines: 1, minutes: 30 },
    ]);
    expect([s.loggableLines, s.blockedLines, s.overLimit]).toEqual([5, 2, false]);
  });

  it("ngày chỉ có dòng bị chặn vẫn có trong days (0 phút); không dòng nào → không có ngày", () => {
    const s = batchSummaryOf({ versions: new Map([[D11, 1]]), lines: [checked(1, D11, "SM-1", null, ["duration_missing"])], summaries: new Map() });
    expect(s.days).toEqual([{ date: D11, version: 1, loggableMinutes: 0, loggableLines: 0, blockedLines: 1 }]);
    expect(batchSummaryOf({ versions: new Map([[D11, 1]]), lines: [], summaries: new Map() }).days).toEqual([]);
  });

  it("overLimit khi loggable > 30", () => {
    const lines = Array.from({ length: 31 }, (_, i) => checked(i + 1, D11, "SM-1", 10));
    expect(batchSummaryOf({ versions: new Map(), lines: lines.slice(0, 30), summaries: new Map() }).overLimit).toBe(false);
    expect(batchSummaryOf({ versions: new Map(), lines, summaries: new Map() }).overLimit).toBe(true);
  });
});

describe("placeStarts (192 AC-30)", () => {
  const at = (date: VnDate, hhmm: string, minutes: number) => busySlotOf({ startedAt: new Date(`${date}T${hhmm}:00+07:00`).toISOString(), timeSpentSeconds: minutes * 60 });
  const place = (minutes: number[], busy: ReturnType<typeof at>[]) => placeStarts(minutes.map((durationMinutes) => ({ date: D11, durationMinutes })), busy).map((p) => `${startTimeOf(p.start)}${p.overlaps ? "!" : ""}`);

  it("đã có worklog từ 09:00 thì xếp sau nó, không chồng; worklog của ngày khác không tính", () => {
    expect(place([60, 30], [at(D11, "09:00", 90), at(D10, "10:30", 60)])).toEqual(["10:30", "11:30"]);
  });
  it("lấp khoảng trống vừa đủ dài, bỏ qua khoảng quá ngắn; worklog chồng nhau hay không theo thứ tự vẫn đúng", () => {
    expect(place([60, 30], [at(D11, "11:00", 60), at(D11, "09:30", 60), at(D11, "09:30", 15)])).toEqual(["12:00", "09:00"]);
  });
  it("worklog bắt đầu trước 09:00 vẫn chắn; giây lẻ làm tròn ra ngoài", () => {
    expect(place([30], [at(D11, "08:00", 90)])).toEqual(["09:30"]);
    expect(place([30], [busySlotOf({ startedAt: "2026-12-11T02:00:30.000Z", timeSpentSeconds: 60 })])).toEqual(["09:02"]);
  });
  it("ngày hết chỗ bắt đầu tới 16:00 → 16:00 và báo chồng giờ", () => {
    expect(place([30], [at(D11, "09:00", 480)])).toEqual(["16:00!"]);
    expect(place([30], [at(D11, "09:00", 420)])).toEqual(["16:00"]);
  });
  it("parseStartTime chỉ nhận giờ app có thể xếp", () => {
    expect(["09:00", "16:00", "08:59", "16:01", "9:00", "10:60", "x"].map(parseStartTime)).toEqual([540, 960, null, null, null, null, null]);
  });
});

describe("worklogRequestsOf, worklogWriteBodyOf (096 D-6, AC-11)", () => {
  it("09:00 + cộng dồn trong ngày theo thứ tự; mỗi ngày bắt đầu lại 09:00; timeSpentSeconds = phút × 60", () => {
    const reqs = worklogRequestsOf([
      { date: D10, durationMinutes: 30, description: "c" },
      { date: D11, durationMinutes: 90, description: "a" },
      { date: D11, durationMinutes: 60, description: "b" },
      { date: D11, durationMinutes: 15, description: "d" },
    ]);
    expect(reqs).toEqual([
      { comment: "c", started: "2026-12-10T09:00:00.000+0700", timeSpentSeconds: 1800 },
      { comment: "a", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 5400 },
      { comment: "b", started: "2026-12-11T10:30:00.000+0700", timeSpentSeconds: 3600 },
      { comment: "d", started: "2026-12-11T11:30:00.000+0700", timeSpentSeconds: 900 },
    ]);
  });

  it("kẹp 16:00: dòng vượt bắt đầu đúng 16:00", () => {
    const reqs = worklogRequestsOf([
      { date: D11, durationMinutes: 400, description: "a" },
      { date: D11, durationMinutes: 60, description: "b" },
      { date: D11, durationMinutes: 60, description: "c" },
    ]);
    expect(reqs.map((r) => r.started)).toEqual(["2026-12-11T09:00:00.000+0700", "2026-12-11T15:40:00.000+0700", "2026-12-11T16:00:00.000+0700"]);
  });

  it("thân đúng ba khoá theo thứ tự, không author; trường thừa của object bị bỏ", () => {
    const req = { comment: "Họp\n\"daily\"", started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 60, author: { key: "x" } };
    const body = worklogWriteBodyOf(req);
    expect(JSON.parse(body)).toEqual({ comment: "Họp\n\"daily\"", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 60 });
    expect(Object.keys(JSON.parse(body) as object)).toEqual(["comment", "started", "timeSpentSeconds"]);
    expect(body).not.toContain("author");
  });
});

describe("verifyLogged (096 D-6, AC-11)", () => {
  const expected = { date: D11, jiraKey: "mai.k", jiraName: "mai.jira" };
  const w = (startedAt: string, author: { key: string | null; name: string | null }) => ({ id: "1", startedAt, author, timeSpentSeconds: 60 });

  it("cùng ngày VN, cùng key → không cảnh báo", () => {
    expect(verifyLogged(w("2026-12-11T02:00:00.000Z", { key: "mai.k", name: "khac" }), expected)).toEqual([]);
  });
  it("ngày VN của started khác → check_day (ranh giới 17:00Z)", () => {
    expect(verifyLogged(w("2026-12-10T16:59:00.000Z", { key: "mai.k", name: null }), expected)).toEqual(["check_day"]);
    expect(verifyLogged(w("2026-12-10T17:00:00.000Z", { key: "mai.k", name: null }), expected)).toEqual([]);
  });
  it("key khác → check_author; không key thì so name; không tác giả → check_author", () => {
    expect(verifyLogged(w("2026-12-11T02:00:00.000Z", { key: "khac.k", name: "mai.jira" }), expected)).toEqual(["check_author"]);
    expect(verifyLogged(w("2026-12-11T02:00:00.000Z", { key: null, name: "mai.jira" }), expected)).toEqual([]);
    expect(verifyLogged(w("2026-12-11T02:00:00.000Z", { key: null, name: "khac" }), expected)).toEqual(["check_author"]);
    expect(verifyLogged(w("2026-12-10T02:00:00.000Z", { key: null, name: null }), expected)).toEqual(["check_day", "check_author"]);
  });
});

describe("jiraMessagesOf (096 D-7, AC-11)", () => {
  it("errorMessages rồi giá trị chuỗi của errors; bỏ ký tự điều khiển, gộp khoảng trắng", () => {
    expect(jiraMessagesOf({ errorMessages: ["Ticket đang\u0007 ở\n\nkỳ đã khoá"], errors: { timeLogged: "  Sai  ", x: 3 } })).toEqual(["Ticket đang ở kỳ đã khoá", "Sai"]);
  });
  it("mỗi câu ≤ 200 ký tự, tối đa 3 câu, bỏ câu rỗng", () => {
    const long = "ồ".repeat(250);
    const out = jiraMessagesOf({ errorMessages: ["", long, "b", "c", "d"] });
    expect(out).toHaveLength(3);
    expect([...(out[0] ?? "")]).toHaveLength(200);
    expect(out.slice(1)).toEqual(["b", "c"]);
  });
  it("thân không phải object, hay text không phải JSON → rỗng", () => {
    expect(jiraMessagesOf(null)).toEqual([]);
    expect(jiraMessagesOf(["x"])).toEqual([]);
    expect(jiraMessagesOfText("<html>lỗi</html>")).toEqual([]);
    expect(jiraMessagesOfText('{"errorMessages":["a"]}')).toEqual(["a"]);
  });
});

describe("writeFailureOf (096 D-9, AC-12)", () => {
  it.each<[JiraWorklogWrite & { kind: Exclude<JiraWorklogWrite["kind"], "created"> }, string, string | null]>([
    [{ kind: "rejected", status: 400, messages: ["m"] }, "failed", null],
    [{ kind: "forbidden", messages: [] }, "failed", null],
    [{ kind: "not_found" }, "failed", null],
    [{ kind: "http", status: 409, messages: [] }, "failed", null],
    [{ kind: "unauthorized" }, "failed", "unauthorized"],
    [{ kind: "unreachable", reason: "dns" }, "failed", "unreachable"],
    [{ kind: "unreachable", reason: "refused" }, "failed", "unreachable"],
    [{ kind: "unreachable", reason: "tls" }, "failed", "unreachable"],
    [{ kind: "unreachable", reason: "timeout" }, "uncertain", "uncertain"],
    [{ kind: "unreachable", reason: "network" }, "uncertain", "uncertain"],
    [{ kind: "not_jira" }, "uncertain", "uncertain"],
    [{ kind: "redirect", status: 302 }, "uncertain", "uncertain"],
    [{ kind: "http", status: 502, messages: [] }, "uncertain", "uncertain"],
  ])("%j → %s, dừng %s", (write, status, stop) => {
    const r = writeFailureOf(write);
    expect([r.status, r.stop]).toEqual([status, stop]);
    expect(r.error.kind).toBe(write.kind);
  });
  it("rejected giữ status 400 và messages", () => {
    expect(writeFailureOf({ kind: "rejected", status: 400, messages: ["Ticket đang ở kỳ đã khoá"] }).error).toEqual({ kind: "rejected", status: 400, messages: ["Ticket đang ở kỳ đã khoá"] });
  });
});

describe("batchMetricsOf (096 D-11, AC-11)", () => {
  const origin = (logTicket: string | null, at: string): AiOrigin => ({
    userText: "x",
    aiEntry: { date: D11, logTicket, workRef: null, durationMinutes: 30, description: "d" },
    ruleSetId: 1,
    ruleVersion: 1,
    model: "m",
    at,
  });
  it("ai_lines, kept_ticket so với aiOrigin.aiEntry.logTicket, g2 từ at sớm nhất", () => {
    const m = batchMetricsOf(
      [
        { logTicket: "SM-1", aiOrigin: origin("SM-1", "2026-12-11T02:00:00.000Z") },
        { logTicket: "SM-2", aiOrigin: origin("SM-1", "2026-12-11T02:50:00.000Z") },
        { logTicket: "QQ-5", aiOrigin: null },
      ],
      "2026-12-11T03:00:00.000Z",
    );
    expect(m).toEqual({ aiLines: 2, keptTicket: 1, g2Seconds: 3600 });
  });
  it("099 AC-7: G3 vẫn so với aiEntry (bản AI cuối), không với firstProposal", () => {
    const first = { userText: "đầu", aiEntry: { date: D11, logTicket: "SM-1", workRef: null, durationMinutes: 30, description: "d" }, ruleSetId: 1, ruleVersion: 1 };
    const m = batchMetricsOf([{ logTicket: "SM-2", aiOrigin: { ...origin("SM-2", "2026-12-11T02:00:00.000Z"), firstProposal: first } }], "2026-12-11T03:00:00.000Z");
    expect(m.keptTicket).toBe(1);
  });
  it("không dòng AI → g2 null; at hỏng bị bỏ qua; G2 không âm", () => {
    expect(batchMetricsOf([{ logTicket: "SM-1", aiOrigin: null }], "2026-12-11T03:00:00.000Z")).toEqual({ aiLines: 0, keptTicket: 0, g2Seconds: null });
    expect(batchMetricsOf([{ logTicket: "SM-1", aiOrigin: origin("SM-1", "hỏng") }], "2026-12-11T03:00:00.000Z").g2Seconds).toBeNull();
    expect(batchMetricsOf([{ logTicket: "SM-1", aiOrigin: origin("SM-1", "2026-12-11T04:00:00.000Z") }], "2026-12-11T03:00:00.000Z").g2Seconds).toBe(0);
  });
});
