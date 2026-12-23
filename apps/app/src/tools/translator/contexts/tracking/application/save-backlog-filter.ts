import { inScope, type ProjectScope } from "../../../../../shared/project-scope.ts";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import { normalizeSavedBacklogFilter, type SavedBacklogFilter } from "../domain/saved-backlog-filter.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type SaveBacklogFilterResult =
  | { readonly kind: "project_not_found" }
  | { readonly kind: "ok"; readonly seq: number; readonly filter: SavedBacklogFilter | null };

/**
 * Lưu bộ lọc Backlog của người xem cho một board (135): một `UnitOfWork`. `seq` phải thuộc project đang theo dõi và trong `scope`
 * (như `SaveClaimableStatuses`), không thì `project_not_found` và không ghi. Bộ lọc chuẩn hoá bằng `normalizeSavedBacklogFilter`;
 * `null` hoặc bộ lọc mặc định = bỏ bộ lọc đã lưu. Không event, không log.
 */
export class SaveBacklogFilter {
  constructor(private readonly deps: { repository: TrackingRepository; unitOfWork: UnitOfWork; clock: Clock }) {}

  save(viewer: ViewerId, seq: number, filter: SavedBacklogFilter | null, scope: ProjectScope): SaveBacklogFilterResult {
    const { repository, unitOfWork, clock } = this.deps;
    const normalized = normalizeSavedBacklogFilter(filter);
    return unitOfWork.run((): SaveBacklogFilterResult => {
      const project = repository.listProjects().find((p) => p.seq === seq && p.removedAt === null);
      if (!project || !inScope(scope, project.id)) return { kind: "project_not_found" };
      repository.saveBacklogFilter(viewer, project.id, normalized, clock.now().toISOString());
      return { kind: "ok", seq: project.seq, filter: normalized };
    });
  }
}
