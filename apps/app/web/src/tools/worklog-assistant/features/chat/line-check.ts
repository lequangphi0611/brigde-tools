import type { LogBatchPreviewDto, LogBatchResultDto, LogBlock, LogLineCheckDto, LogLineErrorDto, LogLineStatus } from "./api.ts";
import type { BoardRow, RowField } from "./board-logic.ts";
import { copy } from "./chat-copy.ts";
import { parseDurationInput } from "../../shared/duration-logic.ts";
import { FIELD_OF_BLOCK, lineErrorText } from "./log-batch-logic.ts";

/**
 * Lý do của lần kiểm (hoặc lần log) gần nhất, giữ trên bảng nháp sau khi đóng hộp log (192). Chỉ nhắc lại điều server đã trả: không tự kiểm,
 * không đoán luật. Dòng đã sửa ticket, tham chiếu, Description hay giờ so với lúc kiểm thì lý do không hiện nữa.
 */
export interface LineCheck {
  readonly date: string;
  readonly checked: LogLineCheckDto;
  readonly blocks: readonly LogBlock[];
  /** Lần log vừa rồi không ghi được dòng này: câu của hộp kết quả. */
  readonly failure: { readonly status: LogLineStatus; readonly lines: readonly string[] } | null;
}

export type LineChecks = ReadonlyMap<number, LineCheck>;
export const NO_CHECKS: LineChecks = new Map();

/** Kết quả kiểm mới thay toàn bộ kết quả cũ của các ngày được kiểm. */
export function checksAfterPreview(previous: LineChecks, preview: LogBatchPreviewDto): LineChecks {
  const dates = new Set(preview.days.map((d) => d.date));
  // Bỏ cả theo id: dòng đã chuyển ngày còn mang kết quả của ngày cũ.
  const ids = new Set(preview.lines.map((l) => l.entryId));
  const next = new Map([...previous].filter(([id, c]) => !dates.has(c.date) && !ids.has(id)));
  // 203: dòng chỉ có cảnh báo trùng cũng giữ, để nhắc Jira trước khi chuyển ngày (bảng không hiện gì thêm).
  for (const l of preview.lines) if (l.blocks.length > 0 || l.duplicates.length > 0) next.set(l.entryId, { date: l.date, checked: l, blocks: l.blocks, failure: null });
  return next;
}

/** Sau lô: dòng đã ghi bỏ lý do; dòng gửi mà không ghi được mang câu của kết quả; dòng không gửi giữ lý do của lần kiểm. */
export function checksAfterResult(previous: LineChecks, sent: LogBatchPreviewDto, result: LogBatchResultDto): LineChecks {
  const next = new Map(previous);
  for (const r of result.results) {
    next.delete(r.entryId);
    const checked = sent.lines.find((l) => l.entryId === r.entryId);
    if (r.status === "logged" || checked === undefined) continue;
    const t = copy.logBatch;
    const reason = r.status === "not_attempted" ? t.notAttempted : (lineErrorText(r) ?? t.status[r.status]);
    next.set(r.entryId, { date: r.date, checked, blocks: [], failure: { status: r.status, lines: [reason, ...(r.error?.messages ?? []).map(t.jiraSays)] } });
  }
  return next;
}

function unchanged(row: BoardRow, checked: LogLineCheckDto): boolean {
  const duration = parseDurationInput(row.duration);
  return (
    duration.ok &&
    duration.minutes === checked.durationMinutes &&
    row.ticket.trim().toUpperCase() === (checked.logTicket ?? "").toUpperCase() &&
    row.ref.trim() === (checked.workRef ?? "").trim() &&
    row.description.trim() === checked.description.trim()
  );
}

/**
 * 203 AC-10: dòng "không rõ Jira đã ghi chưa" → các ngày đã log như thế. Giữ riêng vì lần kiểm sau xoá lý do của dòng; chỉ bỏ khi dòng log xong.
 */
export type UncertainLines = ReadonlyMap<number, readonly string[]>;
export const NO_UNCERTAIN: UncertainLines = new Map();

export function uncertainAfterResult(previous: UncertainLines, result: LogBatchResultDto): UncertainLines {
  const next = new Map(previous);
  for (const r of result.results) {
    if (r.status === "uncertain") next.set(r.entryId, [...new Set([...(next.get(r.entryId) ?? []), r.date])]);
    else if (r.status === "logged") next.delete(r.entryId);
  }
  return next;
}

/** Các ngày mà dòng có thể đã có trên Jira: những lần log "không rõ", cộng ngày đang cảnh báo trùng. */
export function jiraDatesOf(uncertain: UncertainLines, entryId: number, duplicateDate: string | null): readonly string[] {
  return [...new Set([...(uncertain.get(entryId) ?? []), ...(duplicateDate === null ? [] : [duplicateDate])])];
}

/** Khi chuyển khỏi `date`: dòng cần nhắc Jira → các ngày của worklog có thể đã có. */
export function jiraWarnDates(checks: LineChecks, uncertain: UncertainLines, date: string): ReadonlyMap<number, readonly string[]> {
  const duplicates = new Set([...checks].filter(([, c]) => c.date === date && c.checked.duplicates.length > 0).map(([id]) => id));
  return new Map([...new Set([...duplicates, ...uncertain.keys()])].map((id) => [id, jiraDatesOf(uncertain, id, duplicates.has(id) ? date : null)]));
}

export interface LineCheckView {
  readonly blocks: ReadonlyArray<{ readonly code: LogBlock; readonly label: string }>;
  readonly failure: LineCheck["failure"];
  /** Ô mà lý do nói tới: nối bằng `aria-describedby`. */
  readonly fields: ReadonlySet<RowField>;
}

/** `rejected`: Jira từ chối dòng này trong lần tự log (206, từ nhìn trước; server bỏ khi dòng đã sửa). */
export function lineCheckView(checks: LineChecks, row: BoardRow, rejected: LogLineErrorDto | null = null): LineCheckView | null {
  const found = row.id === null ? undefined : checks.get(row.id);
  const check = found !== undefined && unchanged(row, found.checked) ? found : undefined;
  // Dòng chưa rõ có khối riêng (206): không nói lần nữa ở đây.
  let failure = check?.failure ?? null;
  if (failure?.status === "uncertain" && row.uncertain === true) failure = null;
  if (failure === null && rejected !== null) {
    const reason = lineErrorText({ status: "failed", error: rejected });
    if (reason !== null) failure = { status: "failed", lines: [reason, ...(rejected.messages ?? []).map(copy.logBatch.jiraSays)] };
  }
  const blocks = check?.blocks ?? [];
  if (blocks.length === 0 && failure === null) return null;
  return {
    blocks: blocks.map((code) => ({ code, label: copy.logBatch.block[code] })),
    failure,
    fields: new Set(blocks.map((code) => FIELD_OF_BLOCK[code])),
  };
}

/** 206: "Chưa có": bỏ câu của lần log không rõ. */
export function forgetUncertain(checks: LineChecks, id: number): LineChecks {
  if (checks.get(id)?.failure?.status !== "uncertain") return checks;
  return new Map([...checks].filter(([k]) => k !== id));
}
