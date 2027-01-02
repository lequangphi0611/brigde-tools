import { addDays, dayLabel, formatWorklogDuration, isCalendarDay, MIN_DAY } from "../day/index.ts";
import { marksOf, type DraftDayDto, type DraftDayPayload, type DraftEntryDto, type DraftIssue, type TicketSource } from "./api.ts";
import { copy } from "./chat-copy.ts";
import { parseDurationInput } from "../../shared/duration-logic.ts";

/**
 * Logic thuần của bảng ngày (095 D-12; 201): nháp một ngày giữ trong reducer (ngoại lệ có tên như form bộ rule 093), khởi tạo từ một lần
 * đọc `GET /drafts`. Nháp tự lưu (201 D-8) nên mỗi dòng giữ thêm `saved` = chữ đã gửi lên app lần gần nhất; lưu xong chỉ gộp id, phiên
 * bản và giá trị chuẩn hoá vào dòng sẵn có (`merge`), không dựng lại dòng. Ô đang mở giữ nguyên chữ đang gõ.
 */

export const MAX_ENTRIES_PER_DAY = 30;

export type RowField = "ticket" | "ref" | "duration" | "description";

export interface RowText {
  readonly ticket: string;
  readonly ref: string;
  readonly duration: string;
  readonly description: string;
}

export interface BoardRow extends RowText {
  /** Khoá React ổn định suốt đời dòng trên trang: `e<id>` cho dòng đọc từ app, `n<k>` cho dòng thêm ở trang (kể cả sau khi đã lưu). */
  readonly key: string;
  /** `null` = dòng chưa lưu. */
  readonly id: number | null;
  /** Chữ đã gửi (hoặc đã đọc về) lần gần nhất; `null` = dòng chưa lưu. */
  readonly saved: RowText | null;
  /** Ticket đã lưu (server đã viết hoa): tiêu đề, câu đếm và dấu "Ngoài bộ rule" đi theo nó. */
  readonly savedTicket: string | null;
  readonly ticketSource: TicketSource | null;
  readonly fromAi: boolean;
  /** 205, 206: dấu của dòng (giữ lại, chưa rõ đã ghi chưa). */
  readonly held?: boolean;
  readonly uncertain?: boolean;
  /** 206: link ticket đã gửi mà chưa rõ, chỉ có khi `uncertain`. */
  readonly issueUrl?: string | null;
  readonly uncertainTicket?: string | null;
  /** Dòng dựng lại bằng "Hoàn tác": id của dòng đã xoá, để không gửi lại dòng app vừa log thành dòng mới. */
  readonly was?: number;
  /** Ô Giờ đã rời một lần (hoặc đã tới lúc lưu): lỗi phía client hiện từ đó. */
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
  readonly issues: readonly BoardIssue[];
  readonly conflict: { readonly version: number | null } | null;
}

/** Một dòng đã gửi trong `PUT`, theo đúng thứ tự của `entries`. */
export interface SentRow {
  readonly key: string;
  readonly text: RowText;
}

export type BoardAction =
  | { readonly type: "reset"; readonly day: DraftDayDto }
  | { readonly type: "edit"; readonly key: string; readonly field: RowField; readonly value: string }
  | { readonly type: "blur"; readonly key: string }
  | { readonly type: "add" }
  | { readonly type: "remove"; readonly key: string }
  /** Dòng đóng lại: đã lưu thì hiện giá trị đã chuẩn hoá. */
  | { readonly type: "close"; readonly key: string }
  /** Hoàn tác lần sửa: trả chữ của dòng về như cũ. */
  | { readonly type: "revert"; readonly key: string; readonly text: RowText }
  /** Hoàn tác lần xoá: dòng mới (id mới) đúng chỗ cũ. */
  | { readonly type: "restore"; readonly index: number; readonly text: RowText; readonly marks?: Pick<BoardRow, "held" | "uncertain" | "uncertainTicket">; readonly was?: number | null }
  | { readonly type: "attempt" }
  /** 205: giữ hay bỏ giữ đã ghi lên app; áp ngay theo id kể cả khi form còn chữ chưa lưu. */
  | { readonly type: "mark"; readonly ids: readonly number[]; readonly held: boolean }
  /** 206: người dùng xác nhận các dòng chưa có trên Jira. */
  | { readonly type: "confirmed"; readonly ids: readonly number[] }
  /** 206: app vừa tự log: bỏ các dòng đã log, giữ chữ đang gõ ở dòng còn lại. */
  | { readonly type: "logged"; readonly day: DraftDayDto; readonly removed: readonly number[] }
  | { readonly type: "merge"; readonly day: DraftDayDto; readonly sent: readonly SentRow[]; readonly openKey: string | null }
  | { readonly type: "invalid"; readonly sent: readonly SentRow[]; readonly issues: readonly DraftIssue[] }
  | { readonly type: "conflict"; readonly version: number | null };

export const initialBoard: BoardState = { date: null, base: null, rows: [], nextKey: 1, issues: [], conflict: null };

/** Phút → chữ của ô Giờ (cùng dạng hiển thị "1h 30m"); `null` → ô trống. */
export function durationText(minutes: number | null): string {
  return minutes === null ? "" : formatWorklogDuration(minutes * 60);
}

const canonicalText = (e: DraftEntryDto): RowText => ({ ticket: e.logTicket ?? "", ref: e.workRef ?? "", duration: durationText(e.durationMinutes), description: e.description });

export const textOf = (r: RowText): RowText => ({ ticket: r.ticket, ref: r.ref, duration: r.duration, description: r.description });

export const sameText = (a: RowText, b: RowText): boolean => a.ticket === b.ticket && a.ref === b.ref && a.duration === b.duration && a.description === b.description;

export const isBlankText = (r: RowText): boolean => [r.ticket, r.ref, r.duration, r.description].every((v) => v.trim() === "");

/** Dòng mới còn trống hoàn toàn: chưa lưu. */
export const isBlankNew = (r: BoardRow): boolean => r.id === null && isBlankText(r);

export const rowDirty = (r: BoardRow): boolean => (r.saved === null ? !isBlankText(r) : !sameText(r, r.saved));

/** Còn thứ chưa lưu: sửa một ô, thêm dòng có chữ, hay xoá dòng. */
export function isDirty(state: BoardState): boolean {
  if (state.base === null) return false;
  const rows = state.rows.filter((r) => !isBlankNew(r));
  const saved = state.base.entries;
  return rows.length !== saved.length || rows.some((r, i) => r.id !== saved[i]!.id || rowDirty(r));
}

const serverFields = (e: DraftEntryDto) => ({ id: e.id, savedTicket: e.logTicket, ticketSource: e.ticketSource, fromAi: e.fromAi, held: e.held === true, uncertain: e.uncertain === true, issueUrl: e.issueUrl ?? null, uncertainTicket: e.uncertainTicket ?? null });

const newRow = (key: string, text: RowText): BoardRow => ({ key, ...text, id: null, saved: null, savedTicket: null, ticketSource: null, fromAi: false, durationTouched: false });

const EMPTY: RowText = { ticket: "", ref: "", duration: "", description: "" };

/** Dựng dòng từ một bản đọc; cùng ngày thì dòng đã có giữ khoá (không dựng lại phần tử đang mở) và dòng mới còn trống được giữ. */
function rowsOfDay(state: BoardState, day: DraftDayDto): BoardRow[] {
  const sameDate = state.date === day.date;
  const keys = new Map(sameDate ? state.rows.flatMap((r) => (r.id === null ? [] : [[r.id, r.key] as const])) : []);
  const rows: BoardRow[] = day.entries.map((e) => {
    const text = canonicalText(e);
    return { key: keys.get(e.id) ?? `e${e.id}`, ...text, saved: text, durationTouched: false, ...serverFields(e) };
  });
  return sameDate ? [...rows, ...state.rows.filter(isBlankNew)] : rows;
}

const FIELD_OF_PATH: Readonly<Record<string, RowField | "row">> = { logTicket: "ticket", workRef: "ref", durationMinutes: "duration", description: "description", id: "row" };

function issuesOf(sent: readonly SentRow[], issues: readonly DraftIssue[]): BoardIssue[] {
  return issues.map((issue) => {
    const m = /^entries\.(\d+)\.([A-Za-z]+)$/.exec(issue.path);
    const row = m === null ? undefined : sent[Number(m[1])];
    const field = m === null ? undefined : FIELD_OF_PATH[m[2]!];
    if (row === undefined || field === undefined) return { rowKey: null, field: "form", path: issue.path, code: issue.code };
    return { rowKey: row.key, field, path: issue.path, code: issue.code };
  });
}

/** Lỗi server còn nói đúng về form không: dòng còn đó và chữ của ô (lỗi cả dòng: cả dòng) vẫn là bản đã gửi. */
function stillApplies(rows: readonly BoardRow[], sent: readonly SentRow[], issue: BoardIssue): boolean {
  if (issue.rowKey === null) return true;
  const row = rows.find((r) => r.key === issue.rowKey);
  const was = sent.find((s) => s.key === issue.rowKey)?.text;
  if (row === undefined || was === undefined) return false;
  return issue.field === "row" || issue.field === "form" ? sameText(row, was) : row[issue.field] === was[issue.field];
}

/**
 * Bản đọc từ app có đúng là kết quả của `payload` không (chuẩn hoá như server: 095 D-2). Nghiêm ngặt: cùng số dòng, cùng thứ tự, dòng cũ cùng
 * id, dòng mới mang id chưa có trong `baseIds`.
 */
export function sameContent(payload: DraftDayPayload, day: DraftDayDto, baseIds: readonly number[]): boolean {
  const clean = (v: string | null): string | null => v?.normalize("NFC").trim() || null;
  return (
    payload.entries.length === day.entries.length &&
    payload.entries.every((sent, i) => {
      const e = day.entries[i]!;
      return (
        (sent.id === null ? !baseIds.includes(e.id) : sent.id === e.id) &&
        (sent.logTicket?.trim().toUpperCase() || null) === e.logTicket &&
        clean(sent.workRef) === e.workRef &&
        sent.durationMinutes === e.durationMinutes &&
        sent.description.replace(/\r\n/g, "\n").normalize("NFC").trim() === e.description
      );
    })
  );
}

/** Lỗi còn đúng sau khi người dùng đụng vào dòng `key`: bỏ lỗi của ô vừa sửa, lỗi cả dòng và lỗi cả form. */
const issuesLeft = (issues: readonly BoardIssue[], key: string | null, field?: RowField): BoardIssue[] =>
  issues.filter((i) => i.field !== "form" && !(i.rowKey === key && (field === undefined || i.field === field || i.field === "row")));

const mapRow = (state: BoardState, key: string, change: (r: BoardRow) => BoardRow): readonly BoardRow[] => state.rows.map((r) => (r.key === key ? change(r) : r));

/** Bản đọc từ app mang dấu giữ theo `marks` (id → đang giữ): câu trả lời gửi trước lúc giữ không được xoá dấu. */
export function withMarks(day: DraftDayDto, marks: ReadonlyMap<number, boolean>): DraftDayDto {
  if (marks.size === 0) return day;
  return {
    ...day,
    entries: day.entries.map((e) => {
      const held = marks.get(e.id);
      if (held === undefined) return e;
      const { held: _before, ...rest } = e;
      return held ? { ...rest, held: true as const } : rest;
    }),
  };
}

/** Bản đọc bỏ dấu "chưa rõ" (và link) của các dòng `ids`. */
export function withoutUncertain(day: DraftDayDto, ids: ReadonlySet<number>): DraftDayDto {
  if (ids.size === 0) return day;
  return {
    ...day,
    entries: day.entries.map((e) => {
      if (!ids.has(e.id)) return e;
      const { uncertain: _uncertain, issueUrl: _url, uncertainTicket: _sent, ...rest } = e;
      return rest;
    }),
  };
}

/**
 * 206: bản trên app chỉ khác bản gốc ở chỗ bớt dòng (đã log) thì trả id các dòng bị bớt; có dòng mới hay dòng đổi nội dung (nơi khác sửa)
 * → `null`. Dòng còn lại vừa mất dấu chưa rõ (hoàn tác đã xoá worklog của nó, 207) cũng là `null`, như `onlyReturned`.
 */
export function removedOnly(base: DraftDayDto, day: DraftDayDto): readonly number[] | null {
  const before = new Map(base.entries.map((e) => [e.id, e]));
  const same = day.entries.every((e) => {
    const was = before.get(e.id);
    return was !== undefined && !(was.uncertain === true && e.uncertain !== true) && sameText(canonicalText(was), canonicalText(e));
  });
  if (!same) return null;
  const left = new Set(day.entries.map((e) => e.id));
  return base.entries.flatMap((e) => (left.has(e.id) ? [] : [e.id]));
}

/**
 * 207: bản trên app chỉ thêm dòng đang giữ ở cuối, dòng cũ còn nguyên (hoàn tác trả dòng về nháp). Đòi dấu giữ vì dòng chat hay nơi khác thêm
 * thì không mang dấu đó, và những lần ấy vẫn là xung đột.
 *
 * Dòng cũ phải còn nguyên cả dấu: hoàn tác bỏ dấu "chưa rõ" rồi tăng phiên bản để tab còn thấy dấu cũ (đang bấm "Đã có, xoá khỏi nháp") bị
 * từ chối. Gộp lúc đó là xoá một dòng mà worklog trên Jira vừa bị xoá: mất giờ công ở cả hai nơi.
 */
export function onlyReturned(base: DraftDayDto, day: DraftDayDto): boolean {
  const n = base.entries.length;
  const marks = (e: DraftEntryDto) => [e.held === true, e.uncertain === true, e.uncertainTicket ?? ""].join();
  const kept = base.entries.every((was, i) => {
    const now = day.entries[i];
    return now !== undefined && now.id === was.id && marks(now) === marks(was) && sameText(canonicalText(was), canonicalText(now));
  });
  return kept && day.entries.length > n && day.entries.slice(n).every((e) => e.held === true);
}

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  switch (action.type) {
    case "reset":
      return { ...initialBoard, date: action.day.date, base: action.day, rows: rowsOfDay(state, action.day), nextKey: state.nextKey };
    case "edit":
      return { ...state, rows: mapRow(state, action.key, (r) => ({ ...r, [action.field]: action.value })), issues: issuesLeft(state.issues, action.key, action.field) };
    case "blur":
      return { ...state, rows: mapRow(state, action.key, (r) => ({ ...r, durationTouched: true })) };
    case "add": {
      if (state.rows.length >= MAX_ENTRIES_PER_DAY) return state;
      return { ...state, rows: [...state.rows, newRow(`n${state.nextKey}`, EMPTY)], nextKey: state.nextKey + 1, issues: issuesLeft(state.issues, null) };
    }
    case "remove":
      return { ...state, rows: state.rows.filter((r) => r.key !== action.key), issues: issuesLeft(state.issues, action.key) };
    case "close":
      return {
        ...state,
        rows: mapRow(state, action.key, (r) => {
          const entry = rowDirty(r) ? undefined : state.base?.entries.find((e) => e.id === r.id);
          if (entry === undefined) return { ...r, durationTouched: true };
          const text = canonicalText(entry);
          return { ...r, ...text, saved: text, durationTouched: true };
        }),
      };
    case "revert":
      return { ...state, rows: mapRow(state, action.key, (r) => ({ ...r, ...action.text })), issues: issuesLeft(state.issues, action.key) };
    case "restore": {
      const was = typeof action.was === "number" ? { was: action.was } : {};
      const row = { ...newRow(`n${state.nextKey}`, action.text), ...action.marks, ...was, durationTouched: true };
      return { ...state, rows: [...state.rows.slice(0, action.index), row, ...state.rows.slice(action.index)], nextKey: state.nextKey + 1, issues: issuesLeft(state.issues, null) };
    }
    case "mark":
      return {
        ...state,
        rows: state.rows.map((r) => (r.id !== null && action.ids.includes(r.id) ? { ...r, held: action.held } : r)),
        base: state.base === null ? null : withMarks(state.base, new Map(action.ids.map((id) => [id, action.held]))),
      };
    case "confirmed":
      return {
        ...state,
        rows: state.rows.map((r) => ((r.id !== null && action.ids.includes(r.id)) || (r.id === null && r.was !== undefined && action.ids.includes(r.was)) ? { ...r, uncertain: false, issueUrl: null, uncertainTicket: null } : r)),
        base: state.base === null ? null : withoutUncertain(state.base, new Set(action.ids)),
      };
    case "logged": {
      const removed = new Set(action.removed);
      const server = new Map(action.day.entries.map((e) => [e.id, e]));
      const taken = new Set(state.rows.flatMap((r) => (r.id === null ? [] : [r.id])));
      const rows = state.rows
        .filter((r) => !(r.id !== null ? removed.has(r.id) : r.was !== undefined && removed.has(r.was)))
        .map((r) => {
          // Dòng "Hoàn tác" mà lần xoá chưa tới app: dòng cũ còn đó, nhận lại id và dấu của nó thay vì thêm dòng mới.
          const id = r.id ?? (r.was !== undefined && !taken.has(r.was) ? r.was : null);
          const entry = id === null ? undefined : server.get(id);
          return entry === undefined ? r : { ...r, ...serverFields(entry), saved: canonicalText(entry) };
        });
      // 207: dòng được trả về đứng sau mọi dòng đã lưu, trước các dòng đang thêm ở cuối bảng.
      const known = new Set(state.base?.entries.map((e) => e.id));
      const back = rowsOfDay({ ...initialBoard }, { ...action.day, entries: action.day.entries.filter((e) => !known.has(e.id) && !taken.has(e.id)) });
      rows.splice(rows.reduce((end, r, i) => (r.id === null ? end : i + 1), 0), 0, ...back);
      const keys = new Set(rows.map((r) => r.key));
      return { ...state, base: action.day, rows, issues: state.issues.filter((i) => i.rowKey === null || keys.has(i.rowKey)), conflict: null };
    }
    case "attempt":
      return { ...state, rows: state.rows.map((r) => ({ ...r, durationTouched: true })) };
    case "merge": {
      // `entries` của response đúng thứ tự đã gửi.
      const merged = new Map(action.sent.map((s, i) => [s.key, { sent: s.text, entry: action.day.entries[i]! }]));
      const rows = state.rows.map((r) => {
        const found = merged.get(r.key);
        if (found === undefined || found.entry === undefined) return r;
        const next: BoardRow = { ...r, ...serverFields(found.entry), saved: found.sent };
        if (r.key === action.openKey || !sameText(r, found.sent)) return next;
        const text = canonicalText(found.entry);
        return { ...next, ...text, saved: text };
      });
      return { ...state, base: action.day, rows, issues: [], conflict: null };
    }
    case "invalid":
      return { ...state, issues: issuesOf(action.sent, action.issues).filter((i) => stillApplies(state.rows, action.sent, i)) };
    case "conflict":
      return { ...state, conflict: { version: action.version } };
  }
}

export const durationInvalid = (row: RowText): boolean => !parseDurationInput(row.duration).ok;

/** Lỗi ô Giờ phía client có hiện ở dòng này không. */
export function showDurationError(row: BoardRow): boolean {
  return durationInvalid(row) && row.durationTouched;
}

/** Vì sao cả ngày chưa lưu được: dòng sai đầu tiên, hoặc lỗi không gắn dòng nào. `null` = gửi được. */
export type BoardProblem =
  | { readonly kind: "rows"; readonly count: number; readonly key: string; readonly no: number; readonly field: RowField; readonly what: "duration" | "ticket" | "other" }
  | { readonly kind: "form"; readonly issue: BoardIssue };

export function boardProblem(state: BoardState): BoardProblem | null {
  const bad = state.rows.flatMap((r, i) => {
    const issue = state.issues.find((x) => x.rowKey === r.key);
    if (durationInvalid(r)) return [{ key: r.key, no: i + 1, field: "duration" as const, what: "duration" as const }];
    if (issue === undefined) return [];
    const field: RowField = issue.field === "row" || issue.field === "form" ? "ticket" : issue.field;
    return [{ key: r.key, no: i + 1, field, what: field === "ticket" && issue.field !== "row" ? ("ticket" as const) : field === "duration" ? ("duration" as const) : ("other" as const) }];
  });
  if (bad.length > 0) return { kind: "rows", count: bad.length, ...bad[0]! };
  const form = state.issues.find((i) => i.rowKey === null);
  return form === undefined ? null : { kind: "form", issue: form };
}

/**
 * Ngày bảng chuyển tới sau một lượt chat (`null` = ở lại). Bảng còn thay đổi chưa lưu hay đang mở một dòng thì không chuyển.
 */
export function chatFocusDate(focusDate: string | null, boardDate: string, boardBusy: boolean): string | null {
  return focusDate !== null && focusDate !== boardDate && !boardBusy ? focusDate : null;
}

/**
 * Thân `PUT /drafts/:date` từ form, kèm chữ đã gửi của từng dòng; `null` khi còn ô Giờ sai (không gửi request). Dòng mới còn trống không
 * gửi. Ticket/tham chiếu trống → `null`; server chuẩn hoá.
 */
export function payloadOf(state: BoardState): { readonly payload: DraftDayPayload; readonly sent: readonly SentRow[] } | null {
  if (state.base === null) return null;
  const entries: Array<DraftDayPayload["entries"][number]> = [];
  const sent: SentRow[] = [];
  for (const r of state.rows) {
    if (isBlankNew(r)) continue;
    const d = parseDurationInput(r.duration);
    if (!d.ok) return null;
    entries.push({ id: r.id, logTicket: r.ticket.trim() === "" ? null : r.ticket, workRef: r.ref.trim() === "" ? null : r.ref, durationMinutes: d.minutes, description: r.description, ...(r.id === null ? marksOf(r) : {}) });
    sent.push({ key: r.key, text: textOf(r) });
  }
  return { payload: { baseVersion: state.base.version, entries }, sent };
}

/** Mã đang gõ khác mã đã lưu: trả mã đã lưu (tiêu đề cũ không đứng cạnh mã mới). */
export function changingFrom(row: BoardRow): string | null {
  const typed = row.ticket.trim().toUpperCase();
  return row.savedTicket !== null && typed !== "" && typed !== row.savedTicket ? row.savedTicket : null;
}

/** Dòng được tính cho ticket `key`: đã lưu với mã đó và ô ticket vẫn là mã đó. */
const countsFor = (r: BoardRow, key: string): boolean => r.id !== null && r.savedTicket === key && r.ticket.trim().toUpperCase() === key;

/** "SM-1 có 2 dòng, tổng 3h"; `null` khi ticket của dòng chỉ có một dòng. */
export function ticketCount(rows: readonly BoardRow[], row: BoardRow): string | null {
  const key = row.savedTicket;
  if (key === null || !countsFor(row, key)) return null;
  const same = rows.filter((r) => countsFor(r, key));
  if (same.length < 2) return null;
  let minutes = 0;
  let missing = 0;
  let invalid = 0;
  for (const r of same) {
    const d = parseDurationInput(r.duration);
    if (!d.ok) invalid += 1;
    else if (d.minutes === null) missing += 1;
    else minutes += d.minutes;
  }
  return copy.board.ticketCount(key, same.length, formatWorklogDuration(minutes * 60), missing, invalid);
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
}

const OFF = { enabled: false } as const;

/**
 * Thanh ngày của bảng (UI-1, UI-5 làm rõ 9, 12): không ô chọn ngày; "Ngày sau" vô hiệu ở hôm nay (không chọn được ngày tương lai); mọi nút
 * khoá khi chưa biết `today` của server. Còn chữ chưa lưu không khoá: trang lưu rồi mới đổi ngày (201).
 */
export function boardNav(input: { readonly date: string | null; readonly today: string | null }): BoardNavView {
  const { date, today } = input;
  const label = date !== null && isCalendarDay(date) ? dayLabel(date) : copy.board.today;
  if (date === null || today === null || !isCalendarDay(date)) {
    return { label, isToday: false, prev: OFF, next: OFF, today: today !== null ? { enabled: true, date: today } : OFF };
  }
  return {
    label,
    isToday: date === today,
    prev: date <= MIN_DAY ? OFF : { enabled: true, date: addDays(date, -1) },
    next: date >= today ? OFF : { enabled: true, date: addDays(date, 1) },
    today: date === today ? OFF : { enabled: true, date: today },
  };
}

/** Bản server mới giống bản form làm gốc (không cần dựng lại form). */
export function sameDay(a: DraftDayDto | null, b: DraftDayDto): boolean {
  return a !== null && a.date === b.date && a.version === b.version && JSON.stringify(a.entries) === JSON.stringify(b.entries);
}
