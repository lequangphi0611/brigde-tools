import type { RowField } from "./board-logic.ts";
import type { LineCheck, LineChecks } from "./line-check.ts";

/** Ô của bảng nháp cần sửa (192 AC-14). */
export interface EditTarget {
  readonly date: string;
  readonly entryId: number;
  readonly field: RowField;
}

/**
 * "Sửa dòng này" ở hộp log của trang ngày: đi sang trang soạn, tới đúng ô, mang theo lý do của lần kiểm. Nằm trên mục lịch sử mở trang và
 * dùng một lần (như `board-focus.ts`); URL không đổi.
 */
export interface EditRequest {
  readonly target: EditTarget;
  readonly checks: ReadonlyArray<readonly [number, LineCheck]>;
  /** 203: dòng "không rõ đã ghi chưa" của hộp log, để trang soạn còn nhắc trước khi chuyển. */
  readonly uncertain?: ReadonlyArray<readonly [number, readonly string[]]>;
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    worklogEditRequest?: EditRequest;
  }
}

interface HistoryEntry {
  readonly state: unknown;
  replaceState(state: unknown, unused: string): void;
}

export const editRequestOf = (target: EditTarget, checks: LineChecks, uncertain: ReadonlyMap<number, readonly string[]> = new Map()): EditRequest => ({ target, checks: [...checks], uncertain: [...uncertain] });

export function readEditRequest(state: unknown): EditRequest | null {
  const found = (state as { readonly worklogEditRequest?: Partial<EditRequest> } | null | undefined)?.worklogEditRequest;
  return typeof found?.target?.entryId === "number" && Array.isArray(found.checks) ? (found as EditRequest) : null;
}

/** Bỏ dấu: tải lại trang hay Back về không nhảy lần nữa. */
export function dropEditRequest(history: HistoryEntry): void {
  if (readEditRequest(history.state) === null) return;
  const { worklogEditRequest: _used, ...rest } = history.state as Record<string, unknown>;
  history.replaceState(rest, "");
}
