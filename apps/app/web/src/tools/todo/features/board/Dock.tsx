import { useSyncExternalStore } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconWarn, IconX } from "../../../../shared/ui/Icons.tsx";
import { dockStore } from "./board-stores.ts";
import { undoDelete } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import styles from "./Dock.module.css";

/**
 * Khay thông báo cố định ở đáy khung nhìn: không đẩy bảng khi hiện. Tối đa hai dòng, lỗi mới nhất ở trên, "Hoàn tác" ở dưới.
 * Chiếm thêm chỗ cuối trang để dòng cuối không bị che.
 */
export function Dock() {
  const { boardError, undo, undoError } = useSyncExternalStore(dockStore.subscribe, dockStore.snapshot);
  const last = undo.at(-1);
  if (boardError === null && last === undefined) return null;
  return (
    <>
      <div className={styles.spacer} aria-hidden="true" />
      <div className={`${styles.dock} t-body`} data-testid="todo-dock">
        {boardError !== null ? (
          <div className={styles.line} role="alert" data-testid="todo-board-error">
            <IconWarn />
            <p className={styles.text}>{boardError}</p>
            <IconButton label={todoCopy.close} tooltip={false} data-testid="todo-board-error-close" onClick={() => dockStore.report(null)}>
              <IconX />
            </IconButton>
          </div>
        ) : null}
        {undoError !== null && last !== undefined ? (
          <div className={styles.line} role="alert">
            <IconWarn />
            <p className={styles.text} data-testid="todo-undo-error">
              {undoError}
            </p>
          </div>
        ) : null}
        {last !== undefined ? (
          <div className={styles.line} role="status" data-testid="todo-undo">
            <p className={styles.text}>
              {last.kind === "task" ? todoCopy.deletedTask(last.title) : todoCopy.deletedSticky(last.name, last.openCount)}
              {undo.length > 1 ? (
                <>
                  {" "}
                  <span className={`${styles.more} t-meta`} data-testid="todo-undo-more">
                    {todoCopy.moreUndo(undo.length - 1)}
                  </span>
                </>
              ) : null}
            </p>
            <Button data-testid="todo-undo-action" onClick={() => void undoDelete()}>
              {todoCopy.undo}
            </Button>
            <IconButton label={todoCopy.close} tooltip={false} data-testid="todo-undo-close" onClick={() => dockStore.remove(last)}>
              <IconX />
            </IconButton>
          </div>
        ) : null}
      </div>
    </>
  );
}
