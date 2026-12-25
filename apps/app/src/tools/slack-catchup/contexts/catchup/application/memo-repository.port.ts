import type { ChannelReadStatus, MemoStatus, MessageRef } from "../domain/memo-run.ts";
import type { CatchupMemo, MemoMention } from "./merge-memo.ts";
import type { MemoAiCallStat } from "./memo-ai-calls.ts";
import type { ChannelSummary } from "./summarize-channel.ts";

/** Channel của memo, chụp lúc bắt đầu: workspace có thể bị gỡ hay đổi tên về sau mà memo vẫn đọc được. */
export interface MemoChannel {
  /** `ch1`…`ch5`, theo thứ tự người dùng chọn. */
  readonly label: string;
  readonly workspaceId: number;
  readonly workspaceName: string;
  /** Host để dựng link tin gốc (177). */
  readonly workspaceHost: string;
  readonly channelId: string;
  readonly name: string;
  readonly isPrivate: boolean;
}

/** Kết quả của một channel: ý, phán quyết, độ phủ và chỗ của tin được dẫn. **Không** có chữ của tin gốc hay người viết. */
export interface MemoChannelNotes {
  readonly read: ChannelReadStatus;
  /** Số đếm của phần đọc Slack; `null` khi không đọc được. */
  readonly counts: {
    readonly messages: number;
    readonly threadsRead: number;
    readonly threadsSkipped: number;
    readonly oldThreads: number;
    readonly lookbackDays: number;
    readonly lookbackNeededDays: number;
    /** Tin không có chữ (177 AC-22). Memo lưu trước khi có số này không có trường. */
    readonly messagesWithoutText?: number | null;
  } | null;
  readonly summary: ChannelSummary | null;
  readonly messages: readonly MessageRef[];
}

/** Memo gộp. Ý nằm ở `MemoChannelNotes.summary`; ở đây chỉ có mã ý (`ch1-p3`). */
export interface MemoContent extends Pick<CatchupMemo, "status" | "reason" | "items" | "duplicates" | "invalidCodes" | "droppedItems" | "model"> {
  readonly droppedPoints: readonly string[];
  readonly waitingMoved: readonly string[];
  readonly mentions: readonly MemoMention[];
}

export interface NewMemo {
  readonly userId: number;
  /** YYYY-MM-DD giờ VN, gồm cả hai ngày. */
  readonly from: string;
  readonly to: string;
  readonly callNames: readonly string[];
  readonly channels: readonly MemoChannel[];
  readonly createdAt: string;
}

/** Một memo, chưa kèm nội dung (`resultOf` đọc nội dung). */
export interface MemoRecord extends NewMemo {
  readonly id: number;
  readonly status: MemoStatus;
  readonly reason: string | null;
  readonly finishedAt: string | null;
  /** Đọc từng channel ra sao, cùng thứ tự `channels`; `null` khi chưa có kết quả. */
  readonly reads: readonly (ChannelReadStatus | null)[];
  /** Cộng mọi request; token `null` khi gateway không báo ở lần nào. */
  readonly ai: { readonly calls: number; readonly inputTokens: number | null; readonly outputTokens: number | null };
}

export interface MemoResult {
  readonly status: "done" | "partial" | "failed";
  readonly reason: string | null;
  readonly finishedAt: string;
  readonly content: MemoContent | null;
  /** Cùng thứ tự `NewMemo.channels`; rỗng khi lỗi trước khi có kết quả. */
  readonly channels: readonly MemoChannelNotes[];
}

/** Nội dung đã lưu của một memo (177). Mọi phần `null` khi memo không có kết quả: đang chạy, đã huỷ, gián đoạn. */
export interface StoredMemoResult {
  readonly content: MemoContent | null;
  /** Cùng thứ tự `MemoRecord.channels`. */
  readonly channels: readonly (MemoChannelNotes | null)[];
}

/** Kho memo (176, 177). Đồng bộ; gọi trong `UnitOfWork.run`. Mỗi lúc cả app chỉ có một memo `running`. */
export interface MemoRepository {
  /** Thêm memo `running`, trả id. Ném khi đã có memo `running`. */
  create(memo: NewMemo): number;
  /** Ghi kết quả, chỉ khi memo còn `running`. `false` = không đổi gì. */
  finish(id: number, result: MemoResult): boolean;
  /** Kết thúc không kết quả, chỉ khi memo còn `running`; `reason` khi không phải do chủ memo. `false` = không đổi gì. */
  close(id: number, status: "cancelled" | "interrupted", at: string, reason?: string): boolean;
  /** Mọi memo còn `running` → `interrupted`; trả số memo đã đổi. */
  interruptRunning(at: string): number;
  /** Lưu số đo gọi AI của memo. Memo đã bị xoá thì không ghi gì. */
  addAiCalls(id: number, calls: readonly MemoAiCallStat[]): void;
  /** Memo của người này; của người khác → `null`. */
  of(userId: number, id: number): MemoRecord | null;
  /** Memo mới nhất của người này, mọi trạng thái. */
  latestOf(userId: number): MemoRecord | null;
  /** Mọi memo của người này, mới nhất trước. */
  listOf(userId: number): readonly MemoRecord[];
  /** Nội dung memo của người này; không có memo, hoặc của người khác → `null`. */
  resultOf(userId: number, id: number): StoredMemoResult | null;
  /**
   * Xoá hẳn memo của người này: nội dung, channel và số đo gọi AI, chữ cũ trong `app.db` bị ghi đè. `false` = không có memo, hoặc của
   * người khác. Không kiểm memo có đang chạy không: việc của người gọi.
   */
  remove(userId: number, id: number): boolean;
}
