import { useSyncExternalStore } from "react";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconWarn, IconX } from "../../../../shared/ui/Icons.tsx";
import { dockStore } from "./board-stores.ts";
import { todoCopy } from "./copy.ts";
import styles from "./Dock.module.css";

/** Khay thông báo cố định ở đáy khung nhìn: không đẩy bảng khi hiện. Chiếm thêm chỗ cuối trang để dòng cuối không bị che. */
export function Dock() {
  const { boardError } = useSyncExternalStore(dockStore.subscribe, dockStore.snapshot);
  if (boardError === null) return null;
  return (
    <>
      <div className={styles.spacer} aria-hidden="true" />
      <div className={`${styles.dock} t-body`} data-testid="todo-dock">
        <div className={styles.line} role="alert" data-testid="todo-board-error">
          <IconWarn />
          <p className={styles.text}>{boardError}</p>
          <IconButton label={todoCopy.close} tooltip={false} data-testid="todo-board-error-close" onClick={() => dockStore.report(null)}>
            <IconX />
          </IconButton>
        </div>
      </div>
    </>
  );
}
