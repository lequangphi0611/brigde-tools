import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import { addVnDays, vnDateOf } from "../../../../../shared/vn-date.ts";
import { BOARD_OPEN_RETENTION_DAYS } from "../domain/board-idle.ts";
import { resolveViewingProject, viewableProjects } from "../domain/viewing-project.ts";
import type { BoardOpenLog } from "./board-open-log.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/** Thứ vừa được mở: board đang xem của người mở, board theo `seq`, hoặc một issue. */
export interface OpenedScreen {
  readonly board?: "viewing" | number;
  readonly issue?: string;
}

/** Dòng log khi không ghi được dấu; không có người, board hay issue. */
export const BOARD_OPEN_FAILED_LINE = "[projects] OPENED FAIL reason=internal";

/**
 * Ghi board có người mở hôm nay (228, ADR-0086). Chỉ board đang theo dõi mà người mở xem được; issue nằm trên nhiều board thì ghi mọi board đó. Không lưu
 * ai mở. **Không bao giờ ném**: ghi hỏng thì bỏ, một chuỗi lần hỏng chỉ in một dòng log. Mở transaction riêng nên chỉ gọi khi không ở trong transaction nào.
 */
export class RecordBoardOpen {
  private failing = false;

  constructor(
    private readonly deps: {
      readonly repository: Pick<TrackingRepository, "listProjects" | "getViewingProject" | "listBoardsOf">;
      readonly opens: BoardOpenLog;
      readonly unitOfWork: UnitOfWork;
      readonly clock: Clock;
      readonly log: (line: string) => void;
    },
  ) {}

  execute(viewer: ViewerId, scope: ProjectScope, { board, issue }: OpenedScreen): void {
    const { repository, opens, unitOfWork, clock, log } = this.deps;
    try {
      const today = vnDateOf(clock.now());
      unitOfWork.run(() => {
        const viewable = viewableProjects(repository.listProjects(), scope);
        const opened = new Set<string>();
        const shown = board === "viewing" ? resolveViewingProject(repository.getViewingProject(viewer), viewable) : viewable.find((p) => p.seq === board);
        if (shown) opened.add(shown.id);
        if (issue !== undefined) {
          const holding = new Set(repository.listBoardsOf([issue]).filter((b) => b.onBoard).map((b) => b.projectId));
          for (const p of viewable) if (holding.has(p.id)) opened.add(p.id);
        }
        let first = false;
        for (const id of opened) first = opens.mark(id, today) || first;
        if (first) opens.deleteBefore(addVnDays(today, -BOARD_OPEN_RETENTION_DAYS));
      });
      this.failing = false;
    } catch {
      if (!this.failing) log(BOARD_OPEN_FAILED_LINE);
      this.failing = true;
    }
  }
}
