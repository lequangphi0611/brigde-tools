import type { MessageAbout, MessageLevel } from "../domain/message.ts";

/** Nhóm nhận đã lưu: chỉ để hiện lại, người nhận thật nằm ở từng hàng người nhận. */
export type StoredTarget = { readonly kind: "people" | "everyone" } | { readonly kind: "tool"; readonly tool: string };

export interface NewMessage {
  readonly sentBy: number;
  /** ISO UTC từ `Clock`. */
  readonly sentAt: string;
  readonly level: MessageLevel;
  readonly to: StoredTarget;
  readonly body: string;
  /** Việc tin nói tới (234); `null` = tin thường. Người nhận không thấy. */
  readonly about: MessageAbout | null;
}

/** Lần thu hồi (233): tin thôi hiện với mọi người nhận, không hoàn tác. */
export interface Recall {
  readonly by: number;
  /** ISO UTC từ `Clock`. */
  readonly at: string;
}

export interface StoredMessage extends NewMessage {
  readonly id: number;
  /** Số người nhận, và số người đã đọc. */
  readonly recipients: number;
  readonly read: number;
  /** `null` = chưa thu hồi. */
  readonly recalled: Recall | null;
}

/** Một tin dưới mắt người nhận: không người gửi, không người nhận khác. */
export interface InboxMessage {
  readonly id: number;
  readonly level: MessageLevel;
  readonly body: string;
  readonly sentAt: string;
  readonly read: boolean;
}

/** Một tin có kèm việc nó nói tới (234), cùng những người đã nhận. */
export interface MessageAboutSomething extends Pick<StoredMessage, "id" | "sentAt" | "sentBy"> {
  readonly about: MessageAbout;
  readonly recipientIds: readonly number[];
}

/**
 * Port: tin nhắn và người nhận (223, ADR-0087). Đồng bộ (SQLite). Không lưu giờ đọc. Tin đã thu hồi (233) không có trong `inbox`, `unread` và
 * không ai chuyển nó sang đã đọc được nữa; `find`, `sent`, `recipientsOf` vẫn trả.
 */
export interface MessageRepository {
  /** Thêm tin và một hàng cho mỗi người nhận (id không trùng), trả id tin. Gọi trong `UnitOfWork.run`. */
  add(message: NewMessage, recipientIds: readonly number[]): number;
  find(id: number): StoredMessage | null;
  /** Tin đã gửi, mới nhất trước; `before` = chỉ tin có id nhỏ hơn. */
  sent(before: number | null, limit: number): StoredMessage[];
  /** Người nhận của một tin, theo `userId`. Không có tin → rỗng. */
  recipientsOf(id: number): { readonly userId: number; readonly read: boolean }[];
  /** Tin có kèm việc, gửi từ `since` (ISO UTC), chưa thu hồi; mới nhất trước. */
  aboutSince(since: string): MessageAboutSomething[];
  /** Thu hồi tin. `false` = không có tin, hoặc đã thu hồi từ trước (giữ người và giờ của lần đầu). Gọi trong `UnitOfWork.run`. */
  recall(id: number, recall: Recall): boolean;
  /** Mọi tin chưa đọc và `latest` tin gần nhất của một người, mới nhất trước. */
  inbox(userId: number, latest: number): InboxMessage[];
  /** Số tin chưa đọc cả hai mức, và mọi tin quan trọng chưa đọc, mới nhất trước. */
  unread(userId: number): { readonly count: number; readonly important: InboxMessage[] };
  /** Đánh dấu đã đọc các tin `info` của người này; tin quan trọng và id không phải của họ bị bỏ qua. Trả số tin vừa đổi. Gọi trong `UnitOfWork.run`. */
  markSeen(userId: number, ids: readonly number[]): number;
  /** Đánh dấu đã đọc một tin ở bất kỳ mức nào. `unchanged` = đã đọc từ trước, hoặc tin đã bị thu hồi. Gọi trong `UnitOfWork.run`. */
  markRead(userId: number, id: number): "changed" | "unchanged" | "not_found";
}
