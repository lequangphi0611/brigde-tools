import { inScope, type ProjectScope } from "../../../../../shared/project-scope.ts";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import { normalizeClaimableStatuses } from "../domain/claimable-status.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type SaveClaimableStatusesResult =
  | { readonly kind: "project_not_found" }
  | { readonly kind: "ok"; readonly seq: number; readonly statuses: readonly string[] };

/**
 * Lưu tập Status "có thể nhận" của người xem cho một board (134): một `UnitOfWork`. `seq` phải thuộc project đang theo dõi và trong
 * `scope` (như `SelectViewingProject`), không thì `project_not_found` và không ghi. Tập chuẩn hoá bằng `normalizeClaimableStatuses`;
 * rỗng = bỏ lựa chọn. Không event, không log.
 */
export class SaveClaimableStatuses {
  constructor(private readonly deps: { repository: TrackingRepository; unitOfWork: UnitOfWork; clock: Clock }) {}

  save(viewer: ViewerId, seq: number, statuses: readonly string[], scope: ProjectScope): SaveClaimableStatusesResult {
    const { repository, unitOfWork, clock } = this.deps;
    const normalized = normalizeClaimableStatuses(statuses);
    return unitOfWork.run((): SaveClaimableStatusesResult => {
      const project = repository.listProjects().find((p) => p.seq === seq && p.removedAt === null);
      if (!project || !inScope(scope, project.id)) return { kind: "project_not_found" };
      repository.saveClaimableStatuses(viewer, project.id, normalized, clock.now().toISOString());
      return { kind: "ok", seq: project.seq, statuses: normalized };
    });
  }
}
