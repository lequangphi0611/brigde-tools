import { formatClockTime } from "../../../../shared/lib/format-time.ts";
import { issueText, type BoardState } from "./board-logic.ts";
import { copy } from "./chat-copy.ts";
import { hasUnsaved, type Announcement, type SaveFailure, type SessionState, type UndoStep } from "./draft-session.ts";

/** Chữ của thanh dưới (201): hàng tình trạng lưu, hàng việc bấm được, và câu cho trình đọc màn hình. */

export type SaveStateName = "saved" | "editing" | "saving" | "failed" | "conflict" | "waiting";

export interface SaveStatusView {
  readonly state: SaveStateName;
  readonly text: string;
  /** Câu cho vùng `role="alert"`; `""` = không có. Giữ nguyên trong lúc gõ tiếp nên không bị đọc lại. */
  readonly alert: string;
  /** Đang chờ AI: dòng tình trạng là câu nhắc của nút log. */
  readonly chatHint: boolean;
  readonly goRow: number | null;
  readonly retry: boolean;
  /** "sửa dòng 2", "xoá SM-2"; `null` = không có gì để hoàn tác. */
  readonly undo: string | null;
}

/** "sửa dòng 2" · "xoá SM-2" · "xoá dòng 4". */
export function undoWhat(step: UndoStep): string {
  const s = copy.board.save;
  if (step.kind === "edit") return s.undoEdit(step.no);
  return s.undoDelete(step.text.ticket.trim().toUpperCase() || s.rowName(step.no));
}

export function failureText(failure: SaveFailure): string {
  const s = copy.board.save;
  if (failure.kind !== "problem") return s.failed(failure.want, failure.kind === "app" ? s.whyApp : copy.board.batchInProgress);
  const { problem } = failure;
  if (problem.kind === "form") return s.failed(failure.want, issueText(problem.issue));
  return s.failed(failure.want, problem.count > 1 ? s.whyRows(problem.count) : s.whyRow(problem.no, problem.what));
}

/** Số dòng thật sự sẽ log: dòng mới còn trống không tính. */
export const filledRows = (board: BoardState): number => board.rows.filter((r) => r.id !== null || r.duration.trim() !== "" || r.ticket.trim() !== "" || r.description.trim() !== "").length;

export function saveStatusView(state: SessionState): SaveStatusView {
  const s = copy.board.save;
  const dirty = hasUnsaved(state);
  const conflict = state.board.conflict !== null;
  const actions = {
    chatHint: false,
    alert: conflict || state.alert === null ? "" : failureText(state.alert),
    goRow: !conflict && state.failure?.kind === "problem" && state.failure.problem.kind === "rows" ? state.failure.problem.no : null,
    retry: !conflict && (state.failure?.kind === "app" || state.failure?.kind === "batch"),
    undo: conflict || state.undo === null ? null : undoWhat(state.undo),
  };
  if (conflict) return { ...actions, state: "conflict", text: s.conflict };
  if (state.chatPending && filledRows(state.board) > 0) return { ...actions, state: dirty ? "waiting" : "saved", text: copy.board.logHint.chat_pending, chatHint: true };
  if (state.saving && state.slow) return { ...actions, state: "saving", text: s.saving };
  if (state.failure !== null) return { ...actions, state: "failed", text: failureText(state.failure) };
  if (state.dropped !== null) return { ...actions, state: dirty ? "editing" : "saved", text: s.loggedOld(state.dropped) };
  if (dirty) return { ...actions, state: "editing", text: s.editing };
  return { ...actions, state: "saved", text: state.savedAt === null ? s.saved : s.savedAt(formatClockTime(new Date(state.savedAt).toISOString())) };
}

export function announcementText(a: Announcement): string {
  const s = copy.board.save;
  if (a.kind === "recovered") return s.recovered;
  if (a.kind === "logged_old") return s.loggedOld(a.no);
  return a.kind === "deleted" ? s.deleted(a.no) : s.undone(undoWhat(a.step));
}
