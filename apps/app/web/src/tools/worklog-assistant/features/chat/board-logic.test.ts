import { describe, expect, it } from "vitest";
import type { DraftDayDto } from "./api.ts";
import { boardNav, boardReducer, boardTotalView, initialBoard, isDirty, issueCount, issueText, payloadOf, sameDay, showDurationError, showIssues, showOutside, type BoardState, refMissingFromDescription, hasFieldError, chatFocusDate, descriptionWithRef } from "./board-logic.ts";

const TODAY = "2026-12-11";
const DAY: DraftDayDto = {
  date: TODAY,
  today: TODAY,
  version: 1,
  entries: [
    { id: 1, date: TODAY, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form đăng nhập", ticketSource: "rules", fromAi: true },
    { id: 2, date: TODAY, logTicket: "XY-9", workRef: null, durationMinutes: null, description: "Review PR", ticketSource: "user", fromAi: true },
  ],
};

const loaded = (): BoardState => boardReducer(initialBoard, { type: "reset", day: DAY });

describe("reducer bảng nháp (095 AC-15)", () => {
  it("reset dựng form từ bản đã lưu: Giờ dạng 1h 30m, ô trống khi null; form sạch", () => {
    const s = loaded();
    expect(s.rows.map((r) => [r.id, r.ticket, r.ref, r.duration, r.description])).toEqual([
      [1, "SM-1", "sao-mai/web#12", "1h 30m", "Sửa form đăng nhập"],
      [2, "XY-9", "", "", "Review PR"],
    ]);
    expect(isDirty(s)).toBe(false);
    expect(payloadOf(s)).toEqual({
      baseVersion: 1,
      entries: [
        { id: 1, logTicket: "SM-1", workRef: "sao-mai/web#12", durationMinutes: 90, description: "Sửa form đăng nhập" },
        { id: 2, logTicket: "XY-9", workRef: null, durationMinutes: null, description: "Review PR" },
      ],
    });
  });

  it("sửa, thêm dòng → bẩn; payload có id null cho dòng mới và phút đã đọc; Huỷ thay đổi trả về bản đã lưu", () => {
    let s = loaded();
    s = boardReducer(s, { type: "edit", key: "e2", field: "duration", value: "1,5" });
    s = boardReducer(s, { type: "edit", key: "e1", field: "ticket", value: "sm-2" });
    s = boardReducer(s, { type: "add" });
    const added = s.rows[2]!;
    s = boardReducer(s, { type: "edit", key: added.key, field: "duration", value: "45m" });
    s = boardReducer(s, { type: "edit", key: added.key, field: "description", value: "Họp daily" });
    expect(isDirty(s)).toBe(true);
    const p = payloadOf(s)!;
    expect(p.baseVersion).toBe(1);
    expect(p.entries.map((e) => e.id)).toEqual([1, 2, null]);
    expect(p.entries.map((e) => e.durationMinutes)).toEqual([90, 90, 45]);
    expect(p.entries[2]).toEqual({ id: null, logTicket: null, workRef: null, durationMinutes: 45, description: "Họp daily" });
    const back = boardReducer(s, { type: "reset", day: s.base! });
    expect(isDirty(back)).toBe(false);
    expect(back.rows).toHaveLength(2);
  });

  it("xoá dòng → bẩn; dòng không đổi khi gõ lại đúng giá trị cũ → sạch", () => {
    expect(isDirty(boardReducer(loaded(), { type: "remove", key: "e1" }))).toBe(true);
    let s = boardReducer(loaded(), { type: "edit", key: "e1", field: "ref", value: "x" });
    s = boardReducer(s, { type: "edit", key: "e1", field: "ref", value: "sao-mai/web#12" });
    expect(isDirty(s)).toBe(false);
  });

  it("ô Giờ sai: không payload; lỗi hiện khi rời ô hoặc sau khi bấm Lưu; tóm tắt đếm lỗi", () => {
    let s = boardReducer(loaded(), { type: "edit", key: "e1", field: "duration", value: "abc" });
    expect(payloadOf(s)).toBeNull();
    expect(showDurationError(s, s.rows[0]!)).toBe(false);
    s = boardReducer(s, { type: "blur", key: "e1" });
    expect(showDurationError(s, s.rows[0]!)).toBe(true);
    expect(showIssues(s)).toBe(false);
    s = boardReducer(s, { type: "attempt" });
    expect(showIssues(s)).toBe(true);
    expect(issueCount(s)).toBe(1);
  });

  it("400 invalid_draft: lỗi gắn vào ô theo path; sửa ô thì lỗi ô đó mất; path lạ / entries → lỗi cả form", () => {
    let s = boardReducer(loaded(), { type: "edit", key: "e1", field: "ticket", value: "SM 2" });
    s = boardReducer(s, { type: "invalid", issues: [{ path: "entries.0.logTicket", code: "invalid_ticket" }, { path: "entries", code: "too_many_entries" }] });
    expect(s.issues).toEqual([
      { rowKey: "e1", field: "ticket", path: "entries.0.logTicket", code: "invalid_ticket" },
      { rowKey: null, field: "form", path: "entries", code: "too_many_entries" },
    ]);
    expect(issueCount(s)).toBe(2);
    expect(issueText(s.issues[0]!)).toBe("Ticket không đúng dạng khoá Jira, vd ABC-123.");
    expect(issueText(s.issues[1]!)).toBe("Tối đa 30 dòng mỗi ngày.");
    s = boardReducer(s, { type: "edit", key: "e1", field: "ticket", value: "SM-2" });
    expect(s.issues.map((i) => i.field)).toEqual(["form"]);
  });

  it("issueText: too_long theo trường; mã lạ → câu chung", () => {
    expect(issueText({ rowKey: "e1", field: "ref", path: "entries.0.workRef", code: "too_long" })).toBe("Dài quá 300 ký tự.");
    expect(issueText({ rowKey: "e1", field: "description", path: "entries.0.description", code: "too_long" })).toBe("Dài quá 1000 ký tự.");
    expect(issueText({ rowKey: "e1", field: "row", path: "entries.0.id", code: "duplicate_entry" })).toBe("Giá trị không hợp lệ.");
  });

  it("lưu 200 dựng form từ response + câu đã lưu; 409 giữ form, ghi phiên bản hiện tại", () => {
    const edited = boardReducer(loaded(), { type: "edit", key: "e2", field: "duration", value: "2h" });
    const conflict = boardReducer(edited, { type: "conflict", version: 2 });
    expect(conflict.conflict).toEqual({ version: 2 });
    expect(conflict.rows[1]!.duration).toBe("2h");
    expect(isDirty(conflict)).toBe(true);
    const v2: DraftDayDto = { ...DAY, version: 2, entries: [DAY.entries[0]!, { ...DAY.entries[1]!, durationMinutes: 120 }] };
    const saved = boardReducer(edited, { type: "saved", changed: true, day: v2 });
    expect(saved.saved).toEqual({ changed: true });
    expect(saved.base).toBe(v2);
    expect(isDirty(saved)).toBe(false);
    expect(saved.rows[1]!.duration).toBe("2h");
  });

  it("thêm dòng dừng ở 30", () => {
    let s = boardReducer(initialBoard, { type: "reset", day: { ...DAY, entries: [] } });
    for (let i = 0; i < 31; i++) s = boardReducer(s, { type: "add" });
    expect(s.rows).toHaveLength(30);
  });

  it("dấu Ngoài bộ rule chỉ khi ô Ticket còn là ticket đã lưu", () => {
    const day: DraftDayDto = { ...DAY, entries: [{ ...DAY.entries[0]!, logTicket: "QQ-5", ticketSource: "outside" }] };
    let s = boardReducer(initialBoard, { type: "reset", day });
    expect(showOutside(s.rows[0]!)).toBe(true);
    s = boardReducer(s, { type: "edit", key: "e1", field: "ticket", value: "qq-5" });
    expect(showOutside(s.rows[0]!)).toBe(true);
    s = boardReducer(s, { type: "edit", key: "e1", field: "ticket", value: "SM-1" });
    expect(showOutside(s.rows[0]!)).toBe(false);
  });

  it("sameDay so ngày, phiên bản và dòng", () => {
    expect(sameDay(DAY, { ...DAY })).toBe(true);
    expect(sameDay(DAY, { ...DAY, version: 2 })).toBe(false);
    expect(sameDay(null, DAY)).toBe(false);
  });
});

describe("tổng live (095 AC-15)", () => {
  it("đã log + phút nháp; dòng thiếu giờ không cộng và được đếm", () => {
    expect(boardTotalView(loaded().rows, 7200)).toEqual({ draftMinutes: 90, loggedSeconds: 7200, total: "Tổng: 3h 30m", detail: "Đã log 2h · Nháp 1h 30m · 1 dòng thiếu giờ chưa tính" });
    expect(boardTotalView([], 7200)).toEqual({ draftMinutes: 0, loggedSeconds: 7200, total: "Tổng: 2h", detail: "Đã log 2h · Nháp 0h" });
  });
  it("loggedSeconds null → chỉ nháp + câu chưa gồm giờ đã log", () => {
    expect(boardTotalView(loaded().rows, null)).toEqual({ draftMinutes: 90, loggedSeconds: null, total: "Tổng: 1h 30m", detail: "Chỉ gồm nháp, chưa gồm giờ đã log." });
  });
  it("ô Giờ sai không cộng, ghi rõ", () => {
    const s = boardReducer(loaded(), { type: "edit", key: "e1", field: "duration", value: "abc" });
    expect(boardTotalView(s.rows, 0).detail).toBe("Đã log 0h · Nháp 0h · 1 dòng thiếu giờ chưa tính · ô Giờ sai chưa tính");
  });
});

describe("thanh ngày của bảng (UI-5 làm rõ 9, 12)", () => {
  it("hôm nay: Ngày sau và Hôm nay vô hiệu", () => {
    expect(boardNav({ date: TODAY, today: TODAY, dirty: false })).toEqual({
      label: "Thứ Sáu, 11/12/2026",
      isToday: true,
      prev: { enabled: true, date: "2026-12-10" },
      next: { enabled: false },
      today: { enabled: false },
      lockedByDirty: false,
    });
  });
  it("ngày trước: ba nút bật", () => {
    expect(boardNav({ date: "2026-12-10", today: TODAY, dirty: false })).toMatchObject({ prev: { enabled: true, date: "2026-12-09" }, next: { enabled: true, date: TODAY }, today: { enabled: true, date: TODAY } });
  });
  it("form bẩn: mọi nút khoá + câu nhắc", () => {
    expect(boardNav({ date: "2026-12-10", today: TODAY, dirty: true })).toMatchObject({ prev: { enabled: false }, next: { enabled: false }, today: { enabled: false }, lockedByDirty: true });
  });
  it("chưa biết today hoặc ngày sai: không bước được", () => {
    expect(boardNav({ date: TODAY, today: null, dirty: false })).toMatchObject({ prev: { enabled: false }, next: { enabled: false }, today: { enabled: false } });
    expect(boardNav({ date: "hom-nay", today: TODAY, dirty: false })).toMatchObject({ label: "Hôm nay", prev: { enabled: false }, today: { enabled: true, date: TODAY } });
  });
});

describe("refMissingFromDescription (190 B1, 191 B4)", () => {
  it("nhắc khi Description không chứa chữ ở ô Tham chiếu", () => {
    expect(refMissingFromDescription("acme/web#101", "Sửa bố cục", "WEB-12")).toBe(true);
    expect(refMissingFromDescription("acme/web#101", "Sửa bố cục #101", "WEB-12")).toBe(true);
  });

  it("không nhắc khi Description đã có tham chiếu hoặc ô Tham chiếu trống", () => {
    expect(refMissingFromDescription(" acme/web#101 ", "Sửa bố cục (acme/web#101)", "")).toBe(false);
    expect(refMissingFromDescription("  ", "Sửa bố cục", "")).toBe(false);
  });

  it("không nhắc khi tham chiếu trùng ticket log của dòng; so không phân biệt hoa thường", () => {
    expect(refMissingFromDescription("abc-1", "Sửa bố cục", " ABC-1 ")).toBe(false);
    expect(refMissingFromDescription("ACME/Web#101", "Sửa acme/web#101", "")).toBe(false);
    expect(refMissingFromDescription("ABC-2", "Sửa bố cục", "ABC-1")).toBe(true);
  });
});

describe("192 Huỷ thay đổi và Hoàn tác", () => {
  const edited = (): BoardState => boardReducer(loaded(), { type: "edit", key: "e1", field: "description", value: "đang gõ" });
  const discarded = (): BoardState => boardReducer(edited(), { type: "discard" });

  it("huỷ trả form về bản đã lưu, hoàn tác lấy lại đúng form trước đó", () => {
    const s = discarded();
    expect([isDirty(s), s.discarded !== null]).toEqual([false, true]);
    const back = boardReducer(s, { type: "undo_discard" });
    expect(back.rows[0]!.description).toBe("đang gõ");
    expect([isDirty(back), back.discarded]).toEqual([true, null]);
  });

  it("form sạch bấm huỷ (chỉ xoá lỗi) thì không có gì để hoàn tác", () => {
    expect(boardReducer(loaded(), { type: "discard" }).discarded).toBeNull();
  });

  it("sửa tiếp, thêm, xoá, lưu hay sang ngày khác thì hết hoàn tác", () => {
    const actions = [
      { type: "edit", key: "e1", field: "ticket", value: "SM-3" },
      { type: "add" },
      { type: "remove", key: "e1" },
      { type: "saved", changed: false, day: DAY },
      { type: "reset", day: { ...DAY, date: "2026-12-10" } },
    ] as const;
    for (const action of actions) expect(boardReducer(discarded(), action).discarded, action.type).toBeNull();
  });

  it("server trả bản mới cùng ngày thì còn hoàn tác, và giữ phiên bản gốc cũ để lưu không đè bản mới", () => {
    const s = boardReducer(discarded(), { type: "reset", day: { ...DAY, version: 2 } });
    expect(boardReducer(s, { type: "undo_discard" }).base!.version).toBe(1);
  });
});

describe("192 bảng khi có lỗi, khi AI trả lời, và chép tham chiếu", () => {
  it("chỉ có chỗ để tới khi lỗi gắn vào ô", () => {
    expect(hasFieldError(loaded())).toBe(false);
    const bad = boardReducer(boardReducer(loaded(), { type: "edit", key: "e1", field: "duration", value: "abc" }), { type: "attempt" });
    expect(hasFieldError(bad)).toBe(true);
    expect(hasFieldError(boardReducer(loaded(), { type: "invalid", issues: [{ path: "entries", code: "too_many_entries" }] }))).toBe(false);
    expect(hasFieldError(boardReducer(loaded(), { type: "invalid", issues: [{ path: "entries.0.logTicket", code: "invalid_ticket" }] }))).toBe(true);
  });

  it("lượt chat chuyển ngày chỉ khi bảng không còn thay đổi chưa lưu", () => {
    expect(chatFocusDate("2026-12-10", TODAY, false)).toBe("2026-12-10");
    expect(chatFocusDate("2026-12-10", TODAY, true)).toBeNull();
    expect(chatFocusDate(TODAY, TODAY, false)).toBeNull();
    expect(chatFocusDate(null, TODAY, false)).toBeNull();
  });

  it("tham chiếu đứng đầu Description, description trống thì chỉ còn tham chiếu", () => {
    expect(descriptionWithRef(" sao-mai/web#12 ", "Sửa form")).toBe("sao-mai/web#12 Sửa form");
    expect(descriptionWithRef("#12", "")).toBe("#12");
  });
});
