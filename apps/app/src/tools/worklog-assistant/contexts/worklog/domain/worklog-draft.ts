import { isJiraIssueKey } from "./jira-issue-key.ts";
import { parseVnDate, type VnDate } from "./vn-date.ts";

/**
 * Nháp log work theo ngày (095 D-2, ADR-0046). Thuần: không I/O, không đồng hồ. Nháp thuộc (người, ngày), không thuộc luồng chat;
 * thứ tự trong ngày = `position` (thứ tự tạo). Không gì ở đây ghi Jira.
 */

/** Giới hạn của nháp (095 D-2, Câu hỏi 5). */
export const DRAFT_LIMITS = {
  /** Số dòng tối đa mỗi ngày. */
  entriesPerDay: 30,
  /** Tham chiếu làm việc (code point, sau NFC + trim). */
  workRefLength: 300,
  /** Description (code point, sau NFC + trim). */
  descriptionLength: 1000,
  minDurationMinutes: 1,
  maxDurationMinutes: 1440,
} as const;

/** Nguồn ticket (095 D-2): code đánh dấu, không phải AI. */
export type TicketSource = "rules" | "user" | "outside";

/** Phần nội dung của một dòng nháp (đã chuẩn hoá). */
export interface DraftEntryValue {
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
}

/** Bản AI đề xuất cho một dòng (trước khi người dùng sửa). */
export interface AiEntrySuggestion extends DraftEntryValue {
  readonly date: VnDate;
}

/**
 * Nguồn gốc AI của dòng (095 D-2): ghi khi AI tạo hoặc sửa dòng; sửa tay không đổi. Không theo hạn 7 ngày của chat, không ra HTTP
 * (099, G3 đọc sau).
 */
export interface AiOrigin {
  readonly userText: string;
  readonly aiEntry: AiEntrySuggestion;
  readonly ruleSetId: number | null;
  readonly ruleVersion: number | null;
  readonly model: string | null;
  /** ISO UTC. */
  readonly at: string;
  /**
   * Đề xuất đầu tiên (099 D-2): câu chat gốc + bản AI đầu tiên + bộ rule lúc đó, giữ qua các lần AI `update` dòng. Vắng = các trường gốc
   * ở trên chính là đề xuất đầu tiên (dòng vừa `add`, hoặc dòng từ trước 099).
   */
  readonly firstProposal?: FirstProposal;
}

/** Đề xuất đầu tiên của AI cho một dòng (099 D-2). */
export interface FirstProposal {
  readonly userText: string;
  readonly aiEntry: AiEntrySuggestion;
  readonly ruleSetId: number | null;
  readonly ruleVersion: number | null;
}

/** Đề xuất đầu tiên của dòng (099 D-2): `firstProposal` nếu có, không thì các trường gốc của chính `origin`. Thuần. */
export function firstProposalOf(origin: AiOrigin): FirstProposal {
  return origin.firstProposal ?? { userText: origin.userText, aiEntry: origin.aiEntry, ruleSetId: origin.ruleSetId, ruleVersion: origin.ruleVersion };
}

/** Dòng nháp đã lưu. `id` âm = dòng mới trong một lần tính chưa ghi (domain cấp tạm, application thay bằng id của DB). */
export interface DraftEntry extends DraftEntryValue {
  readonly id: number;
  readonly date: VnDate;
  readonly position: number;
  readonly ticketSource: TicketSource | null;
  readonly aiOrigin: AiOrigin | null;
  /** (202) Ngày do tool tự để vì người dùng không nói. */
  readonly dateGuessed: boolean;
  /** (205) Người dùng giữ lại: không được tự log. Log tay không xét. */
  readonly held: boolean;
  /** (206) Đã gửi lên Jira mà chưa rõ Jira ghi chưa: không bao giờ tự log. Chỉ người dùng bỏ được dấu, hoặc log tay thành công. */
  readonly uncertain: boolean;
  /** (206) Ticket đã gửi lên Jira lúc thành chưa rõ; vắng = không chưa rõ, hoặc dấu có từ trước khi lưu ticket. */
  readonly uncertainTicket?: string | null;
}

/** Dòng nháp thô (thân `PUT /drafts/:date` hoặc `entry` của thao tác AI), chưa chuẩn hoá. */
export interface DraftEntryFields {
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
}

export type DraftEntryField = keyof DraftEntryFields;
export type DraftEntryIssueCode = "invalid_ticket" | "too_long" | "invalid_text" | "invalid_duration";

export interface DraftEntryIssue {
  readonly field: DraftEntryField;
  readonly code: DraftEntryIssueCode;
}

export type DraftEntryParse = { readonly ok: true; readonly value: DraftEntryValue } | { readonly ok: false; readonly issues: readonly DraftEntryIssue[] };

/** Ký tự điều khiển (C0, DEL, C1). */
const CONTROL = /\p{Cc}/u;
const CONTROL_EXCEPT_NEWLINE_TAB = /[^\P{Cc}\n\t]/u;
const codePoints = (s: string): number => [...s].length;

/**
 * Kiểm + chuẩn hoá một dòng (095 D-2): ticket trim + chữ hoa, rỗng → `null`, khác rỗng phải là khoá Jira; tham chiếu NFC + trim, rỗng →
 * `null`, ≤ 300, không ký tự điều khiển; thời lượng `null` hoặc nguyên 1–1440; description NFC + trim (`\r\n` → `\n`, giữ xuống dòng
 * giữa), ≤ 1000, không ký tự điều khiển ngoài `\n` `\t`. Mọi trường sai đều có mặt trong `issues` (mỗi trường một mã). Thuần.
 */
export function parseDraftEntry(raw: DraftEntryFields): DraftEntryParse {
  const issues: DraftEntryIssue[] = [];

  const ticketText = raw.logTicket === null ? "" : raw.logTicket.trim().toUpperCase();
  const logTicket = ticketText === "" ? null : ticketText;
  if (logTicket !== null && !isJiraIssueKey(logTicket)) issues.push({ field: "logTicket", code: "invalid_ticket" });

  const refText = raw.workRef === null ? "" : raw.workRef.normalize("NFC").trim();
  const workRef = refText === "" ? null : refText;
  if (workRef !== null) {
    if (CONTROL.test(workRef)) issues.push({ field: "workRef", code: "invalid_text" });
    else if (codePoints(workRef) > DRAFT_LIMITS.workRefLength) issues.push({ field: "workRef", code: "too_long" });
  }

  const d = raw.durationMinutes;
  if (d !== null && !(Number.isInteger(d) && d >= DRAFT_LIMITS.minDurationMinutes && d <= DRAFT_LIMITS.maxDurationMinutes)) {
    issues.push({ field: "durationMinutes", code: "invalid_duration" });
  }

  const description = raw.description.replace(/\r\n/g, "\n").normalize("NFC").trim();
  if (CONTROL_EXCEPT_NEWLINE_TAB.test(description)) issues.push({ field: "description", code: "invalid_text" });
  else if (codePoints(description) > DRAFT_LIMITS.descriptionLength) issues.push({ field: "description", code: "too_long" });

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: { logTicket, workRef, durationMinutes: d, description } };
}

/** Ngày của nháp (095 D-2): đúng `parseVnDate` và không sau hôm nay. Sai → `null`. */
export function draftDateOf(raw: string, today: VnDate): VnDate | null {
  const date = parseVnDate(raw);
  return date !== null && date <= today ? date : null;
}

/** Một dòng của bộ rule đang dùng mà Worklog cần (prompt + nguồn ticket; 095 D-7). Hình dạng của Worklog, không phải của Logging Rules. */
export interface DraftRuleRow {
  readonly project: string;
  readonly kind: "A" | "B";
  readonly defaultLogTicket: string | null;
  readonly workTypeTickets: ReadonlyArray<{ readonly workType: string; readonly ticket: string }>;
  readonly signals: { readonly jiraPrefixes: readonly string[]; readonly repos: readonly string[]; readonly keywords: readonly string[] };
}

/** Bộ rule đang dùng (bản chụp phiên bản hiện hành) nhìn từ Worklog (095 D-7). */
export interface DraftRuleSet {
  readonly ruleSetId: number;
  readonly version: number;
  readonly rows: readonly DraftRuleRow[];
  /** `""` khi không có. */
  readonly instruction: string;
}

/** Ticket của bộ rule: ticket log mặc định + mọi ticket theo loại việc (095 D-2). Bộ `null` → rỗng. */
export function ruleTicketsOf(ruleSet: DraftRuleSet | null): ReadonlySet<string> {
  const out = new Set<string>();
  for (const row of ruleSet?.rows ?? []) {
    if (row.defaultLogTicket !== null) out.add(row.defaultLogTicket.toUpperCase());
    for (const w of row.workTypeTickets) out.add(w.ticket.toUpperCase());
  }
  return out;
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Khoá ticket có trong chữ người dùng (095 D-2): không phân biệt hoa thường, có ranh giới (ký tự trước/sau không phải chữ, số, `-`):
 * "XY-9" không khớp "XY-90" hay "AXY-9". Thuần.
 */
export function ticketMentioned(ticket: string, texts: readonly string[]): boolean {
  const re = new RegExp(`(?<![\\p{L}\\p{N}-])${escapeRegExp(ticket)}(?![\\p{L}\\p{N}-])`, "iu");
  return texts.some((t) => re.test(t));
}

/**
 * Nguồn ticket của dòng do AI tạo/sửa (095 D-2): `null` khi không có ticket; `rules` khi ticket thuộc bộ rule; `user` khi có trong chữ
 * người dùng (các tin người dùng của prompt lượt đó); còn lại `outside`. Thuần.
 */
export function ticketSourceOf(ticket: string | null, ctx: { readonly ruleTickets: ReadonlySet<string>; readonly userTexts: readonly string[] }): TicketSource | null {
  if (ticket === null) return null;
  if (ctx.ruleTickets.has(ticket.toUpperCase())) return "rules";
  return ticketMentioned(ticket, ctx.userTexts) ? "user" : "outside";
}

/**
 * Nguồn ticket khi người dùng sửa tay (095 D-2): ticket không đổi → giữ nguồn cũ (kể cả `outside`); đổi hoặc dòng mới → `rules` nếu thuộc
 * bộ rule, không thì `user` (người dùng tự gõ); không bao giờ thành `outside`. Không ticket → `null`. Thuần.
 */
export function manualTicketSourceOf(
  ticket: string | null,
  previous: { readonly logTicket: string | null; readonly ticketSource: TicketSource | null } | null,
  ruleTickets: ReadonlySet<string>,
): TicketSource | null {
  if (ticket === null) return null;
  if (previous !== null && previous.logTicket === ticket) return previous.ticketSource;
  return ruleTickets.has(ticket.toUpperCase()) ? "rules" : "user";
}

/** Tổng phút nháp (095 D-2): cộng `durationMinutes` khác `null`. */
export function draftMinutesOf(entries: readonly DraftEntryValue[]): number {
  return entries.reduce((sum, e) => sum + (e.durationMinutes ?? 0), 0);
}

/** Thứ tự hiển thị trong một ngày: `position`, rồi `id` (dòng tạm âm xếp sau theo thứ tự cấp). */
export function compareEntries(a: DraftEntry, b: DraftEntry): number {
  return a.date < b.date ? -1 : a.date > b.date ? 1 : a.position - b.position || a.id - b.id;
}

// ---- Sửa tay cả nháp một ngày (PUT /drafts/:date) ----

/** Một dòng của thân `PUT /drafts/:date`: `id` có → sửa dòng đó; `null` → thêm. */
export interface ManualDraftEntryInput extends DraftEntryFields {
  readonly id: number | null;
  /** (205) Chỉ có nghĩa với dòng mới ("Hoàn tác" sau khi xoá dòng đang giữ); dòng đã có luôn giữ dấu đang lưu. */
  readonly held?: boolean | undefined;
  /** (206) Như `held`: chỉ cho dòng mới, để "Hoàn tác" sau khi xoá dòng chưa rõ không làm nó tự log được. */
  readonly uncertain?: boolean | undefined;
  /** (206) Đi cùng `uncertain` của dòng mới: ticket đã gửi (đã kiểm dạng khoá Jira ở cổng HTTP). */
  readonly uncertainTicket?: string | undefined;
}

export type ManualDraftIssueCode = DraftEntryIssueCode | "unknown_entry" | "duplicate_entry" | "too_many_entries";

/** Lỗi theo đường dẫn trong thân (`entries.<i>.<trường>`, `entries` cho cả form). */
export interface ManualDraftIssue {
  readonly path: string;
  readonly code: ManualDraftIssueCode;
}

/** Dòng sau khi thay: `id: null` = dòng mới (DB cấp id). */
export interface DraftEntryWrite extends DraftEntryValue {
  readonly id: number | null;
  readonly date: VnDate;
  readonly position: number;
  readonly ticketSource: TicketSource | null;
  readonly aiOrigin: AiOrigin | null;
  readonly dateGuessed: boolean;
  readonly held: boolean;
  readonly uncertain: boolean;
  /** (206) `undefined`: dòng mới lấy ticket hiện tại, dòng cũ giữ ticket đang lưu; `null`: không biết. */
  readonly uncertainTicket?: string | null;
}

export type ManualDraftReplace =
  | { readonly ok: true; readonly changed: boolean; readonly entries: readonly DraftEntryWrite[] }
  | { readonly ok: false; readonly issues: readonly ManualDraftIssue[] };

/**
 * Thay toàn bộ nháp của một ngày bằng danh sách người dùng gửi (095 D-11): `id` phải là dòng của ngày đó trong `current` (không thì
 * `unknown_entry`; lặp → `duplicate_entry`), dòng vắng bị xoá; kiểm từng dòng (D-2), ≤ 30 dòng. Nguồn ticket theo `manualTicketSourceOf`;
 * `aiOrigin`, `dateGuessed` (202 AC-8), `held` (205 AC-9) và `uncertain` (206 AC-9) giữ nguyên, dòng mới có ngày rõ. `changed` = khác bản hiện tại (số dòng, thứ tự, id hay nội dung). Thuần.
 */
export function replaceDraftDay(date: VnDate, current: readonly DraftEntry[], inputs: readonly ManualDraftEntryInput[], ruleTickets: ReadonlySet<string>): ManualDraftReplace {
  const issues: ManualDraftIssue[] = [];
  if (inputs.length > DRAFT_LIMITS.entriesPerDay) issues.push({ path: "entries", code: "too_many_entries" });
  const byId = new Map(current.filter((e) => e.date === date).map((e) => [e.id, e]));
  const seen = new Set<number>();
  const out: DraftEntryWrite[] = [];
  inputs.forEach((input, i) => {
    let previous: DraftEntry | null = null;
    if (input.id !== null) {
      const found = byId.get(input.id);
      if (found === undefined) issues.push({ path: `entries.${i}.id`, code: "unknown_entry" });
      else if (seen.has(input.id)) issues.push({ path: `entries.${i}.id`, code: "duplicate_entry" });
      else previous = found;
      seen.add(input.id);
    }
    const parsed = parseDraftEntry(input);
    if (!parsed.ok) {
      for (const issue of parsed.issues) issues.push({ path: `entries.${i}.${issue.field}`, code: issue.code });
      return;
    }
    out.push({
      ...parsed.value,
      id: previous?.id ?? null,
      date,
      position: i,
      ticketSource: manualTicketSourceOf(parsed.value.logTicket, previous, ruleTickets),
      aiOrigin: previous?.aiOrigin ?? null,
      dateGuessed: previous?.dateGuessed ?? false,
      held: previous?.held ?? input.held ?? false,
      uncertain: previous?.uncertain ?? input.uncertain ?? false,
      ...(previous === null && input.uncertain === true ? { uncertainTicket: input.uncertainTicket ?? null } : {}),
    });
  });
  if (issues.length > 0) return { ok: false, issues };
  const before = current.filter((e) => e.date === date).sort(compareEntries);
  const changed =
    before.length !== out.length ||
    out.some((e, i) => {
      const b = before[i];
      return b === undefined || b.id !== e.id || b.logTicket !== e.logTicket || b.workRef !== e.workRef || b.durationMinutes !== e.durationMinutes || b.description !== e.description;
    });
  return { ok: true, changed, entries: out };
}
