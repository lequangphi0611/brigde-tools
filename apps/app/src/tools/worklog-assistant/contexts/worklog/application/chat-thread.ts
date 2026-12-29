import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { chatCutoffOf } from "../domain/chat-thread.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import type { ChatRepository } from "./chat-repository.port.ts";
import type { AiCredentialReason, DraftAssistantAi } from "./draft-assistant-ai.port.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import { chatMessageViewOf, openGuessesOf, type ChatMessageView } from "./draft-views.ts";

export interface ChatDeps {
  readonly chats: ChatRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** `GET /chat` (095 D-11). */
export interface ChatView {
  readonly ai: "ready" | AiCredentialReason;
  readonly ruleSet: { readonly ruleSetId: number; readonly version: number } | null;
  /** Tin của luồng hiện hành, cũ → mới. */
  readonly messages: readonly ChatMessageView[];
}

/** Dọn lười tin quá 7 ngày và luồng đóng rỗng (095 D-6): đầu mỗi `GetChat`, `SendChatMessage`, `StartNewChat`. Không đụng nháp. */
export function purgeExpiredChat(chats: ChatRepository, now: Date): void {
  chats.deleteExpired(chatCutoffOf(now));
}

/** Đọc luồng chat hiện hành của chính người gọi + trạng thái key AI + bộ rule đang dùng (095 D-11). Lời báo ngày đoán (202) so với nháp hiện tại. Không gọi AI, không đọc Jira. */
export class GetChat {
  constructor(private readonly deps: ChatDeps & { readonly drafts: Pick<DraftRepository, "entriesOfDates">; readonly ai: Pick<DraftAssistantAi, "status">; readonly rules: ActiveRuleSetReader }) {}

  read(userId: number): ChatView {
    const ai = this.deps.ai.status(userId);
    const rs = this.deps.rules.current(userId);
    const messages = this.deps.unitOfWork.run(() => {
      purgeExpiredChat(this.deps.chats, this.deps.clock.now());
      const thread = this.deps.chats.openThread(userId);
      const found = thread === null ? [] : this.deps.chats.messagesOf(thread.id);
      const guessDates = found.flatMap((m) => m.payload?.dateGuesses?.map((g) => g.date) ?? []);
      const open = openGuessesOf(this.deps.drafts.entriesOfDates(userId, guessDates));
      return found.map((m) => chatMessageViewOf(m, open));
    });
    return { ai, ruleSet: rs === null ? null : { ruleSetId: rs.ruleSetId, version: rs.version }, messages };
  }
}

/** "Chat mới" (095 D-6): đóng luồng hiện hành (không mở lại được); không có luồng mở cũng thành công. Nháp giữ nguyên. */
export class StartNewChat {
  constructor(private readonly deps: ChatDeps) {}

  start(userId: number): { readonly messages: readonly ChatMessageView[] } {
    this.deps.unitOfWork.run(() => {
      const now = this.deps.clock.now();
      purgeExpiredChat(this.deps.chats, now);
      this.deps.chats.closeOpenThread(userId, now.toISOString());
    });
    return { messages: [] };
  }
}
