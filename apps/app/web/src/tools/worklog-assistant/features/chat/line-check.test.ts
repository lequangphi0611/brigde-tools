import { describe, expect, it } from "vitest";
import type { LogBatchPreviewDto, LogBatchResultDto, LogLineCheckDto } from "./api.ts";
import type { BoardRow } from "./board-logic.ts";
import { selectionView } from "./log-batch-logic.ts";
import { checksAfterPreview, checksAfterResult, forgetUncertain, jiraWarnDates, lineCheckView, NO_CHECKS, NO_UNCERTAIN, uncertainAfterResult } from "./line-check.ts";

const line = (entryId: number, date: string, patch: Partial<LogLineCheckDto> = {}): LogLineCheckDto => ({
  entryId,
  date,
  logTicket: "WEB-12",
  workRef: "acme/web#1",
  durationMinutes: 90,
  description: "Sửa form",
  ticketSource: "rules",
  issueSummary: null,
  startTime: null,
  blocks: [],
  warnings: [],
  duplicates: [],
  ...patch,
});

const preview = (dates: readonly string[], lines: readonly LogLineCheckDto[]): LogBatchPreviewDto => ({
  today: "2026-12-11",
  days: dates.map((date) => ({ date, version: 1, loggableMinutes: 0, loggableLines: 0, blockedLines: 0 })),
  lines,
  tickets: [],
  loggableLines: 0,
  blockedLines: 0,
  maxLines: 30,
  duplicateCheck: "checked",
});

const row = (patch: Partial<BoardRow> = {}): BoardRow => ({
  key: "e1",
  id: 1,
  ticket: "WEB-12",
  ref: "acme/web#1",
  duration: "1h 30m",
  description: "Sửa form",
  saved: null,
  savedTicket: "WEB-12",
  ticketSource: "rules",
  fromAi: false,
  durationTouched: false,
  ...patch,
});

const blocked = checksAfterPreview(NO_CHECKS, preview(["2026-12-11"], [line(1, "2026-12-11", { blocks: ["description_missing", "ticket_not_found"] }), line(2, "2026-12-11")]));

describe("lý do của lần kiểm trên dòng nháp", () => {
  it("chỉ dòng bị chặn có lý do, đúng câu của hộp log, gắn vào đúng ô", () => {
    const v = lineCheckView(blocked, row());
    expect(v?.blocks.map((b) => b.label)).toEqual(["Thiếu description", "Jira không thấy ticket"]);
    expect([...(v?.fields ?? [])]).toEqual(["description", "ticket"]);
    expect(lineCheckView(blocked, row({ id: 2 }))).toBeNull();
    expect(lineCheckView(blocked, row({ id: null }))).toBeNull();
  });

  it.each([
    ["ticket", { ticket: "WEB-13" }],
    ["tham chiếu", { ref: "acme/web#2" }],
    ["description", { description: "Sửa form 2" }],
    ["giờ", { duration: "2h" }],
    ["giờ không đọc được", { duration: "abc" }],
  ])("sửa %s thì lý do của dòng không còn hiện", (_, patch) => {
    expect(lineCheckView(blocked, row(patch))).toBeNull();
  });

  it("cách viết khác cùng giá trị không tính là sửa", () => {
    expect(lineCheckView(blocked, row({ ticket: " web-12 ", duration: "90m" }))).not.toBeNull();
  });

  it("lần kiểm mới thay kết quả của các ngày được kiểm, ngày khác giữ nguyên", () => {
    const two = checksAfterPreview(blocked, preview(["2026-12-10"], [line(5, "2026-12-10", { blocks: ["duration_missing"], durationMinutes: null })]));
    expect([...two.keys()].sort()).toEqual([1, 5]);
    const again = checksAfterPreview(two, preview(["2026-12-11"], [line(1, "2026-12-11")]));
    expect([...again.keys()]).toEqual([5]);
  });

  it("log xong: dòng đã ghi bỏ lý do, dòng lỗi mang câu lỗi của kết quả, dòng không gửi giữ lý do", () => {
    const sent = preview(["2026-12-11"], [line(1, "2026-12-11", { blocks: ["description_missing"] }), line(2, "2026-12-11"), line(3, "2026-12-11")]);
    const result: LogBatchResultDto = {
      results: [
        { entryId: 2, date: "2026-12-11", logTicket: "WEB-12", status: "logged" },
        { entryId: 3, date: "2026-12-11", logTicket: "WEB-12", status: "failed", error: { kind: "rejected" } },
      ],
      stopped: null,
      days: [],
    };
    const after = checksAfterResult(checksAfterPreview(NO_CHECKS, sent), sent, result);
    expect([...after.keys()].sort()).toEqual([1, 3]);
    const failed = lineCheckView(after, row({ id: 3 }));
    expect(failed?.blocks).toEqual([]);
    expect(failed?.failure).not.toBeNull();
  });
});

describe("203: cảnh báo trùng giữ lại để nhắc trước khi chuyển ngày", () => {
  const dup = { worklogId: "1", startTime: "09:00", timeSpentSeconds: 5400, source: "jira" as const, match: ["duration" as const] };
  const checks = checksAfterPreview(NO_CHECKS, preview(["2026-12-11"], [line(1, "2026-12-11", { duplicates: [dup] }), line(2, "2026-12-11")]));

  it("không hiện gì thêm trên dòng nháp", () => {
    expect(lineCheckView(checks, row())).toBeNull();
  });
  it("chỉ dòng trùng, đúng ngày, cần nhắc Jira", () => {
    expect([...jiraWarnDates(checks, NO_UNCERTAIN, "2026-12-11")]).toEqual([[1, ["2026-12-11"]]]);
    expect(jiraWarnDates(checks, NO_UNCERTAIN, "2026-12-10").size).toBe(0);
  });

  const sent = preview(["2026-12-11"], [line(2, "2026-12-11")]);
  const resultOf = (status: "uncertain" | "failed" | "logged"): LogBatchResultDto => ({ results: [{ entryId: 2, date: "2026-12-11", logTicket: "WEB-12", status }], stopped: null, days: [] });
  const uncertain = uncertainAfterResult(NO_UNCERTAIN, resultOf("uncertain"));

  it("uncertain rồi preview không trùng thì vẫn nhắc, ẩn nút một bấm", () => {
    const again = preview(["2026-12-11"], [line(2, "2026-12-11")]);
    const after = checksAfterPreview(checksAfterResult(NO_CHECKS, sent, resultOf("uncertain")), again);
    expect([...jiraWarnDates(after, uncertain, "2026-12-11")]).toEqual([[2, ["2026-12-11"]]]);
    expect(selectionView(again, {}).days[0]!.canMoveToYesterday).toBe(true);
    expect(selectionView(again, {}, uncertain).days[0]!.canMoveToYesterday).toBe(false);
  });
  it("chuyển sang ngày khác vẫn nhắc ngày đã log; chỉ bỏ khi dòng log xong", () => {
    expect([...jiraWarnDates(NO_CHECKS, uncertain, "2026-12-10")]).toEqual([[2, ["2026-12-11"]]]);
    expect(uncertainAfterResult(uncertain, resultOf("failed")).has(2)).toBe(true);
    expect(uncertainAfterResult(uncertain, resultOf("logged")).size).toBe(0);
  });
  it("không rõ ở hai ngày thì giữ cả hai, gộp với cảnh báo trùng của ngày đang chuyển", () => {
    const again: LogBatchResultDto = { results: [{ entryId: 2, date: "2026-12-10", logTicket: "WEB-12", status: "uncertain" }], stopped: null, days: [] };
    const both = uncertainAfterResult(uncertain, again);
    expect(jiraWarnDates(NO_CHECKS, both, "2026-12-09").get(2)).toEqual(["2026-12-11", "2026-12-10"]);
    expect(uncertainAfterResult(both, again).get(2)).toEqual(["2026-12-11", "2026-12-10"]);
    const dupNow = checksAfterPreview(NO_CHECKS, preview(["2026-12-10"], [line(2, "2026-12-10", { duplicates: [dup] }), line(3, "2026-12-10", { duplicates: [dup] })]));
    expect(jiraWarnDates(dupNow, uncertain, "2026-12-10").get(2)).toEqual(["2026-12-11", "2026-12-10"]);
    expect(jiraWarnDates(dupNow, uncertain, "2026-12-10").get(3)).toEqual(["2026-12-10"]);
  });
  it("lần kiểm mới thay kết quả cũ của cùng dòng dù dòng đã sang ngày khác", () => {
    expect(checksAfterPreview(checks, preview(["2026-12-10"], [line(1, "2026-12-10")])).has(1)).toBe(false);
  });
});

describe("206: dòng chưa rõ và dòng Jira từ chối", () => {
  const sent = preview(["2026-12-11"], [line(1, "2026-12-11")]);
  const after = checksAfterResult(NO_CHECKS, sent, { results: [{ entryId: 1, date: "2026-12-11", logTicket: "SM-1", status: "uncertain", error: { kind: "unreachable", reason: "timeout" } }] } as unknown as LogBatchResultDto);

  it("dòng mang dấu chưa rõ không nói lần nữa; xác nhận chưa có thì bỏ luôn câu cũ", () => {
    expect(lineCheckView(after, row({ uncertain: true }))).toBeNull();
    expect(lineCheckView(forgetUncertain(after, 1), row())).toBeNull();
  });

  it("câu Jira từ chối của lần tự log dùng đúng chữ của hộp log", () => {
    expect(lineCheckView(NO_CHECKS, row(), { kind: "rejected", messages: ["Ticket đóng"] })!.failure).toEqual({ status: "failed", lines: ["Jira từ chối ghi dòng này.", "Jira báo: Ticket đóng"] });
  });
});
