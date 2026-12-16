import { formatWorklogDuration } from "../day/index.ts";
import type { AiFailReason, AnswerLink, ChatDto, ChatMessageDto, ChatTableRowDto, ChatTableTotalDto, CredentialReason, LoggedRowDto, LoggedTableDto, TurnError } from "./api.ts";
import { copy } from "./chat-copy.ts";

/** Logic thuần của khung chat (095 D-12, UI-3, UI-5). */

export const MAX_CHAT_LENGTH = 2000;

/** Lý do của Notice key AI phía trên ô soạn (073 D-10): bốn lý do của `GET /chat` + hai lỗi lượt 502 cùng dạng Notice có nút. */
export type AiNoticeReason = CredentialReason | "key_rejected" | "access_denied";

export interface AiNoticeView {
  readonly reason: AiNoticeReason;
  readonly title: string;
  readonly body: string;
  /** Có nút "Mở trang Key AI" (`/account/ai-key`): lỗi phía key của người dùng; `base_url_*` là lỗi cấu hình app → "báo admin", không nút. */
  readonly keyLink: boolean;
}

export function aiNoticeView(reason: AiNoticeReason): AiNoticeView {
  const text = copy.aiNotice[reason];
  return { reason, title: text.title, body: text.body, keyLink: reason !== "base_url_not_set" && reason !== "base_url_needs_reentry" };
}

/** Code point của chữ trong ô soạn (server đếm code point sau NFC + trim). */
export const charCount = (text: string): number => [...text].length;

export interface CountView {
  readonly count: number;
  readonly over: boolean;
  readonly text: string;
}

export function countView(text: string): CountView {
  const count = charCount(text);
  return { count, over: count > MAX_CHAT_LENGTH, text: copy.composer.count(count, MAX_CHAT_LENGTH) };
}

export interface SendState {
  /** `ai` của `GET /chat` (hoặc `ai_unavailable` vừa nhận); `null` khi chưa tải xong. */
  readonly ai: ChatDto["ai"] | null;
  readonly pending: boolean;
  readonly boardDirty: boolean;
  /** Ngày của bảng đã biết (gửi kèm `boardDate`). */
  readonly hasBoardDate: boolean;
  readonly text: string;
}

/** "Gửi" bật khi: AI sẵn sàng, không chờ lượt, bảng nháp sạch, biết ngày của bảng, chữ (sau trim) 1–2000 ký tự. */
export function canSend(s: SendState): boolean {
  if (s.ai !== "ready" || s.pending || s.boardDirty || !s.hasBoardDate) return false;
  const trimmed = s.text.normalize("NFC").trim();
  return trimmed !== "" && charCount(s.text) <= MAX_CHAT_LENGTH;
}

/** Ô soạn bị khoá (khác "Gửi" vô hiệu): AI không sẵn sàng hoặc đang chờ lượt. */
export function composerLocked(ai: ChatDto["ai"] | null, pending: boolean): boolean {
  return ai !== "ready" || pending;
}

/** `dd/MM` của ngày `YYYY-MM-DD`. */
export function ddmm(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

export type TurnErrorView =
  | { readonly kind: "notice"; readonly reason: AiNoticeReason }
  | { readonly kind: "error"; readonly error: string; readonly reason?: AiFailReason; readonly text: string };

const AI_FAIL_TEXT: Readonly<Record<Exclude<AiFailReason, "key_rejected" | "access_denied">, string>> = {
  timeout: copy.turnError.timeout,
  rate_limited: copy.turnError.rate_limited,
  unreachable: copy.turnError.unreachable,
  bad_output: copy.turnError.bad_output,
  failed: copy.turnError.failed,
  aborted: copy.turnError.aborted,
};

/** Lỗi lượt → Notice key AI (key bị từ chối/không quyền, AI không sẵn sàng) hoặc câu lỗi dưới ô soạn theo mã (UI-3). */
export function turnErrorView(f: TurnError): TurnErrorView {
  const t = copy.turnError;
  switch (f.error) {
    case "ai_unavailable":
      return { kind: "notice", reason: f.reason };
    case "ai_failed":
      if (f.reason === "key_rejected" || f.reason === "access_denied") return { kind: "notice", reason: f.reason };
      return { kind: "error", error: f.error, reason: f.reason, text: AI_FAIL_TEXT[f.reason] };
    case "future_date":
      return { kind: "error", error: f.error, text: t.futureDate(f.dates.map(ddmm).join(", ")) };
    case "too_many_entries":
      return { kind: "error", error: f.error, text: t.tooManyEntries(ddmm(f.date), f.max) };
    case "draft_changed":
      return { kind: "error", error: f.error, text: t.draftChanged };
    case "turn_in_progress":
      return { kind: "error", error: f.error, text: t.turnInProgress };
    case "batch_in_progress":
      return { kind: "error", error: f.error, text: t.batchInProgress };
    case "message_too_long":
      return { kind: "error", error: f.error, text: t.messageTooLong(f.max) };
    case "invalid_date":
      return { kind: "error", error: f.error, text: t.invalidDate };
    case "app_error":
      return { kind: "error", error: f.error, text: t.appError };
  }
}

/**
 * Chữ hiện của tin AI: server đã thay chữ AI bằng câu cố định cho `off_topic`/`log_request` và bằng câu trả lời của code cho `question`
 * (101); web hiện nguyên văn (chữ thuần).
 */
export function messageMeta(m: ChatMessageDto): string {
  return m.role === "user" ? copy.chat.metaUser(m.createdTime) : copy.chat.metaAi(m.createdTime);
}

export interface TableRowView {
  readonly date: string;
  readonly ticket: string;
  readonly outside: boolean;
  readonly ref: string;
  /** `null` = "Thiếu giờ". */
  readonly duration: string | null;
  readonly description: string;
  readonly status: string;
  /** Phần muted ngoài ô trạng thái ("· mới" / "· đã sửa"), không có cho dòng đã xoá. */
  readonly suffix: string | null;
}

export function tableRowView(row: ChatTableRowDto): TableRowView {
  const t = copy.table;
  return {
    date: ddmm(row.date),
    ticket: row.logTicket ?? t.empty,
    outside: row.ticketSource === "outside",
    ref: row.workRef ?? t.empty,
    duration: row.durationMinutes === null ? null : formatWorklogDuration(row.durationMinutes * 60),
    description: row.description,
    status: row.change === "deleted" ? t.statusDeleted : t.statusDraft,
    suffix: row.change === "added" ? t.suffixAdded : row.change === "updated" ? t.suffixUpdated : null,
  };
}

/** Dòng Tổng của một ngày trong bảng trong chat (ảnh chụp). */
export function tableTotalText(total: ChatTableTotalDto): string {
  const draft = total.draftMinutes * 60;
  if (total.loggedSeconds === null) return copy.table.totalNoLogged(ddmm(total.date), formatWorklogDuration(draft));
  return copy.table.total(ddmm(total.date), formatWorklogDuration(total.loggedSeconds + draft), formatWorklogDuration(total.loggedSeconds), formatWorklogDuration(draft));
}

/** Ngày mà "Xem nháp hiện tại" mở: `focusDate` của tin, không có thì ngày của dòng Tổng đầu tiên. */
export function openDraftDate(m: ChatMessageDto): string | null {
  return m.focusDate ?? m.table?.totals[0]?.date ?? null;
}

// ---- 101: câu trả lời câu hỏi ----

/** Đích của link câu trả lời (101 UI-3): trang nội bộ, cùng tab. `jira_connection` = đích của `worklog-board-connect-link`. */
export type AnswerLinkTo = "/worklog-assistant/rules" | "/worklog-assistant" | "/worklog-assistant/calendar";

const ANSWER_LINK_TO: Readonly<Record<AnswerLink, AnswerLinkTo>> = {
  rules: "/worklog-assistant/rules",
  jira_connection: "/worklog-assistant",
  calendar: "/worklog-assistant/calendar",
};

export interface AnswerLinkView {
  readonly link: AnswerLink;
  readonly label: string;
  readonly to: AnswerLinkTo;
}

/** Link → nhãn + đích; `null` → không có link. */
export function answerLinkView(link: AnswerLink | null): AnswerLinkView | null {
  return link === null ? null : { link, label: copy.answerLink[link], to: ANSWER_LINK_TO[link] };
}

export interface LoggedRowView {
  readonly date: string;
  readonly start: string;
  readonly ticket: string;
  readonly duration: string;
  readonly summary: string;
  /** Description worklog (113): `null` = dòng không có phần tử description. */
  readonly description: string | null;
  readonly status: string;
}

export function loggedRowView(row: LoggedRowDto): LoggedRowView {
  const t = copy.logged;
  return { date: ddmm(row.date), start: row.startTime, ticket: row.issueKey, duration: formatWorklogDuration(row.seconds), summary: row.issueSummary ?? t.empty, description: row.description ?? null, status: t.status };
}

/** Dòng Tổng của bảng worklog đã log: tổng (mọi worklog sau lọc, server tính) qua `formatWorklogDuration`. */
export function loggedTotalText(table: LoggedTableDto): string {
  return copy.logged.total(formatWorklogDuration(table.totalSeconds), table.count);
}

/** Ghi chú bảng cắt ở chân bảng: chỉ khi `shown < count`. */
export function loggedTruncatedText(table: LoggedTableDto): string | null {
  return table.shown < table.count ? copy.logged.truncated(table.shown, table.count) : null;
}
