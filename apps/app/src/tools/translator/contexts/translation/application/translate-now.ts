import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { translateNowSelection } from "../domain/translate-now-selection.ts";
import type { TranslationRequester } from "../domain/translation-job.ts";
import type { IssueContentReader } from "./issue-content-reader.port.ts";
import type { JobKeyCheck, JobKeyProblem } from "./job-key-check.port.ts";
import type { TranslationJobRepository } from "./translation-job-repository.port.ts";

export type TranslateNowResult =
  | { readonly kind: "issue_not_found" }
  | { readonly kind: "queued"; readonly count: number }
  /** (116) Luật key của người yêu cầu không cho key nào: không tạo job. */
  | { readonly kind: "ai_unavailable"; readonly reason: JobKeyProblem };

/** (116, D-2) Người gọi Dịch ngay: phạm vi project được cấp + người bấm (luật key cố định lúc bấm). */
export interface TranslateNowOptions {
  readonly scope: ProjectScope;
  readonly requester: TranslationRequester;
}

export interface TranslateNowDeps {
  readonly reader: IssueContentReader;
  readonly jobs: TranslationJobRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly keyCheck: JobKeyCheck;
}

/**
 * Dịch ngay (011): đưa mọi nội dung cần dịch của một issue (`translateNowSelection`) vào hàng đợi với `reason = requested`.
 * Đọc, chọn, ghi trong một `UnitOfWork.run` (đồng bộ) nên bấm lặp hoặc đua với poll không tạo mục trùng.
 * Issue chỉ có mốc (không có nội dung) → `queued` với `count = 0`.
 * (116, D-2) Issue không có hoặc ngoài phạm vi → `issue_not_found`, không ghi. Không có gì để xếp → `queued 0` (không kiểm key). Luật
 * `requester` → hỏi `JobKeyCheck`; không có key → `ai_unavailable`, không ghi. Job ghi người bấm (D-3).
 */
export class TranslateNow {
  constructor(private readonly deps: TranslateNowDeps) {}

  run(issueId: string, options: TranslateNowOptions): TranslateNowResult {
    const { reader, jobs, unitOfWork, clock, keyCheck } = this.deps;
    return unitOfWork.run((): TranslateNowResult => {
      const view = reader.readAll(issueId);
      if (!view || !reader.isInScope(issueId, options.scope)) return { kind: "issue_not_found" };
      const contentIds = translateNowSelection(view.contents, jobs.listTranslationsForIssue(issueId), jobs.listJobsForIssue(issueId));
      if (contentIds.length === 0) return { kind: "queued", count: 0 };
      if (options.requester.keyRule === "requester") {
        const key = keyCheck.check(options.requester);
        if (!key.ok) return { kind: "ai_unavailable", reason: key.reason };
      }
      jobs.requestTranslation({ projectId: view.projectId, issueId, contentIds, occurredAt: clock.now().toISOString(), requester: options.requester });
      return { kind: "queued", count: contentIds.length };
    });
  }
}
