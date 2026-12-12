import { describe, expect, it } from "vitest";
import { applyDraftOperations, type ApplyDraftContext, type DraftEntryInput, type DraftOperation } from "./draft-operation.ts";
import type { VnDate } from "./vn-date.ts";
import type { DraftEntry } from "./worklog-draft.ts";

const D = (s: string) => s as VnDate;
const TODAY = D("2026-12-11");
const YESTERDAY = D("2026-12-10");
const ORIGIN = { userText: "sáng sửa form XY-9", ruleSetId: 1, ruleVersion: 1, model: "claude-mai-test", at: "2026-12-11T03:00:00.000Z" };
const ctx: ApplyDraftContext = { today: TODAY, ruleTickets: new Set(["SM-1", "SM-2"]), userTexts: ["sáng sửa form XY-9"], origin: ORIGIN };

const input = (date: string, logTicket: string | null, durationMinutes: number | null, description: string, workRef: string | null = null): DraftEntryInput => ({ date, logTicket, workRef, durationMinutes, description });
const add = (e: DraftEntryInput): DraftOperation => ({ op: "add", entry: e });
const update = (entryId: number, e: DraftEntryInput): DraftOperation => ({ op: "update", entryId, entry: e });
const del = (entryId: number): DraftOperation => ({ op: "delete", entryId });
const entry = (id: number, date: VnDate, position: number, over: Partial<DraftEntry> = {}): DraftEntry => ({
  id,
  date,
  position,
  logTicket: "SM-1",
  workRef: null,
  durationMinutes: 60,
  description: `Dòng ${id}`,
  ticketSource: "rules",
  aiOrigin: null,
  ...over,
});

describe("applyDraftOperations (095 AC-11)", () => {
  const current = [entry(1, TODAY, 0), entry(2, TODAY, 1, { logTicket: "XY-9", ticketSource: "user" })];
  const visible = new Set([1, 2]);

  it("thêm: dòng mới id tạm âm, cuối ngày, nguồn ticket do code, aiOrigin ghi bản AI đề xuất", () => {
    const r = applyDraftOperations(current, visible, [add(input(TODAY, " sm-1 ", 90, "Sửa form", "sao-mai/web#12")), add(input(TODAY, "XY-9", null, "Review PR")), add(input(TODAY, "QQ-5", 30, "Họp"))], ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.touchedDates).toEqual([TODAY]);
    expect(r.focusDate).toBe(TODAY);
    expect(r.touched.map((t) => [t.change, t.entry.id, t.entry.position, t.entry.logTicket, t.entry.ticketSource])).toEqual([
      ["added", -1, 2, "SM-1", "rules"],
      ["added", -2, 3, "XY-9", "user"],
      ["added", -3, 4, "QQ-5", "outside"],
    ]);
    expect(r.touched[0]!.entry.aiOrigin).toEqual({ ...ORIGIN, aiEntry: { date: TODAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form" } });
    expect(r.days[0]!.entries.map((e) => e.id)).toEqual([1, 2, -1, -2, -3]);
  });

  it("sửa + xoá: liệt kê updated/deleted theo thứ tự chạm, deleted mang bản trước khi xoá", () => {
    const r = applyDraftOperations(current, visible, [update(2, input(TODAY, "XY-9", 30, "Review PR đăng nhập")), del(1)], ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.touched.map((t) => [t.change, t.entry.id, t.entry.durationMinutes])).toEqual([
      ["updated", 2, 30],
      ["deleted", 1, 60],
    ]);
    expect(r.touched[0]!.entry.position).toBe(1);
    expect(r.days).toEqual([{ date: TODAY, entries: [expect.objectContaining({ id: 2, durationMinutes: 30, description: "Review PR đăng nhập" })] }]);
    expect(r.focusDate).toBe(TODAY);
  });

  it("update đổi ngày chạm cả hai ngày; dòng xếp cuối ngày đích; focusDate = ngày thao tác cuối", () => {
    const withYesterday = [...current, entry(3, YESTERDAY, 0)];
    const r = applyDraftOperations(withYesterday, new Set([1, 2, 3]), [update(1, input(YESTERDAY, "SM-1", 60, "Dòng 1"))], ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.touchedDates).toEqual([YESTERDAY, TODAY]);
    expect(r.days.map((d) => [d.date, d.entries.map((e) => e.id)])).toEqual([
      [YESTERDAY, [3, 1]],
      [TODAY, [2]],
    ]);
    expect(r.focusDate).toBe(YESTERDAY);
    const del2 = applyDraftOperations(withYesterday, new Set([1, 2, 3]), [add(input(TODAY, null, 10, "x")), del(3)], ctx);
    expect(del2.ok && del2.focusDate).toBe(YESTERDAY);
  });

  it("tất cả hoặc không: unknown_entry (không có trong prompt, hoặc đã xoá trong lượt)", () => {
    expect(applyDraftOperations(current, visible, [add(input(TODAY, null, 10, "x")), update(99, input(TODAY, null, 10, "x"))], ctx)).toEqual({ ok: false, error: "unknown_entry", index: 1 });
    expect(applyDraftOperations(current, new Set([1]), [del(2)], ctx)).toEqual({ ok: false, error: "unknown_entry", index: 0 });
    expect(applyDraftOperations(current, visible, [del(1), del(1)], ctx)).toEqual({ ok: false, error: "unknown_entry", index: 1 });
  });

  it("future_date: đủ danh sách ngày, tăng dần, trước mọi lỗi khác", () => {
    const r = applyDraftOperations(current, visible, [add(input("2026-12-13", null, 10, "x")), update(99, input("2026-12-12", null, 0, "x")), add(input("2026-12-12", null, 10, "y"))], ctx);
    expect(r).toEqual({ ok: false, error: "future_date", dates: ["2026-12-12", "2026-12-13"] });
  });

  it("dòng sai → invalid_entry kèm mã; ngày sai dạng → invalid_date", () => {
    expect(applyDraftOperations(current, visible, [add(input(TODAY, null, 0, "x"))], ctx)).toEqual({ ok: false, error: "invalid_entry", index: 0, code: "invalid_duration" });
    expect(applyDraftOperations(current, visible, [add(input(TODAY, "SM 1", 10, "x"))], ctx)).toEqual({ ok: false, error: "invalid_entry", index: 0, code: "invalid_ticket" });
    expect(applyDraftOperations(current, visible, [add(input("11/12/2026", null, 10, "x"))], ctx)).toEqual({ ok: false, error: "invalid_date", index: 0 });
  });

  it("quá 30 dòng một ngày; quá 30 thao tác", () => {
    const full = Array.from({ length: 29 }, (_, i) => entry(i + 1, TODAY, i));
    const ids = new Set(full.map((e) => e.id));
    expect(applyDraftOperations(full, ids, [add(input(TODAY, null, 10, "x"))], ctx)).toMatchObject({ ok: true });
    expect(applyDraftOperations(full, ids, [add(input(TODAY, null, 10, "x")), add(input(TODAY, null, 10, "y"))], ctx)).toEqual({ ok: false, error: "too_many_entries", date: TODAY, max: 30 });
    const ops30 = Array.from({ length: 30 }, () => add(input(YESTERDAY, null, 1, "x")));
    expect(applyDraftOperations([], new Set(), ops30, ctx)).toMatchObject({ ok: true });
    expect(applyDraftOperations([], new Set(), [...ops30, add(input(YESTERDAY, null, 1, "x"))], ctx)).toEqual({ ok: false, error: "too_many_operations", max: 30 });
  });

  it("update giữ ticket → giữ nguồn cũ (ticket người dùng gõ đã trôi khỏi 6 tin gần nhất không thành outside); outside thì tính lại; đổi ticket thì tính lại", () => {
    const noMention: ApplyDraftContext = { ...ctx, userTexts: ["sửa lại giờ dòng đó thành 45 phút"] };
    const typed = entry(1, TODAY, 0, { logTicket: "QQ-5", ticketSource: "user" });
    const kept = applyDraftOperations([typed], new Set([1]), [update(1, input(TODAY, "qq-5", 45, "Dòng 1"))], noMention);
    expect(kept.ok && kept.touched[0]!.entry.ticketSource).toBe("user");
    const wasOutside = entry(1, TODAY, 0, { logTicket: "XY-9", ticketSource: "outside" });
    const upgraded = applyDraftOperations([wasOutside], new Set([1]), [update(1, input(TODAY, "XY-9", 45, "Dòng 1"))], ctx);
    expect(upgraded.ok && upgraded.touched[0]!.entry.ticketSource).toBe("user");
    const changed = applyDraftOperations([typed], new Set([1]), [update(1, input(TODAY, "ZZ-1", 45, "Dòng 1"))], noMention);
    expect(changed.ok && changed.touched[0]!.entry.ticketSource).toBe("outside");
    const cleared = applyDraftOperations([typed], new Set([1]), [update(1, input(TODAY, null, 45, "Dòng 1"))], noMention);
    expect(cleared.ok && cleared.touched[0]!.entry.ticketSource).toBeNull();
  });

  it("sửa bằng AI lần sau ghi đè aiOrigin bằng bản AI mới", () => {
    const old = entry(1, TODAY, 0, { aiOrigin: { ...ORIGIN, userText: "cũ", aiEntry: { date: TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Dòng 1" } } });
    const r = applyDraftOperations([old], new Set([1]), [update(1, input(TODAY, "SM-1", 45, "Dòng 1"))], ctx);
    expect(r.ok && r.touched[0]!.entry.aiOrigin).toEqual({ ...ORIGIN, aiEntry: { date: TODAY, logTicket: "SM-1", workRef: null, durationMinutes: 45, description: "Dòng 1" } });
  });
});
