import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf, type VnDate } from "../../../../../shared/vn-date.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import type { PrioritySignal } from "../domain/priority-signal.ts";
import { nextWorkingDay, shownOnDay } from "../domain/plan-day.ts";
import type { BoardLayout } from "../domain/spot.ts";
import type { TodayItem } from "../domain/today-item.ts";
import type { TodoTask } from "../domain/todo-task.ts";
import { boardStickyOf, type BoardSticky } from "./board-views.ts";
import type { SignalRepository } from "./signal-repository.port.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";
import type { TodayRepository } from "./today-repository.port.ts";

/** Hôm nay (147): chỉ tham chiếu, theo thứ tự đã lưu; mục mà việc không còn trên bảng, hay đã xong trước ngày (194), thì không trả. */
export interface Today {
  /** Ngày VN theo đồng hồ server. */
  readonly day: VnDate;
  readonly items: ItemRef[];
  /** Ngày gần nhất trước hôm nay có mục chưa bỏ ra (xét không phụ thuộc việc còn hay đã xoá). */
  readonly previous: { readonly day: VnDate; readonly items: ItemRef[] } | null;
}

/** Kế hoạch ngày mai (194): mục Hôm nay của ngày kế hoạch, cùng luật hiện như `Today.items`. */
export interface Plan {
  /** Ngày làm việc kế tiếp sau hôm nay. */
  readonly day: VnDate;
  readonly items: ItemRef[];
}

export interface Board {
  /** Kiểu bảng (159). Toạ độ của từng sticky ở `spot`, giữ cả khi đang là lưới. */
  readonly layout: BoardLayout;
  readonly stickies: BoardSticky[];
  readonly today: Today;
  readonly plan: Plan;
  /** Tín hiệu ưu tiên (150a) của các việc có trong `stickies`, gồm cả việc đã xong; còn ít nhất một giá trị. */
  readonly signals: PrioritySignal[];
}

/** Bảng của chính người gọi (145), kèm Hôm nay (147), kế hoạch ngày mai (194) và tín hiệu ưu tiên (150a), đọc trong một transaction. */
export class GetBoard {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly todayRepository: TodayRepository; readonly signalRepository: SignalRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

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
      const doneAt = new Map(tasks.map((t) => [t.id, t.doneAt]));
      const refsOf = (items: readonly TodayItem[]) => items.map((i) => i.ref).filter((ref) => doneAt.has(ref.id));
      /** Mục của ngày `on`: việc xong trước ngày đó thì không hiện (194). */
      const itemsOn = (on: VnDate) => refsOf(todayRepository.listItems(userId, on)).filter((ref) => shownOnDay(doneAt.get(ref.id) ?? null, on));
      const items = itemsOn(day);
      const planDay = nextWorkingDay(day);
      const previousDay = todayRepository.latestDayBefore(userId, day);
      // 157: web lấy tên, màu của sticky con từ việc gốc, nên việc gốc đã xong cũng phải có mặt.
      const kept = new Set([...items.map((ref) => ref.id), ...stickies.flatMap((s) => (s.parent ? [s.parent.id] : []))]);
      const shownStickies = stickies.map((s) => boardStickyOf(s, bySticky.get(s.id) ?? [], kept));
      const shown = new Set(shownStickies.flatMap((s) => s.tasks.map((t) => t.id)));
      return {
        layout: repository.getLayout(userId),
        stickies: shownStickies,
        today: { day, items, previous: previousDay === null ? null : { day: previousDay, items: refsOf(todayRepository.listItems(userId, previousDay)) } },
        plan: { day: planDay, items: itemsOn(planDay) },
        // 150b: chỉ lọc `task` theo việc trên bảng; `issue` không nằm trong `stickies`.
        signals: this.deps.signalRepository.list(userId).filter((s) => shown.has(s.ref.id)),
      };
    });
  }
}
