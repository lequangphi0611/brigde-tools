import type { LoggedRow, LoggedTable, QuestionAnswer } from "../domain/chat-question.ts";
import type { DateGuess } from "../domain/date-guess.ts";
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
  /** (202) Chỉ có khi ngày của dòng là ngày đoán chưa ai xác nhận. */
  readonly dateGuessed?: true;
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
  return { id: e.id, date: e.date, logTicket: e.logTicket, workRef: e.workRef, durationMinutes: e.durationMinutes, description: e.description, ticketSource: e.ticketSource, fromAi: e.aiOrigin !== null, ...(e.dateGuessed ? { dateGuessed: true as const } : {}) };
}

/** Dòng bảng worklog đã log gửi trình duyệt (113 D-4): khoá `description` chỉ có khi khác `null`. */
export type LoggedRowView = Omit<LoggedRow, "description"> & { readonly description?: string };
/** Câu trả lời câu hỏi gửi trình duyệt (101 D-7; 113 D-4: dòng bảng qua `LoggedRowView`). */
export type QuestionAnswerView = Omit<QuestionAnswer, "logged"> & {
  readonly logged: (Omit<LoggedTable, "rows"> & { readonly rows: readonly LoggedRowView[] }) | null;
};

function loggedRowViewOf({ description, ...row }: LoggedRow): LoggedRowView {
  return description === null ? row : { ...row, description };
}

export function questionAnswerViewOf(answer: QuestionAnswer): QuestionAnswerView {
  return { ...answer, logged: answer.logged === null ? null : { ...answer.logged, rows: answer.logged.rows.map(loggedRowViewOf) } };
}

/**
 * Tin chat gửi trình duyệt (095 D-11). Tin AI có `kind`, `focusDate`, `table` khi có bảng trong chat, `answer` khi là câu hỏi (101 D-7: chỉ
 * mã, khoảng, bảng worklog đã log; địa chỉ Jira chỉ trong `issueUrl`; 113 D-4: description của dòng bảng là khoá tuỳ chọn).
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
  readonly answer?: QuestionAnswerView;
  readonly dateGuesses?: readonly DateGuessView[];
}

/** Lời báo ngày đoán gửi trình duyệt (202): `openEntryIds` = dòng còn chờ người dùng theo nháp hiện tại. */
export interface DateGuessView {
  readonly date: VnDate;
  readonly suggestedDate: VnDate;
  /** Số dòng lượt đó đã đoán. */
  readonly count: number;
  readonly openEntryIds: readonly number[];
}

/** Ngày hiện tại của các dòng nháp còn mang ngày đoán, theo id. */
export type OpenGuesses = ReadonlyMap<number, VnDate>;

export function openGuessesOf(entries: readonly DraftEntry[]): OpenGuesses {
  return new Map(entries.filter((e) => e.dateGuessed).map((e) => [e.id, e.date]));
}

const dateGuessViewOf = (g: DateGuess, open: OpenGuesses): DateGuessView => ({
  date: g.date,
  suggestedDate: g.suggestedDate,
  count: g.entryIds.length,
  openEntryIds: g.entryIds.filter((id) => open.get(id) === g.date),
});

export function chatMessageViewOf(m: ChatMessage, open: OpenGuesses): ChatMessageView {
  const base = { id: m.id, role: m.role, text: m.text, createdAt: m.createdAt, createdTime: vnTimeOf(new Date(m.createdAt)) };
  if (m.payload === null) return base;
  return {
    ...base,
    kind: m.payload.kind,
    focusDate: m.payload.focusDate,
    ...(m.payload.table !== null ? { table: m.payload.table } : {}),
    ...(m.payload.answer !== null ? { answer: questionAnswerViewOf(m.payload.answer) } : {}),
    ...(m.payload.dateGuesses !== undefined ? { dateGuesses: m.payload.dateGuesses.map((g) => dateGuessViewOf(g, open)) } : {}),
  };
}
