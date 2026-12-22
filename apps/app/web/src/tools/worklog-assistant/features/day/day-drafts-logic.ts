import type { DayDraftEntryDto, DayDraftsRead } from "./api.ts";
import { copy } from "./day-copy.ts";
import { formatWorklogDuration, type DayPageState } from "./day-logic.ts";

/**
 * Logic thuần của khối "Nháp chưa log" trên trang ngày (130). Nháp đọc từ DB của app (`GET /drafts`), không cần Jira: khối không phụ thuộc
 * kết quả đọc Jira, trừ khi trang ở trạng thái `invalid_date`.
 */

export interface DraftDateInput {
  /** `?date=` của URL (chuỗi nguyên văn), vắng = hôm nay của server. */
  readonly urlDate: string | undefined;
  /** Ngày của lần đọc Jira thành công đang hiện, không có thì `null`. */
  readonly readDate: string | null;
  /** `today` của query nhắc 092 (mount sẵn ở shell), chưa có thì `null`. */
  readonly reminderToday: string | null;
}

/**
 * Ngày của khối (D-1): `?date=` nếu có (server quyết đúng/sai), không thì ngày của lần đọc Jira thành công, không thì hôm nay của server
 * theo query nhắc (Jira lỗi hay chưa kết nối thì phản hồi không có `today`). Chưa biết → `null` (chưa đọc nháp).
 */
export function draftDateOf({ urlDate, readDate, reminderToday }: DraftDateInput): string | null {
  return urlDate ?? readDate ?? reminderToday;
}

export interface DraftRowView {
  readonly id: number;
  /** Ticket hoặc "—". */
  readonly ticket: string;
  /** Tham chiếu hoặc "—". */
  readonly ref: string;
  readonly description: string;
  /** "1h 30m" hoặc "Thiếu giờ". */
  readonly duration: string;
  readonly minutes: number | null;
}

export type DraftBlockView =
  | { readonly kind: "hidden" }
  | { readonly kind: "error" }
  | {
      readonly kind: "list";
      readonly date: string;
      readonly rows: readonly DraftRowView[];
      /** Tổng phút của các dòng có giờ (D-6). */
      readonly minutes: number;
      readonly total: string;
      /** Số dòng thiếu giờ (không cộng vào tổng). */
      readonly missing: number;
    };

const HIDDEN: DraftBlockView = { kind: "hidden" };

function rowOf(e: DayDraftEntryDto): DraftRowView {
  const ticket = e.logTicket ?? "";
  const ref = e.workRef ?? "";
  return {
    id: e.id,
    ticket: ticket === "" ? copy.drafts.none : ticket,
    ref: ref === "" ? copy.drafts.none : ref,
    description: e.description,
    duration: e.durationMinutes === null ? copy.drafts.missingDuration : formatWorklogDuration(e.durationMinutes * 60),
    minutes: e.durationMinutes,
  };
}

/**
 * Khối hiện gì (D-2, D-3): trang `invalid_date` hoặc chưa có kết quả đọc nháp → ẩn; nháp `invalid_date` (ngày sai/tương lai) → ẩn;
 * đọc lỗi → câu lỗi; đọc được mà ngày không có dòng nào → ẩn; còn lại → bảng + tổng nháp. Trạng thái Jira (lỗi, chưa kết nối) không ẩn khối.
 */
export function draftBlockView(pageState: DayPageState, read: DayDraftsRead | undefined): DraftBlockView {
  if (pageState === "invalid_date" || read === undefined || read.kind === "invalid_date") return HIDDEN;
  if (read.kind === "app_error") return { kind: "error" };
  const { date, entries } = read.drafts;
  if (entries.length === 0) return HIDDEN;
  let minutes = 0;
  let missing = 0;
  for (const e of entries) {
    if (e.durationMinutes === null) missing += 1;
    else minutes += e.durationMinutes;
  }
  return { kind: "list", date, rows: entries.map(rowOf), minutes, total: copy.drafts.total(formatWorklogDuration(minutes * 60)), missing };
}
