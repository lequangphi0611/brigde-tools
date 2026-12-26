import { useRef } from "react";
import { IconSunrise } from "../../../../shared/ui/Icons.tsx";
import { ActionRow } from "./ActionRow.tsx";
import { todoCopy } from "./copy.ts";
import { MoreButton } from "./MoreButton.tsx";
import type { TaskSignal } from "./signal-logic.ts";
import { MenuItem, OrderItems } from "./TaskArrange.tsx";
import { TaskSignals } from "./TaskSignals.tsx";
import { TitleText } from "./TitleText.tsx";
import type { TodayRowView } from "./today-logic.ts";
import type { TodayOrder } from "./today-order.ts";
import styles from "./PlanStrip.module.css";

interface PlanItemRowProps {
  readonly item: TodayRowView;
  /** Cờ và hạn (150a), chỉ để đọc; `null` = không có gì. */
  readonly signal: TaskSignal | null;
  /** Ngày hôm nay theo server: chữ của hạn tính từ đây. */
  readonly day: string;
  /** Thứ và ngày của kế hoạch, cho nhãn ⋯ và "Bỏ khỏi". */
  readonly planDay: string;
  readonly menuOpen: boolean;
  readonly onMenu: (open: boolean) => void;
  /** Mục rời khu lúc menu đang mở. */
  readonly onVanished: (held: boolean) => void;
  readonly busy: boolean;
  readonly order: TodayOrder | null;
  readonly onRemove: () => void;
}

/** Một mục của khu Ngày mai (194): số thứ tự, tên, cờ và hạn, chủ đề, ⋯. Không có ô tick: làm luôn hôm nay thì tick ở sticky. */
export function PlanItemRow({ item, signal, day, planDay, menuOpen, onMenu, onVanished, busy, order, onRemove }: PlanItemRowProps) {
  const { taskId, title, stickyName, color, rank } = item;
  const moreRef = useRef<HTMLButtonElement>(null);
  const label = todoCopy.planActions(planDay, title);
  return (
    <li className={`${styles.item} t-body`} data-testid="todo-plan-item" data-task={taskId} data-signals={signal === null ? undefined : true} data-menu={menuOpen ? "open" : undefined}>
      <span className={styles.rank} data-testid="todo-plan-rank">
        <span className="sr-only">{todoCopy.todayRankPrefix}</span>
        {rank}
      </span>
      <span className={styles.title}>
        <TitleText title={title} linkTestId="todo-plan-link" />
      </span>
      {signal === null ? null : <TaskSignals prefix="todo-plan" signal={signal} day={day} className={styles.signals} />}
      <span className={`${styles.topic} t-meta`} data-testid="todo-plan-topic" data-color={color} title={stickyName}>
        {stickyName}
      </span>
      <span className={styles.more}>
        <MoreButton buttonRef={moreRef} size="row" testId="todo-plan-actions" label={label} expanded={menuOpen} onToggle={() => onMenu(!menuOpen)} />
      </span>
      {menuOpen ? (
        <ActionRow label={label} testId="todo-plan-action-row" anchor={moreRef} onClose={() => onMenu(false)} onVanished={onVanished}>
          {order === null ? null : (
            <OrderItems
              prefix="todo-plan"
              busy={busy}
              top={
                order.top === null
                  ? null
                  : () => {
                      // Đóng menu trước khi gửi lệnh, focus ở lại ⋯ của mục.
                      moreRef.current?.focus();
                      onMenu(false);
                      order.top!();
                    }
              }
              up={order.up}
              down={order.down}
            />
          )}
          <MenuItem testId="todo-plan-remove" icon={<IconSunrise off />} label={todoCopy.removeFromPlan(planDay)} busy={busy} act={onRemove} />
        </ActionRow>
      ) : null}
    </li>
  );
}
