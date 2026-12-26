import { sameRef, type ItemRef } from "../domain/item-ref.ts";
import { acceptsDay } from "../domain/plan-day.ts";
import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { parseVnDate, vnDateOf } from "../../../../../shared/vn-date.ts";
import type { TodayRepository } from "./today-repository.port.ts";

export type PlaceTodayItemResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_input" | "day_changed" | "today_item_not_found" | "place_changed" };

/**
 * Đặt chỗ một mục Hôm nay hay kế hoạch ngày mai (147, 194): ngay trước mục `before`, `null` = cuối. Lệnh nói đích nên gửi lại cho cùng thứ tự. Chỉ xét mục đang có
 * trong ngày, không kiểm việc còn trên bảng hay không.
 */
export class PlaceTodayItem {
  constructor(private readonly deps: { readonly todayRepository: TodayRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  place(userId: number, command: { readonly day: string; readonly ref: ItemRef; readonly before: ItemRef | null }): PlaceTodayItemResult {
    const { ref, before } = command;
    const day = parseVnDate(command.day);
    if (day === null || (before !== null && sameRef(before, ref))) return { ok: false, error: "invalid_input" };
    if (!acceptsDay(vnDateOf(this.deps.clock.now()), day)) return { ok: false, error: "day_changed" };
    const { todayRepository } = this.deps;
    return this.deps.unitOfWork.run((): PlaceTodayItemResult => {
      const items = todayRepository.listItems(userId, day);
      if (!items.some((i) => sameRef(i.ref, ref))) return { ok: false, error: "today_item_not_found" };
      if (before !== null && !items.some((i) => sameRef(i.ref, before))) return { ok: false, error: "place_changed" };
      todayRepository.place(userId, day, ref, before);
      return { ok: true };
    });
  }
}
