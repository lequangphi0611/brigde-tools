import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { parseProjectMapping, type ProjectMappingDto } from "../../shared/project-mapping-dto.ts";
import { parseSharedRuleSet, type SharedRuleSetDto } from "../../shared/shared-rule-set-dto.ts";

/**
 * DTO + gọi API "Bộ rule log work" (093 D-6; khai báo lại, web không import server). Dữ liệu cục bộ của app (không gọi Jira), người được
 * đọc/sửa luôn là người dùng của phiên. `GET /rules` rẻ nên query bật; form của trang tách khỏi dữ liệu query (D-7).
 */

export type { ProjectKind, ProjectMappingDto, WorkTypeTicketDto } from "../../shared/project-mapping-dto.ts";

export interface RuleSetDto {
  readonly id: number;
  readonly version: number;
  /** ISO UTC (Clock của server). */
  readonly savedAt: string;
  readonly rows: readonly ProjectMappingDto[];
}

/**
 * Thân `PUT /rules`: chuỗi thô, server chuẩn hoá. `ruleSetId` (094): bộ đang xem; vắng khi người dùng chưa có bộ nào (server nhắm bộ đang
 * dùng hoặc tạo ngầm bộ đầu tiên). `instruction` (094): nguyên văn ô instruction; vắng thì server giữ instruction hiện hành (thân 093).
 */
export interface SaveRulesBody {
  readonly ruleSetId?: number;
  readonly baseVersion: number | null;
  readonly rows: readonly ProjectMappingDto[];
  readonly instruction?: string;
}

/** Một bộ rule còn sống trong danh sách (094 D-6, `GET /rule-sets`). `version`/`savedAt` `null`: bộ chưa có phiên bản. */
export interface RuleSetSummaryDto {
  readonly id: number;
  readonly name: string;
  readonly active: boolean;
  readonly version: number | null;
  readonly savedAt: string | null;
}

/** Chi tiết một bộ (`GET /rule-sets/:id`): phiên bản hiện hành (`rows: []`, `instruction: ""` khi chưa có phiên bản). */
export interface RuleSetDetailDto extends RuleSetSummaryDto {
  readonly rows: readonly ProjectMappingDto[];
  readonly instruction: string;
}

export interface RuleSetIssue {
  readonly path: string;
  readonly code: string;
}

export interface VersionStamp {
  readonly version: number;
  readonly savedAt: string;
}

export type SaveRulesOutcome =
  | { readonly kind: "saved"; readonly changed: boolean; readonly ruleSet: RuleSetDto }
  | { readonly kind: "invalid"; readonly issues: readonly RuleSetIssue[] }
  | { readonly kind: "conflict"; readonly current: VersionStamp | null }
  /** `404 rule_set_not_found` (094): bộ đang xem đã bị xoá ở nơi khác. */
  | { readonly kind: "set_gone" }
  | { readonly kind: "app_error" };

/** Query 093 (`GET /rules`); trang 094 không còn dùng, giữ cho khoá kiểu và test. */
export const worklogRulesQueryKey = ["worklog-assistant", "rules"] as const;
/** Danh sách bộ còn sống (094). Khoá chi tiết bắt đầu bằng khoá này: invalidate danh sách dùng `exact: true`. */
export const ruleSetsQueryKey = ["worklog-assistant", "rule-sets"] as const;
export const ruleSetQueryKey = (id: number) => ["worklog-assistant", "rule-sets", id] as const;

const RULES_URL = "/api/worklog-assistant/rules";
const SETS_URL = "/api/worklog-assistant/rule-sets";
const ACTIVE_URL = "/api/worklog-assistant/active-rule-set";

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isString = (x: unknown): x is string => typeof x === "string";
const isPositiveInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x > 0;
const isIso = (x: unknown): x is string => isString(x) && !Number.isNaN(Date.parse(x));

const parseMapping = parseProjectMapping;

/** JSON thô → `RuleSetDto`; sai dạng → `null`. */
export function parseRuleSet(json: unknown): RuleSetDto | null {
  if (!isObject(json) || !isPositiveInt(json.id) || !isPositiveInt(json.version) || !isIso(json.savedAt) || !Array.isArray(json.rows)) return null;
  const rows: ProjectMappingDto[] = [];
  for (const r of json.rows) {
    const m = parseMapping(r);
    if (m === null) return null;
    rows.push(m);
  }
  return { id: json.id, version: json.version, savedAt: json.savedAt, rows };
}

/** Thân `GET /rules` → `{ ruleSet }`; sai dạng → `undefined` (hook coi là lỗi tải). */
export function parseRulesResponse(json: unknown): { readonly ruleSet: RuleSetDto | null } | undefined {
  if (!isObject(json) || !("ruleSet" in json)) return undefined;
  if (json.ruleSet === null) return { ruleSet: null };
  const ruleSet = parseRuleSet(json.ruleSet);
  return ruleSet === null ? undefined : { ruleSet };
}

export function loadRules(signal: AbortSignal): Promise<FetchResult<{ readonly ruleSet: RuleSetDto | null } | undefined>> {
  return getJson(RULES_URL, signal, parseRulesResponse);
}

function parseStamp(json: unknown): VersionStamp | null | undefined {
  if (json === null) return null;
  if (!isObject(json) || !isPositiveInt(json.version) || !isIso(json.savedAt)) return undefined;
  return { version: json.version, savedAt: json.savedAt };
}

/**
 * Phản hồi của `PUT /rules` → kết quả (thuần, có test). `400 invalid_input`, `415`, 5xx, lỗi mạng (`null`), thân sai dạng, mã lạ → `app_error`
 * (UI: một dòng lỗi, form giữ nguyên).
 */
export function saveRulesOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): SaveRulesOutcome {
  if (r === null || !isObject(r.json)) return { kind: "app_error" };
  const j = r.json;
  if (r.status === 200) {
    const ruleSet = parseRuleSet(j.ruleSet);
    return typeof j.changed === "boolean" && ruleSet !== null ? { kind: "saved", changed: j.changed, ruleSet } : { kind: "app_error" };
  }
  if (r.status === 400 && j.error === "invalid_rule_set" && Array.isArray(j.issues)) {
    const issues: RuleSetIssue[] = [];
    for (const i of j.issues) {
      if (!isObject(i) || !isString(i.path) || !isString(i.code)) return { kind: "app_error" };
      issues.push({ path: i.path, code: i.code });
    }
    return { kind: "invalid", issues };
  }
  if (r.status === 409 && j.error === "version_conflict") {
    const current = parseStamp(j.current);
    return current === undefined ? { kind: "app_error" } : { kind: "conflict", current };
  }
  if (r.status === 404 && j.error === "rule_set_not_found") return { kind: "set_gone" };
  return { kind: "app_error" };
}

/** `PUT /rules`. Không bao giờ ném. */
export async function saveRules(body: SaveRulesBody): Promise<SaveRulesOutcome> {
  try {
    const res = await fetch(RULES_URL, {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
    return saveRulesOutcomeOf({ status: res.status, json: await res.json().catch(() => null) });
  } catch {
    return saveRulesOutcomeOf(null);
  }
}

// ---- 094: nhiều bộ rule (`/rule-sets`, `/active-rule-set`) ----

const isNullableVersion = (x: unknown): x is number | null => x === null || isPositiveInt(x);
const isNullableIso = (x: unknown): x is string | null => x === null || isIso(x);

/** JSON thô → `RuleSetSummaryDto`; sai dạng → `null`. */
export function parseRuleSetSummary(json: unknown): RuleSetSummaryDto | null {
  if (!isObject(json) || !isPositiveInt(json.id) || !isString(json.name) || typeof json.active !== "boolean") return null;
  if (!isNullableVersion(json.version) || !isNullableIso(json.savedAt) || (json.version === null) !== (json.savedAt === null)) return null;
  return { id: json.id, name: json.name, active: json.active, version: json.version, savedAt: json.savedAt };
}

/** Thân `{ ruleSets: [...] }` (`GET /rule-sets`, `PUT /active-rule-set`) → danh sách; sai dạng → `undefined`. */
export function parseRuleSetsResponse(json: unknown): readonly RuleSetSummaryDto[] | undefined {
  if (!isObject(json) || !Array.isArray(json.ruleSets)) return undefined;
  const out: RuleSetSummaryDto[] = [];
  for (const x of json.ruleSets) {
    const s = parseRuleSetSummary(x);
    if (s === null) return undefined;
    out.push(s);
  }
  return out;
}

/** Thân `GET /rule-sets/:id` → chi tiết; sai dạng → `undefined`. */
export function parseRuleSetDetailResponse(json: unknown): RuleSetDetailDto | undefined {
  if (!isObject(json) || !isObject(json.ruleSet)) return undefined;
  const d = json.ruleSet;
  const summary = parseRuleSetSummary(d);
  if (summary === null || !Array.isArray(d.rows) || !isString(d.instruction)) return undefined;
  const rows: ProjectMappingDto[] = [];
  for (const r of d.rows) {
    const m = parseMapping(r);
    if (m === null) return undefined;
    rows.push(m);
  }
  return { ...summary, rows, instruction: d.instruction };
}

export function loadRuleSets(signal: AbortSignal): Promise<FetchResult<readonly RuleSetSummaryDto[] | undefined>> {
  return getJson(SETS_URL, signal, parseRuleSetsResponse);
}

export function loadRuleSet(id: number, signal: AbortSignal): Promise<FetchResult<RuleSetDetailDto | undefined>> {
  return getJson(`${SETS_URL}/${id}`, signal, parseRuleSetDetailResponse);
}

/** Mã lỗi tên trả về từ server (`400 invalid_name` `code`, hoặc `409 duplicate_name`). */
export type NameErrorCode = "required" | "too_long" | "invalid_text" | "duplicate_name" | (string & {});

/**
 * Kết quả một thao tác bộ (tạo, đổi tên, xoá, đặt bộ đang dùng). `403`, `400 invalid_input`, `415`, 5xx, mạng, thân sai dạng, mã lạ →
 * `app_error` (mục UI 094: một câu theo thao tác).
 */
export type RuleSetOpOutcome<T> =
  | { readonly kind: "ok"; readonly value: T }
  | { readonly kind: "name_error"; readonly code: NameErrorCode }
  | { readonly kind: "too_many_rule_sets"; readonly max: number }
  | { readonly kind: "not_found" }
  | { readonly kind: "rule_set_active" }
  | { readonly kind: "app_error" };

/** Phản hồi thô → kết quả thao tác (thuần, có test). `okStatus` + `parseOk` quyết thành công; còn lại theo mã lỗi chung của `/rule-sets`. */
export function ruleSetOpOutcomeOf<T>(
  r: { readonly status: number; readonly json: unknown } | null,
  okStatus: number,
  parseOk: (json: unknown) => T | undefined,
): RuleSetOpOutcome<T> {
  if (r === null) return { kind: "app_error" };
  if (r.status === okStatus) {
    const value = parseOk(r.json);
    return value === undefined ? { kind: "app_error" } : { kind: "ok", value };
  }
  if (!isObject(r.json)) return { kind: "app_error" };
  const j = r.json;
  if (r.status === 400 && j.error === "invalid_name" && isString(j.code)) return { kind: "name_error", code: j.code };
  if (r.status === 409 && j.error === "duplicate_name") return { kind: "name_error", code: "duplicate_name" };
  if (r.status === 409 && j.error === "too_many_rule_sets" && isPositiveInt(j.max)) return { kind: "too_many_rule_sets", max: j.max };
  if (r.status === 409 && j.error === "rule_set_active") return { kind: "rule_set_active" };
  if (r.status === 404 && j.error === "not_found") return { kind: "not_found" };
  return { kind: "app_error" };
}

const summaryOf = (json: unknown): RuleSetSummaryDto | undefined => (isObject(json) ? (parseRuleSetSummary(json.ruleSet) ?? undefined) : undefined);

/** Gửi một lời gọi ghi (luôn `Content-Type: application/json`); `null` khi lỗi mạng. Không bao giờ ném. */
async function write(method: "POST" | "PATCH" | "PUT" | "DELETE", url: string, body: unknown): Promise<{ readonly status: number; readonly json: unknown } | null> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, json: res.status === 204 ? null : await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

/** `POST /rule-sets` thân đúng `{ name }` → `201 { ruleSet }`. */
export async function createRuleSet(name: string): Promise<RuleSetOpOutcome<RuleSetSummaryDto>> {
  return ruleSetOpOutcomeOf(await write("POST", SETS_URL, { name }), 201, summaryOf);
}

/** `PATCH /rule-sets/:id` thân đúng `{ name }` → `200 { ruleSet }` (phiên bản, giờ lưu không đổi). */
export async function renameRuleSet(id: number, name: string): Promise<RuleSetOpOutcome<RuleSetSummaryDto>> {
  return ruleSetOpOutcomeOf(await write("PATCH", `${SETS_URL}/${id}`, { name }), 200, summaryOf);
}

/** `DELETE /rule-sets/:id` (thân `{}`) → `204`. */
export async function deleteRuleSet(id: number): Promise<RuleSetOpOutcome<true>> {
  return ruleSetOpOutcomeOf(await write("DELETE", `${SETS_URL}/${id}`, {}), 204, () => true);
}

/** `PUT /active-rule-set` thân đúng `{ ruleSetId }` → `200 { ruleSets }` (danh sách sau khi đổi). */
export async function activateRuleSet(id: number): Promise<RuleSetOpOutcome<readonly RuleSetSummaryDto[]>> {
  return ruleSetOpOutcomeOf(await write("PUT", ACTIVE_URL, { ruleSetId: id }), 200, parseRuleSetsResponse);
}

// ---- 098: xem lại instruction bằng AI (`POST /rules/instruction-review`, không trạng thái) ----

const REVIEW_URL = "/api/worklog-assistant/rules/instruction-review";

/** Thân `POST /rules/instruction-review`: đúng hai khoá, nội dung form hiện tại (instruction nguyên văn ô, bảng như `PUT /rules`). */
export interface InstructionReviewBody {
  readonly instruction: string;
  readonly rows: readonly ProjectMappingDto[];
}

export const INSTRUCTION_FINDING_KINDS = ["missing", "contradiction", "vague", "table_gap"] as const;
export type InstructionFindingKind = (typeof INSTRUCTION_FINDING_KINDS)[number];

export interface InstructionFindingDto {
  readonly kind: InstructionFindingKind;
  readonly text: string;
  /** Tên dự án đúng như trong bảng, hoặc `null`. */
  readonly project: string | null;
}

/** Lý do Notice key (098 mục UI): `409 ai_unavailable` (115 thêm `shared_key_off`) + `502 ai_failed` `key_rejected`/`access_denied` (Thử lại không chữa được). */
export const REVIEW_NOTICE_REASONS = ["key_not_set", "key_needs_reentry", "shared_key_off", "key_rejected", "access_denied", "base_url_not_set", "base_url_needs_reentry"] as const;
export type ReviewNoticeReason = (typeof REVIEW_NOTICE_REASONS)[number];

/** Lý do lỗi có "Thử lại" (trừ `instruction_empty`); lý do lạ của `502 ai_failed` → `failed`; mạng/5xx/thân sai → `app_error`. */
export const REVIEW_ERROR_REASONS = ["timeout", "rate_limited", "unreachable", "bad_output", "failed", "aborted", "instruction_empty", "app_error"] as const;
export type ReviewErrorReason = (typeof REVIEW_ERROR_REASONS)[number];

export type InstructionReviewOutcome =
  | { readonly kind: "result"; readonly instruction: string; readonly findings: readonly InstructionFindingDto[]; readonly rewrite: string | null }
  /** `400 invalid_rule_set`: hộp đóng, lỗi theo ô như khi lưu. */
  | { readonly kind: "invalid"; readonly issues: readonly RuleSetIssue[] }
  | { readonly kind: "ai_unavailable"; readonly reason: ReviewNoticeReason }
  | { readonly kind: "error"; readonly reason: ReviewErrorReason };

const isNoticeReason = (x: unknown): x is ReviewNoticeReason => isString(x) && (REVIEW_NOTICE_REASONS as readonly string[]).includes(x);
const isErrorReason = (x: unknown): x is ReviewErrorReason => isString(x) && (REVIEW_ERROR_REASONS as readonly string[]).includes(x);

function parseFinding(json: unknown): InstructionFindingDto | null {
  if (!isObject(json) || !isString(json.text) || !(json.project === null || isString(json.project))) return null;
  if (!isString(json.kind) || !(INSTRUCTION_FINDING_KINDS as readonly string[]).includes(json.kind)) return null;
  return { kind: json.kind as InstructionFindingKind, text: json.text, project: json.project };
}

/**
 * Phản hồi của `POST /rules/instruction-review` → kết quả (thuần, có test; 098 mục UI "Ánh xạ response → trạng thái"). `200` → `result`;
 * `409 ai_unavailable` (lý do key/base URL) và `502 ai_failed` `key_rejected`/`access_denied` → `ai_unavailable`; `502 ai_failed` khác →
 * `error` (lý do lạ → `failed`); `400 instruction_empty` → `error`; `400 invalid_rule_set` → `invalid`; còn lại (mạng, 5xx, `400
 * invalid_input`, `403`, thân sai dạng) → `error app_error`.
 */
export function instructionReviewOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): InstructionReviewOutcome {
  const appError = { kind: "error", reason: "app_error" } as const;
  if (r === null || !isObject(r.json)) return appError;
  const j = r.json;
  if (r.status === 200) {
    if (!isString(j.instruction) || !Array.isArray(j.findings) || !(j.rewrite === null || isString(j.rewrite))) return appError;
    const findings: InstructionFindingDto[] = [];
    for (const f of j.findings) {
      const finding = parseFinding(f);
      if (finding === null) return appError;
      findings.push(finding);
    }
    return { kind: "result", instruction: j.instruction, findings, rewrite: j.rewrite };
  }
  if (r.status === 400 && j.error === "invalid_rule_set" && Array.isArray(j.issues)) {
    const issues: RuleSetIssue[] = [];
    for (const i of j.issues) {
      if (!isObject(i) || !isString(i.path) || !isString(i.code)) return appError;
      issues.push({ path: i.path, code: i.code });
    }
    return { kind: "invalid", issues };
  }
  if (r.status === 400 && j.error === "instruction_empty") return { kind: "error", reason: "instruction_empty" };
  if (r.status === 409 && j.error === "ai_unavailable" && isNoticeReason(j.reason) && j.reason !== "key_rejected" && j.reason !== "access_denied") {
    return { kind: "ai_unavailable", reason: j.reason };
  }
  if (r.status === 502 && j.error === "ai_failed") {
    if (j.reason === "key_rejected" || j.reason === "access_denied") return { kind: "ai_unavailable", reason: j.reason };
    return { kind: "error", reason: isErrorReason(j.reason) && j.reason !== "instruction_empty" && j.reason !== "app_error" ? j.reason : "failed" };
  }
  return appError;
}

/** `POST /rules/instruction-review`. Không bao giờ ném; huỷ (`signal`) → `error app_error` (bên gọi bỏ kết quả về muộn). */
export async function reviewInstruction(body: InstructionReviewBody, signal: AbortSignal): Promise<InstructionReviewOutcome> {
  try {
    const res = await fetch(REVIEW_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ instruction: body.instruction, rows: body.rows }),
      signal,
    });
    return instructionReviewOutcomeOf({ status: res.status, json: await res.json().catch(() => null) });
  } catch {
    return instructionReviewOutcomeOf(null);
  }
}

// ---- 099: ví dụ học từ lần sửa (`GET /edit-examples?ruleSetId=`, `DELETE /edit-examples/:id`) ----

const EXAMPLES_URL = "/api/worklog-assistant/edit-examples";

export const EDIT_EXAMPLE_FIELDS = ["logTicket", "workRef", "durationMinutes", "description"] as const;
export type EditExampleField = (typeof EDIT_EXAMPLE_FIELDS)[number];

/** Bốn trường so sánh của một dòng (bản AI soạn hoặc bản đã log). */
export interface ExampleFieldsDto {
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
}

export interface EditExampleDto {
  readonly id: number;
  readonly createdAt: string;
  /** `"HH:mm DD/MM/YYYY"` giờ VN (server định dạng). */
  readonly createdTime: string;
  /** `YYYY-MM-DD`: ngày của worklog đã log. */
  readonly date: string;
  readonly message: string;
  readonly aiDraft: ExampleFieldsDto;
  readonly logged: ExampleFieldsDto;
  readonly changed: readonly EditExampleField[];
  readonly usable: boolean;
}

export interface EditExamplesDto {
  readonly max: number;
  readonly perPrompt: number;
  /** Mới → cũ (web không sắp lại). */
  readonly examples: readonly EditExampleDto[];
}

/** Khoá query ví dụ của một bộ; invalidate mọi bộ bằng `editExamplesRootKey`. */
export const editExamplesRootKey = ["worklog-assistant", "edit-examples"] as const;
export const editExamplesQueryKey = (ruleSetId: number) => ["worklog-assistant", "edit-examples", ruleSetId] as const;

const isNullableString = (x: unknown): x is string | null => x === null || isString(x);
const isField = (x: unknown): x is EditExampleField => isString(x) && (EDIT_EXAMPLE_FIELDS as readonly string[]).includes(x);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseExampleFields(json: unknown): ExampleFieldsDto | null {
  if (!isObject(json) || !isNullableString(json.logTicket) || !isNullableString(json.workRef) || !isString(json.description)) return null;
  if (!(json.durationMinutes === null || isPositiveInt(json.durationMinutes))) return null;
  return { logTicket: json.logTicket, workRef: json.workRef, durationMinutes: json.durationMinutes, description: json.description };
}

function parseEditExample(json: unknown): EditExampleDto | null {
  if (!isObject(json) || !isPositiveInt(json.id) || !isIso(json.createdAt) || !isString(json.createdTime) || !isString(json.date) || !DATE.test(json.date)) return null;
  if (!isString(json.message) || typeof json.usable !== "boolean" || !Array.isArray(json.changed) || !json.changed.every(isField)) return null;
  const aiDraft = parseExampleFields(json.aiDraft);
  const logged = parseExampleFields(json.logged);
  if (aiDraft === null || logged === null) return null;
  return { id: json.id, createdAt: json.createdAt, createdTime: json.createdTime, date: json.date, message: json.message, aiDraft, logged, changed: [...json.changed], usable: json.usable };
}

/** Thân `GET /edit-examples` → DTO; sai dạng → `undefined` (hook coi là lỗi tải). */
export function parseEditExamplesResponse(json: unknown): EditExamplesDto | undefined {
  if (!isObject(json) || !isPositiveInt(json.max) || !isPositiveInt(json.perPrompt) || !Array.isArray(json.examples)) return undefined;
  const examples: EditExampleDto[] = [];
  for (const x of json.examples) {
    const e = parseEditExample(x);
    if (e === null) return undefined;
    examples.push(e);
  }
  return { max: json.max, perPrompt: json.perPrompt, examples };
}

export function loadEditExamples(ruleSetId: number, signal: AbortSignal): Promise<FetchResult<EditExamplesDto | undefined>> {
  return getJson(`${EXAMPLES_URL}?ruleSetId=${ruleSetId}`, signal, parseEditExamplesResponse);
}

/** Kết quả xoá: `deleted` (200), `gone` (404: coi như đã xoá), `error` (mạng, 5xx, thân sai dạng, mã khác). */
export type DeleteExampleOutcome = "deleted" | "gone" | "error";

/** Phản hồi thô của `DELETE /edit-examples/:id` → kết quả (thuần, có test). */
export function deleteExampleOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): DeleteExampleOutcome {
  if (r === null || !isObject(r.json)) return "error";
  if (r.status === 200 && r.json.deleted === true) return "deleted";
  if (r.status === 404 && r.json.error === "not_found") return "gone";
  return "error";
}

/** `DELETE /edit-examples/:id` (thân `{}`). Không bao giờ ném. */
export async function deleteEditExample(id: number): Promise<DeleteExampleOutcome> {
  return deleteExampleOutcomeOf(await write("DELETE", `${EXAMPLES_URL}/${id}`, {}));
}

// ---- 100: share bộ của chính người dùng (`GET|PUT|DELETE /rule-sets/:id/share`) ----

/** Bản share hiện có của một bộ (`RuleSetShareDto`, 100 D-6): phiên bản và tên ghim lúc share. */
export interface RuleSetShareDto {
  readonly version: number;
  readonly name: string;
  readonly sharedAt: string;
}

/** `GET /rule-sets/:id/share`: bản share (hoặc `null`), cờ bản share cũ, bản xem trước (= đúng cái người khác sẽ thấy nếu share ngay). */
export interface RuleSetShareViewDto {
  readonly share: RuleSetShareDto | null;
  readonly outdated: boolean;
  readonly preview: SharedRuleSetDto | null;
}

/** Khoá query trạng thái share của bộ `id` (bắt đầu bằng khoá chi tiết bộ). */
export const ruleSetShareQueryKey = (id: number) => ["worklog-assistant", "rule-sets", id, "share"] as const;
/** Mọi khoá trạng thái share (`["worklog-assistant","rule-sets",<id>,"share"]`). */
export const isRuleSetShareKey = (key: readonly unknown[]): boolean => key.length === 4 && key[0] === "worklog-assistant" && key[1] === "rule-sets" && key[3] === "share";

function parseShare(json: unknown): RuleSetShareDto | null | undefined {
  if (json === null) return null;
  if (!isObject(json) || !isPositiveInt(json.version) || !isString(json.name) || !isIso(json.sharedAt)) return undefined;
  return { version: json.version, name: json.name, sharedAt: json.sharedAt };
}

/** Thân `GET /rule-sets/:id/share` → DTO; sai dạng → `undefined`. */
export function parseRuleSetShareResponse(json: unknown): RuleSetShareViewDto | undefined {
  if (!isObject(json) || typeof json.outdated !== "boolean") return undefined;
  const share = parseShare(json.share);
  const preview = json.preview === null ? null : parseSharedRuleSet(json.preview);
  if (share === undefined || (json.preview !== null && preview === null)) return undefined;
  return { share, outdated: json.outdated, preview };
}

export function loadRuleSetShare(id: number, signal: AbortSignal): Promise<FetchResult<RuleSetShareViewDto | undefined>> {
  return getJson(`${SETS_URL}/${id}/share`, signal, parseRuleSetShareResponse);
}

/** Kết quả "Share" / "Cập nhật bản share". `409 version_conflict`: không share, hộp tải lại bản xem trước. */
export type ShareOutcome =
  | { readonly kind: "shared"; readonly changed: boolean; readonly share: RuleSetShareDto }
  | { readonly kind: "conflict" }
  | { readonly kind: "not_found" }
  | { readonly kind: "app_error" };

/** Phản hồi thô của `PUT /rule-sets/:id/share` → kết quả (thuần, có test). */
export function shareOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): ShareOutcome {
  if (r === null || !isObject(r.json)) return { kind: "app_error" };
  const j = r.json;
  if (r.status === 200) {
    const share = parseShare(j.share);
    return typeof j.changed === "boolean" && share !== null && share !== undefined ? { kind: "shared", changed: j.changed, share } : { kind: "app_error" };
  }
  if (r.status === 409 && j.error === "version_conflict") return { kind: "conflict" };
  if (r.status === 404 && j.error === "not_found") return { kind: "not_found" };
  return { kind: "app_error" };
}

/** Kết quả "Tắt share". */
export type UnshareOutcome = "unshared" | "not_found" | "app_error";

export function unshareOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): UnshareOutcome {
  if (r === null) return "app_error";
  if (r.status === 204) return "unshared";
  return r.status === 404 && isObject(r.json) && r.json.error === "not_found" ? "not_found" : "app_error";
}

/** `PUT /rule-sets/:id/share` thân đúng `{ version }` (phiên bản của bản xem trước). Không bao giờ ném. */
export async function shareRuleSet(id: number, version: number): Promise<ShareOutcome> {
  return shareOutcomeOf(await write("PUT", `${SETS_URL}/${id}/share`, { version }));
}

/** `DELETE /rule-sets/:id/share` (thân `{}`) → `204`. Không bao giờ ném. */
export async function unshareRuleSet(id: number): Promise<UnshareOutcome> {
  return unshareOutcomeOf(await write("DELETE", `${SETS_URL}/${id}/share`, {}));
}

// ---- 093b: kiểm ticket bộ rule trên Jira (`GET /rule-sets/:id/ticket-check?version=`, D-8) ----

/** Trạng thái một ticket (D-3). */
export type RuleTicketStatus = "ok" | "not_found" | "forbidden" | "unchecked" | "skipped";
const TICKET_STATUSES: readonly RuleTicketStatus[] = ["ok", "not_found", "forbidden", "unchecked", "skipped"];

export interface RuleTicketDto {
  readonly key: string;
  readonly status: RuleTicketStatus;
}

/** Lý do dừng giữa chừng (lỗi chung của Jira; không bao giờ là cảnh báo theo ticket). */
export type RuleTicketStopDto =
  | { readonly kind: "redirect" }
  | { readonly kind: "not_jira" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "unreachable"; readonly reason: string };

export interface RuleTicketCheckDto {
  readonly ruleSetId: number;
  readonly version: number;
  readonly tickets: readonly RuleTicketDto[];
  readonly stopped: RuleTicketStopDto | null;
}

/** Mã `409` của route: chưa kiểm được vì kết nối Jira (lưu vẫn thành công). */
export type TicketCheckNotCheckedReason = "jira_url_not_set" | "not_connected" | "needs_reentry";
const NOT_CHECKED_REASONS: readonly TicketCheckNotCheckedReason[] = ["jira_url_not_set", "not_connected", "needs_reentry"];

/**
 * Kết quả gọi route kiểm. `404` (bộ/phiên bản không còn, hoặc không phải của mình) → `not_found`; `400`, 5xx, `403`, mạng, thân sai dạng,
 * mã lạ → `app_error` (mục UI 093b: khối `error`).
 */
export type TicketCheckOutcome =
  | { readonly kind: "done"; readonly check: RuleTicketCheckDto }
  | { readonly kind: "not_checked"; readonly reason: TicketCheckNotCheckedReason }
  | { readonly kind: "not_found" }
  | { readonly kind: "app_error" };

function parseStop(json: unknown): RuleTicketStopDto | null | undefined {
  if (json === null) return null;
  if (!isObject(json)) return undefined;
  switch (json.kind) {
    case "redirect":
    case "not_jira":
      return { kind: json.kind };
    case "http":
      return typeof json.status === "number" && Number.isInteger(json.status) && json.status >= 100 && json.status <= 599 ? { kind: "http", status: json.status } : undefined;
    case "unreachable":
      return isString(json.reason) ? { kind: "unreachable", reason: json.reason } : undefined;
    default:
      return undefined;
  }
}

/** JSON thô của `200` → DTO; sai dạng (khoá lạ của trạng thái, thiếu trường) → `null`. */
export function parseRuleTicketCheck(json: unknown): RuleTicketCheckDto | null {
  if (!isObject(json) || !isPositiveInt(json.ruleSetId) || !isPositiveInt(json.version) || !Array.isArray(json.tickets)) return null;
  const tickets: RuleTicketDto[] = [];
  for (const t of json.tickets) {
    if (!isObject(t) || !isString(t.key) || t.key === "" || !TICKET_STATUSES.includes(t.status as RuleTicketStatus)) return null;
    tickets.push({ key: t.key, status: t.status as RuleTicketStatus });
  }
  const stopped = parseStop(json.stopped);
  if (stopped === undefined) return null;
  return { ruleSetId: json.ruleSetId, version: json.version, tickets, stopped };
}

/** Phản hồi thô → kết quả (thuần, có test). */
export function ticketCheckOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): TicketCheckOutcome {
  if (r === null) return { kind: "app_error" };
  if (r.status === 200) {
    const check = parseRuleTicketCheck(r.json);
    return check === null ? { kind: "app_error" } : { kind: "done", check };
  }
  if (r.status === 409 && isObject(r.json) && NOT_CHECKED_REASONS.includes(r.json.error as TicketCheckNotCheckedReason)) {
    return { kind: "not_checked", reason: r.json.error as TicketCheckNotCheckedReason };
  }
  if (r.status === 404 && isObject(r.json) && r.json.error === "not_found") return { kind: "not_found" };
  return { kind: "app_error" };
}

/** `GET /rule-sets/:id/ticket-check?version=<n>` (chỉ đọc, không cache). Không bao giờ ném; huỷ → `app_error` (người gọi bỏ theo seq). */
export async function checkRuleTickets(id: number, version: number, signal: AbortSignal): Promise<TicketCheckOutcome> {
  try {
    const res = await fetch(`${SETS_URL}/${id}/ticket-check?version=${version}`, { headers: { accept: "application/json" }, cache: "no-store", signal });
    return ticketCheckOutcomeOf({ status: res.status, json: await res.json().catch(() => null) });
  } catch {
    return ticketCheckOutcomeOf(null);
  }
}
