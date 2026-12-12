import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { parseInstruction } from "../domain/instruction.ts";
import { parseProjectMappings, RULE_SET_LIMITS, type ProjectMappingInput, type RuleSetIssue } from "../domain/project-mapping.ts";
import { DEFAULT_RULE_SET_NAME } from "../domain/rule-set-name.ts";
import { ruleSetSaveDecision, snapshotOf, type RuleSetContent, type RuleSetSnapshot, type RuleSetVersionStamp } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";
import { liveSetOf } from "./rule-set-views.ts";

export interface SaveRuleSetCommand {
  /** 094: bộ đích; vắng → bộ đang dùng (hoặc tạo ngầm bộ đầu tiên khi chưa có bộ nào, như 093). */
  readonly ruleSetId?: number;
  /** Phiên bản form được khởi tạo từ; `null` khi bộ chưa có phiên bản. */
  readonly baseVersion: number | null;
  readonly rows: readonly ProjectMappingInput[];
  /** 094: instruction thô; vắng → giữ instruction của phiên bản hiện hành (client 093 không xoá mất instruction). */
  readonly instruction?: string;
}

export type SaveRuleSetResult =
  | { readonly ok: true; readonly changed: boolean; readonly ruleSet: RuleSetSnapshot }
  | { readonly ok: false; readonly error: "invalid_rule_set"; readonly issues: readonly RuleSetIssue[] }
  | { readonly ok: false; readonly error: "rule_set_not_found" }
  | { readonly ok: false; readonly error: "version_conflict"; readonly current: RuleSetVersionStamp | null };

/**
 * Lưu bộ rule của người dùng hiện tại (093 D-4, 094 D-4), trong một transaction: kiểm + chuẩn hoá toàn bộ (`rows` và `instruction`, lỗi chung
 * một danh sách, `instruction` đứng trước; lỗi → không ghi gì) → xác định bộ đích (`ruleSetId` của bộ còn sống của chính người này, không thì
 * `rule_set_not_found`; vắng → bộ đang dùng) → so phiên bản gốc (lệch → `version_conflict` kèm phiên bản hiện hành) → nội dung giống hệt →
 * `changed: false`, không ghi → tạo ngầm bộ "Bộ rule 1" đang dùng (khi chưa có bộ nào) + phiên bản kế tiếp, `savedAt` từ `Clock`. Không log
 * (nội dung là dữ liệu công ty), không event.
 */
export class SaveRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  save(userId: number, command: SaveRuleSetCommand): SaveRuleSetResult {
    const issues: RuleSetIssue[] = [];
    const instruction = command.instruction === undefined ? undefined : parseInstruction(command.instruction);
    if (instruction !== undefined && !instruction.ok) issues.push({ path: "instruction", code: instruction.code });
    const parsed = parseProjectMappings(command.rows);
    if (!parsed.ok) issues.push(...parsed.issues);
    if (!parsed.ok || (instruction !== undefined && !instruction.ok)) return { ok: false, error: "invalid_rule_set", issues: issues.slice(0, RULE_SET_LIMITS.issues) };
    const at = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): SaveRuleSetResult => {
      const existing = command.ruleSetId === undefined ? repository.findActive(userId) : liveSetOf(repository, userId, command.ruleSetId);
      if (existing === null && command.ruleSetId !== undefined) return { ok: false, error: "rule_set_not_found" };
      const current = existing === null ? null : repository.currentVersion(existing.id);
      const content: RuleSetContent = { rows: parsed.rows, instruction: instruction?.value ?? current?.content.instruction ?? "" };
      const decision = ruleSetSaveDecision(current, command.baseVersion, content);
      if (decision.kind === "conflict") return { ok: false, error: "version_conflict", current: decision.current };
      if (decision.kind === "unchanged") return { ok: true, changed: false, ruleSet: snapshotOf(decision.current) };
      // Không có bộ đang dùng ⇔ người chưa có bộ còn sống nào (invariant 094 D-4): bộ tạo ngầm là bộ đầu tiên, nên là bộ đang dùng.
      const set = existing ?? repository.create(userId, DEFAULT_RULE_SET_NAME, true, at);
      const { version } = decision;
      repository.appendVersion(set.id, version, content, at);
      return { ok: true, changed: true, ruleSet: { ruleSetId: set.id, version, savedAt: at, rows: content.rows, instruction: content.instruction } };
    });
  }
}
