import { parseReferencePattern, type ReferencePattern, type ReferencePatternError } from "./reference-pattern.ts";
import { caseInsensitiveKey, charLength, hasControlChar, normalizeRuleText } from "./rule-text.ts";

/** Kiểu dự án (093 D-2): A log trên chính ticket Jira đang làm; B làm ở chỗ khác, log vào ticket Jira cố định của dự án. */
export type ProjectKind = "A" | "B";

/** Khoá ticket log (dạng chuẩn: chữ hoa, đúng luật `isJiraIssueKey` của Worklog). */
export type LogTicket = string & { readonly __brand: "LogTicket" };

export interface WorkTypeTicket {
  readonly workType: string;
  readonly ticket: LogTicket;
}

export interface ProjectSignals {
  readonly jiraPrefixes: readonly string[];
  readonly repos: readonly string[];
  readonly keywords: readonly string[];
}

/** Dòng ánh xạ dự án (`ProjectMapping`, 093 D-2), đã chuẩn hoá và kiểm. */
export interface ProjectMapping {
  readonly project: string;
  readonly kind: ProjectKind;
  readonly defaultLogTicket: LogTicket | null;
  readonly workTypeTickets: readonly WorkTypeTicket[];
  readonly signals: ProjectSignals;
  readonly referencePatterns: readonly ReferencePattern[];
}

/** Dòng ánh xạ người dùng gửi (cùng khoá, chưa chuẩn hoá; hình dạng đã kiểm ở HTTP). */
export interface ProjectMappingInput {
  readonly project: string;
  readonly kind: ProjectKind;
  readonly defaultLogTicket: string | null;
  readonly workTypeTickets: ReadonlyArray<{ readonly workType: string; readonly ticket: string }>;
  readonly signals: { readonly jiraPrefixes: readonly string[]; readonly repos: readonly string[]; readonly keywords: readonly string[] };
  readonly referencePatterns: readonly string[];
}

/** Giới hạn của bộ rule (093 D-2, Câu hỏi 8). */
export const RULE_SET_LIMITS = {
  rows: 50,
  workTypeTickets: 20,
  signalItems: 20,
  referencePatterns: 10,
  projectLength: 100,
  workTypeLength: 100,
  keywordLength: 100,
  repoLength: 200,
  issues: 100,
} as const;

export type RuleSetIssueCode =
  | "required"
  | "too_long"
  | "too_many"
  | "invalid_text"
  | "invalid_ticket"
  | "invalid_prefix"
  | "has_whitespace"
  | "duplicate_project"
  | "duplicate_work_type"
  | "log_ticket_required"
  | "patterns_required"
  | ReferencePatternError;

/** Một lỗi kiểm: `path` dạng chấm theo chỉ số của danh sách người dùng gửi (trước khi bỏ phần tử rỗng / gộp trùng). */
export interface RuleSetIssue {
  readonly path: string;
  readonly code: RuleSetIssueCode;
}

export type ProjectMappingsParse = { readonly ok: true; readonly rows: readonly ProjectMapping[] } | { readonly ok: false; readonly issues: readonly RuleSetIssue[] };

/** Luật khoá ticket của Worklog (`isJiraIssueKey`, 090 D-3); Logging Rules giữ bản riêng (không import Worklog, 093 D-1), test đối chiếu. */
const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,254}-[1-9][0-9]{0,17}$/;
const JIRA_PREFIX = /^[A-Z][A-Z0-9_]{0,49}$/;
/** Độ dài tối đa (ký tự) của khoá ticket / tiền tố hợp lệ, suy từ hai regex trên (dùng để tính trần thân request ở HTTP). */
export const MAX_LOG_TICKET_LENGTH = 1 + 254 + 1 + 18;
export const MAX_JIRA_PREFIX_LENGTH = 50;

/** Khoá ticket log (093 D-1): trim, chữ hoa, rồi đúng luật `isJiraIssueKey`. Sai → `null`. Thuần. */
export function parseLogTicket(raw: string): LogTicket | null {
  const key = raw.trim().toUpperCase();
  return ISSUE_KEY.test(key) ? (key as LogTicket) : null;
}

type ItemParse<T> = { readonly ok: true; readonly value: T; readonly key: string } | { readonly ok: false; readonly code: RuleSetIssueCode };

/** Chuỗi một dòng: `invalid_text` → `required` → `too_long`. */
function parseText(raw: string, max: number): { ok: true; value: string } | { ok: false; code: RuleSetIssueCode } {
  const text = normalizeRuleText(raw);
  if (hasControlChar(text)) return { ok: false, code: "invalid_text" };
  if (text === "") return { ok: false, code: "required" };
  if (charLength(text) > max) return { ok: false, code: "too_long" };
  return { ok: true, value: text };
}

/** Ô ticket: `invalid_text` → `required` (chỉ khi `requiredWhenEmpty`) → `invalid_ticket`. Rỗng và không bắt buộc → `null`. */
function parseTicketField(raw: string, requiredWhenEmpty: boolean): { ok: true; value: LogTicket | null } | { ok: false; code: RuleSetIssueCode } {
  const text = normalizeRuleText(raw);
  if (hasControlChar(text)) return { ok: false, code: "invalid_text" };
  if (text === "") return requiredWhenEmpty ? { ok: false, code: "required" } : { ok: true, value: null };
  const ticket = parseLogTicket(text);
  return ticket === null ? { ok: false, code: "invalid_ticket" } : { ok: true, value: ticket };
}

/**
 * Danh sách chuỗi (tiền tố, repo, từ khoá, mẫu): phần tử rỗng sau trim bị bỏ; phần tử trùng (so sau chuẩn hoá) gộp lại, giữ lần đầu;
 * giữ thứ tự. Đếm (cho `too_many`) theo số mục khác nhau không rỗng, kể cả mục sai. Lỗi cả danh sách đứng trước lỗi từng phần tử.
 */
function parseList<T>(
  raw: readonly string[],
  path: string,
  max: number,
  parse: (text: string) => ItemParse<T>,
  issues: RuleSetIssue[],
  options: { readonly requireOne?: boolean } = {},
): T[] {
  const values: T[] = [];
  const distinct = new Set<string>();
  const itemIssues: RuleSetIssue[] = [];
  raw.forEach((item, k) => {
    const text = normalizeRuleText(item);
    if (text === "") return;
    const parsed = parse(text);
    if (!parsed.ok) {
      distinct.add(`\u0000${text}`);
      itemIssues.push({ path: `${path}.${k}`, code: parsed.code });
      return;
    }
    if (distinct.has(parsed.key)) return;
    distinct.add(parsed.key);
    values.push(parsed.value);
  });
  if (options.requireOne === true && distinct.size === 0) issues.push({ path, code: "patterns_required" });
  if (distinct.size > max) issues.push({ path, code: "too_many" });
  issues.push(...itemIssues);
  return values;
}

const parsePrefix = (text: string): ItemParse<string> => {
  if (hasControlChar(text)) return { ok: false, code: "invalid_text" };
  const prefix = text.toUpperCase();
  return JIRA_PREFIX.test(prefix) ? { ok: true, value: prefix, key: prefix } : { ok: false, code: "invalid_prefix" };
};

const parseRepo = (text: string): ItemParse<string> => {
  if (hasControlChar(text)) return { ok: false, code: "invalid_text" };
  if (charLength(text) > RULE_SET_LIMITS.repoLength) return { ok: false, code: "too_long" };
  if (/\s/u.test(text)) return { ok: false, code: "has_whitespace" };
  return { ok: true, value: text, key: text };
};

const parseKeyword = (text: string): ItemParse<string> => {
  if (hasControlChar(text)) return { ok: false, code: "invalid_text" };
  if (charLength(text) > RULE_SET_LIMITS.keywordLength) return { ok: false, code: "too_long" };
  return { ok: true, value: text, key: text };
};

const parsePattern = (text: string): ItemParse<ReferencePattern> => {
  const parsed = parseReferencePattern(text);
  return parsed.ok ? { ok: true, value: parsed.pattern, key: parsed.pattern } : { ok: false, code: parsed.error };
};

/** Một dòng; `projectKeys` gom tên dự án (khoá không phân biệt hoa thường) của các dòng phía trên. `null` khi dòng có lỗi. */
function parseRow(input: ProjectMappingInput, index: number, projectKeys: Set<string>, issues: RuleSetIssue[]): ProjectMapping | null {
  const at = `rows.${index}`;
  const before = issues.length;

  let project = "";
  const name = parseText(input.project, RULE_SET_LIMITS.projectLength);
  if (!name.ok) issues.push({ path: `${at}.project`, code: name.code });
  else {
    const key = caseInsensitiveKey(name.value);
    if (projectKeys.has(key)) issues.push({ path: `${at}.project`, code: "duplicate_project" });
    else projectKeys.add(key);
    project = name.value;
  }

  let defaultLogTicket: LogTicket | null = null;
  const ticket = parseTicketField(input.defaultLogTicket ?? "", false);
  if (!ticket.ok) issues.push({ path: `${at}.defaultLogTicket`, code: ticket.code });
  else if (ticket.value === null && input.kind === "B") issues.push({ path: `${at}.defaultLogTicket`, code: "log_ticket_required" });
  else defaultLogTicket = ticket.value;

  const workTypeTickets: WorkTypeTicket[] = [];
  if (input.workTypeTickets.length > RULE_SET_LIMITS.workTypeTickets) issues.push({ path: `${at}.workTypeTickets`, code: "too_many" });
  const workTypeKeys = new Set<string>();
  input.workTypeTickets.forEach((pair, j) => {
    const wt = `${at}.workTypeTickets.${j}`;
    const workType = parseText(pair.workType, RULE_SET_LIMITS.workTypeLength);
    if (!workType.ok) issues.push({ path: `${wt}.workType`, code: workType.code });
    else {
      const key = caseInsensitiveKey(workType.value);
      if (workTypeKeys.has(key)) issues.push({ path: `${wt}.workType`, code: "duplicate_work_type" });
      else workTypeKeys.add(key);
    }
    const pairTicket = parseTicketField(pair.ticket, true);
    if (!pairTicket.ok) issues.push({ path: `${wt}.ticket`, code: pairTicket.code });
    if (workType.ok && pairTicket.ok && pairTicket.value !== null) workTypeTickets.push({ workType: workType.value, ticket: pairTicket.value });
  });

  const max = RULE_SET_LIMITS.signalItems;
  const jiraPrefixes = parseList(input.signals.jiraPrefixes, `${at}.signals.jiraPrefixes`, max, parsePrefix, issues);
  const repos = parseList(input.signals.repos, `${at}.signals.repos`, max, parseRepo, issues);
  const keywords = parseList(input.signals.keywords, `${at}.signals.keywords`, max, parseKeyword, issues);
  const referencePatterns = parseList(input.referencePatterns, `${at}.referencePatterns`, RULE_SET_LIMITS.referencePatterns, parsePattern, issues, { requireOne: true });

  if (issues.length > before) return null;
  return { project, kind: input.kind, defaultLogTicket, workTypeTickets, signals: { jiraPrefixes, repos, keywords }, referencePatterns };
}

/**
 * Chuẩn hoá + kiểm toàn bộ bảng ánh xạ (093 D-2, D-3). Lỗi trả đủ danh sách theo thứ tự đường dẫn (cả bộ `rows` trước, rồi từng dòng
 * theo thứ tự trường), tối đa 100 mục. Tên dự án / loại việc trùng (không phân biệt hoa thường) gắn vào lần xuất hiện sau. Thuần.
 */
export function parseProjectMappings(rows: readonly ProjectMappingInput[]): ProjectMappingsParse {
  const issues: RuleSetIssue[] = [];
  if (rows.length > RULE_SET_LIMITS.rows) issues.push({ path: "rows", code: "too_many" });
  const projectKeys = new Set<string>();
  const parsed: ProjectMapping[] = [];
  rows.forEach((row, i) => {
    const mapping = parseRow(row, i, projectKeys, issues);
    if (mapping !== null) parsed.push(mapping);
  });
  if (issues.length > 0) return { ok: false, issues: issues.slice(0, RULE_SET_LIMITS.issues) };
  return { ok: true, rows: parsed };
}
