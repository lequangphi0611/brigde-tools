import type { ChannelTranscript } from "./channel-transcript.ts";

/** Một lần tạo memo (176): trạng thái và kết luận. Thuần. */

/**
 * `running` đang chạy; `done` đủ mọi phần; `partial` có memo hoặc có ý nhưng thiếu một phần; `failed` không có gì để đọc; `cancelled` người
 * dùng huỷ (không giữ nội dung); `interrupted` app tắt giữa chừng.
 */
export const MEMO_STATUSES = ["running", "done", "partial", "failed", "cancelled", "interrupted"] as const;
export type MemoStatus = (typeof MEMO_STATUSES)[number];

/** Đọc một channel từ Slack ra sao; khác `ok` thì channel đó không có trong memo. */
export type ChannelReadStatus =
  | "ok"
  | "not_connected"
  | "needs_reentry"
  | "workspace_not_found"
  | "slack_unreachable"
  | "slack_error"
  | "slack_rate_limited"
  /** Hết trần thời gian đọc Slack của memo khi đang đọc channel này, hoặc trước khi tới lượt nó. */
  | "timeout"
  | "too_many_messages";

export interface MemoOutcomeInput {
  readonly reads: readonly ChannelReadStatus[];
  /** Bước tóm của các channel đọc được. */
  readonly summaries: ReadonlyArray<{ readonly status: "done" | "partial" | "stopped"; readonly stopReason: string | null; readonly points: number }>;
  readonly merge: { readonly status: "done" | "skipped" | "too_large" | "failed" | "stopped"; readonly reason: string | null };
}

export interface MemoOutcome {
  readonly status: "done" | "partial" | "failed";
  /** Mã lý do khi không `done`; `null` khi chỉ thiếu vài channel hay vài phần (xem từng channel). */
  readonly reason: string | null;
}

/** Kết luận của lần chạy: không đọc được channel nào, hoặc AI không ra ý nào vì lỗi, là `failed`; có ý thì dù gộp hỏng vẫn đọc được (`partial`). */
export function memoOutcome({ reads, summaries, merge }: MemoOutcomeInput): MemoOutcome {
  if (!reads.includes("ok")) return { status: "failed", reason: "no_channel_read" };
  const stopReason = summaries.find((s) => s.stopReason !== null)?.stopReason ?? null;
  const allSummarized = summaries.every((s) => s.status === "done");
  if (!allSummarized && summaries.every((s) => s.points === 0)) return { status: "failed", reason: stopReason ?? "summary_failed" };
  const merged = merge.status === "done" || merge.status === "skipped";
  if (allSummarized && merged && reads.every((r) => r === "ok")) return { status: "done", reason: null };
  return { status: "partial", reason: stopReason ?? (merge.status === "too_large" ? "too_large" : merge.reason) };
}

/** Chỗ của một tin trên Slack, đủ để dựng link và ngày (177). Không có chữ hay người viết. */
export interface MessageRef {
  /** Mã tin `m<n>` trong channel đó. */
  readonly code: string;
  readonly ts: string;
  /** `ts` của tin mở thread khi tin là trả lời; còn lại `null`. */
  readonly threadTs: string | null;
}

/** Chỗ của các tin được dẫn (`codes`), theo thứ tự trong channel. Phần duy nhất của bản ghi được lưu. */
export function messageRefs(transcript: ChannelTranscript, codes: ReadonlySet<string>): readonly MessageRef[] {
  return transcript.items
    .flatMap((item): readonly MessageRef[] =>
      item.kind === "message"
        ? [{ code: item.message.code, ts: item.message.ts, threadTs: null }]
        : [{ code: item.root.code, ts: item.root.ts, threadTs: null }, ...item.replies.map((r) => ({ code: r.code, ts: r.ts, threadTs: item.root.ts }))],
    )
    .filter((ref) => codes.has(ref.code));
}
