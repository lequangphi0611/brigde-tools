import { isJiraIssueKey } from "./jira-issue-key.ts";
import { addVnDays, MAX_VN_RANGE_DAYS, parseVnDate, vnDaysBetween, type VnDate, type VnDateRange } from "./vn-date.ts";
import { baseStatusOf, dayStatusOf, SHORT_DAY_THRESHOLD_SECONDS, vnWeekdayOf } from "./worklog-calendar.ts";
import type { DraftRuleRow, DraftRuleSet } from "./worklog-draft.ts";

/**
 * Câu hỏi trong chat (101 D-1, D-3, D-4; ADR-0046 bổ sung 101): AI chỉ phân loại câu hỏi và rút tham số (khoá `question` của đầu ra);
 * code kiểm tham số, đọc dữ liệu của chính người hỏi và dựng câu trả lời bằng mẫu câu cố định. Chữ AI không bao giờ vào câu trả lời.
 * Hàm thuần: "hôm nay" luôn là tham số.
 */

/** Năm loại câu hỏi (101 D-1). */
export const QUESTION_TYPES = ["worklogs", "short_days", "rule", "other_person", "unsupported"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Tham số câu hỏi AI rút ra (đã trim; rỗng hoặc quá 100 ký tự → `null`). Không có trường người: code luôn đọc bằng `userId` của phiên. */
export interface QuestionRequest {
  readonly type: QuestionType;
  readonly from: string | null;
  readonly to: string | null;
  readonly ticket: string | null;
  readonly project: string | null;
}

/** Độ dài tối đa (code point) của một tham số chuỗi; dài hơn coi như không có. */
export const MAX_QUESTION_PARAM_LENGTH = 100;

/** Câu hỏi không dùng được (khoá `question` vắng, sai hình dạng, `type` lạ). */
export const UNSUPPORTED_QUESTION: QuestionRequest = { type: "unsupported", from: null, to: null, ticket: null, project: null };

/** Trạng thái câu trả lời (101 D-4). */
export const QUESTION_STATUSES = ["answered", "range_invalid", "range_future", "range_too_long", "ticket_invalid", "project_not_found", "no_rule_set", "jira_unavailable"] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/** Lý do Jira không đọc được (chỉ khi `status = jira_unavailable`). */
export const JIRA_UNAVAILABLE_REASONS = ["jira_url_not_set", "not_connected", "needs_reentry", "jira_read_failed"] as const;
export type JiraUnavailableReason = (typeof JIRA_UNAVAILABLE_REASONS)[number];

/** Link kèm câu trả lời. */
export const ANSWER_LINKS = ["rules", "jira_connection", "calendar"] as const;
export type AnswerLink = (typeof ANSWER_LINKS)[number];

/** Số dòng tối đa của bảng worklog đã log trong chat (101 D-5). */
export const MAX_LOGGED_ROWS = 50;
/** Độ dài tối đa của chữ câu trả lời (code point). */
export const MAX_ANSWER_TEXT_LENGTH = 4000;
/** Instruction của bộ rule trong câu trả lời `rule` chi tiết: cắt còn 1000 code point + "…". */
export const ANSWER_INSTRUCTION_LENGTH = 1000;

/** Một dòng bảng worklog đã log (ảnh chụp). */
export interface LoggedRow {
  readonly date: VnDate;
  /** `HH:mm` giờ VN. */
  readonly startTime: string;
  readonly issueKey: string;
  readonly issueSummary: string | null;
  readonly seconds: number;
  readonly issueUrl: string;
  /** (113 D-3) Description worklog (comment Jira dạng chữ của worklog của chính người hỏi); không có → `null`. Không vào chữ câu trả lời. */
  readonly description: string | null;
}

/** Bảng worklog đã log trong chat (101 D-5): ≤ 50 dòng đầu; `totalSeconds`, `count` tính trên mọi worklog sau lọc; `shown = rows.length`. */
export interface LoggedTable {
  /** ISO UTC lúc trả lời. */
  readonly snapshotAt: string;
  readonly rows: readonly LoggedRow[];
  readonly totalSeconds: number;
  readonly count: number;
  readonly shown: number;
}

/** Câu trả lời của code (101 D-4), lưu trong payload tin AI. Chữ hiển thị là `text` của tin (do `answerTextOf` dựng). */
export interface QuestionAnswer {
  readonly type: QuestionType;
  readonly status: QuestionStatus;
  readonly reason?: JiraUnavailableReason;
  readonly link: AnswerLink | null;
  readonly range: VnDateRange | null;
  readonly logged: LoggedTable | null;
}

/** Một worklog của chính người hỏi đưa vào câu trả lời (application dựng từ `ReadMyWorklogs.range`). */
export interface AnswerWorklog {
  readonly date: VnDate;
  /** ISO UTC, để sắp. */
  readonly startedAt: string;
  readonly startTime: string;
  readonly issueKey: string;
  readonly issueSummary: string | null;
  readonly seconds: number;
  readonly issueUrl: string;
  /** (113 D-3) `MyWorklog.description`. */
  readonly description: string | null;
}

/** Câu trả lời + chữ hiển thị. */
export interface QuestionReply {
  readonly answer: QuestionAnswer;
  readonly text: string;
}

// ---- Tham số ----

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function paramOf(v: string | null): string | null {
  if (v === null) return null;
  const t = v.trim();
  return t === "" || [...t].length > MAX_QUESTION_PARAM_LENGTH ? null : t;
}

/**
 * Khoá `question` của đầu ra AI khi `kind = question` (101 D-1): vắng, `null`, sai hình dạng (thiếu khoá, sai kiểu) hoặc `type` lạ →
 * `unsupported` (không làm hỏng lượt). Khoá thừa bị bỏ qua.
 */
export function parseQuestionRequest(raw: unknown): QuestionRequest {
  if (!isRecord(raw)) return UNSUPPORTED_QUESTION;
  const { type, from, to, ticket, project } = raw;
  if (typeof type !== "string" || !(QUESTION_TYPES as readonly string[]).includes(type)) return UNSUPPORTED_QUESTION;
  const params = [from, to, ticket, project];
  if (!params.every((p) => p === null || typeof p === "string")) return UNSUPPORTED_QUESTION;
  return { type: type as QuestionType, from: paramOf(from as string | null), to: paramOf(to as string | null), ticket: paramOf(ticket as string | null), project: paramOf(project as string | null) };
}

export type QuestionRangeResult = { readonly ok: true; readonly range: VnDateRange } | { readonly ok: false; readonly status: "range_invalid" | "range_future" | "range_too_long" };

/** Thứ Hai của tuần chứa `date`. */
export function mondayOf(date: VnDate): VnDate {
  return addVnDays(date, 1 - vnWeekdayOf(date));
}

/**
 * Khoảng ngày của câu hỏi `worklogs`/`short_days` (101 D-3): cả hai `null` → hôm nay (`worklogs`) hoặc Thứ Hai tuần này tới hôm nay
 * (`short_days`); một bên `null` → một ngày; sai dạng, trước 2000-01-01, `from > to` → `range_invalid`; `from > hôm nay` → `range_future`;
 * `to > hôm nay` bị cắt; sau khi cắt > 31 ngày → `range_too_long`.
 */
export function questionRangeOf(type: "worklogs" | "short_days", from: string | null, to: string | null, today: VnDate): QuestionRangeResult {
  if (from === null && to === null) return { ok: true, range: { from: type === "short_days" ? mondayOf(today) : today, to: today } };
  const rawFrom = from ?? to;
  const rawTo = to ?? from;
  const f = rawFrom === null ? null : parseVnDate(rawFrom);
  const t = rawTo === null ? null : parseVnDate(rawTo);
  if (f === null || t === null || f > t) return { ok: false, status: "range_invalid" };
  if (f > today) return { ok: false, status: "range_future" };
  const end = t > today ? today : t;
  if (vnDaysBetween(f, end) + 1 > MAX_VN_RANGE_DAYS) return { ok: false, status: "range_too_long" };
  return { ok: true, range: { from: f, to: end } };
}

/** Khoá ticket của câu hỏi: trim + chữ hoa; `null` → `null`; sai dạng khoá Jira → `invalid`. */
export function questionTicketOf(raw: string | null): { readonly ok: true; readonly ticket: string | null } | { readonly ok: false } {
  if (raw === null) return { ok: true, ticket: null };
  const key = raw.trim().toUpperCase();
  return isJiraIssueKey(key) ? { ok: true, ticket: key } : { ok: false };
}

const normName = (s: string): string => s.normalize("NFC").trim().toLowerCase();

/** Dự án khớp tên hỏi (101 D-3): nguyên tên (NFC, trim, không phân biệt hoa thường) trước; không có thì tên dự án chứa tên hỏi khi đúng một dòng. */
export function matchProject(rows: readonly DraftRuleRow[], name: string): DraftRuleRow | null {
  const q = normName(name);
  if (q === "") return null;
  const exact = rows.find((r) => normName(r.project) === q);
  if (exact !== undefined) return exact;
  const contains = rows.filter((r) => normName(r.project).includes(q));
  return contains.length === 1 ? (contains[0] ?? null) : null;
}

/** Ticket của một dòng rule: ticket log mặc định + ticket theo loại việc (chữ hoa, không trùng, giữ thứ tự). */
export function rowTicketsOf(row: DraftRuleRow): string[] {
  const out: string[] = [];
  for (const t of [row.defaultLogTicket, ...row.workTypeTickets.map((w) => w.ticket)]) {
    if (t === null) continue;
    const up = t.toUpperCase();
    if (!out.includes(up)) out.push(up);
  }
  return out;
}

/** Worklog thuộc dự án (101 D-3): khoá ∈ ticket của dòng, hoặc tiền tố khoá (phần trước `-` cuối) ∈ tiền tố Jira của dòng. Không phân biệt hoa thường. */
export function belongsToProject(issueKey: string, row: DraftRuleRow): boolean {
  const key = issueKey.toUpperCase();
  if (rowTicketsOf(row).includes(key)) return true;
  const dash = key.lastIndexOf("-");
  if (dash <= 0) return false;
  const prefix = key.slice(0, dash);
  return row.signals.jiraPrefixes.some((p) => p.toUpperCase() === prefix);
}

// ---- Định dạng ----

const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

/** `dd/MM` của ngày. */
export function ddmmOf(date: VnDate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** Thứ viết tắt: T2 … T7, CN. */
export function vnWeekdayLabelOf(date: VnDate): string {
  return WEEKDAY_LABELS[vnWeekdayOf(date) - 1] ?? "";
}

function dayLabelOf(date: VnDate, today: VnDate): string {
  return `${ddmmOf(date)} (${vnWeekdayLabelOf(date)}${date === today ? ", hôm nay" : ""})`;
}

/** Nhãn khoảng (101 D-4): "Ngày dd/MM (Tn)" hoặc "Từ dd/MM (Tn) tới dd/MM (Tn)"; ngày là hôm nay ghi "(Tn, hôm nay)". */
export function rangeLabelOf(range: VnDateRange, today: VnDate): string {
  if (range.from === range.to) return `Ngày ${dayLabelOf(range.from, today)}`;
  return `Từ ${dayLabelOf(range.from, today)} tới ${dayLabelOf(range.to, today)}`;
}

/** Giờ hiển thị (cùng luật `formatWorklogDuration` của web): làm tròn xuống phút; "0h", "2h", "45m", "1h 30m". */
export function formatDuration(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds / 60) : 0;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0 && m === 0) return "0h";
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

const truncate = (s: string, max: number): string => {
  const chars = [...s];
  return chars.length <= max ? s : `${chars.slice(0, max).join("")}…`;
};

// ---- Mẫu câu (101 D-4, UI-3; nguyên văn) ----

export const ANSWER_COPY = {
  worklogs: (label: string, total: string, n: number, filter: string) => `${label}: bạn đã log ${total} trên Jira, ${n} worklog${filter}.`,
  worklogsNone: (label: string, filter: string) => `${label}: bạn chưa log worklog nào trên Jira${filter}.`,
  worklogsTruncated: (n: number) => `Bảng chỉ hiện ${MAX_LOGGED_ROWS} worklog đầu trên ${n}; tổng đã tính đủ.`,
  filterTicket: (key: string) => ` trên ticket ${key}`,
  filterProject: (name: string, detail: string) => ` thuộc dự án ${name}${detail}`,
  worklogsNoRuleSet: "Bạn chưa có bộ rule đang dùng nên chưa lọc theo dự án được.",
  shortDays: (label: string, k: number) => `${label}: có ${k} ngày thiếu giờ.`,
  shortDayLine: (day: string, logged: string, missing: string) => `- ${day}: đã log ${logged}, thiếu ${missing}`,
  shortDaysNone: (label: string) => `${label}: không có ngày nào thiếu giờ.`,
  shortDaysNote: "Tính ngày T2–T6 dưới 7h, trừ ngày nghỉ bạn đã đánh dấu và hôm nay.",
  ruleNoRuleSet: "Bạn chưa có bộ rule log work đang dùng.",
  ruleList: (v: number, k: number) => `Bộ rule đang dùng (phiên bản ${v}) có ${k} dự án:`,
  ruleListEmpty: (v: number) => `Bộ rule đang dùng (phiên bản ${v}) chưa có dự án nào.`,
  ruleListRow: (name: string, kind: string, ticket: string | null) => (ticket === null ? `- ${name} (kiểu ${kind}): chưa đặt ticket mặc định` : `- ${name} (kiểu ${kind}): log vào ${ticket}`),
  ruleListHint: "Hỏi tên một dự án để xem chi tiết.",
  ruleDetail: (name: string, kind: string, v: number) => `Dự án ${name} (kiểu ${kind}), bộ rule phiên bản ${v}:`,
  ruleDefaultTicket: (t: string | null) => `- Ticket log mặc định: ${t ?? "chưa đặt"}`,
  ruleWorkTypes: (s: string | null) => `- Ticket theo loại việc: ${s ?? "không có"}`,
  rulePatterns: (s: string | null) => `- Mẫu tham chiếu: ${s ?? "không có"}`,
  ruleSignals: (s: string | null) => `- Nhận diện: ${s ?? "không có"}`,
  ruleInstruction: "Instruction của bộ rule (áp cho mọi dự án):",
  projectNotFound: (names: string) => (names === "" ? "Bộ rule đang dùng không có dự án khớp tên bạn hỏi." : `Bộ rule đang dùng không có dự án khớp tên bạn hỏi. Các dự án: ${names}.`),
  otherPerson: "Mình chỉ trả lời về worklog và bộ rule của chính bạn, không xem được của người khác.",
  unsupported:
    "Mình chưa trả lời được câu này. Mình trả lời được: worklog bạn đã log trên Jira theo ngày, tuần, tháng, ticket hoặc dự án (kèm tổng giờ); ngày thiếu giờ; dự án nào log vào ticket nào, mẫu tham chiếu và instruction của bộ rule.",
  rangeInvalid: 'Mình chưa rõ khoảng ngày bạn hỏi. Nói rõ ngày, vd "tuần này" hoặc "từ 01/12 tới 05/12".',
  rangeFuture: "Khoảng ngày bạn hỏi chưa tới nên chưa có worklog.",
  rangeTooLong: "Mỗi câu hỏi xem được tối đa 31 ngày. Hỏi theo tháng hoặc khoảng ngắn hơn.",
  ticketInvalid: "Mã ticket trong câu hỏi không đúng dạng khoá Jira (vd ABC-123).",
  jira: {
    not_connected: "Bạn chưa kết nối Jira nên chưa đọc được worklog.",
    needs_reentry: "Token Jira của bạn cần nhập lại nên chưa đọc được worklog.",
    jira_url_not_set: "Admin chưa đặt địa chỉ Jira nên chưa đọc được worklog. Báo admin.",
    jira_read_failed: "Không đọc được worklog từ Jira lúc này. Hỏi lại sau ít phút.",
  },
} as const;

const JIRA_LINK: Readonly<Record<JiraUnavailableReason, AnswerLink | null>> = {
  not_connected: "jira_connection",
  needs_reentry: "jira_connection",
  jira_url_not_set: null,
  jira_read_failed: null,
};

/** Bộ lọc của câu `worklogs`. */
export type WorklogFilter = { readonly kind: "none" } | { readonly kind: "ticket"; readonly ticket: string } | { readonly kind: "project"; readonly row: DraftRuleRow };

/** Chữ bộ lọc: "" · " trên ticket KEY" · " thuộc dự án Tên (theo bộ rule: ticket T1, T2; tiền tố P1, P2)" (nhóm rỗng bỏ; cả hai rỗng bỏ ngoặc). */
export function filterTextOf(filter: WorklogFilter): string {
  switch (filter.kind) {
    case "none":
      return "";
    case "ticket":
      return ANSWER_COPY.filterTicket(filter.ticket);
    case "project": {
      const tickets = rowTicketsOf(filter.row);
      const prefixes = filter.row.signals.jiraPrefixes;
      const parts = [tickets.length > 0 ? `ticket ${tickets.join(", ")}` : null, prefixes.length > 0 ? `tiền tố ${prefixes.join(", ")}` : null].filter((x) => x !== null);
      return ANSWER_COPY.filterProject(filter.row.project, parts.length > 0 ? ` (theo bộ rule: ${parts.join("; ")})` : "");
    }
  }
}

/** Dữ kiện để dựng chữ, tuỳ câu trả lời. */
export type AnswerFacts =
  | { readonly kind: "none" }
  | { readonly kind: "worklogs"; readonly filter: WorklogFilter }
  | { readonly kind: "short_days"; readonly days: ReadonlyArray<{ readonly date: VnDate; readonly seconds: number }> }
  | { readonly kind: "rule_list"; readonly ruleSet: DraftRuleSet }
  | { readonly kind: "rule_detail"; readonly ruleSet: DraftRuleSet; readonly row: DraftRuleRow }
  | { readonly kind: "project_list"; readonly names: readonly string[] };

function joinOrNull(items: readonly string[], sep: string): string | null {
  return items.length === 0 ? null : items.join(sep);
}

function ruleDetailLines(ruleSet: DraftRuleSet, row: DraftRuleRow): string[] {
  const c = ANSWER_COPY;
  const s = row.signals;
  const signals = [s.jiraPrefixes.length > 0 ? `tiền tố ${s.jiraPrefixes.join(", ")}` : null, s.repos.length > 0 ? `repo ${s.repos.join(", ")}` : null, s.keywords.length > 0 ? `từ khoá ${s.keywords.join(", ")}` : null].filter(
    (x) => x !== null,
  );
  const lines = [
    c.ruleDetail(row.project, row.kind, ruleSet.version),
    c.ruleDefaultTicket(row.defaultLogTicket),
    c.ruleWorkTypes(joinOrNull(row.workTypeTickets.map((w) => `${w.workType} → ${w.ticket}`), "; ")),
    c.rulePatterns(joinOrNull(row.referencePatterns, "; ")),
    c.ruleSignals(joinOrNull(signals, "; ")),
  ];
  if (ruleSet.instruction.trim() !== "") lines.push(c.ruleInstruction, truncate(ruleSet.instruction, ANSWER_INSTRUCTION_LENGTH));
  return lines;
}

/**
 * Chữ câu trả lời (101 D-4, UI-3): mẫu câu của code, dòng nối bằng "\n", ≤ 4000 code point. Không bao giờ chứa `message` của AI; tham số
 * AI rút ra chỉ hiện dưới dạng khoá ticket đã chuẩn hoá (`ticket`) hoặc tên dự án lấy từ bộ rule.
 */
export function answerTextOf(answer: QuestionAnswer, ctx: { readonly today: VnDate; readonly facts: AnswerFacts }): string {
  return truncate(rawAnswerText(answer, ctx), MAX_ANSWER_TEXT_LENGTH - 1);
}

function rawAnswerText(answer: QuestionAnswer, ctx: { readonly today: VnDate; readonly facts: AnswerFacts }): string {
  const c = ANSWER_COPY;
  const { facts, today } = ctx;
  switch (answer.status) {
    case "range_invalid":
      return c.rangeInvalid;
    case "range_future":
      return c.rangeFuture;
    case "range_too_long":
      return c.rangeTooLong;
    case "ticket_invalid":
      return c.ticketInvalid;
    case "jira_unavailable":
      return c.jira[answer.reason ?? "jira_read_failed"];
    case "no_rule_set":
      return answer.type === "rule" ? c.ruleNoRuleSet : c.worklogsNoRuleSet;
    case "project_not_found":
      return c.projectNotFound(facts.kind === "project_list" ? facts.names.join(", ") : "");
    case "answered":
      break;
  }
  switch (answer.type) {
    case "other_person":
      return c.otherPerson;
    case "unsupported":
      return c.unsupported;
    case "worklogs": {
      const label = answer.range === null ? "" : rangeLabelOf(answer.range, today);
      const filter = facts.kind === "worklogs" ? filterTextOf(facts.filter) : "";
      const t = answer.logged;
      if (t === null || t.count === 0) return c.worklogsNone(label, filter);
      const first = c.worklogs(label, formatDuration(t.totalSeconds), t.count, filter);
      return t.shown < t.count ? `${first}\n${c.worklogsTruncated(t.count)}` : first;
    }
    case "short_days": {
      const label = answer.range === null ? "" : rangeLabelOf(answer.range, today);
      const days = facts.kind === "short_days" ? facts.days : [];
      if (days.length === 0) return [c.shortDaysNone(label), c.shortDaysNote].join("\n");
      return [
        c.shortDays(label, days.length),
        ...days.map((d) => c.shortDayLine(`${ddmmOf(d.date)} (${vnWeekdayLabelOf(d.date)})`, formatDuration(d.seconds), formatDuration(SHORT_DAY_THRESHOLD_SECONDS - d.seconds))),
        c.shortDaysNote,
      ].join("\n");
    }
    case "rule": {
      if (facts.kind === "rule_detail") return ruleDetailLines(facts.ruleSet, facts.row).join("\n");
      if (facts.kind !== "rule_list") return c.ruleNoRuleSet;
      const rs = facts.ruleSet;
      if (rs.rows.length === 0) return c.ruleListEmpty(rs.version);
      return [c.ruleList(rs.version, rs.rows.length), ...rs.rows.map((r) => c.ruleListRow(r.project, r.kind, r.defaultLogTicket)), c.ruleListHint].join("\n");
    }
  }
}

// ---- Dựng câu trả lời ----

const reply = (answer: QuestionAnswer, today: VnDate, facts: AnswerFacts = { kind: "none" }): QuestionReply => ({ answer, text: answerTextOf(answer, { today, facts }) });

const bare = (type: QuestionType, status: QuestionStatus, link: AnswerLink | null = null, range: VnDateRange | null = null): QuestionAnswer => ({ type, status, link, range, logged: null });

/** Câu trả lời không cần đọc dữ liệu: `other_person`, `unsupported`. */
export function fixedReplyOf(type: "other_person" | "unsupported", today: VnDate): QuestionReply {
  return reply(bare(type, "answered"), today);
}

/** Câu trả lời lỗi tham số (không đọc Jira). */
export function paramErrorReplyOf(type: "worklogs" | "short_days", status: "range_invalid" | "range_future" | "range_too_long" | "ticket_invalid", today: VnDate, range: VnDateRange | null = null): QuestionReply {
  return reply(bare(type, status, null, range), today);
}

/** Jira không đọc được (sau khi tham số hợp lệ). */
export function jiraUnavailableReplyOf(type: "worklogs" | "short_days", reason: JiraUnavailableReason, range: VnDateRange, today: VnDate): QuestionReply {
  return reply({ type, status: "jira_unavailable", reason, link: JIRA_LINK[reason], range, logged: null }, today);
}

/** Lọc dự án của câu `worklogs` khi chưa có bộ rule / không khớp (không đọc Jira). */
export function projectErrorReplyOf(type: "worklogs" | "rule", ruleSet: DraftRuleSet | null, today: VnDate, range: VnDateRange | null = null): QuestionReply {
  if (ruleSet === null) return reply(bare(type, "no_rule_set", "rules", range), today);
  return reply(bare(type, "project_not_found", "rules", range), today, { kind: "project_list", names: ruleSet.rows.map((r) => r.project) });
}

/** Sắp worklog theo ngày rồi giờ bắt đầu (ổn định). */
function sortWorklogs(ws: readonly AnswerWorklog[]): AnswerWorklog[] {
  return [...ws].sort((a, b) => (a.date === b.date ? (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0) : a.date < b.date ? -1 : 1));
}

/** Worklog qua bộ lọc. */
export function filterWorklogs(ws: readonly AnswerWorklog[], filter: WorklogFilter): AnswerWorklog[] {
  switch (filter.kind) {
    case "none":
      return [...ws];
    case "ticket":
      return ws.filter((w) => w.issueKey.toUpperCase() === filter.ticket);
    case "project":
      return ws.filter((w) => belongsToProject(w.issueKey, filter.row));
  }
}

/**
 * Câu `worklogs` đã đọc Jira (101 D-4, D-5): lọc, sắp, bảng ≤ 50 dòng (tổng, số worklog tính đủ); không có worklog → `logged = null`. (113 D-3)
 * Dòng bảng mang description; chữ câu trả lời thì không.
 */
export function worklogsReplyOf(input: { readonly range: VnDateRange; readonly worklogs: readonly AnswerWorklog[]; readonly filter: WorklogFilter; readonly snapshotAt: string; readonly today: VnDate }): QuestionReply {
  const list = sortWorklogs(filterWorklogs(input.worklogs, input.filter));
  const rows = list
    .slice(0, MAX_LOGGED_ROWS)
    .map((w) => ({ date: w.date, startTime: w.startTime, issueKey: w.issueKey, issueSummary: w.issueSummary, seconds: w.seconds, issueUrl: w.issueUrl, description: w.description }));
  const logged: LoggedTable | null =
    list.length === 0 ? null : { snapshotAt: input.snapshotAt, rows, totalSeconds: list.reduce((n, w) => n + w.seconds, 0), count: list.length, shown: rows.length };
  return reply({ type: "worklogs", status: "answered", link: null, range: input.range, logged }, input.today, { kind: "worklogs", filter: input.filter });
}

/**
 * Câu `short_days` đã đọc Jira (101 D-4): ngày thiếu = T2–T6, đã qua, không phải hôm nay, không nghỉ, < 7h (luật lịch 091). Ngày không có
 * trong `totals` tính 0. Link Lịch.
 */
export function shortDaysReplyOf(input: {
  readonly range: VnDateRange;
  readonly totals: ReadonlyArray<{ readonly date: VnDate; readonly totalSeconds: number }>;
  readonly daysOff: readonly VnDate[];
  readonly today: VnDate;
}): QuestionReply {
  const byDate = new Map(input.totals.map((t) => [t.date, t.totalSeconds] as const));
  const off = new Set(input.daysOff);
  const days: Array<{ date: VnDate; seconds: number }> = [];
  for (let d = input.range.from; d <= input.range.to; d = addVnDays(d, 1)) {
    const seconds = byDate.get(d) ?? 0;
    if (dayStatusOf(baseStatusOf(d, input.today, seconds), off.has(d)) === "short") days.push({ date: d, seconds });
  }
  return reply({ type: "short_days", status: "answered", link: "calendar", range: input.range, logged: null }, input.today, { kind: "short_days", days });
}

/** Câu `rule` (101 D-4, không đọc Jira): chưa có bộ rule; danh sách (không nêu dự án); chi tiết một dự án; không khớp. Link Bộ rule. */
export function ruleReplyOf(ruleSet: DraftRuleSet | null, project: string | null, today: VnDate): QuestionReply {
  if (ruleSet === null) return projectErrorReplyOf("rule", null, today);
  if (project === null) return reply(bare("rule", "answered", "rules"), today, { kind: "rule_list", ruleSet });
  const row = matchProject(ruleSet.rows, project);
  if (row === null) return projectErrorReplyOf("rule", ruleSet, today);
  return reply(bare("rule", "answered", "rules"), today, { kind: "rule_detail", ruleSet, row });
}
