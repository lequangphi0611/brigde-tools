import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { parseVnDate, vnDateOf } from "../../../../../shared/vn-date.ts";
import { sameRef, type TodayItemRef } from "../domain/today-item.ts";
import type { TodayRepository } from "./today-repository.port.ts";

export type PlaceTodayItemResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_input" | "day_changed" | "today_item_not_found" | "place_changed" };

/**
 * Đặt chỗ một mục Hôm nay (147): ngay trước mục `before`, `null` = cuối. Lệnh nói đích nên gửi lại cho cùng thứ tự. Chỉ xét mục đang có
 * trong ngày, không kiểm việc còn trên bảng hay không.
 */
export class PlaceTodayItem {
  constructor(private readonly deps: { readonly todayRepository: TodayRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  place(userId: number, command: { readonly day: string; readonly ref: TodayItemRef; readonly before: TodayItemRef | null }): PlaceTodayItemResult {
    const { ref, before } = command;
    const day = parseVnDate(command.day);
    if (day === null || (before !== null && sameRef(before, ref))) return { ok: false, error: "invalid_input" };
    if (day !== vnDateOf(this.deps.clock.now())) return { ok: false, error: "day_changed" };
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
