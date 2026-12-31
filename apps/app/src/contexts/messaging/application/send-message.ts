import type { ChangeSignals } from "../../../shared/ports/change-signals.port.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { checkBody, type MessageAbout, type MessageLevel } from "../domain/message.ts";
import { canReceive, resolveRecipients, usesTool, type MessageTarget, type SkippedRecipient } from "../domain/recipients.ts";
import type { MessageRepository } from "./message-repository.port.ts";
import { MESSAGES_TOPIC } from "./messages-topic.ts";
import type { RecipientDirectory } from "./recipient-directory.port.ts";
import { sentMessageView, type SentMessageView } from "./sent-messages.ts";

export interface SendMessageInput {
  readonly to: MessageTarget;
  readonly level: MessageLevel;
  readonly body: string;
  /** Việc tin nói tới (234); vắng = tin thường. */
  readonly about?: MessageAbout | undefined;
}

export type SendMessageError = "body_required" | "body_too_long" | "unknown_tool" | "actor_not_admin" | "no_recipients";

export type SendMessageResult =
  | { readonly ok: true; readonly message: SentMessageView; readonly skipped: readonly SkippedRecipient[] }
  | { readonly ok: false; readonly error: SendMessageError };

export interface SendMessageDeps {
  readonly messages: MessageRepository;
  readonly directory: RecipientDirectory;
  /** Id tool chọn được làm nhóm nhận, theo thứ tự danh mục (nền tảng khai, context nhận như dữ liệu). */
  readonly tools: readonly string[];
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly signals: ChangeSignals;
}

/**
 * Gửi tin (223, ADR-0087): đọc lại người gửi, chốt người nhận và ghi trong một `UnitOfWork`. Không có tin nào được tạo khi không còn ai
 * nhận. Xong transaction mới báo cho từng người nhận.
 */
export class SendMessage {
  constructor(private readonly deps: SendMessageDeps) {}

  execute(actor: number, input: SendMessageInput): SendMessageResult {
    const { messages, directory, tools, unitOfWork, clock, signals } = this.deps;
    const checked = checkBody(input.body);
    if (!checked.ok) return checked;
    const { to } = input;
    if (to.kind === "tool" && !tools.includes(to.tool)) return { ok: false, error: "unknown_tool" };
    let recipientIds: readonly number[] = [];
    const result = unitOfWork.run((): SendMessageResult => {
      const people = directory.list();
      const sender = people.find((p) => p.userId === actor);
      if (!sender || !sender.isAdmin || sender.locked) return { ok: false, error: "actor_not_admin" };
      const { userIds, skipped } = resolveRecipients(to, people, actor);
      if (userIds.length === 0) return { ok: false, error: "no_recipients" };
      const message = { sentBy: actor, sentAt: clock.now().toISOString(), level: input.level, to: to.kind === "tool" ? to : { kind: to.kind }, body: checked.body, about: input.about ?? null };
      const id = messages.add(message, userIds);
      recipientIds = userIds;
      return { ok: true, message: sentMessageView({ ...message, id, recipients: userIds.length, read: 0, recalled: null }, people), skipped };
    });
    for (const userId of recipientIds) signals.signal([MESSAGES_TOPIC], { userId });
    return result;
  }
}

export interface AudiencesView {
  /** Mọi người gửi được lúc này; cũng là nhóm "Tất cả". */
  readonly people: readonly { readonly userId: number; readonly username: string }[];
  /** Mỗi tool và những ai trong `people` được cấp tool đó; có thể rỗng. */
  readonly tools: readonly { readonly tool: string; readonly userIds: readonly number[] }[];
}

/** Ai chọn được làm người nhận, dưới mắt người sắp gửi (223). Dùng chung luật với `SendMessage`. */
export class ListAudiences {
  constructor(private readonly deps: Pick<SendMessageDeps, "directory" | "tools">) {}

  execute(actor: number): AudiencesView {
    const people = this.deps.directory.list().filter((p) => canReceive(p, actor));
    return {
      people: people.map((p) => ({ userId: p.userId, username: p.username })),
      tools: this.deps.tools.map((tool) => ({ tool, userIds: people.filter((p) => usesTool(p, tool)).map((p) => p.userId) })),
    };
  }
}
