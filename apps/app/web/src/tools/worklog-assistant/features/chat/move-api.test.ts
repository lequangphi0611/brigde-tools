import { describe, expect, it } from "vitest";
import { moveOutcomeOf, parseDraftDay, parseLogBatchPreview } from "./api.ts";

const failed = (error: string) => ({ ok: false, failure: { error } });

describe("phản hồi POST /drafts/move", () => {
  it("200, các mã từ chối", () => {
    expect(moveOutcomeOf({ status: 200, json: { changed: true, changedDates: ["2026-12-28", "2026-12-29"] } })).toEqual({ ok: true, changedDates: ["2026-12-28", "2026-12-29"] });
    expect(moveOutcomeOf({ status: 409, json: { error: "draft_changed" } })).toEqual(failed("draft_changed"));
    expect(moveOutcomeOf({ status: 409, json: { error: "batch_in_progress" } })).toEqual(failed("batch_in_progress"));
    expect(moveOutcomeOf({ status: 422, json: { error: "too_many_entries", date: "2026-12-28", max: 30 } })).toEqual({ ok: false, failure: { error: "too_many_entries", max: 30 } });
  });
  it("mã lạ, thân hỏng, lỗi mạng: không biết đã chuyển chưa", () => {
    for (const r of [null, { status: 500, json: null }, { status: 400, json: { error: "invalid_input" } }, { status: 200, json: {} }]) expect(moveOutcomeOf(r)).toEqual(failed("app_error"));
  });
});

describe("dateGuessed của dòng nháp", () => {
  const entry = { id: 1, date: "2026-12-29", logTicket: null, workRef: null, durationMinutes: null, description: "x", ticketSource: null, fromAi: true };
  const day = (e: object) => parseDraftDay({ date: "2026-12-29", today: "2026-12-29", version: 1, entries: [e] });

  it("chỉ mang khoá khi server trả", () => {
    expect(day(entry)?.entries[0]).toEqual(entry);
    expect(day({ ...entry, dateGuessed: true })?.entries[0]?.dateGuessed).toBe(true);
    expect(day({ ...entry, dateGuessed: "yes" })).toBeNull();
  });
});

describe("dateGuessed của dòng xem trước", () => {
  const line = { entryId: 1, date: "2026-12-29", logTicket: null, workRef: null, durationMinutes: null, description: "x", ticketSource: null, issueSummary: null, startTime: null, blocks: [], warnings: [], duplicates: [] };
  const read = (l: object) =>
    parseLogBatchPreview({ today: "2026-12-29", days: [], lines: [l], tickets: [], loggableLines: 0, blockedLines: 0, maxLines: 30, duplicateCheck: "checked" });

  it("chỉ mang khoá khi server trả", () => {
    expect(read(line)?.lines[0]).toEqual(line);
    expect(read({ ...line, dateGuessed: true })?.lines[0]?.dateGuessed).toBe(true);
    expect(read({ ...line, dateGuessed: false })).toBeNull();
  });
});
