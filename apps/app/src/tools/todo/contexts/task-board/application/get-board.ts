import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf, type VnDate } from "../../../../../shared/vn-date.ts";
import type { BoardLayout } from "../domain/spot.ts";
import type { TodayItem, TodayItemRef } from "../domain/today-item.ts";
import type { TodoTask } from "../domain/todo-task.ts";
import { boardStickyOf, type BoardSticky } from "./board-views.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";
import type { TodayRepository } from "./today-repository.port.ts";

/** Hôm nay (147): chỉ tham chiếu, theo thứ tự đã lưu; mục mà việc không còn trên bảng thì không trả. */
export interface Today {
  /** Ngày VN theo đồng hồ server. */
  readonly day: VnDate;
  readonly items: TodayItemRef[];
  /** Ngày gần nhất trước hôm nay có mục chưa bỏ ra (xét không phụ thuộc việc còn hay đã xoá). */
  readonly previous: { readonly day: VnDate; readonly items: TodayItemRef[] } | null;
}

export interface Board {
  /** Kiểu bảng (159). Toạ độ của từng sticky ở `spot`, giữ cả khi đang là lưới. */
  readonly layout: BoardLayout;
  readonly stickies: BoardSticky[];
  readonly today: Today;
}

/** Bảng của chính người gọi (145), kèm Hôm nay (147). */
export class GetBoard {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly todayRepository: TodayRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  get(userId: number): Board {
    const { repository, todayRepository } = this.deps;
    const day = vnDateOf(this.deps.clock.now());
    return this.deps.unitOfWork.run(() => {
      const { stickies, tasks } = repository.readBoard(userId);
      const bySticky = new Map<number, TodoTask[]>();
      for (const task of tasks) {
        const list = bySticky.get(task.stickyId);
        if (list) list.push(task);
        else bySticky.set(task.stickyId, [task]);
      }
      const onBoard = new Set(tasks.map((t) => t.id));
      const refsOf = (items: readonly TodayItem[]) => items.map((i) => i.ref).filter((ref) => onBoard.has(ref.id));
      const items = refsOf(todayRepository.listItems(userId, day));
      const previousDay = todayRepository.latestDayBefore(userId, day);
      // 157: web lấy tên, màu của sticky con từ việc gốc, nên việc gốc đã xong cũng phải có mặt.
      const kept = new Set([...items.map((ref) => ref.id), ...stickies.flatMap((s) => (s.parent ? [s.parent.id] : []))]);
      return {
        layout: repository.getLayout(userId),
        stickies: stickies.map((s) => boardStickyOf(s, bySticky.get(s.id) ?? [], kept)),
        today: { day, items, previous: previousDay === null ? null : { day: previousDay, items: refsOf(todayRepository.listItems(userId, previousDay)) } },
      };
    });
  }
}
