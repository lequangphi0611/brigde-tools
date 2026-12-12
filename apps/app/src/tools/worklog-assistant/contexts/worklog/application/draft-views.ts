import type { QuestionAnswer } from "../domain/chat-question.ts";
import type { ChatMessage, ChatTable } from "../domain/chat-thread.ts";
import type { DraftAiKind } from "../domain/draft-ai-output.ts";
import { vnTimeOf, type VnDate } from "../domain/vn-date.ts";
import type { DraftEntry, TicketSource } from "../domain/worklog-draft.ts";

/** Dòng nháp gửi trình duyệt (095 D-11): không bao giờ có `aiOrigin`, chỉ `fromAi`. */
export interface DraftEntryView {
  readonly id: number;
  readonly date: VnDate;
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
  readonly ticketSource: TicketSource | null;
  readonly fromAi: boolean;
}

/** Nháp một ngày gửi trình duyệt (`GET /drafts`, `PUT /drafts/:date`). */
export interface DraftDayView {
  readonly date: VnDate;
  /** Hôm nay theo giờ VN của server. */
  readonly today: VnDate;
  readonly version: number;
  readonly entries: readonly DraftEntryView[];
}

export function draftEntryViewOf(e: DraftEntry): DraftEntryView {
  return { id: e.id, date: e.date, logTicket: e.logTicket, workRef: e.workRef, durationMinutes: e.durationMinutes, description: e.description, ticketSource: e.ticketSource, fromAi: e.aiOrigin !== null };
}

/**
 * Tin chat gửi trình duyệt (095 D-11). Tin AI có `kind`, `focusDate`, `table` khi có bảng trong chat, `answer` khi là câu hỏi (101 D-7: chỉ
 * mã, khoảng, bảng worklog đã log; địa chỉ Jira chỉ trong `issueUrl`).
 */
export interface ChatMessageView {
  readonly id: number;
  readonly role: "user" | "assistant";
  readonly text: string;
  /** ISO UTC. */
  readonly createdAt: string;
  /** `HH:mm` giờ VN, server tính. */
  readonly createdTime: string;
  readonly kind?: DraftAiKind;
  readonly focusDate?: VnDate | null;
  readonly table?: ChatTable;
  readonly answer?: QuestionAnswer;
}

export function chatMessageViewOf(m: ChatMessage): ChatMessageView {
  const base = { id: m.id, role: m.role, text: m.text, createdAt: m.createdAt, createdTime: vnTimeOf(new Date(m.createdAt)) };
  if (m.payload === null) return base;
  return {
    ...base,
    kind: m.payload.kind,
    focusDate: m.payload.focusDate,
    ...(m.payload.table !== null ? { table: m.payload.table } : {}),
    ...(m.payload.answer !== null ? { answer: m.payload.answer } : {}),
  };
}
