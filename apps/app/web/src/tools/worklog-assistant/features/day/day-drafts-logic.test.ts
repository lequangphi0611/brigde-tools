import { describe, expect, it } from "vitest";
import { dayDraftsQueryKey, dayDraftsReadOf, parseDayDrafts, type DayDraftEntryDto, type DayDraftsRead } from "./api.ts";
import { draftBlockView, draftDateOf } from "./day-drafts-logic.ts";

const entry = (id: number, over: Partial<DayDraftEntryDto> = {}): DayDraftEntryDto => ({
  id,
  logTicket: "SM-1",
  workRef: null,
  durationMinutes: 60,
  description: "Việc",
  ...over,
});
const ok = (entries: DayDraftEntryDto[], date = "2026-12-11"): DayDraftsRead => ({ kind: "ok", drafts: { date, entries } });

describe("130 D-1 ngày của khối nháp", () => {
  it("ưu tiên ?date= của URL, rồi ngày của lần đọc Jira, rồi hôm nay của query nhắc", () => {
    expect(draftDateOf({ urlDate: "2026-12-10", readDate: "2026-12-11", reminderToday: "2026-12-11" })).toBe("2026-12-10");
    expect(draftDateOf({ urlDate: undefined, readDate: "2026-12-11", reminderToday: "2026-12-09" })).toBe("2026-12-11");
  });
  it("AC-4 Jira lỗi hay chưa kết nối (không có ngày đọc): dùng hôm nay của query nhắc", () => {
    expect(draftDateOf({ urlDate: undefined, readDate: null, reminderToday: "2026-12-11" })).toBe("2026-12-11");
  });
  it("chưa biết ngày → null (chưa đọc nháp)", () => {
    expect(draftDateOf({ urlDate: undefined, readDate: null, reminderToday: null })).toBeNull();
  });
});

describe("130 D-2, D-3, D-6 khối hiện gì", () => {
  it("chưa có kết quả, nháp invalid_date, trang invalid_date, ngày không có dòng → ẩn", () => {
    expect(draftBlockView("ready", undefined)).toEqual({ kind: "hidden" });
    expect(draftBlockView("ready", { kind: "invalid_date" })).toEqual({ kind: "hidden" });
    expect(draftBlockView("invalid_date", ok([entry(1)]))).toEqual({ kind: "hidden" });
    expect(draftBlockView("ready", ok([]))).toEqual({ kind: "hidden" });
  });
  it("đọc nháp lỗi → câu lỗi, không im lặng", () => {
    expect(draftBlockView("ready", { kind: "app_error" })).toEqual({ kind: "error" });
  });
  it("AC-4 Jira lỗi / chưa kết nối / đang đọc vẫn hiện khối", () => {
    for (const s of ["error", "unset", "not_connected", "needs_reentry", "loading", "empty"] as const) {
      expect(draftBlockView(s, ok([entry(1)])).kind, s).toBe("list");
    }
  });
  it("AC-1 tổng nháp cộng phút, định dạng như 090; ô trống thành —", () => {
    const v = draftBlockView("ready", ok([entry(1, { durationMinutes: 90, workRef: "sao-mai/web#12" }), entry(2, { logTicket: "SM-2" })]));
    expect(v).toMatchObject({ kind: "list", date: "2026-12-11", minutes: 150, total: "Tổng nháp: 2h 30m", missing: 0 });
    if (v.kind !== "list") throw new Error("list");
    expect(v.rows.map((r) => [r.id, r.ticket, r.ref, r.duration, r.minutes])).toEqual([
      [1, "SM-1", "sao-mai/web#12", "1h 30m", 90],
      [2, "SM-2", "—", "1h", 60],
    ]);
  });
  it("AC-3 dòng thiếu giờ: không cộng, đếm, ô Giờ 'Thiếu giờ', ticket trống '—'", () => {
    const v = draftBlockView("ready", ok([entry(1), entry(2, { logTicket: null, durationMinutes: null })]));
    expect(v).toMatchObject({ kind: "list", minutes: 60, total: "Tổng nháp: 1h", missing: 1 });
    if (v.kind !== "list") throw new Error("list");
    expect(v.rows[1]).toMatchObject({ ticket: "—", duration: "Thiếu giờ", minutes: null });
  });
  it("chỉ toàn dòng thiếu giờ: tổng 0h", () => {
    expect(draftBlockView("ready", ok([entry(1, { durationMinutes: null })]))).toMatchObject({ total: "Tổng nháp: 0h", missing: 1, minutes: 0 });
  });
});

describe("130 ánh xạ phản hồi GET /drafts", () => {
  const raw = {
    date: "2026-12-11",
    today: "2026-12-11",
    version: 1,
    entries: [{ id: 1, date: "2026-12-11", logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "A", ticketSource: "user", fromAi: false }],
  };
  it("200 → chỉ giữ các trường trang ngày dùng", () => {
    expect(dayDraftsReadOf({ status: 200, json: raw })).toEqual({
      kind: "ok",
      drafts: { date: "2026-12-11", entries: [{ id: 1, logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "A" }] },
    });
  });
  it("400 invalid_date → invalid_date; lỗi mạng, mã khác, thân hỏng → app_error", () => {
    expect(dayDraftsReadOf({ status: 400, json: { error: "invalid_date" } })).toEqual({ kind: "invalid_date" });
    expect(dayDraftsReadOf(null)).toEqual({ kind: "app_error" });
    expect(dayDraftsReadOf({ status: 500, json: null })).toEqual({ kind: "app_error" });
    expect(dayDraftsReadOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ kind: "app_error" });
    expect(dayDraftsReadOf({ status: 200, json: { ...raw, entries: [{ ...raw.entries[0], durationMinutes: "90" }] } })).toEqual({ kind: "app_error" });
  });
  it("parse từ chối ngày sai và entries không phải mảng", () => {
    expect(parseDayDrafts({ date: "2026-02-30", entries: [] })).toBeNull();
    expect(parseDayDrafts({ date: "2026-12-11", entries: null })).toBeNull();
  });
  it("khoá riêng, không trùng khoá form nháp của trang chat", () => {
    expect(dayDraftsQueryKey("2026-12-11")).toEqual(["worklog-assistant", "day-drafts", "2026-12-11"]);
  });
});
