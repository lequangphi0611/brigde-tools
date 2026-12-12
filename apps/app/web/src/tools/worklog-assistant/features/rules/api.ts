import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/**
 * DTO + gọi API "Bộ rule log work" (093 D-6; khai báo lại, web không import server). Dữ liệu cục bộ của app (không gọi Jira), người được
 * đọc/sửa luôn là người dùng của phiên. `GET /rules` rẻ nên query bật; form của trang tách khỏi dữ liệu query (D-7).
 */

export type ProjectKind = "A" | "B";

export interface WorkTypeTicketDto {
  readonly workType: string;
  readonly ticket: string;
}

export interface ProjectMappingDto {
  readonly project: string;
  readonly kind: ProjectKind;
  readonly defaultLogTicket: string | null;
  readonly workTypeTickets: readonly WorkTypeTicketDto[];
  readonly signals: { readonly jiraPrefixes: readonly string[]; readonly repos: readonly string[]; readonly keywords: readonly string[] };
  readonly referencePatterns: readonly string[];
}

export interface RuleSetDto {
  readonly id: number;
  readonly version: number;
  /** ISO UTC (Clock của server). */
  readonly savedAt: string;
  readonly rows: readonly ProjectMappingDto[];
}

/** Thân `PUT /rules`: chuỗi thô, server chuẩn hoá (mọi khoá bắt buộc). */
export interface SaveRulesBody {
  readonly baseVersion: number | null;
  readonly rows: readonly ProjectMappingDto[];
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
  | { readonly kind: "app_error" };

export const worklogRulesQueryKey = ["worklog-assistant", "rules"] as const;

const RULES_URL = "/api/worklog-assistant/rules";

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isString = (x: unknown): x is string => typeof x === "string";
const isStringList = (x: unknown): x is string[] => Array.isArray(x) && x.every(isString);
const isPositiveInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x > 0;
const isIso = (x: unknown): x is string => isString(x) && !Number.isNaN(Date.parse(x));

function parseMapping(json: unknown): ProjectMappingDto | null {
  if (!isObject(json) || !isString(json.project) || (json.kind !== "A" && json.kind !== "B")) return null;
  if (!(json.defaultLogTicket === null || isString(json.defaultLogTicket))) return null;
  if (!Array.isArray(json.workTypeTickets)) return null;
  const workTypeTickets: WorkTypeTicketDto[] = [];
  for (const w of json.workTypeTickets) {
    if (!isObject(w) || !isString(w.workType) || !isString(w.ticket)) return null;
    workTypeTickets.push({ workType: w.workType, ticket: w.ticket });
  }
  const s = json.signals;
  if (!isObject(s) || !isStringList(s.jiraPrefixes) || !isStringList(s.repos) || !isStringList(s.keywords)) return null;
  if (!isStringList(json.referencePatterns)) return null;
  return {
    project: json.project,
    kind: json.kind,
    defaultLogTicket: json.defaultLogTicket,
    workTypeTickets,
    signals: { jiraPrefixes: [...s.jiraPrefixes], repos: [...s.repos], keywords: [...s.keywords] },
    referencePatterns: [...json.referencePatterns],
  };
}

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
