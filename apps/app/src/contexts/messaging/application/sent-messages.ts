import type { MessageAbout, MessageLevel } from "../domain/message.ts";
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
  /** Đã thu hồi (233): lúc nào, và username người thu hồi (`null` khi tài khoản không còn). `null` = chưa thu hồi. */
  readonly recalled: { readonly at: string; readonly by: string | null } | null;
  /** Việc tin nói tới (234). */
  readonly about: MessageAbout | null;
}

export function sentMessageView(m: StoredMessage, people: readonly Person[]): SentMessageView {
  const usernameOf = (userId: number): string | null => people.find((p) => p.userId === userId)?.username ?? null;
  const recalled = m.recalled && { at: m.recalled.at, by: usernameOf(m.recalled.by) };
  return { id: m.id, level: m.level, body: m.body, sentAt: m.sentAt, sentBy: usernameOf(m.sentBy), to: m.to, recipients: m.recipients, read: m.read, recalled, about: m.about };
}

export interface RecipientView {
  readonly userId: number;
  readonly username: string | null;
  /** Bị khoá sau khi nhận tin: chưa đọc cũng không phải vì bỏ qua. */
  readonly locked: boolean;
  readonly read: boolean;
}

/** Mục Đã gửi của admin (223): tin của mọi admin, kể cả tin đã thu hồi (233), và ai đã đọc. Không có giờ đọc. */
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
