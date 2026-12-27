import { useRef } from "react";
import { IconSun } from "../../../../shared/ui/Icons.tsx";
import { ActionRow } from "./ActionRow.tsx";
import { todoCopy } from "./copy.ts";
import { MoreButton } from "./MoreButton.tsx";
import type { TaskSignal } from "./signal-logic.ts";
import { PlanMenuItem } from "./PlanMenuItem.tsx";
import { DoingMenuItem, MenuItem, OrderItems, type RowPlan } from "./TaskArrange.tsx";
import { TaskSignals } from "./TaskSignals.tsx";
import { TitleText } from "./TitleText.tsx";
import type { TodayRowView } from "./today-logic.ts";
import type { TodayOrder } from "./today-order.ts";
import styles from "./TodayStrip.module.css";

interface TodayItemRowProps {
  readonly item: TodayRowView;
  /** Cờ, hạn (150a) và nhãn Đang làm (195), chỉ để đọc; `null` = không có gì, hoặc việc đã xong. */
  readonly signal: TaskSignal | null;
  /** Ngày hôm nay theo server. */
  readonly day: string;
  readonly menuOpen: boolean;
  readonly onMenu: (open: boolean) => void;
  /** Mục rời dải lúc menu đang mở (162). */
  readonly onVanished: (held: boolean) => void;
  readonly busy: boolean;
  /** `null`: việc đã xong, không có thứ tự. */
  readonly order: TodayOrder | null;
  readonly onRemove: () => void;
  /** Đánh dấu hay bỏ Đang làm (195); `null`: việc đã xong. */
  readonly onDoing: (() => void) | null;
  /** Mục kế hoạch ngày mai (197); `null`: việc đã xong. */
  readonly plan: RowPlan | null;
  readonly tickFailed: boolean;
  readonly onToggle: (done: boolean) => void;
}

/** Một mục của dải: ô tick, số thứ tự, tên (URL http(s) là link), nhãn chủ đề, ⋯. Sửa tên và xoá làm ở sticky. */
export function TodayItemRow({ item, signal, day, menuOpen, onMenu, onVanished, busy, order, onRemove, onDoing, plan, tickFailed, onToggle }: TodayItemRowProps) {
  const { taskId, title, stickyName, color, done, openChildren, rank } = item;
  const locked = !done && openChildren > 0;
  const moreRef = useRef<HTMLButtonElement>(null);
  /** Chọn xong thì menu đóng trước khi gửi lệnh, focus ở lại ⋯ của mục. */
  const thenClose = (act: () => void): void => {
    moreRef.current?.focus();
    onMenu(false);
    act();
  };
  return (
    <li
      className={`${styles.item} t-body`}
      data-testid="todo-today-item"
      data-state={done ? "done" : "open"}
      data-task={taskId}
      data-signals={signal === null ? undefined : true}
      data-menu={menuOpen ? "open" : undefined}
    >
      <span className={styles.hit}>
        <input
          type="checkbox"
          className={styles.toggle}
          data-testid="todo-today-toggle"
          aria-label={title}
          checked={done}
          aria-disabled={locked || undefined}
          title={locked ? todoCopy.tickLocked(title, openChildren) : undefined}
          onChange={(event) => onToggle(event.target.checked)}
        />
      </span>
      {rank === null ? null : (
        <span className={`${styles.rank} t-body-strong`} data-testid="todo-today-rank">
          <span className="sr-only">{todoCopy.todayRankPrefix}</span>
          {rank}
        </span>
      )}
      <span className={styles.title}>
        <TitleText title={title} linkTestId="todo-today-link" />
      </span>
      {signal === null ? null : <TaskSignals prefix="todo-today" signal={signal} day={day} className={styles.signals} />}
      <span className={`${styles.topic} t-label`} data-testid="todo-today-topic" data-color={color} title={stickyName}>
        {stickyName}
      </span>
      <span className={styles.more}>
        <MoreButton buttonRef={moreRef} size="row" testId="todo-today-actions" label={todoCopy.todayActions(title)} expanded={menuOpen} onToggle={() => onMenu(!menuOpen)} />
      </span>
      {menuOpen ? (
        <ActionRow label={todoCopy.todayActions(title)} testId="todo-today-action-row" anchor={moreRef} onClose={() => onMenu(false)} onVanished={onVanished}>
          {order === null ? null : (
            <OrderItems
              prefix="todo-today"
              busy={busy}
              top={order.top === null ? null : () => thenClose(order.top!)}
              up={order.up}
              down={order.down}
            />
          )}
          {onDoing === null ? null : <DoingMenuItem testId="todo-today-set-doing" doing={signal?.doing ?? false} busy={busy} act={() => thenClose(onDoing)} />}
          <MenuItem testId="todo-today-remove" icon={<IconSun off />} label={todoCopy.removeFromToday} busy={busy} act={onRemove} />
          {plan === null ? null : <PlanMenuItem testId="todo-today-plan" plan={plan} onChoose={() => thenClose(plan.toggle)} />}
        </ActionRow>
      ) : null}
      {tickFailed ? (
        <p className={`${styles.error} t-meta`} data-testid="todo-today-tick-error">
          {todoCopy.tickFailed(title)}
        </p>
      ) : null}
    </li>
  );
}
