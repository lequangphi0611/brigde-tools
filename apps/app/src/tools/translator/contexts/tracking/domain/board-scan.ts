import type { IssueBoard } from "./issue.ts";

/** `on`: đang quét. `paused`: admin tạm dừng. `catching_up`: đã bấm quét lại, vòng quét bù chưa xong nên dữ liệu vẫn là của lúc tạm dừng. */
export type BoardScanState = "on" | "paused" | "catching_up";

/** Việc quét của một board (018, ADR-0088). */
export interface BoardScan {
  readonly state: BoardScanState;
  /** Dữ liệu của board cũ từ lúc này (ISO UTC); `null` ⇔ `state = "on"`. */
  readonly pausedAt: string | null;
  /** `userId` của admin tạm dừng gần nhất (mờ với Tracking). */
  readonly pausedBy: number | null;
  /** Lần bấm quét lại gần nhất; giữ cả sau khi quét bù xong. */
  readonly resumedAt: string | null;
}

export const SCANNING: BoardScan = { state: "on", pausedAt: null, pausedBy: null, resumedAt: null };

/** Tạm dừng. Đang chờ quét bù thì giữ `pausedAt` cũ: phần lỡ từ lần trước vẫn chưa được quét. Đang tạm dừng thì trả nguyên. */
export function pauseScan(scan: BoardScan, userId: number, at: string): BoardScan {
  return scan.state === "paused" ? scan : { ...scan, state: "paused", pausedAt: scan.pausedAt ?? at, pausedBy: userId };
}

/** Quét lại: chờ vòng quét bù. Không đang tạm dừng thì trả nguyên. */
export function resumeScan(scan: BoardScan, at: string): BoardScan {
  return scan.state === "paused" ? { ...scan, state: "catching_up", resumedAt: at } : scan;
}

/** Vòng quét bù đã xong. */
export function caughtUpScan(scan: BoardScan): BoardScan {
  return { ...scan, state: "on", pausedAt: null, pausedBy: null };
}

/** Issue đang nằm trên board `projectId` mà không nằm trên board nào đang được quét. */
export function issuesNobodyScans(projectId: string, boards: readonly IssueBoard[]): string[] {
  const scanned = new Set(boards.filter((b) => b.onBoard && b.projectScanned && b.projectId !== projectId).map((b) => b.issueId));
  return boards.filter((b) => b.projectId === projectId && b.onBoard && !scanned.has(b.issueId)).map((b) => b.issueId);
}
