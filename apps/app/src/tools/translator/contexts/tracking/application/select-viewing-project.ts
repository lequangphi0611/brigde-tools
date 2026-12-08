import { inScope, type ProjectScope } from "../../../../../shared/project-scope.ts";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import type { TrackedProject } from "../domain/issue.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type SelectViewingProjectResult =
  | { readonly kind: "project_not_found" }
  | { readonly kind: "ok"; readonly project: TrackedProject };

/**
 * Đổi project đang xem của người xem (048, D-4): một `UnitOfWork`. `seq` phải thuộc project xem được (hôm nay: đang
 * theo dõi) và thuộc `scope` (030), không thì `project_not_found` và không ghi. Không event, không log.
 */
export class SelectViewingProject {
  constructor(private readonly deps: { repository: TrackingRepository; unitOfWork: UnitOfWork; clock: Clock }) {}

  select(viewer: ViewerId, seq: number, scope: ProjectScope): SelectViewingProjectResult {
    const { repository, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): SelectViewingProjectResult => {
      const project = repository.listProjects().find((p) => p.seq === seq);
      if (!project || !inScope(scope, project.id)) return { kind: "project_not_found" };
      repository.saveViewingProject(viewer, project.id, clock.now().toISOString());
      return { kind: "ok", project };
    });
  }
}
