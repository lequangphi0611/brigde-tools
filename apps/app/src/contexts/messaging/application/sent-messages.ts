import type { MessageLevel } from "../domain/message.ts";
import type { Person } from "../domain/recipients.ts";
import type { MessageRepository, StoredMessage, StoredTarget } from "./message-repository.port.ts";
import type { RecipientDirectory } from "./recipient-directory.port.ts";

/** Số tin mỗi trang của mục Đã gửi. */
export const SENT_PAGE_SIZE = 50;

export interface SentMessageView {
  readonly id: number;
  readonly level: MessageLevel;
  readonly body: string;
  readonly sentAt: string;
  /** Username người gửi; `null` khi tài khoản không còn. */
  readonly sentBy: string | null;
  readonly to: StoredTarget;
  readonly recipients: number;
  readonly read: number;
}

export function sentMessageView(m: StoredMessage, people: readonly Person[]): SentMessageView {
  return { id: m.id, level: m.level, body: m.body, sentAt: m.sentAt, sentBy: people.find((p) => p.userId === m.sentBy)?.username ?? null, to: m.to, recipients: m.recipients, read: m.read };
}

export interface RecipientView {
  readonly userId: number;
  readonly username: string | null;
  /** Bị khoá sau khi nhận tin: chưa đọc cũng không phải vì bỏ qua. */
  readonly locked: boolean;
  readonly read: boolean;
}

/** Mục Đã gửi của admin (223): tin của mọi admin, và ai đã đọc. Không có giờ đọc. */
export class SentMessages {
  constructor(private readonly deps: { messages: Pick<MessageRepository, "sent" | "find" | "recipientsOf">; directory: RecipientDirectory }) {}

  list(before: number | null): { readonly messages: readonly SentMessageView[]; readonly hasMore: boolean } {
    const found = this.deps.messages.sent(before, SENT_PAGE_SIZE + 1);
    const people = this.deps.directory.list();
    return { messages: found.slice(0, SENT_PAGE_SIZE).map((m) => sentMessageView(m, people)), hasMore: found.length > SENT_PAGE_SIZE };
  }

  /** `null` khi không có tin đó. */
  recipients(id: number): readonly RecipientView[] | null {
    if (this.deps.messages.find(id) === null) return null;
    const people = new Map(this.deps.directory.list().map((p) => [p.userId, p]));
    return this.deps.messages.recipientsOf(id).map(({ userId, read }) => {
      const person = people.get(userId);
      return { userId, username: person?.username ?? null, locked: person?.locked ?? false, read };
    });
  }
}
