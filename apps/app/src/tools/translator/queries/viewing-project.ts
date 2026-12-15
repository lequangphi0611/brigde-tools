import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import type { TrackedProject } from "../contexts/tracking/domain/issue.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import { seesReadState } from "../contexts/tracking/domain/issue-scope.ts";
import { resolveViewingProject, viewableProjects } from "../contexts/tracking/domain/viewing-project.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../../../shared/viewer.ts";
import { projectInfo, type ProjectInfo } from "./project-info.ts";

/** Project kèm số issue chưa đọc (định nghĩa như chuông, 006b) đang nằm trên board của project đó (048, AC-20). */
export interface ViewingProjectInfo extends ProjectInfo {
  readonly unreadCount: number;
}

/** DTO `GET /api/viewing-project` (048, AC-23): ô project trên sidebar và màn `/projects`. */
export interface ViewingProjectView {
  /** Project đang xem hiệu lực của người xem; `null` khi chưa có project nào. */
  readonly project: ViewingProjectInfo | null;
  /** Mọi project xem được, theo `seq`, kèm số chưa đọc. */
  readonly projects: readonly ViewingProjectInfo[];
}

/** Read model (ADR-0013): project đang xem + danh sách project. Chỉ đọc, không ghi lựa chọn. */
export class ViewingProjectQuery {
  constructor(private readonly deps: { tracking: TrackingRepository; unitOfWork: UnitOfWork }) {}

  get(input: { viewer: ViewerId; scope: ProjectScope }): ViewingProjectView {
    const { tracking, unitOfWork } = this.deps;
    return unitOfWork.run((): ViewingProjectView => {
      const active = viewableProjects(tracking.listProjects(), input.scope);
      const unread = seesReadState(input.scope) ? tracking.countUnreadByProject(input.viewer) : new Map<string, number>();
      const selected = resolveViewingProject(tracking.getViewingProject(input.viewer), active);
      const withUnread = (p: TrackedProject): ViewingProjectInfo => ({ ...projectInfo(p), unreadCount: unread.get(p.id) ?? 0 });
      return { project: selected ? withUnread(selected) : null, projects: active.map(withUnread) };
    });
  }
}
