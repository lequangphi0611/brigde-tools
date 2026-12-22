import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { AddedBy, ProjectSource } from "./issue.ts";
import { projectRemovalDecision, type ProjectAudienceOf } from "./project-removal.ts";

/**
 * Sửa quy tắc đóng (120b, D-1): quyết định quyền sửa. Thuần, không I/O.
 */

/** Lý do từ chối sửa quy tắc đóng (mã ổn định: HTTP 409, dòng log). Kiểu riêng, không dùng `ProjectRemovalDenial`. */
export type CloseRuleEditDenial = "config_project" | "not_adder" | "shared_with_others";

export type CloseRuleEditDecision = { readonly ok: true } | { readonly ok: false; readonly reason: CloseRuleEditDenial };

/** Người sửa: `userId` của Identity (mờ với Tracking), phạm vi project của người đó trong translator. */
export interface CloseRuleEditor {
  readonly userId: number;
  readonly scope: ProjectScope;
}

/**
 * Quyết định quyền sửa quy tắc đóng (D-1, GATE 1 Câu 2: đọc sát QĐ 4 của epic member-self-serve): **cùng điều kiện và thứ tự với
 * gỡ board** (`projectRemovalDecision`, 120a): board nguồn `config` → `config_project` (mọi vai trò); phạm vi `all` → được; không phải
 * người thêm (kể cả `addedBy = null`) → `not_adder`; còn member khác người sửa được xem hoặc còn link mời hiệu lực có board →
 * `shared_with_others`; còn lại được. Dùng chung quyết định của gỡ để hai điều kiện không lệch nhau. Kiểm "trong phạm vi" là việc
 * của use case, trước hàm này.
 */
export function closeRuleEditDecision(
  project: { readonly source: ProjectSource; readonly addedBy: AddedBy | null },
  editor: CloseRuleEditor,
  audience: ProjectAudienceOf,
): CloseRuleEditDecision {
  const decision = projectRemovalDecision(project, editor, audience);
  return decision.ok ? { ok: true } : { ok: false, reason: decision.reason };
}
