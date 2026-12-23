import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { todoCopy, UNSAVED_REASONS } from "./copy.ts";
import styles from "./Orphans.module.css";
import type { PendingTask } from "./quick-add-queue.ts";

/** Việc chưa lưu của sticky đã bị xoá ở nơi khác: chữ còn chép được, tới khi người dùng bấm "Bỏ" hoặc sticky được lấy lại. */
export function Orphans({ items, onDiscard }: { readonly items: readonly PendingTask[]; readonly onDiscard: (clientKey: string) => void }) {
  if (items.length === 0) return null;
  /** Nút vừa bấm biến mất cùng dòng: sang "Bỏ" kế (hay trước); hết thì ô ghi nhanh đầu tiên, bảng trống thì ô tên sticky. */
  const discard = (button: HTMLElement, clientKey: string): void => {
    const buttons = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="todo-orphan-discard"]'));
    const at = buttons.indexOf(button);
    const next =
      buttons[at + 1] ?? buttons[at - 1] ?? document.querySelector<HTMLElement>('[data-testid="todo-quick-add"], [data-testid="todo-sticky-name"]');
    next?.focus();
    onDiscard(clientKey);
  };
  return (
    <Notice variant="warning" role="status" title={todoCopy.orphanTitle} testId="todo-orphans">
      <p className="t-body">{todoCopy.orphanBody}</p>
      <ul className={styles.list}>
        {items.map((item) => (
          <li key={item.clientKey} className={styles.item} data-testid="todo-orphan">
            <span className={`${styles.title} t-body`} id={`todo-orphan-${item.clientKey}`}>
              {item.title}
            </span>
            {item.reason === "task_deleted" ? <span className={`${styles.note} t-meta`}>{UNSAVED_REASONS.task_deleted}</span> : null}
            {item.status === "unsaved" ? (
              <Button data-testid="todo-orphan-discard" aria-describedby={`todo-orphan-${item.clientKey}`} onClick={(event) => discard(event.currentTarget, item.clientKey)}>
                {todoCopy.discard}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </Notice>
  );
}
