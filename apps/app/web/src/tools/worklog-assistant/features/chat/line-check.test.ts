import { describe, expect, it } from "vitest";
import type { LogBatchPreviewDto, LogBatchResultDto, LogLineCheckDto } from "./api.ts";
import type { BoardRow } from "./board-logic.ts";
import { checksAfterPreview, checksAfterResult, lineCheckView, NO_CHECKS } from "./line-check.ts";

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
