import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { parseVnDate, vnDateOf } from "../../../../../shared/vn-date.ts";
import { sameRef, type ItemRef } from "../domain/item-ref.ts";
import { acceptsDay, shownOnDay } from "../domain/plan-day.ts";
import { todayLimitReached } from "../domain/today-item.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";
import type { TodayRepository } from "./today-repository.port.ts";

export type ChooseForTodayResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_input" | "day_changed" | "task_not_found" | "today_limit" };

/**
 * Đưa một việc vào Hôm nay hay kế hoạch ngày mai, hoặc bỏ ra (147, 194). Idempotent. `day` là ngày người gọi đang nhìn: không phải ngày VN
 * của server hay ngày kế hoạch thì không ghi vào ngày nào. Chỉ đưa vào mới kiểm việc còn trên bảng (việc đã xong vẫn nhận) và trần 20 mục
 * đang hiện của chính ngày đó; bỏ ra chỉ xét mục.
 */
export class ChooseForToday {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly todayRepository: TodayRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  choose(userId: number, command: { readonly day: string; readonly ref: ItemRef; readonly chosen: boolean }): ChooseForTodayResult {
    const day = parseVnDate(command.day);
    if (day === null) return { ok: false, error: "invalid_input" };
    const now = this.deps.clock.now();
    if (!acceptsDay(vnDateOf(now), day)) return { ok: false, error: "day_changed" };
    const { repository, todayRepository } = this.deps;
    const { ref } = command;
    return this.deps.unitOfWork.run((): ChooseForTodayResult => {
      if (!command.chosen) {
        todayRepository.remove(userId, day, ref, now.toISOString());
        return { ok: true };
      }
      if (!repository.findTask(userId, ref.id)) return { ok: false, error: "task_not_found" };
      const items = todayRepository.listItems(userId, day);
      if (items.some((i) => sameRef(i.ref, ref))) return { ok: true };
      const shown = items.filter((i) => {
        const task = repository.findTask(userId, i.ref.id);
        return task !== null && shownOnDay(task.doneAt, day);
      });
      if (todayLimitReached(shown.length)) return { ok: false, error: "today_limit" };
      todayRepository.choose(userId, day, ref, now.toISOString());
      return { ok: true };
    });
  }
}
