import type { LogBatchPreviewDto, LogBatchResultDto, LogBlock, LogLineCheckDto, LogLineStatus } from "./api.ts";
import type { BoardRow, RowField } from "./board-logic.ts";
import { copy } from "./chat-copy.ts";
import { parseDurationInput } from "./duration-logic.ts";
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
  const next = new Map([...previous].filter(([, c]) => !dates.has(c.date)));
  for (const l of preview.lines) if (l.blocks.length > 0) next.set(l.entryId, { date: l.date, checked: l, blocks: l.blocks, failure: null });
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

export interface LineCheckView {
  readonly blocks: ReadonlyArray<{ readonly code: LogBlock; readonly label: string }>;
  readonly failure: LineCheck["failure"];
  /** Ô mà lý do nói tới: nối bằng `aria-describedby`. */
  readonly fields: ReadonlySet<RowField>;
}

export function lineCheckView(checks: LineChecks, row: BoardRow): LineCheckView | null {
  const check = row.id === null ? undefined : checks.get(row.id);
  if (check === undefined || !unchanged(row, check.checked)) return null;
  return {
    blocks: check.blocks.map((code) => ({ code, label: copy.logBatch.block[code] })),
    failure: check.failure,
    fields: new Set(check.blocks.map((code) => FIELD_OF_BLOCK[code])),
  };
}
