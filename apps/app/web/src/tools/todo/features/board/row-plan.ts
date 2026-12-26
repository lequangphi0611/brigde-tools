import { chooseForToday } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import type { RowPlan } from "./TaskArrange.tsx";
import { dayLabel, taskPlanOf, type PlanView, type TodayView } from "./today-logic.ts";

/** Mục kế hoạch của một việc đã lưu, dùng chung cho sticky và dải Hôm nay; `null` = không có nút (việc đã xong). */
export function rowPlanOf(plan: PlanView, today: TodayView, { taskId, title, done }: { readonly taskId: number; readonly title: string; readonly done: boolean }, busy: boolean): RowPlan | null {
  const found = taskPlanOf(plan, today, taskId, done);
  if (found === null) return null;
  const { chosen, position, keepsToday } = found;
  const day = dayLabel(plan.day);
  return {
    busy,
    chosen,
    keepsToday,
    day,
    toggle: () => void chooseForToday({ day: plan.day, taskId, chosen: !chosen }, chosen ? "" : todoCopy.addedToPlan(title, day, position, position)),
  };
}
