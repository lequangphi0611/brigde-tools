import { describe, expect, it } from "vitest";
import { moveDraftEntries } from "./draft-move.ts";
import type { VnDate } from "./vn-date.ts";
import type { DraftEntry } from "./worklog-draft.ts";

const D = (s: string) => s as VnDate;
const FROM = D("2026-12-29");
const TO = D("2026-12-28");
const e = (id: number, date: VnDate, position: number, dateGuessed = false): DraftEntry => ({
  id, date, position, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: `d${id}`, ticketSource: "rules", aiOrigin: null, dateGuessed, held: false, uncertain: false,
});

describe("moveDraftEntries (202 D-5, AC-5, AC-6, AC-10, AC-11)", () => {
  const current = [e(1, FROM, 0, true), e(2, FROM, 1), e(3, FROM, 2, true), e(4, TO, 7)];

  it("chuyển: cuối ngày đích theo thứ tự cũ, hết dấu đoán, dòng còn lại và trường khác giữ nguyên", () => {
    expect(moveDraftEntries(current, { fromDate: FROM, toDate: TO, entryIds: [3, 1] })).toEqual({
      ok: true,
      days: [
        { date: TO, entries: [e(4, TO, 7), e(1, TO, 8), e(3, TO, 9)] },
        { date: FROM, entries: [e(2, FROM, 1)] },
      ],
    });
  });

  it("205: cùng ngày thì không gì đổi, kể cả dấu ngày đoán", () => {
    expect(moveDraftEntries(current, { fromDate: FROM, toDate: FROM, entryIds: [1, 2] })).toEqual({ ok: true, days: [] });
  });

  it("205 AC-9: dấu giữ lại đi theo dòng", () => {
    const moved = moveDraftEntries([{ ...e(1, FROM, 0), held: true }, e(2, FROM, 1)], { fromDate: FROM, toDate: TO, entryIds: [1, 2] });
    expect(moved.ok && moved.days[0]?.entries.map((x) => x.held)).toEqual([true, false]);
    const unsure = moveDraftEntries([{ ...e(1, FROM, 0), uncertain: true }, e(2, FROM, 1)], { fromDate: FROM, toDate: TO, entryIds: [1, 2] });
    expect(unsure.ok && unsure.days[0]?.entries.map((x) => x.uncertain)).toEqual([true, false]); // 206 AC-9
  });

  it("một dòng không còn ở ngày nguồn → draft_changed cho cả lần chuyển", () => {
    expect(moveDraftEntries(current, { fromDate: FROM, toDate: TO, entryIds: [1, 99] })).toEqual({ ok: false, error: "draft_changed" });
    expect(moveDraftEntries(current, { fromDate: FROM, toDate: FROM, entryIds: [4] })).toEqual({ ok: false, error: "draft_changed" });
  });

  it("ngày đích quá 30 dòng → too_many_entries; vừa đủ 30 thì được", () => {
    const full = Array.from({ length: 29 }, (_, i) => e(100 + i, TO, i));
    expect(moveDraftEntries([e(1, FROM, 0), e(2, FROM, 1), ...full], { fromDate: FROM, toDate: TO, entryIds: [1, 2] })).toEqual({ ok: false, error: "too_many_entries", date: TO, max: 30 });
    expect(moveDraftEntries([e(1, FROM, 0), ...full], { fromDate: FROM, toDate: TO, entryIds: [1] })).toMatchObject({ ok: true });
  });
});
