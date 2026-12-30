import { describe, expect, it } from "vitest";
import type { DraftDayDto, DraftEntryDto } from "./api.ts";
import {
  boardNav,
  boardProblem,
  boardReducer,
  boardTotalView,
  changingFrom,
  chatFocusDate,
  initialBoard,
  isDirty,
  issueText,
  payloadOf,
  sameDay,
  showDurationError,
  showOutside,
  textOf,
  ticketCount,
  type BoardState,
  type RowField,
} from "./board-logic.ts";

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
const entry = (id: number, patch: Partial<DraftEntryDto> = {}): DraftEntryDto => ({ ...DAY.entries[0]!, id, ...patch });

const loaded = (day: DraftDayDto = DAY): BoardState => boardReducer(initialBoard, { type: "reset", day });
const edit = (s: BoardState, key: string, field: RowField, value: string) => boardReducer(s, { type: "edit", key, field, value });
/** Response của `PUT` cho đúng những gì `s` vừa gửi, gộp lại vào `after`. */
function save(s: BoardState, entries: DraftEntryDto[], after: BoardState = s, openKey: string | null = null): BoardState {
  const { sent } = payloadOf(s)!;
  return boardReducer(after, { type: "merge", day: { ...DAY, version: s.base!.version + 1, entries }, sent, openKey });
}

describe("reducer bảng nháp (095 AC-15, 201)", () => {
  it("reset dựng form từ bản đã lưu: Giờ dạng 1h 30m, ô trống khi null; form sạch", () => {
    const s = loaded();
    expect(s.rows.map((r) => [r.key, r.ticket, r.ref, r.duration, r.description])).toEqual([
      ["e1", "SM-1", "sao-mai/web#12", "1h 30m", "Sửa form đăng nhập"],
      ["e2", "XY-9", "", "", "Review PR"],
    ]);
    expect(isDirty(s)).toBe(false);
  });

  it("sửa, thêm dòng → bẩn; payload có id null cho dòng mới; dòng mới còn trống không gửi và không làm bẩn", () => {
    let s = boardReducer(loaded(), { type: "add" });
    expect(isDirty(s)).toBe(false);
    expect(payloadOf(s)!.payload.entries).toHaveLength(2);
    s = edit(s, "e2", "duration", "1,5");
    s = edit(s, "n1", "description", "Họp daily");
    expect(isDirty(s)).toBe(true);
    const { payload, sent } = payloadOf(s)!;
    expect(payload.baseVersion).toBe(1);
    expect(payload.entries.map((e) => [e.id, e.durationMinutes])).toEqual([[1, 90], [2, 90], [null, null]]);
    expect(sent.map((r) => r.key)).toEqual(["e1", "e2", "n1"]);
  });

  it("xoá dòng → bẩn; gõ lại đúng giá trị cũ → sạch", () => {
    expect(isDirty(boardReducer(loaded(), { type: "remove", key: "e1" }))).toBe(true);
    expect(isDirty(edit(edit(loaded(), "e1", "ref", "x"), "e1", "ref", "sao-mai/web#12"))).toBe(false);
  });

  it("lưu xong: gộp id và phiên bản, không đổi khoá; dòng đang mở giữ chữ đang gõ, dòng đóng hiện giá trị chuẩn hoá", () => {
    let s = boardReducer(loaded(), { type: "add" });
    s = edit(edit(s, "n1", "ticket", "sm-2"), "n1", "duration", "1,5");
    s = edit(s, "e1", "description", "gõ dở ");
    const entries = [entry(1, { description: "gõ dở" }), DAY.entries[1]!, entry(7, { logTicket: "SM-2", workRef: null, durationMinutes: 90, description: "" })];
    const merged = save(s, entries, s, "e1");
    expect(merged.base!.version).toBe(2);
    expect(merged.rows.map((r) => [r.key, r.id])).toEqual([["e1", 1], ["e2", 2], ["n1", 7]]);
    expect(merged.rows[0]!.description).toBe("gõ dở ");
    expect([merged.rows[2]!.ticket, merged.rows[2]!.duration, merged.rows[2]!.savedTicket]).toEqual(["SM-2", "1h 30m", "SM-2"]);
    expect(isDirty(merged)).toBe(false);
    // Đóng dòng: hiện đúng chữ server đã cắt.
    expect(boardReducer(merged, { type: "close", key: "e1" }).rows[0]!.description).toBe("gõ dở");
  });

  it("gõ tiếp trong lúc đang lưu thì chữ mới còn và bảng còn bẩn", () => {
    const sentAt = edit(loaded(), "e1", "description", "a");
    const later = edit(sentAt, "e1", "description", "ab");
    const merged = save(sentAt, [entry(1, { description: "a" }), DAY.entries[1]!], later);
    expect(merged.rows[0]!.description).toBe("ab");
    expect(isDirty(merged)).toBe(true);
  });

  it("đọc lại cùng ngày giữ khoá của dòng vừa lưu và dòng mới còn trống", () => {
    let s = edit(boardReducer(loaded(), { type: "add" }), "n1", "description", "x");
    s = save(s, [...DAY.entries, entry(7, { description: "x" })]);
    s = boardReducer(s, { type: "add" });
    s = boardReducer(s, { type: "reset", day: { ...DAY, version: 3, entries: [entry(7)] } });
    expect(s.rows.map((r) => r.key)).toEqual(["n1", "n2"]);
    expect(boardReducer(s, { type: "reset", day: { ...DAY, date: "2026-12-10" } }).rows.map((r) => r.key)).toEqual(["e1", "e2"]);
  });

  it("hoàn tác: trả chữ của dòng; dòng đã xoá quay lại đúng chỗ, là dòng mới", () => {
    const s = loaded();
    const back = boardReducer(edit(s, "e1", "duration", "2h"), { type: "revert", key: "e1", text: textOf(s.rows[0]!) });
    expect(isDirty(back)).toBe(false);
    const removed = boardReducer(s, { type: "remove", key: "e1" });
    const restored = boardReducer(removed, { type: "restore", index: 0, text: textOf(s.rows[0]!) });
    expect(restored.rows.map((r) => [r.id, r.ticket])).toEqual([[null, "SM-1"], [2, "XY-9"]]);
    expect(isDirty(restored)).toBe(true);
  });

  it("ô Giờ sai: không payload; lỗi hiện khi rời ô hoặc khi tới lúc lưu", () => {
    let s = edit(loaded(), "e2", "duration", "abc");
    expect(payloadOf(s)).toBeNull();
    expect(showDurationError(s.rows[1]!)).toBe(false);
    s = boardReducer(s, { type: "attempt" });
    expect(showDurationError(s.rows[1]!)).toBe(true);
    expect(boardProblem(s)).toEqual({ kind: "rows", count: 1, key: "e2", no: 2, field: "duration", what: "duration" });
    expect(boardProblem(edit(s, "e1", "duration", "x"))).toMatchObject({ count: 2, no: 1 });
  });

  it("400 invalid_draft: lỗi gắn vào dòng đã gửi theo path; sửa ô thì lỗi ô đó và lỗi cả form mất", () => {
    let s = edit(loaded(), "e1", "ticket", "SM 2");
    const { sent } = payloadOf(s)!;
    s = boardReducer(s, { type: "invalid", sent, issues: [{ path: "entries.0.logTicket", code: "invalid_ticket" }, { path: "entries", code: "too_many_entries" }] });
    expect(s.issues).toEqual([
      { rowKey: "e1", field: "ticket", path: "entries.0.logTicket", code: "invalid_ticket" },
      { rowKey: null, field: "form", path: "entries", code: "too_many_entries" },
    ]);
    expect(boardProblem(s)).toMatchObject({ kind: "rows", no: 1, what: "ticket" });
    expect(issueText(s.issues[0]!)).toBe("Ticket không đúng dạng khoá Jira, vd ABC-123.");
    s = edit(s, "e1", "ticket", "SM-2");
    expect(s.issues).toEqual([]);
    expect(boardProblem(s)).toBeNull();
    expect(boardProblem(boardReducer(s, { type: "invalid", sent, issues: [{ path: "entries", code: "too_many_entries" }] }))).toMatchObject({ kind: "form" });
  });

  it("issueText: too_long theo trường; mã lạ → câu chung", () => {
    expect(issueText({ rowKey: "e1", field: "ref", path: "entries.0.workRef", code: "too_long" })).toBe("Dài quá 300 ký tự.");
    expect(issueText({ rowKey: "e1", field: "description", path: "entries.0.description", code: "too_long" })).toBe("Dài quá 1000 ký tự.");
    expect(issueText({ rowKey: "e1", field: "row", path: "entries.0.id", code: "duplicate_entry" })).toBe("Giá trị không hợp lệ.");
  });

  it("409 giữ form, ghi phiên bản hiện tại", () => {
    const s = boardReducer(edit(loaded(), "e2", "duration", "2h"), { type: "conflict", version: 2 });
    expect(s.conflict).toEqual({ version: 2 });
    expect(s.rows[1]!.duration).toBe("2h");
    expect(isDirty(s)).toBe(true);
  });

  it("thêm dòng dừng ở 30", () => {
    let s = loaded({ ...DAY, entries: [] });
    for (let i = 0; i < 31; i++) s = boardReducer(s, { type: "add" });
    expect(s.rows).toHaveLength(30);
  });

  it("dấu Ngoài bộ rule chỉ khi ô Ticket còn là ticket đã lưu", () => {
    let s = loaded({ ...DAY, entries: [{ ...DAY.entries[0]!, logTicket: "QQ-5", ticketSource: "outside" }] });
    expect(showOutside(s.rows[0]!)).toBe(true);
    expect(showOutside(edit(s, "e1", "ticket", "qq-5").rows[0]!)).toBe(true);
    s = edit(s, "e1", "ticket", "SM-1");
    expect(showOutside(s.rows[0]!)).toBe(false);
  });

  it("sameDay so ngày, phiên bản và dòng", () => {
    expect(sameDay(DAY, { ...DAY })).toBe(true);
    expect(sameDay(DAY, { ...DAY, version: 2 })).toBe(false);
    expect(sameDay(null, DAY)).toBe(false);
  });
});

describe("201 mã đang sửa và câu đếm dòng", () => {
  const three = loaded({ ...DAY, entries: [entry(1, { durationMinutes: 60 }), entry(2, { logTicket: "SM-2" }), entry(3, { durationMinutes: 120 })] });
  const count = (s: BoardState, i = 0) => ticketCount(s.rows, s.rows[i]!);

  it("từ hai dòng cùng ticket đã lưu mới có câu đếm; tổng theo ô đang hiện", () => {
    expect(count(three)).toBe("SM-1 có 2 dòng, tổng 3h");
    expect(count(three, 1)).toBeNull();
    expect(count(edit(three, "e3", "duration", ""))).toBe("SM-1 có 2 dòng, tổng 1h (1 dòng thiếu giờ chưa tính)");
    expect(count(edit(three, "e3", "duration", "abc"))).toBe("SM-1 có 2 dòng, tổng 1h (1 dòng sai giờ chưa tính)");
  });

  it("dòng đang đổi mã và dòng mới chưa lưu không tính", () => {
    expect(count(edit(three, "e3", "ticket", "SM-9"))).toBeNull();
    expect(count(edit(three, "e3", "ticket", " sm-1 "))).toBe("SM-1 có 2 dòng, tổng 3h");
    const added = edit(boardReducer(three, { type: "add" }), "n1", "ticket", "SM-1");
    expect(count(added)).toBe("SM-1 có 2 dòng, tổng 3h");
  });

  it("changingFrom: chỉ khi ô là mã khác mã đã lưu", () => {
    expect(changingFrom(three.rows[0]!)).toBeNull();
    expect(changingFrom(edit(three, "e1", "ticket", "sm-1").rows[0]!)).toBeNull();
    expect(changingFrom(edit(three, "e1", "ticket", "SM-9").rows[0]!)).toBe("SM-1");
    expect(changingFrom(edit(three, "e1", "ticket", "").rows[0]!)).toBeNull();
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
    const s = edit(loaded(), "e1", "duration", "abc");
    expect(boardTotalView(s.rows, 0).detail).toBe("Đã log 0h · Nháp 0h · 1 dòng thiếu giờ chưa tính · ô Giờ sai chưa tính");
  });
});

describe("thanh ngày của bảng (UI-5 làm rõ 9, 12)", () => {
  it("hôm nay: Ngày sau và Hôm nay vô hiệu", () => {
    expect(boardNav({ date: TODAY, today: TODAY })).toEqual({
      label: "Thứ Sáu, 11/12/2026",
      isToday: true,
      prev: { enabled: true, date: "2026-12-10" },
      next: { enabled: false },
      today: { enabled: false },
    });
  });
  it("ngày trước: ba nút bật", () => {
    expect(boardNav({ date: "2026-12-10", today: TODAY })).toMatchObject({ prev: { enabled: true, date: "2026-12-09" }, next: { enabled: true, date: TODAY }, today: { enabled: true, date: TODAY } });
  });
  it("chưa biết today hoặc ngày sai: không bước được", () => {
    expect(boardNav({ date: TODAY, today: null })).toMatchObject({ prev: { enabled: false }, next: { enabled: false }, today: { enabled: false } });
    expect(boardNav({ date: "hom-nay", today: TODAY })).toMatchObject({ label: "Hôm nay", prev: { enabled: false }, today: { enabled: true, date: TODAY } });
  });
});

describe("192 khi AI trả lời", () => {
  it("lượt chat chuyển ngày chỉ khi bảng không bận", () => {
    expect(chatFocusDate("2026-12-10", TODAY, false)).toBe("2026-12-10");
    expect(chatFocusDate("2026-12-10", TODAY, true)).toBeNull();
    expect(chatFocusDate(TODAY, TODAY, false)).toBeNull();
    expect(chatFocusDate(null, TODAY, false)).toBeNull();
  });
});

describe("dấu giữ lại và chưa rõ đi theo dòng (205, 206)", () => {
  const marked: DraftDayDto = { ...DAY, entries: [entry(1, { held: true, uncertain: true }), DAY.entries[1]!] };

  it("dòng đã có không gửi dấu (server giữ, đổi qua POST /drafts/hold)", () => {
    const s = edit(loaded(marked), "e1", "description", "Sửa");
    expect(payloadOf(s)!.payload.entries[0]).not.toHaveProperty("held");
    expect(payloadOf(s)!.payload.entries[0]).not.toHaveProperty("uncertain");
  });

  it("hoàn tác xoá: dòng mới (id null) gửi lại dấu; dòng không dấu thì không gửi khoá", () => {
    const s = loaded(marked);
    const removed = boardReducer(s, { type: "remove", key: "e1" });
    const restored = boardReducer(removed, { type: "restore", index: 0, text: textOf(s.rows[0]!), marks: { held: true, uncertain: true } });
    expect(payloadOf(restored)!.payload.entries[0]).toMatchObject({ id: null, held: true, uncertain: true });
    const plain = boardReducer(removed, { type: "restore", index: 0, text: textOf(s.rows[0]!) });
    expect(payloadOf(plain)!.payload.entries[0]).not.toHaveProperty("held");
  });

  it("đọc lại sau khi bỏ giữ thì dấu mất", () => {
    const again = boardReducer(loaded(marked), { type: "reset", day: DAY });
    expect(again.rows[0]!.held).toBe(false);
  });
});
