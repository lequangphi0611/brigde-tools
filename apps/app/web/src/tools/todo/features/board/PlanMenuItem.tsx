import { useId } from "react";
import { IconSunrise } from "../../../../shared/ui/Icons.tsx";
import menu from "./ActionRow.module.css";
import { todoCopy } from "./copy.ts";
import { MenuItem, type RowPlan } from "./TaskArrange.tsx";

interface PlanMenuItemProps {
  readonly testId: "todo-task-plan" | "todo-today-plan";
  readonly plan: RowPlan;
  readonly onChoose: () => void;
}

/** "Đưa vào …" / "Bỏ khỏi …" của kế hoạch, kèm dòng nhắc là mô tả của nút (197). */
export function PlanMenuItem({ testId, plan, onChoose }: PlanMenuItemProps) {
  const hintId = useId();
  return (
    <>
      <MenuItem
        testId={testId}
        icon={<IconSunrise off={plan.chosen} />}
        label={(plan.chosen ? todoCopy.removeFromPlan : todoCopy.addToPlan)(plan.day)}
        busy={plan.busy}
        describedBy={plan.keepsToday ? hintId : undefined}
        act={onChoose}
      />
      {plan.keepsToday ? (
        <p className={`${menu.reason} ${menu.hint} t-meta`} id={hintId} data-testid={`${testId}-hint`}>
          {todoCopy.keepsToday}
        </p>
      ) : null}
    </>
  );
}
