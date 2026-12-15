import type { DraftRuleSet } from "../domain/worklog-draft.ts";

/**
 * Đọc một phiên bản cụ thể của bộ rule nhìn từ Worklog (099 D-5, D-7), để so ánh xạ của ví dụ sửa với bộ hiện hành. Composition root cài bằng
 * adapter bọc `ReadRuleSetSnapshot.of` / `.latest` của Logging Rules (ADR-0045); Worklog không import Logging Rules. Đồng bộ, không cache.
 * Chỉ bộ của chính `userId`.
 */
export interface RuleSetVersionReader {
  /** Đúng phiên bản `version` của bộ `ruleSetId` (kể cả bộ đã xoá mềm); không có hoặc của người khác → `null`. */
  of(userId: number, ruleSetId: number, version: number): DraftRuleSet | null;
  /**
   * Phiên bản mới nhất của bộ `ruleSetId`: bộ không có, của người khác hoặc đã xoá → `{ found: false }`; bộ còn sống chưa có phiên bản →
   * `{ found: true, ruleSet: null }`.
   */
  latest(userId: number, ruleSetId: number): LatestRuleSetVersion;
}

export type LatestRuleSetVersion = { readonly found: false } | { readonly found: true; readonly ruleSet: DraftRuleSet | null };
