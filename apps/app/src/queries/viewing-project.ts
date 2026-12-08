import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { resolveViewingProject } from "../contexts/tracking/domain/viewing-project.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../shared/viewer.ts";
import { info, type InboxProjectInfo } from "./issue-list.ts";

/** DTO `GET /api/viewing-project` (048, AC-23): ô project trên sidebar và màn `/projects`. */
export interface ViewingProjectView {
  /** Project đang xem hiệu lực của người xem; `null` khi chưa có project nào. */
  readonly project: InboxProjectInfo | null;
  /** Mọi project xem được, theo `seq`, kèm số chưa đọc. */
  readonly projects: readonly InboxProjectInfo[];
}

/** Read model (ADR-0013): project đang xem + danh sách project. Chỉ đọc, không ghi lựa chọn. */
export class ViewingProjectQuery {
  constructor(private readonly deps: { tracking: TrackingRepository; unitOfWork: UnitOfWork }) {}

  get(input: { viewer: ViewerId }): ViewingProjectView {
    const { tracking, unitOfWork } = this.deps;
    return unitOfWork.run((): ViewingProjectView => {
      const active = tracking.listProjects();
      const unread = tracking.countUnreadByProject();
      const selected = resolveViewingProject(tracking.getViewingProject(input.viewer), active);
      return { project: selected ? info(selected, unread) : null, projects: active.map((p) => info(p, unread)) };
    });
  }
}
