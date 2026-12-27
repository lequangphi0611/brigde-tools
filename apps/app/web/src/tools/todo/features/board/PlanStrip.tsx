import { useRef, type Dispatch, type SetStateAction } from "react";
import { refocusAfterVanish } from "./ActionRow.tsx";
import { menuKeys } from "./board-logic.ts";
import { chooseForToday } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import { PlanItemRow } from "./PlanItemRow.tsx";
import { withoutDoing, type TaskSignal } from "./signal-logic.ts";
import { dayLabel, neighbourAfterRemove, planTitleOf, type PlanView } from "./today-logic.ts";
import { todayOrderOf } from "./today-order.ts";
import styles from "./PlanStrip.module.css";

interface PlanStripProps {
  readonly plan: PlanView;
  /** Ngày hôm nay theo server. */
  readonly today: string;
  readonly signals: ReadonlyMap<number, TaskSignal>;
  /** Khoá của menu đang mở trên cả trang (`menuKeys`). */
  readonly openMenu: string | null;
  readonly onMenu: Dispatch<SetStateAction<string | null>>;
  readonly busy: boolean;
}

/** Tiêu đề dải Hôm nay: nơi nhận focus khi khu không còn. */
const todayTitle = (): HTMLElement | null => document.getElementById("todo-today-title");

/** Khu "Ngày mai" (194): kế hoạch cho ngày làm việc kế tiếp. Chỉ được vẽ khi có mục. */
export function PlanStrip({ plan, today, signals, openMenu, onMenu, busy }: PlanStripProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { title, date } = planTitleOf(plan);
  const planDay = dayLabel(plan.day);
  const ids = plan.items.map((r) => r.taskId);

  const remove = (taskId: number): void => {
    const next = neighbourAfterRemove(ids, taskId);
    const target = next === null ? todayTitle() : sectionRef.current?.querySelector<HTMLElement>(`[data-task="${next}"] [data-testid="todo-plan-actions"]`);
    target?.focus();
    onMenu(null);
    void chooseForToday({ day: plan.day, taskId, chosen: false });
  };

  return (
    <section ref={sectionRef} className={styles.plan} data-testid="todo-plan" aria-labelledby="todo-plan-title">
      <div className={styles.head}>
        <h2 ref={headingRef} className={`${styles.heading} t-body-strong`} id="todo-plan-title" tabIndex={-1}>
          {title} <span data-testid="todo-plan-count">({plan.items.length})</span>
        </h2>
        {date === null ? null : (
          <span className={`${styles.muted} t-meta`} data-testid="todo-plan-date">
            {date}
          </span>
        )}
        {plan.reminder === null ? null : (
          <span className="t-meta" data-testid="todo-plan-reminder">
            {todoCopy.planReminder}
          </span>
        )}
      </div>
      <ul className={styles.list}>
        {plan.items.map((row) => {
          const key = menuKeys.plan(plan.day, row.taskId);
          return (
            <PlanItemRow
              key={row.taskId}
              item={row}
              signal={withoutDoing(signals.get(row.taskId) ?? null)}
              day={today}
              planDay={planDay}
              menuOpen={openMenu === key}
              onMenu={(open) => onMenu((current) => (open ? key : current === key ? null : current))}
              onVanished={(held) => {
                onMenu((current) => (current === key ? null : current));
                refocusAfterVanish(held, headingRef.current ?? todayTitle());
              }}
              busy={busy}
              order={todayOrderOf(plan.day, ids, row)}
              onRemove={() => remove(row.taskId)}
            />
          );
        })}
      </ul>
    </section>
  );
}
