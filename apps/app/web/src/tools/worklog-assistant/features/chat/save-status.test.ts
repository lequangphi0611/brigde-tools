import { describe, expect, it } from "vitest";
import type { DraftDayDto } from "./api.ts";
import { boardReducer, initialBoard } from "./board-logic.ts";
import { initialSession, type SessionState } from "./draft-session.ts";
import { announcementText, saveStatusView } from "./save-status.ts";

const DAY: DraftDayDto = {
  date: "2026-12-29",
  today: "2026-12-29",
  version: 1,
  entries: [{ id: 1, date: "2026-12-29", logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "a", ticketSource: "user", fromAi: false }],
};
const clean: SessionState = { ...initialSession, board: boardReducer(initialBoard, { type: "reset", day: DAY }) };
const dirty: SessionState = { ...clean, board: boardReducer(clean.board, { type: "edit", key: "e1", field: "description", value: "b" }) };
const problem = { kind: "rows", count: 1, key: "e1", no: 2, field: "duration", what: "duration" } as const;

describe("saveStatusView (201)", () => {
  it("đã lưu, đang sửa, đang lưu (chỉ khi lâu)", () => {
    expect(saveStatusView(clean)).toMatchObject({ state: "saved", text: "Đã lưu", undo: null, retry: false, goRow: null });
    expect(saveStatusView({ ...clean, savedAt: 0 }).text).toMatch(/^Đã lưu lúc \d{2}:\d{2}$/);
    expect(saveStatusView(dirty)).toMatchObject({ state: "editing", text: "Đang sửa…" });
    expect(saveStatusView({ ...dirty, saving: true }).state).toBe("editing");
    expect(saveStatusView({ ...dirty, saving: true, slow: true })).toMatchObject({ state: "saving", text: "Đang lưu…" });
  });

  it("chưa lưu được: nói dòng nào và nút nào đang đợi", () => {
    const failed = (failure: SessionState["failure"]) => saveStatusView({ ...dirty, failure });
    expect(failed({ kind: "problem", problem, want: null })).toMatchObject({ state: "failed", text: "Chưa lưu: dòng 2 sai giờ", goRow: 2, retry: false });
    expect(failed({ kind: "problem", problem: { ...problem, what: "ticket" }, want: "log" }).text).toBe("Chưa log: dòng 2 sai mã ticket");
    expect(failed({ kind: "problem", problem: { ...problem, what: "other" }, want: "move" }).text).toBe("Chưa chuyển: dòng 2 có lỗi");
    expect(failed({ kind: "problem", problem: { ...problem, count: 2 }, want: null }).text).toBe("Chưa lưu: 2 dòng có lỗi");
    expect(failed({ kind: "app", want: null })).toMatchObject({ text: "Chưa lưu: app không phản hồi", retry: true, goRow: null });
  });

  it("xung đột: không nút nào; đang chờ AI: câu nhắc của nút log", () => {
    const conflict = { ...dirty, board: boardReducer(dirty.board, { type: "conflict", version: 2 }) };
    expect(saveStatusView({ ...conflict, undo: { kind: "edit", key: "e1", no: 1, before: conflict.board.rows[0]! } })).toMatchObject({ state: "conflict", undo: null });
    expect(saveStatusView({ ...dirty, chatPending: true })).toMatchObject({ state: "waiting", text: "Đợi AI soạn xong rồi log.", chatHint: true });
    expect(saveStatusView({ ...clean, chatPending: true })).toMatchObject({ state: "saved", chatHint: true });
  });

  it("hoàn tác và câu cho trình đọc màn hình", () => {
    const text = { ticket: "sm-2", ref: "", duration: "", description: "" };
    expect(saveStatusView({ ...clean, undo: { kind: "delete", index: 1, no: 2, text } }).undo).toBe("xoá SM-2");
    expect(saveStatusView({ ...clean, undo: { kind: "delete", index: 3, no: 4, text: { ...text, ticket: "" } } }).undo).toBe("xoá dòng 4");
    expect(announcementText({ kind: "deleted", no: 2 })).toBe("Đã xoá dòng 2. Có nút Hoàn tác ở cuối bảng.");
    expect(announcementText({ kind: "undone", step: { kind: "delete", index: 1, no: 2, text } })).toBe("Đã hoàn tác xoá SM-2.");
    expect(announcementText({ kind: "recovered" })).toBe("Đã lưu được nháp.");
  });
});
