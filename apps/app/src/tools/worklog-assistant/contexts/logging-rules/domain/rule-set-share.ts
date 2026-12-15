import { parseInstruction } from "./instruction.ts";
import { parseProjectMappings, type ProjectMapping } from "./project-mapping.ts";
import type { RuleSetContent, RuleSetVersionStamp } from "./rule-set.ts";

/**
 * Bản share bộ rule (`RuleSetShare`, 100 D-3, D-4): con trỏ tới **một** phiên bản đã lưu của bộ + tên bộ lúc share, ghim (phiên bản lưu sau
 * đó hay đổi tên bộ không đổi cái người khác thấy cho tới khi chủ xem trước và share lại). Mỗi bộ tối đa một bản share. Không chép nội dung
 * (phiên bản đã bất biến, ADR-0045).
 */
export interface RuleSetShare {
  readonly ruleSetId: number;
  readonly version: number;
  readonly name: string;
  /** ISO UTC (Clock). */
  readonly sharedAt: string;
}

/**
 * Tóm tắt một bộ được share cho người khác (100 D-5, D-2): **chỉ** các trường này. Không bao giờ `ownerUserId`, `savedAt` của phiên bản, bộ
 * khác của chủ, bộ đang dùng hay không. `id` = id bộ gốc.
 */
export interface SharedRuleSetSummary {
  readonly id: number;
  readonly name: string;
  /** `username` của người share (Identity không có tên hiển thị riêng). */
  readonly ownerName: string;
  readonly version: number;
  readonly sharedAt: string;
  readonly projectCount: number;
}

/** Bộ được share (`SharedRuleSet`) = tóm tắt + nội dung đúng phiên bản ghim. Cũng là bản xem trước của chủ (cùng hàm dựng). */
export interface SharedRuleSet extends SharedRuleSetSummary {
  readonly rows: readonly ProjectMapping[];
  readonly instruction: string;
}

export type ShareDecision =
  | { readonly kind: "conflict"; readonly current: RuleSetVersionStamp | null }
  | { readonly kind: "unchanged"; readonly share: RuleSetShare }
  | { readonly kind: "upsert"; readonly version: number; readonly name: string };

/**
 * Quyết định khi share (100 D-4): bộ chưa có phiên bản, hoặc `requestedVersion` (phiên bản của bản xem trước) khác phiên bản hiện hành →
 * `conflict` kèm phiên bản hiện hành; đã share đúng phiên bản và tên đó → `unchanged` (không ghi, `sharedAt` giữ); còn lại → `upsert`. Thuần.
 */
export function shareDecision(current: RuleSetVersionStamp | null, requestedVersion: number, name: string, existing: RuleSetShare | null): ShareDecision {
  if (current === null || current.version !== requestedVersion) return { kind: "conflict", current };
  if (existing !== null && existing.version === current.version && existing.name === name) return { kind: "unchanged", share: existing };
  return { kind: "upsert", version: current.version, name };
}

/** Bản share cũ so với bộ (100 D-3): phiên bản hiện hành mới hơn phiên bản ghim, hoặc tên bộ khác tên ghim. Thuần. */
export function shareOutdated(share: RuleSetShare, current: RuleSetVersionStamp | null, currentName: string): boolean {
  return (current !== null && current.version > share.version) || currentName !== share.name;
}

/** Dựng bộ được share từ bản share + tên người share + nội dung phiên bản ghim (dùng chung cho người xem và bản xem trước của chủ). Thuần. */
export function sharedRuleSetOf(share: RuleSetShare, ownerName: string, content: RuleSetContent): SharedRuleSet {
  return { ...sharedRuleSetSummaryOf(share, ownerName, content), rows: content.rows, instruction: content.instruction };
}

export function sharedRuleSetSummaryOf(share: RuleSetShare, ownerName: string, content: RuleSetContent): SharedRuleSetSummary {
  return { id: share.ruleSetId, name: share.name, ownerName, version: share.version, sharedAt: share.sharedAt, projectCount: content.rows.length };
}

/**
 * Nội dung của bộ copy (100 D-4): chạy lại `parseProjectMappings` + `parseInstruction` trên nội dung phiên bản ghim, để phiên bản 1 của bộ
 * copy cũng đã qua kiểm luật hiện hành (nội dung đã chuẩn hoá nên thường giống hệt). Không hợp lệ theo luật hiện hành → `null`
 * (`shared_content_invalid`). Thuần.
 */
export function copiedContentOf(content: RuleSetContent): RuleSetContent | null {
  const rows = parseProjectMappings(content.rows);
  const instruction = parseInstruction(content.instruction);
  if (!rows.ok || !instruction.ok) return null;
  return { rows: rows.rows, instruction: instruction.value };
}
