import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { isObject } from "../../shared/project-mapping-dto.ts";
import { parseSharedRuleSet, parseSharedRuleSetSummary, type SharedRuleSetDto, type SharedRuleSetSummaryDto } from "../../shared/shared-rule-set-dto.ts";
import { parseRuleSetSummary, type RuleSetSummaryDto } from "../rules/index.ts";

const SHARED_URL = "/api/worklog-assistant/shared-rule-sets";

/** Danh sách bộ được share (100 D-6). Khoá chi tiết bắt đầu bằng khoá này: `invalidateQueries` khoá này tải lại cả hai. */
export const sharedRuleSetsQueryKey = ["worklog-assistant", "shared-rule-sets"] as const;
export const sharedRuleSetQueryKey = (id: number) => ["worklog-assistant", "shared-rule-sets", id] as const;

/** Thân `GET /shared-rule-sets` → danh sách; sai dạng → `undefined`. */
export function parseSharedRuleSetsResponse(json: unknown): readonly SharedRuleSetSummaryDto[] | undefined {
  if (!isObject(json) || !Array.isArray(json.sharedRuleSets)) return undefined;
  const out: SharedRuleSetSummaryDto[] = [];
  for (const item of json.sharedRuleSets) {
    const s = parseSharedRuleSetSummary(item);
    if (s === null) return undefined;
    out.push(s);
  }
  return out;
}

/** Thân `GET /shared-rule-sets/:id` → chi tiết; sai dạng → `undefined`. */
export function parseSharedRuleSetResponse(json: unknown): SharedRuleSetDto | undefined {
  return isObject(json) ? (parseSharedRuleSet(json.sharedRuleSet) ?? undefined) : undefined;
}

export function loadSharedRuleSets(signal: AbortSignal): Promise<FetchResult<readonly SharedRuleSetSummaryDto[] | undefined>> {
  return getJson(SHARED_URL, signal, parseSharedRuleSetsResponse);
}

export function loadSharedRuleSet(id: number, signal: AbortSignal): Promise<FetchResult<SharedRuleSetDto | undefined>> {
  return getJson(`${SHARED_URL}/${id}`, signal, parseSharedRuleSetResponse);
}

/** Kết quả "Copy" (`POST /shared-rule-sets/:id/copy`). */
export type CopyOutcome =
  | { readonly kind: "copied"; readonly ruleSet: RuleSetSummaryDto }
  | { readonly kind: "name_error"; readonly code: string }
  | { readonly kind: "too_many_rule_sets"; readonly max: number }
  | { readonly kind: "share_changed" }
  | { readonly kind: "shared_content_invalid" }
  | { readonly kind: "not_found" }
  | { readonly kind: "app_error" };

/** Phản hồi thô → kết quả copy (thuần, có test). */
export function copyOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): CopyOutcome {
  if (r === null || !isObject(r.json)) return { kind: "app_error" };
  const j = r.json;
  if (r.status === 201) {
    const ruleSet = parseRuleSetSummary(j.ruleSet);
    return ruleSet === null ? { kind: "app_error" } : { kind: "copied", ruleSet };
  }
  if (r.status === 400 && j.error === "invalid_name" && typeof j.code === "string") return { kind: "name_error", code: j.code };
  if (r.status === 404 && j.error === "not_found") return { kind: "not_found" };
  if (r.status === 409) {
    if (j.error === "duplicate_name") return { kind: "name_error", code: "duplicate_name" };
    if (j.error === "too_many_rule_sets" && typeof j.max === "number" && Number.isInteger(j.max) && j.max > 0) return { kind: "too_many_rule_sets", max: j.max };
    if (j.error === "share_changed") return { kind: "share_changed" };
    if (j.error === "shared_content_invalid") return { kind: "shared_content_invalid" };
  }
  return { kind: "app_error" };
}

/** `POST /shared-rule-sets/:id/copy` thân đúng `{ version, name }` → `201 { ruleSet }`. Không bao giờ ném. */
export async function copySharedRuleSet(id: number, version: number, name: string): Promise<CopyOutcome> {
  try {
    const res = await fetch(`${SHARED_URL}/${id}/copy`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ version, name }),
    });
    return copyOutcomeOf({ status: res.status, json: await res.json().catch(() => null) });
  } catch {
    return { kind: "app_error" };
  }
}
