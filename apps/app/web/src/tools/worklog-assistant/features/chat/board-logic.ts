import { addDays, dayLabel, formatWorklogDuration, isCalendarDay, MIN_DAY } from "../day/index.ts";
import type { DraftDayDto, DraftDayPayload, DraftIssue, TicketSource } from "./api.ts";
import { copy } from "./chat-copy.ts";
import { parseDurationInput } from "./duration-logic.ts";

/**
 * Logic thuần của bảng ngày (095 D-12, UI-1, UI-5): form nháp một ngày giữ trong `useReducer` (ngoại lệ có tên như form bộ rule 093),
 * khởi tạo từ một lần đọc `GET /drafts` và chỉ dựng lại khi: đổi ngày, lưu `200`, "Huỷ thay đổi", "Tải bản mới nhất", hoặc dữ liệu server
 * đổi trong lúc form **sạch** (focus, sau lượt chat). Form bẩn không bao giờ bị dữ liệu nền ghi đè (lưu gửi `baseVersion` của bản form làm gốc).
 */

export const MAX_ENTRIES_PER_DAY = 30;

export type RowField = "ticket" | "ref" | "duration" | "description";

export interface BoardRow {
  /** Khoá React ổn định: `e<id>` cho dòng đã lưu, `n<k>` cho dòng mới. */
  readonly key: string;
  /** `null` = dòng chưa lưu. */
  readonly id: number | null;
  readonly ticket: string;
  readonly ref: string;
  readonly duration: string;
  readonly description: string;
  /** Ticket đã lưu (để biết dấu "Ngoài bộ rule" còn đúng không khi người dùng sửa ô). */
  readonly savedTicket: string | null;
  readonly ticketSource: TicketSource | null;
  readonly fromAi: boolean;
  /** Ô Giờ đã rời một lần: lỗi phía client hiện từ đó (UI-5 làm rõ 11). */
  readonly durationTouched: boolean;
}

/** Lỗi từ `400 invalid_draft`, gắn vào dòng theo khoá (dòng có thể bị xoá/thêm sau đó). `field: "row"` = lỗi cả dòng, `"form"` = cả form. */
export interface BoardIssue {
  readonly rowKey: string | null;
  readonly field: RowField | "row" | "form";
  readonly path: string;
  readonly code: string;
}

export interface BoardState {
  readonly date: string | null;
  /** Bản đã lưu mà form làm gốc. */
  readonly base: DraftDayDto | null;
  readonly rows: readonly BoardRow[];
  readonly nextKey: number;
  /** Đã bấm Lưu khi còn lỗi ô Giờ: mọi lỗi client hiện, tóm tắt lỗi hiện. */
  readonly attempted: boolean;
  readonly issues: readonly BoardIssue[];
  readonly conflict: { readonly version: number | null } | null;
  readonly saved: { readonly changed: boolean } | null;
  /** Lỗi lưu không gắn ô: app không phản hồi, hoặc 096 một lô log đang chạy (`batch_in_progress`). */
  readonly saveError: SaveErrorCode | null;
  /** Form ngay trước "Huỷ thay đổi" (192), để "Hoàn tác". Mất khi sửa tiếp, lưu hay sang ngày khác; rời trang thì mất cùng form. */
  readonly discarded: BoardState | null;
}

export type SaveErrorCode = "app_error" | "batch_in_progress";

export type BoardAction =
  | { readonly type: "reset"; readonly day: DraftDayDto }
  | { readonly type: "edit"; readonly key: string; readonly field: RowField; readonly value: string }
  | { readonly type: "blur"; readonly key: string }
  | { readonly type: "add" }
  | { readonly type: "remove"; readonly key: string }
  | { readonly type: "discard" }
  | { readonly type: "undo_discard" }
  | { readonly type: "attempt" }
  | { readonly type: "saved"; readonly changed: boolean; readonly day: DraftDayDto }
  | { readonly type: "invalid"; readonly issues: readonly DraftIssue[] }
  | { readonly type: "conflict"; readonly version: number | null }
  | { readonly type: "save_error"; readonly code: SaveErrorCode };

export const initialBoard: BoardState = { date: null, base: null, rows: [], nextKey: 1, attempted: false, issues: [], conflict: null, saved: null, saveError: null, discarded: null };

/** Phút → chữ của ô Giờ (cùng dạng hiển thị "1h 30m"); `null` → ô trống. */
export function durationText(minutes: number | null): string {
  return minutes === null ? "" : formatWorklogDuration(minutes * 60);
}

function rowsOf(day: DraftDayDto): BoardRow[] {
  return day.entries.map((e) => ({
    key: `e${e.id}`,
    id: e.id,
    ticket: e.logTicket ?? "",
    ref: e.workRef ?? "",
    duration: durationText(e.durationMinutes),
    description: e.description,
    savedTicket: e.logTicket,
    ticketSource: e.ticketSource,
    fromAi: e.fromAi,
    durationTouched: false,
  }));
}

const FIELD_OF_PATH: Readonly<Record<string, RowField | "row">> = { logTicket: "ticket", workRef: "ref", durationMinutes: "duration", description: "description", id: "row" };

function issuesOf(rows: readonly BoardRow[], issues: readonly DraftIssue[]): BoardIssue[] {
  return issues.map((issue) => {
    const m = /^entries\.(\d+)\.([A-Za-z]+)$/.exec(issue.path);
    const row = m === null ? undefined : rows[Number(m[1])];
    const field = m === null ? undefined : FIELD_OF_PATH[m[2]!];
    if (row === undefined || field === undefined) return { rowKey: null, field: "form", path: issue.path, code: issue.code };
    return { rowKey: row.key, field, path: issue.path, code: issue.code };
  });
}

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  switch (action.type) {
    case "reset": {
      // Bản server mới của cùng ngày không phải người dùng sửa tiếp: vẫn hoàn tác được (lưu khi đó gặp 409, không đè bản mới).
      const discarded = state.date === action.day.date ? state.discarded : null;
      return { ...initialBoard, date: action.day.date, base: action.day, rows: rowsOf(action.day), nextKey: state.nextKey, discarded };
    }
    case "discard":
      if (state.base === null) return state;
      return { ...initialBoard, date: state.date, base: state.base, rows: rowsOf(state.base), nextKey: state.nextKey, discarded: isDirty(state) ? { ...state, discarded: null } : null };
    case "undo_discard":
      return state.discarded ?? state;
    case "saved":
      return { ...initialBoard, date: action.day.date, base: action.day, rows: rowsOf(action.day), nextKey: state.nextKey, saved: { changed: action.changed } };
    case "edit":
      return {
        ...state,
        rows: state.rows.map((r) => (r.key === action.key ? { ...r, [action.field]: action.value } : r)),
        issues: state.issues.filter((i) => !(i.rowKey === action.key && i.field === action.field)),
        saved: null,
        saveError: null,
        discarded: null,
      };
    case "blur":
      return { ...state, rows: state.rows.map((r) => (r.key === action.key ? { ...r, durationTouched: true } : r)) };
    case "add": {
      if (state.rows.length >= MAX_ENTRIES_PER_DAY) return state;
      const row: BoardRow = { key: `n${state.nextKey}`, id: null, ticket: "", ref: "", duration: "", description: "", savedTicket: null, ticketSource: null, fromAi: false, durationTouched: false };
      return { ...state, rows: [...state.rows, row], nextKey: state.nextKey + 1, saved: null, saveError: null, discarded: null };
    }
    case "remove":
      return { ...state, rows: state.rows.filter((r) => r.key !== action.key), issues: state.issues.filter((i) => i.rowKey !== action.key), saved: null, saveError: null, discarded: null };
    case "attempt":
      return { ...state, attempted: true, saved: null, saveError: null };
    case "invalid":
      return { ...state, issues: issuesOf(state.rows, action.issues), saved: null, saveError: null };
    case "conflict":
      return { ...state, conflict: { version: action.version }, saved: null, saveError: null };
    case "save_error":
      return { ...state, saveError: action.code, saved: null };
  }
}

/** Form khác bản đã lưu (thêm, xoá, hay sửa bất kỳ ô nào). */
export function isDirty(state: BoardState): boolean {
  if (state.base === null) return false;
  const saved = rowsOf(state.base);
  if (saved.length !== state.rows.length) return true;
  return state.rows.some((r, i) => {
    const s = saved[i]!;
    return r.id !== s.id || r.ticket !== s.ticket || r.ref !== s.ref || r.duration !== s.duration || r.description !== s.description;
  });
}

export const durationInvalid = (row: BoardRow): boolean => !parseDurationInput(row.duration).ok;

/** Lỗi ô Giờ phía client có hiện ở dòng này không (đã rời ô, hoặc đã bấm Lưu). */
export function showDurationError(state: BoardState, row: BoardRow): boolean {
  return durationInvalid(row) && (row.durationTouched || state.attempted);
}

/** Số lỗi của tóm tắt "Có N lỗi, chưa lưu.": lỗi ô Giờ phía client + lỗi server còn lại. */
export function issueCount(state: BoardState): number {
  return state.rows.filter(durationInvalid).length + state.issues.length;
}

/** Hiện tóm tắt lỗi: sau khi bấm Lưu còn lỗi client, hoặc còn lỗi server. */
export function showIssues(state: BoardState): boolean {
  return (state.attempted && state.rows.some(durationInvalid)) || state.issues.length > 0;
}

/** Có ô nhập nào đang mang lỗi (192: "Tới lỗi đầu tiên" chỉ hiện khi có chỗ để tới). */
export function hasFieldError(state: BoardState): boolean {
  return state.rows.some((r) => showDurationError(state, r)) || state.issues.some((i) => i.rowKey !== null && i.field !== "row");
}

/**
 * Ngày bảng chuyển tới sau một lượt chat (`null` = ở lại). Bảng còn thay đổi chưa lưu thì không chuyển: dựng lại form là mất nháp.
 */
export function chatFocusDate(focusDate: string | null, boardDate: string, boardDirty: boolean): string | null {
  return focusDate !== null && focusDate !== boardDate && !boardDirty ? focusDate : null;
}

/** Description sau khi người dùng bấm "Chép vào Description" (192 AC-13): tham chiếu đứng đầu. */
export function descriptionWithRef(ref: string, description: string): string {
  return `${ref.trim()} ${description}`.trim();
}

/** Thân `PUT /drafts/:date` từ form; `null` khi còn ô Giờ sai (không gửi request). Ticket/tham chiếu trống → `null`; server chuẩn hoá. */
export function payloadOf(state: BoardState): DraftDayPayload | null {
  if (state.base === null) return null;
  const entries: Array<DraftDayPayload["entries"][number]> = [];
  for (const r of state.rows) {
    const d = parseDurationInput(r.duration);
    if (!d.ok) return null;
    entries.push({ id: r.id, logTicket: r.ticket.trim() === "" ? null : r.ticket, workRef: r.ref.trim() === "" ? null : r.ref, durationMinutes: d.minutes, description: r.description });
  }
  return { baseVersion: state.base.version, entries };
}

/** Câu lỗi của một lỗi server theo mã (và trường cho `too_long`). */
export function issueText(issue: BoardIssue): string {
  const e = copy.board.fieldError;
  switch (issue.code) {
    case "invalid_ticket":
    case "invalid_duration":
    case "invalid_text":
    case "unknown_entry":
    case "too_many_entries":
      return e[issue.code];
    case "too_long":
      return issue.field === "description" ? e.tooLongDescription : issue.field === "ref" ? e.tooLongRef : e.unknown;
    default:
      return e.unknown;
  }
}

/** Dấu "Ngoài bộ rule" của dòng: nguồn `outside` từ server và ô Ticket vẫn là ticket đã lưu. */
export function showOutside(row: BoardRow): boolean {
  return row.ticketSource === "outside" && row.savedTicket !== null && row.ticket.trim().toUpperCase() === row.savedTicket;
}

export interface BoardTotalView {
  readonly draftMinutes: number;
  /** `null` = chưa đọc được giờ đã log (lỗi, chưa kết nối, đang đọc). */
  readonly loggedSeconds: number | null;
  readonly total: string;
  readonly detail: string;
}

/** Tổng live của bảng ngày (095 D-2): đã log (090) + phút nháp hợp lệ × 60; ô Giờ trống/sai không cộng. */
export function boardTotalView(rows: readonly BoardRow[], loggedSeconds: number | null): BoardTotalView {
  let draftMinutes = 0;
  let missing = 0;
  let invalid = 0;
  for (const r of rows) {
    const d = parseDurationInput(r.duration);
    if (!d.ok) invalid += 1;
    else if (d.minutes === null) missing += 1;
    else draftMinutes += d.minutes;
  }
  const b = copy.board;
  if (loggedSeconds === null) return { draftMinutes, loggedSeconds, total: b.total(formatWorklogDuration(draftMinutes * 60)), detail: b.onlyDraft };
  const detail =
    b.detail(formatWorklogDuration(loggedSeconds), formatWorklogDuration(draftMinutes * 60)) + (missing > 0 ? b.detailMissing(missing) : "") + (invalid > 0 ? b.detailInvalid : "");
  return { draftMinutes, loggedSeconds, total: b.total(formatWorklogDuration(loggedSeconds + draftMinutes * 60)), detail };
}

export type BoardStep = { readonly enabled: false } | { readonly enabled: true; readonly date: string };

export interface BoardNavView {
  readonly label: string;
  readonly isToday: boolean;
  readonly prev: BoardStep;
  readonly next: BoardStep;
  readonly today: BoardStep;
  /** Nút ngày khoá vì form bẩn (câu nhắc hiện). */
  readonly lockedByDirty: boolean;
}

const OFF = { enabled: false } as const;

/**
 * 190 B1: ô Tham chiếu có chữ mà Description không chứa chữ đó. Jira chỉ nhận Description (096), nên bảng nháp nhắc trước khi log.
 * Chỉ nhắc, không chặn: có ticket được miễn tham chiếu. 191 B4: tham chiếu trùng ticket log của dòng thì không nhắc; không phân biệt hoa thường.
 */
export function refMissingFromDescription(ref: string, description: string, ticket: string): boolean {
  const wanted = ref.trim().toLowerCase();
  return wanted !== "" && wanted !== ticket.trim().toLowerCase() && !description.toLowerCase().includes(wanted);
}

/**
 * Thanh ngày của bảng (UI-1, UI-5 làm rõ 9, 12): không ô chọn ngày; "Ngày sau" vô hiệu ở hôm nay (không chọn được ngày tương lai); mọi nút
 * khoá khi form bẩn hoặc chưa biết `today` của server.
 */
export function boardNav(input: { readonly date: string | null; readonly today: string | null; readonly dirty: boolean }): BoardNavView {
  const { date, today, dirty } = input;
  const label = date !== null && isCalendarDay(date) ? dayLabel(date) : copy.board.today;
  if (date === null || today === null || !isCalendarDay(date)) {
    return { label, isToday: false, prev: OFF, next: OFF, today: !dirty && today !== null ? { enabled: true, date: today } : OFF, lockedByDirty: dirty };
  }
  if (dirty) return { label, isToday: date === today, prev: OFF, next: OFF, today: OFF, lockedByDirty: true };
  return {
    label,
    isToday: date === today,
    prev: date <= MIN_DAY ? OFF : { enabled: true, date: addDays(date, -1) },
    next: date >= today ? OFF : { enabled: true, date: addDays(date, 1) },
    today: date === today ? OFF : { enabled: true, date: today },
    lockedByDirty: false,
  };
}

/** Bản server mới giống bản form làm gốc (không cần dựng lại form). */
export function sameDay(a: DraftDayDto | null, b: DraftDayDto): boolean {
  return a !== null && a.date === b.date && a.version === b.version && JSON.stringify(a.entries) === JSON.stringify(b.entries);
}
