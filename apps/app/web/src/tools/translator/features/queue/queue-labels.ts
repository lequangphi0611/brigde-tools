import { formatTime } from "../../../../shared/lib/format-time.ts";
import type { NavBadge } from "../../../../shared/router/tool-definition.ts";
import type { QueueReason, QueueRowDto } from "./api.ts";

const REASONS: Readonly<Record<QueueReason, string>> = {
  new_issue: "Issue mới",
  new_comment: "Bình luận mới",
  edited: "Nội dung đã sửa",
  requested: "Dịch ngay",
};

export const reasonLabel = (reason: QueueReason): string => (Object.hasOwn(REASONS, reason) ? REASONS[reason] : REASONS.edited);

/** `repo#number`, hoặc "Issue" khi chưa biết repo/số. */
export const rowLabel = (row: Pick<QueueRowDto, "repo" | "number">): string => (row.repo !== null && row.number !== null ? `${row.repo}#${row.number}` : "Issue");

/** Dòng meta: `{repo}#{n} · {project} · {n} nội dung · {lý do}`. */
export function rowMeta(row: QueueRowDto): string {
  const parts = [rowLabel(row)];
  if (row.projectTitle !== null) parts.push(row.projectTitle);
  parts.push(`${row.itemCount} nội dung`, reasonLabel(row.reason));
  return parts.join(" · ");
}

export const attemptsText = (row: Pick<QueueRowDto, "attempts" | "maxAttempts">): string => `Đã thử ${row.attempts}/${row.maxAttempts} lần`;

/** "Thử lại lúc" chỉ cho job chờ đã lỗi tạm thời. */
export const isRetryWaiting = (row: Pick<QueueRowDto, "state" | "lastError">): boolean => row.state === "waiting" && row.lastError !== null;

export const retryAtText = (row: Pick<QueueRowDto, "nextAttemptAt">, now: Date): string =>
  row.nextAttemptAt !== null ? `Thử lại lúc ${formatTime(row.nextAttemptAt, now)}` : "Thử lại khi tới lượt";

export type ConfirmKind = "cancel" | "stop";
export const confirmKindOf = (row: Pick<QueueRowDto, "state">): ConfirmKind => (row.state === "running" ? "stop" : "cancel");

export function confirmCopy(kind: ConfirmKind, label: string): { readonly title: string; readonly body: string; readonly yes: string } {
  const tail = "App thôi tự dịch issue này cho tới khi bạn bấm “Theo dõi lại” trên trang issue.";
  return kind === "stop"
    ? { title: `Dừng dịch ${label}?`, body: `Phần đang dịch sẽ bị bỏ, cùng mọi việc dịch đang chờ của issue này. ${tail}`, yes: "Dừng dịch" }
    : { title: `Huỷ dịch ${label}?`, body: `Mọi việc dịch của issue này sẽ bị bỏ. ${tail}`, yes: "Huỷ dịch" };
}

export type RowErrorKind = ConfirmKind | "retry";
export const rowErrorText = (kind: RowErrorKind): string =>
  kind === "cancel" ? "Không huỷ được, hãy thử lại." : kind === "stop" ? "Không dừng được, hãy thử lại." : "Không gửi được yêu cầu dịch lại, hãy thử lại.";

export const groupHeading = (group: "running" | "waiting" | "failed", count: number): string =>
  `${group === "running" ? "Đang dịch" : group === "waiting" ? "Đang chờ" : "Lỗi"} (${count})`;

export const groupEmptyText = (group: "running" | "waiting" | "failed"): string =>
  group === "running" ? "Không có issue đang dịch." : group === "waiting" ? "Không có issue đang chờ." : "Không có job lỗi.";

export const isQueueEmpty = (q: { readonly running: readonly unknown[]; readonly waiting: readonly unknown[]; readonly failed: readonly unknown[] }): boolean =>
  q.running.length + q.waiting.length + q.failed.length === 0;

/** Dấu "đang tạm dừng" cạnh mục "Hàng đợi" trên sidebar. `null` khi chạy bình thường hoặc chưa có dữ liệu. */
export function pausedBadge(paused: boolean | null): NavBadge | null {
  return paused === true ? { tone: "neutral", testId: "nav-queue-paused", description: "Hàng đợi đang tạm dừng" } : null;
}
