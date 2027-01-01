import { scanTimeOnDay, type BoardScanDto, type ScanState } from "../../shared/board-scan.ts";
import { scanCopy } from "./board-scan-copy.ts";

export type BoardScanAction = "pause" | "resume";
export type BoardScanErrorCode = "project_not_found" | "unknown";
export type PutScanResult = { readonly kind: "ok"; readonly scan: BoardScanDto } | { readonly kind: "failed"; readonly code: BoardScanErrorCode };

const isState = (v: unknown): v is ScanState => v === "on" || v === "paused" || v === "catching_up";

/** Mã trạng thái + thân của `PUT /api/projects/:seq/scan` → kết quả. `status` null = lỗi mạng. */
export function putResultOf(status: number | null, json: unknown): PutScanResult {
  const b = typeof json === "object" && json !== null ? (json as { scan?: unknown; error?: unknown }) : {};
  if (status === 404 && b.error === "project_not_found") return { kind: "failed", code: "project_not_found" };
  const scan = b.scan as Partial<BoardScanDto> | undefined;
  if (status === 200 && scan !== undefined && scan !== null && isState(scan.state)) {
    return { kind: "ok", scan: { state: scan.state, pausedAt: scan.pausedAt ?? null } };
  }
  return { kind: "failed", code: "unknown" };
}

export interface BoardScanDialogView {
  readonly title: string;
  readonly lines: readonly string[];
  readonly footer: string | null;
  readonly submit: string;
  readonly submitting: string;
  readonly error: (code: BoardScanErrorCode) => string;
}

/** Chữ của hộp xác nhận; `scan` là trạng thái của board lúc mở hộp. */
export function dialogView(action: BoardScanAction, name: string, scan: BoardScanDto, now: Date = new Date()): BoardScanDialogView {
  const errorOf = (unknown: string) => (code: BoardScanErrorCode): string => (code === "project_not_found" ? scanCopy.notFound : unknown);
  if (action === "pause") {
    return {
      title: scanCopy.pauseTitle(name),
      lines: scanCopy.pauseLines,
      footer: scanCopy.pauseFooter,
      submit: scanCopy.pause,
      submitting: scanCopy.pausing,
      error: errorOf(scan.state === "catching_up" ? scanCopy.pauseErrorCatchingUp : scanCopy.pauseError),
    };
  }
  return {
    title: scanCopy.resumeTitle(name),
    lines: scanCopy.resumeLines(scanTimeOnDay(scan.pausedAt ?? "", now)),
    footer: null,
    submit: scanCopy.resume,
    submitting: scanCopy.resuming,
    error: errorOf(scanCopy.resumeError),
  };
}

export interface ScanRow {
  readonly seq: number;
  readonly scan?: BoardScanDto;
}

/** Board còn chờ quét bù (đang phải theo dõi). */
export const catchingSeqs = (rows: readonly ScanRow[]): readonly number[] => rows.filter((r) => r.scan?.state === "catching_up").map((r) => r.seq);

export interface ScanChange {
  readonly seq: number;
  /** `on` = quét bù xong; `paused` = bị tạm dừng lại; `removed` = board đã bị gỡ. */
  readonly state: "on" | "paused" | "removed";
}

/** Trong các board đang theo dõi (`watched`), board nào không còn chờ quét bù theo lần đọc `rows`. */
export function scanChanges(watched: readonly number[], rows: readonly ScanRow[]): readonly ScanChange[] {
  return watched.flatMap((seq): ScanChange[] => {
    const row = rows.find((r) => r.seq === seq);
    if (row === undefined) return [{ seq, state: "removed" }];
    const state = row.scan?.state ?? "on";
    return state === "catching_up" ? [] : [{ seq, state }];
  });
}

/** Board còn phải hỏi: đang chờ quét bù trên màn mà chưa báo đổi. */
export const unreported = (catching: readonly number[], reported: readonly number[]): readonly number[] => catching.filter((seq) => !reported.includes(seq));

/** Board đã báo mà còn trên màn ở trạng thái chờ; giữ nguyên mảng khi không đổi (khỏi vẽ lại). */
export function stillReported(reported: readonly number[], catching: readonly number[]): readonly number[] {
  const kept = reported.filter((seq) => catching.includes(seq));
  return kept.length === reported.length ? reported : kept;
}

/** Nhịp hỏi lại khi còn board chờ quét bù: quét bù thường xong sau vài giây tới vài phút. */
export const SCAN_WATCH_MS = 3000;
