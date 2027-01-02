import type { ChangeSignals } from "../../../shared/ports/change-signals.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { InboxMessage, MessageRepository } from "./message-repository.port.ts";
import { MESSAGES_TOPIC } from "./messages-topic.ts";

/** Mục Tin nhắn hiện mọi tin chưa đọc và chừng này tin gần nhất. */
export const INBOX_LATEST = 100;

export interface MyMessagesDeps {
  readonly messages: Pick<MessageRepository, "inbox" | "unread" | "markSeen" | "markRead">;
  readonly unitOfWork: UnitOfWork;
  readonly signals: ChangeSignals;
}

/**
 * Tin của chính người gọi (223, ADR-0087), không gồm tin đã thu hồi (233). Chỉ báo cho các tab của họ khi có tin thật sự đổi sang đã đọc: báo cả khi không đổi thì một
 * trang gọi `seen` sau mỗi lần tải lại sẽ tự làm mình tải lại mãi.
 */
export class MyMessages {
  constructor(private readonly deps: MyMessagesDeps) {}

  list(userId: number): readonly InboxMessage[] {
    return this.deps.messages.inbox(userId, INBOX_LATEST);
  }

  unread(userId: number): { readonly count: number; readonly important: readonly InboxMessage[] } {
    return this.deps.messages.unread(userId);
  }

  /** Các tin đang hiện trong mục Tin nhắn. Chỉ tin Thông tin thành đã đọc; tin quan trọng phải qua `acknowledge`. */
  seen(userId: number, ids: readonly number[]): void {
    const changed = this.deps.unitOfWork.run(() => this.deps.messages.markSeen(userId, ids));
    if (changed > 0) this.deps.signals.signal([MESSAGES_TOPIC], { userId });
  }

  /**
   * Nút "Đã hiểu". `false` = không phải tin của người này. Tin vừa bị thu hồi vẫn là `true` dù không đổi gì (233): người bấm không làm sai,
   * trả lỗi thì họ bị ghi một lỗi thao tác ở trang Lỗi.
   */
  acknowledge(userId: number, id: number): boolean {
    const outcome = this.deps.unitOfWork.run(() => this.deps.messages.markRead(userId, id));
    if (outcome === "changed") this.deps.signals.signal([MESSAGES_TOPIC], { userId });
    return outcome !== "not_found";
  }
}
