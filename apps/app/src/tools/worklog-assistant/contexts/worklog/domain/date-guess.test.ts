import { describe, expect, it } from "vitest";
import { resolveDraftDates, type AiDraftEntry, type AiDraftOperation, type ResolveDraftDatesContext } from "./date-guess.ts";
import type { VnDate } from "./vn-date.ts";

const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-29"); // thứ Ba
const BOARD = D("2026-12-25");
const YESTERDAY = D("2026-12-28");

describe("resolveDraftDates (202 D-2)", () => {
  const entry = (date: string, dateQuote?: string | null): AiDraftEntry => ({ date, ...(dateQuote === undefined ? {} : { dateQuote }), logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a" });
  const add = (date: string, q?: string | null): AiDraftOperation => ({ op: "add", entry: entry(date, q) });
  const update = (entryId: number, date: string, q?: string | null): AiDraftOperation => ({ op: "update", entryId, entry: entry(date, q) });
  const visible = new Map([
    [1, { date: TODAY, dateGuessed: true }],
    [2, { date: TODAY, dateGuessed: false }],
  ]);
  const ctx = { boardDate: BOARD, sentOn: TODAY, visible, trustMissingQuote: false };
  const run = (ops: AiDraftOperation[], text = "à hôm qua nhé", over: Partial<ResolveDraftDatesContext> = {}) =>
    resolveDraftDates(ops, { ...ctx, dateTexts: [text], ...over }).map((o) => (o.op === "delete" ? o : [o.entry.date, o.entry.dateGuessed]));

  it("add: trích có thật → ngày AI, rõ; null → ngày của bảng dù AI trả ngày khác; trích bịa hoặc thiếu khoá → ngày AI, đoán", () => {
    expect(run([add(YESTERDAY, "hôm qua"), add(TODAY, null), add("không phải ngày", null), add(YESTERDAY, "thứ Hai"), add(YESTERDAY)])).toEqual([
      [YESTERDAY, false],
      [BOARD, true],
      [BOARD, true],
      [YESTERDAY, true],
      [YESTERDAY, true],
    ]);
  });

  it("chữ có thật mà không chỉ ngày, chỉ có buổi, hoặc AI đổi ra sai ngày → đoán", () => {
    const text = "sáng sửa form SM-28, chiều họp; hôm qua nghỉ";
    expect(run([add(TODAY, "sáng"), add(TODAY, "chiều"), add(TODAY, "sửa"), add(TODAY, "hôm qua"), add(YESTERDAY, "hôm qua")], text)).toEqual([[TODAY, true], [TODAY, true], [TODAY, true], [TODAY, true], [YESTERDAY, false]]);
  });

  it("trustMissingQuote (app fake): thiếu khoá → rõ; khai null vẫn là đoán", () => {
    expect(run([add(YESTERDAY), add(YESTERDAY, null), update(1, YESTERDAY)], "họp", { trustMissingQuote: true })).toEqual([[YESTERDAY, false], [BOARD, true], [YESTERDAY, false]]);
  });

  it("update: trích có thật → rõ (cả khi giữ ngày); null → dòng rõ giữ ngày, dòng đoán theo ngày AI và vẫn là đoán (ngày AI hỏng thì giữ); trích bịa → chỉ giữ dấu khi ngày không đổi", () => {
    expect(run([update(1, YESTERDAY, "hôm qua")])).toEqual([[YESTERDAY, false]]);
    expect(run([update(1, TODAY, "hôm nay")], "đúng hôm nay")).toEqual([[TODAY, false]]);
    expect(run([update(1, YESTERDAY, null), update(2, YESTERDAY, null)])).toEqual([[YESTERDAY, true], [TODAY, false]]);
    expect(run([update(1, "hỏng", null), update(1, TODAY, null)])).toEqual([[TODAY, true], [TODAY, true]]);
    expect(run([update(1, TODAY, "bịa"), update(2, TODAY)])).toEqual([[TODAY, true], [TODAY, false]]);
    expect(run([update(2, YESTERDAY, "bịa"), update(2, YESTERDAY)])).toEqual([[YESTERDAY, true], [YESTERDAY, true]]);
  });

  it("hai update cùng dòng: lần sau tính từ lần trước; delete và id lạ giữ nguyên; không mang dateQuote đi tiếp", () => {
    expect(run([update(1, YESTERDAY, "hôm qua"), update(1, TODAY, null)])).toEqual([[YESTERDAY, false], [YESTERDAY, false]]);
    expect(run([{ op: "delete", entryId: 9 }, update(9, YESTERDAY, null)])).toEqual([{ op: "delete", entryId: 9 }, [YESTERDAY, true]]);
    expect(JSON.stringify(resolveDraftDates([add(TODAY, "hôm qua")], { ...ctx, dateTexts: ["hôm qua"] }))).not.toContain("dateQuote");
  });
});
