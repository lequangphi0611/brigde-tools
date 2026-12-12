import type { ProjectMapping } from "./project-mapping.ts";

/** Bộ rule (`RuleSet`, 093 D-4): gốc của các phiên bản. 093: mỗi người tối đa một bộ, tạo ngầm ở lần lưu đầu, không tên. */
export interface RuleSet {
  readonly id: number;
  readonly ownerUserId: number;
  readonly createdAt: string;
}

/** Nội dung một phiên bản (đã chuẩn hoá). 094 thêm `instruction` theo kiểu chỉ thêm. */
export interface RuleSetContent {
  readonly rows: readonly ProjectMapping[];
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
}

/** Dạng JSON chuẩn của nội dung: khoá theo thứ tự cố định, nên hai nội dung bằng nhau ⇔ hai chuỗi bằng nhau. Thuần. */
export function ruleSetContentJson(content: RuleSetContent): string {
  return JSON.stringify({
    rows: content.rows.map((r) => ({
      project: r.project,
      kind: r.kind,
      defaultLogTicket: r.defaultLogTicket,
      workTypeTickets: r.workTypeTickets.map((w) => ({ workType: w.workType, ticket: w.ticket })),
      signals: { jiraPrefixes: [...r.signals.jiraPrefixes], repos: [...r.signals.repos], keywords: [...r.signals.keywords] },
      referencePatterns: [...r.referencePatterns],
    })),
  });
}

/** Hai nội dung đã chuẩn hoá bằng hệt (kể cả thứ tự dòng và phần tử). */
export function sameRuleSetContent(a: RuleSetContent, b: RuleSetContent): boolean {
  return ruleSetContentJson(a) === ruleSetContentJson(b);
}

export function snapshotOf(version: RuleSetVersion): RuleSetSnapshot {
  return { ruleSetId: version.ruleSetId, version: version.version, savedAt: version.savedAt, rows: version.content.rows };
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
