import type { RuleSet, RuleSetSummary } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";

/** Bộ còn sống của chính người này; không có, của người khác hoặc đã xoá → `null` (mọi route gộp ba ca thành `not_found`, 094 D-4). */
export function liveSetOf(repository: RuleSetRepository, ownerUserId: number, ruleSetId: number): RuleSet | null {
  const set = repository.findById(ruleSetId);
  return set !== null && set.ownerUserId === ownerUserId && set.deletedAt === null ? set : null;
}

/** Tóm tắt một bộ: phiên bản hiện hành (không đọc nội dung), hoặc `null` khi chưa có phiên bản. */
export function summaryOf(repository: RuleSetRepository, set: RuleSet): RuleSetSummary {
  const stamp = repository.currentStamp(set.id);
  return { id: set.id, name: set.name, active: set.active, version: stamp?.version ?? null, savedAt: stamp?.savedAt ?? null };
}

/** Danh sách bộ còn sống của người này, theo thứ tự tạo (094 D-4). Người gọi bọc trong `UnitOfWork.run` khi cần nhất quán. */
export function summariesOf(repository: RuleSetRepository, ownerUserId: number): RuleSetSummary[] {
  return repository.listLiveByOwner(ownerUserId).map((set) => summaryOf(repository, set));
}
