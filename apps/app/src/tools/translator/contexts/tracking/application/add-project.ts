import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ProjectSource } from "../domain/issue.ts";
import { trackedProjectId } from "../domain/issue.ts";
import { parseProjectUrl, type ParseProjectUrlFailure } from "../domain/parse-project-url.ts";
import { sameProjectRef } from "../domain/project-ref.ts";
import { toCloseRule } from "../domain/suggest-close-rule.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export interface AddProjectInput {
  readonly url: string;
  readonly statusField: string | null;
  readonly closedStatuses: readonly string[];
}

export type AddProjectResult =
  | { readonly kind: "invalid"; readonly reason: ParseProjectUrlFailure | "closed_without_field" }
  | { readonly kind: "already_tracked"; readonly seq: number; readonly source: ProjectSource }
  | { readonly kind: "added"; readonly seq: number; readonly reactivated: boolean };

/**
 * Thêm project từ wizard (013b, ADR-0023), một `UnitOfWork`, không gọi GitHub (dựa vào bước kiểm vừa làm), không event.
 * Project đang theo dõi → từ chối; project đã bỏ → theo dõi lại (`source = app`, lấy mốc lại, `seq` giữ); chưa có → hàng
 * mới `source = app`, chưa lấy mốc. Tên project do chu kỳ poll đầu ghi.
 */
export class AddProject {
  constructor(private readonly deps: { repository: TrackingRepository; unitOfWork: UnitOfWork; ghHost: string }) {}

  run(input: AddProjectInput): AddProjectResult {
    const { repository, unitOfWork, ghHost } = this.deps;
    const parsed = parseProjectUrl(input.url, ghHost);
    if (!parsed.ok) return { kind: "invalid", reason: parsed.reason };
    if (input.statusField === null && input.closedStatuses.length > 0) return { kind: "invalid", reason: "closed_without_field" };
    const { ref } = parsed;
    const rule = toCloseRule(input.statusField, input.closedStatuses);
    return unitOfWork.run((): AddProjectResult => {
      const same = repository.listAllProjects().filter((p) => sameProjectRef(p, ref));
      const active = same.find((p) => p.removedAt === null);
      if (active) return { kind: "already_tracked", seq: active.seq, source: active.source };
      const removed = same[0];
      if (removed) {
        repository.reactivateProject(removed.id, { ...rule, source: "app" });
        return { kind: "added", seq: removed.seq, reactivated: true };
      }
      const row = repository.insertProject({ id: trackedProjectId(ref), ...ref, ...rule, source: "app", addedBy: null });
      return { kind: "added", seq: row.seq, reactivated: false };
    });
  }
}
