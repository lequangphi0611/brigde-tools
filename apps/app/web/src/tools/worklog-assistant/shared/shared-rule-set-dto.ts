import { isObject, parseProjectMappings, type ProjectMappingDto } from "./project-mapping-dto.ts";

/**
 * Bộ rule được share (100 D-6), khai báo lại ở web. `id` = id bộ gốc; `ownerName` = username người share; `sharedAt` ISO UTC. Không bao giờ
 * có userId, email, savedAt, bộ khác của chủ (server chỉ trả các khoá này). `SharedRuleSetDto` cũng là `preview` của chủ.
 */
export interface SharedRuleSetSummaryDto {
  readonly id: number;
  readonly name: string;
  readonly ownerName: string;
  readonly version: number;
  readonly sharedAt: string;
  readonly projectCount: number;
}

export interface SharedRuleSetDto extends SharedRuleSetSummaryDto {
  readonly rows: readonly ProjectMappingDto[];
  readonly instruction: string;
}

const isPositiveInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x > 0;
const isCount = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0;
const isIso = (x: unknown): x is string => typeof x === "string" && !Number.isNaN(Date.parse(x));

/** JSON thô → tóm tắt; sai dạng → `null`. */
export function parseSharedRuleSetSummary(json: unknown): SharedRuleSetSummaryDto | null {
  if (!isObject(json) || !isPositiveInt(json.id) || typeof json.name !== "string" || typeof json.ownerName !== "string") return null;
  if (!isPositiveInt(json.version) || !isIso(json.sharedAt) || !isCount(json.projectCount)) return null;
  return { id: json.id, name: json.name, ownerName: json.ownerName, version: json.version, sharedAt: json.sharedAt, projectCount: json.projectCount };
}

/** JSON thô → bộ được share (tóm tắt + `rows` + `instruction`); sai dạng → `null`. */
export function parseSharedRuleSet(json: unknown): SharedRuleSetDto | null {
  const summary = parseSharedRuleSetSummary(json);
  if (summary === null || !isObject(json) || typeof json.instruction !== "string") return null;
  const rows = parseProjectMappings(json.rows);
  return rows === null ? null : { ...summary, rows, instruction: json.instruction };
}
