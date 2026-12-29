import type { QuestionAnswer } from "./chat-question.ts";
import type { DateGuess } from "./date-guess.ts";
import type { DraftAiKind } from "./draft-ai-output.ts";
import type { DraftChange, TouchedEntry } from "./draft-operation.ts";
import type { VnDate } from "./vn-date.ts";
import { draftMinutesOf, type DraftEntry, type TicketSource } from "./worklog-draft.ts";

/** Hạn giữ tin chat (095 D-6): tin có `createdAt` cũ hơn 7 ngày bị xoá, kể cả trong luồng hiện hành. */
export const CHAT_RETENTION_DAYS = 7;
/** Độ dài tối đa của tin người dùng (code point, sau NFC + trim; 095 D-8, Câu hỏi 5). */
export const MAX_CHAT_MESSAGE_LENGTH = 2000;
/** Description rút gọn trong bảng trong chat (code point, chưa kể "…"). */
export const CHAT_TABLE_DESCRIPTION_LENGTH = 80;

/** Luồng chat (095 D-6): mỗi người tối đa một luồng mở; "Chat mới" đóng luồng hiện hành, không mở lại được. */
export interface ChatThread {
  readonly id: number;
  readonly ownerUserId: number;
  readonly createdAt: string;
  readonly closedAt: string | null;
}

export type ChatRole = "user" | "assistant";

/** Một dòng bị chạm trong bảng trong chat (ảnh chụp lúc trả lời). */
export interface ChatTableRow {
  readonly entryId: number;
  readonly date: VnDate;
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
  readonly change: DraftChange;
  readonly ticketSource: TicketSource | null;
}

/** Tổng của một ngày bị chạm: `loggedSeconds` chỉ có cho ngày đang xem khi đọc Jira được (ngày khác `null`, đường cắt). */
export interface ChatTableTotal {
  readonly date: VnDate;
  readonly draftMinutes: number;
  readonly loggedSeconds: number | null;
}

/** Bảng trong chat (095 D-8 bước 7): do code dựng, ảnh chụp lúc trả lời, không cập nhật về sau. */
export interface ChatTable {
  /** ISO UTC (= `createdAt` của tin AI). */
  readonly snapshotAt: string;
  readonly rows: readonly ChatTableRow[];
  readonly totals: readonly ChatTableTotal[];
}

/** Payload của tin AI. `answer` chỉ có ở tin câu hỏi (101 D-6); payload cũ (095) không có khoá này đọc thành `null`. */
export interface AssistantPayload {
  readonly kind: DraftAiKind;
  readonly focusDate: VnDate | null;
  readonly table: ChatTable | null;
  readonly answer: QuestionAnswer | null;
  /** (202) Các dòng lượt này đặt vào ngày đoán, theo ngày. Vắng = không có (kể cả tin từ trước 202). */
  readonly dateGuesses?: readonly DateGuess[];
}

export interface ChatMessage {
  readonly id: number;
  readonly threadId: number;
  readonly role: ChatRole;
  readonly text: string;
  /** ISO UTC. */
  readonly createdAt: string;
  /** Tin người dùng: `null`. */
  readonly payload: AssistantPayload | null;
}

/** Mốc xoá tin (095 D-6): tin có `createdAt` nhỏ hơn mốc này (cũ hơn 7 ngày) bị xoá. ISO UTC. */
export function chatCutoffOf(now: Date): string {
  return new Date(now.getTime() - CHAT_RETENTION_DAYS * 86_400_000).toISOString();
}

export type ChatTextParse = { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: "empty_message" | "message_too_long" };

/** Tin người dùng (095 D-8): NFC + trim, 1–2000 code point. */
export function parseChatText(raw: string): ChatTextParse {
  const text = raw.normalize("NFC").trim();
  if (text === "") return { ok: false, error: "empty_message" };
  return [...text].length > MAX_CHAT_MESSAGE_LENGTH ? { ok: false, error: "message_too_long" } : { ok: true, text };
}

/** Description rút gọn ≤ 80 code point + "…". */
export function shortDescriptionOf(description: string): string {
  const chars = [...description];
  return chars.length <= CHAT_TABLE_DESCRIPTION_LENGTH ? description : `${chars.slice(0, CHAT_TABLE_DESCRIPTION_LENGTH).join("")}…`;
}

/**
 * Dựng bảng trong chat (095 D-8 bước 7): mỗi dòng bị chạm (id thật), mỗi ngày bị chạm một dòng Tổng (phút nháp sau lượt; giây đã log chỉ
 * cho `boardDate` khi đọc Jira được). Thuần.
 */
export function chatTableOf(input: {
  readonly snapshotAt: string;
  readonly touched: readonly TouchedEntry[];
  readonly days: ReadonlyArray<{ readonly date: VnDate; readonly entries: readonly DraftEntry[] }>;
  readonly boardDate: VnDate;
  readonly boardLoggedSeconds: number | null;
}): ChatTable {
  return {
    snapshotAt: input.snapshotAt,
    rows: input.touched.map(({ change, entry }) => ({
      entryId: entry.id,
      date: entry.date,
      logTicket: entry.logTicket,
      workRef: entry.workRef,
      durationMinutes: entry.durationMinutes,
      description: shortDescriptionOf(entry.description),
      change,
      ticketSource: entry.ticketSource,
    })),
    totals: input.days.map((d) => ({ date: d.date, draftMinutes: draftMinutesOf(d.entries), loggedSeconds: d.date === input.boardDate ? input.boardLoggedSeconds : null })),
  };
}
