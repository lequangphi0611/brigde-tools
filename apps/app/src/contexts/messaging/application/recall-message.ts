import type { ChangeSignals } from "../../../shared/ports/change-signals.port.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { MessageRepository } from "./message-repository.port.ts";
import { MESSAGES_TOPIC } from "./messages-topic.ts";
import type { RecipientDirectory } from "./recipient-directory.port.ts";
import { sentMessageView, type SentMessageView } from "./sent-messages.ts";

export type RecallMessageResult = { readonly ok: true; readonly message: SentMessageView } | { readonly ok: false; readonly error: "actor_not_admin" | "message_not_found" };

export interface RecallMessageDeps {
  readonly messages: Pick<MessageRepository, "find" | "recall" | "recipientsOf">;
  readonly directory: RecipientDirectory;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly signals: ChangeSignals;
}

/**
 * Thu hồi tin đã gửi (233, ADR-0087 mục 8): admin nào cũng thu hồi được, áp cho mọi người nhận, không hoàn tác. Đọc lại người gọi trong
 * transaction như `SendMessage`. Chỉ lần thu hồi đầu tiên báo cho người nhận, kể cả người đã đọc vì mục Tin nhắn của họ cũng đổi.
 */
export class RecallMessage {
  constructor(private readonly deps: RecallMessageDeps) {}

  execute(actor: number, id: number): RecallMessageResult {
    const { messages, directory, unitOfWork, clock, signals } = this.deps;
    let toNotify: readonly number[] = [];
    const result = unitOfWork.run((): RecallMessageResult => {
      const people = directory.list();
      const caller = people.find((p) => p.userId === actor);
      if (!caller || !caller.isAdmin || caller.locked) return { ok: false, error: "actor_not_admin" };
      const changed = messages.recall(id, { by: actor, at: clock.now().toISOString() });
      const message = messages.find(id);
      if (!message) return { ok: false, error: "message_not_found" };
      if (changed) toNotify = messages.recipientsOf(id).map((r) => r.userId);
      return { ok: true, message: sentMessageView(message, people) };
    });
    for (const userId of toNotify) signals.signal([MESSAGES_TOPIC], { userId });
    return result;
  }
}
