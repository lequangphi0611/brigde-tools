import { GitHubFailure, type GitHubFailureReason, type GitHubGateway } from "../../../shared/ports/github-gateway.port.ts";
import type { CloseRuleEditDenial, CloseRuleEditor } from "../domain/close-rule-edit.ts";
import { closeRuleChoice, suggestCloseRule, type CloseRuleSuggestion, type SelectableField } from "../domain/suggest-close-rule.ts";
import { prepareCloseRuleEdit, type CloseRuleChoice } from "./change-close-rule.ts";
import type { ProjectAudience } from "./project-audience.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type InspectCloseRuleResult =
  | {
      readonly kind: "ok";
      readonly seq: number;
      readonly title: string | null;
      /** Quy tắc đang lưu, dạng lựa chọn (`statusField = null` khi không có cột đóng). */
      readonly rule: CloseRuleChoice;
      /** Field single select của board trên GitHub, thứ tự như GitHub. */
      readonly fields: readonly SelectableField[];
      readonly suggestion: CloseRuleSuggestion;
    }
  /** Không có board đang theo dõi với `seq` này, hoặc ngoài phạm vi người gọi (không lộ lý do). */
  | { readonly kind: "project_not_found" }
  /** `seq` chỉ cho dòng log. */
  | { readonly kind: "denied"; readonly reason: CloseRuleEditDenial; readonly seq: number }
  /** Lỗi GitHub, kể cả `project_not_found` của GitHub (board còn trong app nhưng GitHub không thấy). `seq` chỉ cho dòng log. */
  | { readonly kind: "github_failed"; readonly reason: GitHubFailureReason; readonly seq: number };

/**
 * Kiểm quy tắc đóng (120b, D-2) cho hộp sửa: tìm board đang theo dõi theo `seq` trong phạm vi (không có → `project_not_found`), đọc
 * người xem, quyết định quyền sửa (D-1; từ chối → `denied`, không gọi GitHub); rồi `describeProject` ngoài transaction (`GitHubFailure`
 * → `github_failed`) và gợi ý quy tắc như wizard. Không ghi DB.
 */
export class InspectCloseRule {
  constructor(private readonly deps: { readonly repository: TrackingRepository; readonly github: GitHubGateway; readonly audience: ProjectAudience }) {}

  async run(seq: number, viewer: CloseRuleEditor): Promise<InspectCloseRuleResult> {
    const prepared = prepareCloseRuleEdit(this.deps, seq, viewer);
    if (prepared.kind === "project_not_found") return prepared;
    const { project } = prepared;
    if (prepared.kind === "denied") return { kind: "denied", reason: prepared.reason, seq: project.seq };
    try {
      const description = await this.deps.github.describeProject({ owner: project.owner, ownerType: project.ownerType, number: project.number });
      const fields = description.singleSelectFields.map((f) => ({ name: f.name, options: f.options.map((o) => o.name) }));
      return { kind: "ok", seq: project.seq, title: project.title ?? description.title, rule: closeRuleChoice(project), fields, suggestion: suggestCloseRule(fields) };
    } catch (e) {
      if (e instanceof GitHubFailure) return { kind: "github_failed", reason: e.reason, seq: project.seq };
      throw e;
    }
  }
}
