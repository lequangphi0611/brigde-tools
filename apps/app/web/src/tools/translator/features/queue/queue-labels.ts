import { formatTime } from "../../../../shared/lib/format-time.ts";
import type { NavBadge } from "../../../../shared/router/tool-definition.ts";
import type { QueueKeySource, QueueReason, QueueRowDto } from "./api.ts";

const REASONS: Readonly<Record<QueueReason, string>> = {
  new_issue: "Issue mới",
  new_comment: "Bình luận mới",
  edited: "Nội dung đã sửa",
  requested: "Dịch ngay",
  catch_up: "Dịch bù",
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

/** (018) Dòng dưới danh sách Đang chờ; `null` khi không có bản dịch nào đang giữ. Không link: số này khác 0 cả khi không board nào đang tạm dừng. */
export const heldLine = (held: number | undefined): string | null =>
  held !== undefined && held > 0
    ? `Ngoài ra có ${held} bản dịch đang giữ vì board tạm dừng quét. App dịch khi board được quét lại, hoặc khi có người bấm Dịch ngay.`
    : null;

/** Dấu "đang tạm dừng" cạnh mục "Hàng đợi" trên sidebar. `null` khi chạy bình thường hoặc chưa có dữ liệu. */
export function pausedBadge(paused: boolean | null): NavBadge | null {
  return paused === true ? { tone: "neutral", testId: "nav-queue-paused", description: "Hàng đợi đang tạm dừng" } : null;
}

/** Dòng người yêu cầu của hàng (116 UI-2, `queue-row-requester`): `rule` = `data-key-rule`; `name` (in đậm) nối sau `prefix` khi có. */
export interface RequesterLine {
  readonly rule: "requester" | "app" | "none";
  readonly prefix: string;
  readonly name: string | null;
}

export function requesterLine(row: Pick<QueueRowDto, "requester">): RequesterLine {
  const r = row.requester;
  if (r === null) return { rule: "none", prefix: "Job của app (tự dịch)", name: null };
  if (r.name === null) return { rule: r.keyRule, prefix: `Yêu cầu bởi tài khoản không còn (#${r.userId})`, name: null };
  return { rule: r.keyRule, prefix: "Yêu cầu bởi ", name: r.name };
}

/** Nguồn key của hàng (116 UI-2, `queue-row-key-source`): `source` = `data-key-source`. */
export interface KeySourceLine {
  readonly source: QueueKeySource | "none";
  readonly text: string;
}

/** "Key chung của app" (luật `requester` chạy bằng key của app) khác "Key của app" (luật `app` hoặc job của app/poll). */
export function keySourceLine(row: Pick<QueueRowDto, "requester" | "keySource">): KeySourceLine {
  switch (row.keySource) {
    case null:
      return { source: "none", text: "Chưa chọn key" };
    case "cli":
      return { source: "cli", text: "Claude CLI" };
    case "user":
      return { source: "user", text: "Key riêng của người yêu cầu" };
    case "app":
      return { source: "app", text: row.requester?.keyRule === "requester" ? "Key chung của app" : "Key của app" };
  }
}
