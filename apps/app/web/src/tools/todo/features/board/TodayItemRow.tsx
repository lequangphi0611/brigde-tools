import { useRef } from "react";
import { ActionRow } from "./ActionRow.tsx";
import { todoCopy } from "./copy.ts";
import { linkParts } from "./link-parts.ts";
import { MoreButton } from "./MoreButton.tsx";
import { isCancelKey } from "./quick-add-keys.ts";
import { ArrangeButton } from "./TaskArrange.tsx";
import type { TodayRowView } from "./today-logic.ts";
import styles from "./TodayStrip.module.css";

/** `null` = đang ở đầu (cuối). */
export interface TodayOrder {
  readonly up: (() => void) | null;
  readonly down: (() => void) | null;
}

interface TodayItemRowProps {
  readonly item: TodayRowView;
  readonly menuOpen: boolean;
  readonly onMenu: (open: boolean) => void;
  readonly busy: boolean;
  /** `null`: việc đã xong, không có thứ tự. */
  readonly order: TodayOrder | null;
  readonly onRemove: () => void;
  readonly tickFailed: boolean;
  readonly onToggle: (done: boolean) => void;
}

/** Một mục của dải: ô tick, số thứ tự, tên (URL http(s) là link), nhãn chủ đề, ⋯. Sửa tên và xoá làm ở sticky. */
export function TodayItemRow({ item, menuOpen, onMenu, busy, order, onRemove, tickFailed, onToggle }: TodayItemRowProps) {
  const { taskId, title, stickyName, color, done, openChildren, rank } = item;
  const locked = !done && openChildren > 0;
  const moreRef = useRef<HTMLButtonElement>(null);
  return (
    <li
      className={`${styles.item} t-body`}
      data-testid="todo-today-item"
      data-state={done ? "done" : "open"}
      data-task={taskId}
      data-menu={menuOpen ? "open" : undefined}
      onKeyDown={(event) => {
        const { key, keyCode, repeat, isComposing } = event.nativeEvent;
        if (!menuOpen || !isCancelKey({ key, keyCode, repeat, isComposing })) return;
        onMenu(false);
        moreRef.current?.focus();
      }}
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
        {linkParts(title).map((part, index) =>
          part.link ? (
            <a key={index} href={part.text} target="_blank" rel="noopener noreferrer" data-testid="todo-today-link">
              {part.text}
            </a>
          ) : (
            part.text
          ),
        )}
      </span>
      <span className={`${styles.topic} t-label`} data-testid="todo-today-topic" data-color={color} title={stickyName}>
        {stickyName}
      </span>
      <span className={styles.more}>
        <MoreButton buttonRef={moreRef} size="row" testId="todo-today-actions" label={todoCopy.todayActions(title)} expanded={menuOpen} onToggle={() => onMenu(!menuOpen)} />
      </span>
      {menuOpen ? (
        <div className={styles.actions}>
          <ActionRow label={todoCopy.todayActions(title)} testId="todo-today-action-row">
            {order === null ? null : (
              <>
                <ArrangeButton testId="todo-today-up" label={todoCopy.up} busy={busy} act={order.up} />
                <ArrangeButton testId="todo-today-down" label={todoCopy.down} busy={busy} act={order.down} />
              </>
            )}
            <ArrangeButton testId="todo-today-remove" label={todoCopy.removeFromToday} busy={busy} act={onRemove} />
          </ActionRow>
        </div>
      ) : null}
      {tickFailed ? (
        <p className={`${styles.error} t-meta`} data-testid="todo-today-tick-error">
          {todoCopy.tickFailed(title)}
        </p>
      ) : null}
    </li>
  );
}
