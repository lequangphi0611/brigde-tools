import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { inScope } from "../../../../../shared/project-scope.ts";
import { sameCloseRule } from "../domain/close-rule.ts";
import { closeRuleEditDecision, type CloseRuleEditDenial, type CloseRuleEditor } from "../domain/close-rule-edit.ts";
import type { TrackedProject } from "../domain/issue.ts";
import { closeRuleChoice, toCloseRule, type CloseRuleSuggestion } from "../domain/suggest-close-rule.ts";
import { NO_AUDIENCE, type ProjectAudience } from "./project-audience.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/** Quy tắc đóng như wizard nhìn thấy: `statusField = null` là "không dùng field" (`closedStatuses` rỗng). */
export type CloseRuleChoice = CloseRuleSuggestion;

export interface ChangeCloseRuleInput {
  readonly statusField: string | null;
  readonly closedStatuses: readonly string[];
}

export type ChangeCloseRuleResult =
  /** `changed = false`: quy tắc giống quy tắc đang lưu, không ghi. `rule` = quy tắc đã lưu (sau khử trùng), dạng lựa chọn. */
  | { readonly kind: "changed"; readonly seq: number; readonly changed: boolean; readonly rule: CloseRuleChoice }
  | { readonly kind: "invalid"; readonly reason: "closed_without_field" }
  /** Không có board đang theo dõi với `seq` này, hoặc ngoài phạm vi người gọi (không lộ lý do). */
  | { readonly kind: "project_not_found" }
  /** `seq` chỉ cho dòng log. */
  | { readonly kind: "denied"; readonly reason: CloseRuleEditDenial; readonly seq: number };

/**
 * Tìm board đang theo dõi theo `seq` trong phạm vi người gọi, đọc người xem (port `ProjectAudience`, project vắng → `NO_AUDIENCE`)
 * và quyết định quyền sửa (D-1). Dùng chung cho sửa và kiểm quy tắc đóng.
 */
export function prepareCloseRuleEdit(
  deps: { readonly repository: TrackingRepository; readonly audience: ProjectAudience },
  seq: number,
  editor: CloseRuleEditor,
): { readonly kind: "project_not_found" } | { readonly kind: "denied"; readonly project: TrackedProject; readonly reason: CloseRuleEditDenial } | { readonly kind: "ok"; readonly project: TrackedProject } {
  const project = deps.repository.listProjects().find((p) => p.seq === seq);
  if (!project || !inScope(editor.scope, project.id)) return { kind: "project_not_found" };
  const viewers = deps.audience.audienceOf([project.id]).get(project.id) ?? NO_AUDIENCE;
  const decision = closeRuleEditDecision(project, editor, viewers);
  return decision.ok ? { kind: "ok", project } : { kind: "denied", project, reason: decision.reason };
}

/**
 * Sửa quy tắc đóng (120b, D-3), một `UnitOfWork`: `statusField = null` mà có cột đóng → `invalid closed_without_field` (như
 * `AddProject`); tìm board, đọc người xem trong transaction, quyết định quyền sửa (D-1; từ chối → không ghi gì); quy tắc
 * (`toCloseRule`, khử trùng theo tên chuẩn hoá) khác quy tắc đang lưu thì `setCloseRule`, giống thì không ghi (`changed: false`).
 * Không đụng mốc, `seq`, nguồn, "Thêm bởi", `project_issue`, `issue`, job, toast; không gọi GitHub; không phát event. Quy tắc mới áp
 * cho issue ở chu kỳ poll kế tiếp (D-4). Hai lần lưu đua: lần sau thắng.
 */
export class ChangeCloseRule {
  constructor(private readonly deps: { readonly repository: TrackingRepository; readonly audience: ProjectAudience; readonly unitOfWork: UnitOfWork }) {}

  run(seq: number, input: ChangeCloseRuleInput, editor: CloseRuleEditor): ChangeCloseRuleResult {
    if (input.statusField === null && input.closedStatuses.length > 0) return { kind: "invalid", reason: "closed_without_field" };
    const rule = toCloseRule(input.statusField, input.closedStatuses);
    return this.deps.unitOfWork.run((): ChangeCloseRuleResult => {
      const prepared = prepareCloseRuleEdit(this.deps, seq, editor);
      if (prepared.kind === "project_not_found") return prepared;
      if (prepared.kind === "denied") return { kind: "denied", reason: prepared.reason, seq: prepared.project.seq };
      const { project } = prepared;
      const changed = !sameCloseRule(project, rule);
      if (changed) this.deps.repository.setCloseRule(project.id, rule);
      return { kind: "changed", seq: project.seq, changed, rule: closeRuleChoice(rule) };
    });
  }
}
