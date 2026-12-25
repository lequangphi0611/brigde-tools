import { memoReason, partialFollowUp, WORKSPACE_REMOVED_REASON } from "./memo-labels.ts";
import type { Memo } from "./memo.ts";

/** Kết quả của một memo bằng lời (176 AC-22, AC-23), dùng chung với danh sách và trang đọc (177). Thuần. */

export const resultCopy = {
  done: "Memo đã tạo xong và được lưu.",
  noMessages: "Không có tin nào có chữ trong khoảng ngày này. Bridge Tools chưa gửi gì tới AI.",
  noMessagesShort: "Không có tin nào có chữ trong khoảng ngày này.",
  partialTitle: "Memo này chưa đủ",
  partialMissing: (missing: number, total: number) => `Không đọc được ${missing} trên ${total} channel. Memo không có tin nào của các channel đó.`,
  partialParts: "Đọc được mọi channel, nhưng có vài phần tin AI chưa tóm được.",
  partialShortMissing: (missing: number, total: number) => `Memo này chưa đủ: không đọc được ${missing} trên ${total} channel.`,
  partialShortParts: "Memo này chưa đủ: AI chưa tóm hết tin.",
  partialShortTooLarge: "Memo này chưa đủ: chưa ghép được các ý.",
  failedTitle: "Không có memo",
  failedShort: "Không tạo được memo.",
  cancelled: "Bạn đã huỷ memo này. Không có nội dung nào được giữ lại.",
  cancelledShort: "Bạn đã huỷ memo này.",
  removed: "Memo dừng vì admin đã gỡ một workspace trong memo này. Không có nội dung nào được giữ lại.",
  removedShort: "Memo dừng vì admin đã gỡ một workspace.",
  interruptedTitle: "Chưa có memo",
  interrupted: (canRerun: boolean) =>
    `Memo bị dừng giữa chừng, thường vì Bridge Tools tắt hoặc khởi động lại. App không tự chạy lại${canRerun ? "; cần thì bấm “Chạy lại”" : ""}.`,
  interruptedShort: "Chưa có memo: bị dừng giữa chừng.",
  keyLink: "Mở Key AI",
  readFailed: "Không đọc được",
  connect: "Kết nối Slack",
} as const;

export interface ResultLine {
  readonly message: string;
  readonly keyLink: boolean;
}

export interface ResultView {
  readonly variant: "plain" | "warning" | "error";
  readonly title: string | null;
  readonly lines: readonly ResultLine[];
  /** Câu một dòng của dạng thu gọn. */
  readonly summary: string;
}

const line = (message: string, keyLink = false): ResultLine => ({ message, keyLink });
const missingReads = (memo: Memo): number => memo.channels.filter((c) => c.read !== null && c.read !== "ok").length;

/** `canRerun`: nơi hiện có nút "Chạy lại" (khung memo); trang đọc không có (D-15). */
export function resultView(memo: Memo, { canRerun = true }: { readonly canRerun?: boolean } = {}): ResultView | null {
  const total = memo.channels.length;
  const plain = (message: string, summary: string): ResultView => ({ variant: "plain", title: null, lines: [line(message)], summary });
  switch (memo.status) {
    case "running":
      return null;
    case "done":
      return memo.ai.calls === 0 ? plain(resultCopy.noMessages, resultCopy.noMessagesShort) : plain(resultCopy.done, resultCopy.done);
    case "partial": {
      const missing = missingReads(memo);
      const lines: ResultLine[] = [];
      if (missing > 0) lines.push(line(resultCopy.partialMissing(missing, total)));
      if (memo.reason !== null) {
        const reason = memoReason(memo.reason);
        lines.push(line(reason.message, reason.link === "ai_key"));
        const follow = partialFollowUp(memo.reason);
        if (follow !== null) lines.push(line(follow));
      }
      if (lines.length === 0) lines.push(line(resultCopy.partialParts));
      const summary =
        missing > 0 ? resultCopy.partialShortMissing(missing, total) : memo.reason === "too_large" ? resultCopy.partialShortTooLarge : resultCopy.partialShortParts;
      return { variant: "warning", title: resultCopy.partialTitle, lines, summary };
    }
    case "failed": {
      const reason = memoReason(memo.reason);
      return { variant: "error", title: resultCopy.failedTitle, lines: [line(reason.message, reason.link === "ai_key")], summary: resultCopy.failedShort };
    }
    case "cancelled":
      return memo.reason === WORKSPACE_REMOVED_REASON ? plain(resultCopy.removed, resultCopy.removedShort) : plain(resultCopy.cancelled, resultCopy.cancelledShort);
    case "interrupted": {
      const rerunnable = canRerun && memo.channels.some((c) => !c.workspaceRemoved);
      return { variant: "warning", title: resultCopy.interruptedTitle, lines: [line(resultCopy.interrupted(rerunnable))], summary: resultCopy.interruptedShort };
    }
  }
}
