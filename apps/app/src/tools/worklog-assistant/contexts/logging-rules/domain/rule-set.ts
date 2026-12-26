import type { ProjectMapping } from "./project-mapping.ts";

/**
 * Bộ rule (`RuleSet`, 093 D-4, 094 D-4): gốc của các phiên bản. Một người có nhiều bộ (tối đa `MAX_RULE_SETS` còn sống); `name` không thuộc
 * phiên bản; `active` = bộ đang dùng (người có ≥ 1 bộ còn sống ⇔ đúng một bộ còn sống `active`); `deletedAt` khác `null` = đã xoá mềm (không
 * bao giờ `active`, phiên bản vẫn đọc được). Bộ có thể chưa có phiên bản nào.
 */
export interface RuleSet {
  readonly id: number;
  readonly ownerUserId: number;
  readonly name: string;
  readonly active: boolean;
  readonly createdAt: string;
  readonly deletedAt: string | null;
}

/** Nội dung một phiên bản (đã chuẩn hoá). 094: thêm `instruction` (đã chuẩn hoá, `""` = không có). */
export interface RuleSetContent {
  readonly rows: readonly ProjectMapping[];
  readonly instruction: string;
}

/** Phiên bản bộ rule (`RuleSetVersion`, 093 D-4): bất biến, `version` 1, 2, 3… theo từng bộ. */
export interface RuleSetVersion {
  readonly ruleSetId: number;
  readonly version: number;
  readonly savedAt: string;
  readonly content: RuleSetContent;
}

/** Phiên bản hiện hành báo kèm `version_conflict`. */
export interface RuleSetVersionStamp {
  readonly version: number;
  readonly savedAt: string;
}

/**
 * Bản chụp bộ rule (`RuleSetSnapshot`, 093 D-4, ADR-0045): hợp đồng đọc cho context khác (095/096/099). Chỉ thêm trường, không đổi
 * nghĩa trường cũ.
 */
export interface RuleSetSnapshot {
  readonly ruleSetId: number;
  readonly version: number;
  readonly savedAt: string;
  readonly rows: readonly ProjectMapping[];
  /** 094: instruction của phiên bản (`""` khi không có, kể cả mọi phiên bản 093). */
  readonly instruction: string;
}

/** Tóm tắt một bộ còn sống cho danh sách bộ (094 D-4): phiên bản hiện hành, hoặc `null` khi bộ chưa có phiên bản. */
export interface RuleSetSummary {
  readonly id: number;
  readonly name: string;
  readonly active: boolean;
  readonly version: number | null;
  readonly savedAt: string | null;
}

/** Chi tiết một bộ còn sống (094 D-4): tóm tắt + nội dung phiên bản hiện hành (chưa có phiên bản → `rows: []`, `instruction: ""`). */
export interface RuleSetDetail extends RuleSetSummary {
  readonly rows: readonly ProjectMapping[];
  readonly instruction: string;
}

/**
 * Dạng JSON chuẩn của nội dung: khoá theo thứ tự cố định, nên hai nội dung bằng nhau ⇔ hai chuỗi bằng nhau. 094: khoá `instruction` chỉ có
 * khi khác rỗng, nên mọi phiên bản 093 (`{"rows":[...]}`) đã ở dạng chuẩn (đọc ra `instruction: ""`). Thuần.
 *
 * 192 AC-29: mẫu tham chiếu đã bỏ. Khoá `referencePatterns` vẫn ghi `[]` để bản app cũ đọc được sau `service rollback`; `storedPatterns`
 * (theo thứ tự dòng) chỉ để repository dựng lại đúng chuỗi của phiên bản cũ còn mẫu.
 */
export function ruleSetContentJson(content: RuleSetContent, storedPatterns: ReadonlyArray<readonly string[]> = []): string {
  const rows = content.rows.map((r, i) => ({
    project: r.project,
    kind: r.kind,
    defaultLogTicket: r.defaultLogTicket,
    workTypeTickets: r.workTypeTickets.map((w) => ({ workType: w.workType, ticket: w.ticket })),
    signals: { jiraPrefixes: [...r.signals.jiraPrefixes], repos: [...r.signals.repos], keywords: [...r.signals.keywords] },
    referencePatterns: [...(storedPatterns[i] ?? [])],
  }));
  return JSON.stringify(content.instruction === "" ? { rows } : { rows, instruction: content.instruction });
}

/** Hai nội dung đã chuẩn hoá bằng hệt (kể cả thứ tự dòng và phần tử). */
export function sameRuleSetContent(a: RuleSetContent, b: RuleSetContent): boolean {
  return ruleSetContentJson(a) === ruleSetContentJson(b);
}

export function snapshotOf(version: RuleSetVersion): RuleSetSnapshot {
  return { ruleSetId: version.ruleSetId, version: version.version, savedAt: version.savedAt, rows: version.content.rows, instruction: version.content.instruction };
}

export type RuleSetSaveDecision =
  | { readonly kind: "conflict"; readonly current: RuleSetVersionStamp | null }
  | { readonly kind: "unchanged"; readonly current: RuleSetVersion }
  | { readonly kind: "append"; readonly version: number };

/**
 * Quyết định khi lưu (093 D-4 bước 2–4): `baseVersion` phải bằng phiên bản hiện hành (`null` khi chưa có phiên bản nào), không thì
 * xung đột; nội dung giống hệt phiên bản hiện hành → không đổi; còn lại → phiên bản kế tiếp. Thuần.
 */
export function ruleSetSaveDecision(current: RuleSetVersion | null, baseVersion: number | null, content: RuleSetContent): RuleSetSaveDecision {
  const expected = current?.version ?? null;
  if (baseVersion !== expected) return { kind: "conflict", current: current === null ? null : { version: current.version, savedAt: current.savedAt } };
  if (current !== null && sameRuleSetContent(current.content, content)) return { kind: "unchanged", current };
  return { kind: "append", version: (current?.version ?? 0) + 1 };
}
