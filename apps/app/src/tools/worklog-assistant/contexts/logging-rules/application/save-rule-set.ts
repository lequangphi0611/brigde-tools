import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { parseProjectMappings, type ProjectMappingInput, type RuleSetIssue } from "../domain/project-mapping.ts";
import { ruleSetSaveDecision, snapshotOf, type RuleSetContent, type RuleSetSnapshot, type RuleSetVersionStamp } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";

export interface SaveRuleSetCommand {
  /** Phiên bản form được khởi tạo từ; `null` khi chưa có bộ. */
  readonly baseVersion: number | null;
  readonly rows: readonly ProjectMappingInput[];
}

export type SaveRuleSetResult =
  | { readonly ok: true; readonly changed: boolean; readonly ruleSet: RuleSetSnapshot }
  | { readonly ok: false; readonly error: "invalid_rule_set"; readonly issues: readonly RuleSetIssue[] }
  | { readonly ok: false; readonly error: "version_conflict"; readonly current: RuleSetVersionStamp | null };

/**
 * Lưu bộ rule của người dùng hiện tại (093 D-4), trong một transaction: kiểm + chuẩn hoá toàn bộ (lỗi → không ghi gì) → so phiên bản gốc
 * (lệch → `version_conflict` kèm phiên bản hiện hành) → nội dung giống hệt → `changed: false`, không ghi → tạo bộ (nếu chưa có) + phiên
 * bản kế tiếp, `savedAt` từ `Clock`. Không log (nội dung là dữ liệu công ty), không event.
 */
export class SaveRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  save(userId: number, command: SaveRuleSetCommand): SaveRuleSetResult {
    const parsed = parseProjectMappings(command.rows);
    if (!parsed.ok) return { ok: false, error: "invalid_rule_set", issues: parsed.issues };
    const content: RuleSetContent = { rows: parsed.rows };
    const at = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): SaveRuleSetResult => {
      const existing = repository.findByOwner(userId);
      const current = existing === null ? null : repository.currentVersion(existing.id);
      const decision = ruleSetSaveDecision(current, command.baseVersion, content);
      if (decision.kind === "conflict") return { ok: false, error: "version_conflict", current: decision.current };
      if (decision.kind === "unchanged") return { ok: true, changed: false, ruleSet: snapshotOf(decision.current) };
      const set = existing ?? repository.create(userId, at);
      const { version } = decision;
      repository.appendVersion(set.id, version, content, at);
      return { ok: true, changed: true, ruleSet: { ruleSetId: set.id, version, savedAt: at, rows: content.rows } };
    });
  }
}
