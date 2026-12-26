import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf } from "../../../../../shared/vn-date.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";
import type { TodayRepository } from "./today-repository.port.ts";

/**
 * Số việc còn lại của Hôm nay (196): việc chưa xong đang hiện trong Hôm nay của chính người gọi, ngày theo `Clock`. Không đọc cả bảng như
 * `GetBoard`: `findTask` đã theo luật "còn trên bảng" của cây, và việc chưa xong thì luôn hiện (`shownOnDay`).
 */
export class CountOpenToday {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly todayRepository: TodayRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  count(userId: number): number {
    const { repository, todayRepository } = this.deps;
    const day = vnDateOf(this.deps.clock.now());
    return this.deps.unitOfWork.run(() => todayRepository.listItems(userId, day).filter(({ ref }) => repository.findTask(userId, ref.id)?.doneAt === null).length);
  }
}
