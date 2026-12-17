import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { GitHubFailure, type GitHubFailureReason, type GitHubGateway, type ProjectDescription } from "../../../shared/ports/github-gateway.port.ts";
import { isOwnerAllowed } from "../domain/member-project-owners.ts";
import { sameProjectRef } from "../domain/project-ref.ts";
import type { ProjectSource } from "../domain/issue.ts";
import { parseProjectUrl, type ParsedProjectRef, type ParseProjectUrlFailure } from "../domain/parse-project-url.ts";
import { checkTrackedBoard } from "../domain/self-grant.ts";
import { suggestCloseRule, type CloseRuleSuggestion } from "../domain/suggest-close-rule.ts";
import type { MemberProjectOwners } from "./member-project-owners.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type InspectProjectResult =
  | { readonly kind: "invalid"; readonly reason: ParseProjectUrlFailure }
  | { readonly kind: "already_tracked"; readonly seq: number; readonly source: ProjectSource }
  /** (118) Phạm vi `only` và owner không có trong danh sách cho phép. */
  | { readonly kind: "owner_not_allowed" }
  /** (118; 119: chỉ còn board hạn chế) Board đang theo dõi ngoài phạm vi của người gọi; `seq` chỉ cho dòng log (HTTP không trả). */
  | { readonly kind: "tracked_not_granted"; readonly seq: number }
  /** (119) Board đang theo dõi ngoài phạm vi, không hạn chế: người gọi tự cấp được; `seq` chỉ cho dòng log (HTTP chỉ trả `title`). */
  | { readonly kind: "self_grantable"; readonly seq: number; readonly title: string | null }
  | { readonly kind: "github_failed"; readonly reason: GitHubFailureReason }
  | { readonly kind: "ok"; readonly ref: ParsedProjectRef; readonly description: ProjectDescription; readonly suggestion: CloseRuleSuggestion };

/**
 * Kiểm project (013b, ADR-0023; 118, ADR-0055): phân tích URL, rồi theo thứ tự D-2: board đang theo dõi trong phạm vi → `already_tracked`;
 * phạm vi `only` mà owner không được phép → `owner_not_allowed`; board đang theo dõi ngoài phạm vi → (119, D-3, `selfGrantDecision`) hạn
 * chế → `tracked_not_granted`, không hạn chế → `self_grantable`; còn lại hỏi GitHub (`describeProject`, ngoài transaction) và gợi ý quy tắc
 * đóng. Các bước trước GitHub không gọi GitHub. Phạm vi `all` không đọc danh sách owner. Không ghi DB. Project đã bỏ không tính là trùng.
 */
export class InspectProject {
  constructor(private readonly deps: { repository: TrackingRepository; github: GitHubGateway; ghHost: string; owners: MemberProjectOwners }) {}

  async run(url: string, scope: ProjectScope): Promise<InspectProjectResult> {
    const { repository, github, ghHost, owners } = this.deps;
    const parsed = parseProjectUrl(url, ghHost);
    if (!parsed.ok) return { kind: "invalid", reason: parsed.reason };
    const tracked = repository.listProjects().find((p) => sameProjectRef(p, parsed.ref)) ?? null;
    const check = checkTrackedBoard(tracked, scope, () => isOwnerAllowed(owners.list(), parsed.ref.owner));
    if (check.kind === "self_grantable") return { kind: "self_grantable", seq: check.seq, title: check.title };
    if (check.kind !== "not_tracked") return check;
    try {
      const description = await github.describeProject(parsed.ref);
      const suggestion = suggestCloseRule(description.singleSelectFields.map((f) => ({ name: f.name, options: f.options.map((o) => o.name) })));
      return { kind: "ok", ref: parsed.ref, description, suggestion };
    } catch (e) {
      if (e instanceof GitHubFailure) return { kind: "github_failed", reason: e.reason };
      throw e;
    }
  }
}
