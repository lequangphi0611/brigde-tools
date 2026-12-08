import { GitHubFailure, type GitHubFailureReason, type GitHubGateway, type ProjectDescription } from "../../../tools/translator/shared/ports/github-gateway.port.ts";
import { sameProjectRef } from "../domain/project-ref.ts";
import type { ProjectSource } from "../domain/issue.ts";
import { parseProjectUrl, type ParsedProjectRef, type ParseProjectUrlFailure } from "../domain/parse-project-url.ts";
import { suggestCloseRule, type CloseRuleSuggestion } from "../domain/suggest-close-rule.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type InspectProjectResult =
  | { readonly kind: "invalid"; readonly reason: ParseProjectUrlFailure }
  | { readonly kind: "already_tracked"; readonly seq: number; readonly source: ProjectSource }
  | { readonly kind: "github_failed"; readonly reason: GitHubFailureReason }
  | { readonly kind: "ok"; readonly ref: ParsedProjectRef; readonly description: ProjectDescription; readonly suggestion: CloseRuleSuggestion };

/**
 * Kiểm project (013b, ADR-0023): phân tích URL, loại project đang theo dõi, hỏi GitHub (`describeProject`, ngoài
 * transaction) và gợi ý quy tắc đóng. Không ghi DB. Project đã bỏ không tính là trùng.
 */
export class InspectProject {
  constructor(private readonly deps: { repository: TrackingRepository; github: GitHubGateway; ghHost: string }) {}

  async run(url: string): Promise<InspectProjectResult> {
    const { repository, github, ghHost } = this.deps;
    const parsed = parseProjectUrl(url, ghHost);
    if (!parsed.ok) return { kind: "invalid", reason: parsed.reason };
    const tracked = repository.listProjects().find((p) => sameProjectRef(p, parsed.ref));
    if (tracked) return { kind: "already_tracked", seq: tracked.seq, source: tracked.source };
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
