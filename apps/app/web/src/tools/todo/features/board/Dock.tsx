import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconWarn, IconX } from "../../../../shared/ui/Icons.tsx";
import { dockStore } from "./board-stores.ts";
import { undoDelete } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import styles from "./Dock.module.css";

/** Sau mỗi lần lấy lại, "Hoàn tác" khoá một nhịp để cú bấm thứ hai của bấm đúp không lấy lại thêm lần xoá trước (AC-26). */
const UNDO_LOCK_MS = 500;

/** `lockedUntil` là mốc ms; người gọi đổi `key` mỗi lần cần khoá lại, để nút là phần tử mới và phím Enter giữ không bấm tiếp. */
function UndoButton({ secondary, lockedUntil }: { readonly secondary: boolean; readonly lockedUntil: number }) {
  const [locked, setLocked] = useState(() => Date.now() < lockedUntil);
  useEffect(() => {
    if (!locked) return;
    const timer = setTimeout(() => setLocked(false), Math.max(lockedUntil - Date.now(), 0));
    return () => clearTimeout(timer);
  }, [locked, lockedUntil]);
  return (
    <span className={secondary ? styles.secondary : undefined}>
      <Button variant={secondary ? "ghost" : "secondary"} data-testid="todo-undo-action" disabled={locked} onClick={() => void undoDelete()}>
        {todoCopy.undo}
      </Button>
    </span>
  );
}

/** Chỗ cuối trang phải chừa thêm ngoài chiều cao khay: khoảng khay cách đáy và một nhịp thở. */
const SPACER_EXTRA = 32;

/**
 * Khay thông báo cố định ở đáy khung nhìn: không đẩy bảng khi hiện. Tối đa hai dòng, thông báo hay lỗi mới nhất ở trên, "Hoàn tác" ở dưới.
 * Chiếm thêm chỗ cuối trang theo chiều cao khay để dòng cuối không bị che.
 */
export function Dock() {
  const { boardError, undo, undoError, notice } = useSyncExternalStore(dockStore.subscribe, dockStore.snapshot);
  const last = undo.at(-1);
  const dockRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const shown = boardError !== null || notice !== null || last !== undefined;

  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!shown || !dock) return;
    const observer = new ResizeObserver(() => setHeight(dock.offsetHeight));
    observer.observe(dock);
    return () => observer.disconnect();
  }, [shown]);

  if (!shown) return null;
  const restored = notice?.kind === "restored";
  // Sau hoàn tác "Hoàn tác" là nút phụ ở đầu dòng bên trái: tách theo chiều ngang khỏi chỗ vừa bấm.
  const undoButton = <UndoButton key={restored ? notice.seq : "primary"} secondary={restored} lockedUntil={restored ? notice.at + UNDO_LOCK_MS : 0} />;
  return (
    <>
      <div style={{ height: height + SPACER_EXTRA }} aria-hidden="true" />
      <div ref={dockRef} className={`${styles.dock} t-body`} data-testid="todo-dock">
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
        {notice !== null ? (
          <div className={styles.line} role="status" data-testid={restored ? "todo-restored" : "todo-arrange-status"}>
            <p className={styles.text}>{notice.text}</p>
            <IconButton label={todoCopy.close} tooltip={false} data-testid={restored ? "todo-restored-close" : "todo-arrange-status-close"} onClick={dockStore.closeNotice}>
              <IconX />
            </IconButton>
          </div>
        ) : null}
        {last !== undefined ? (
          <div className={styles.line} role="status" data-testid="todo-undo">
            {restored ? undoButton : null}
            <p className={styles.text}>
              {last.kind === "sticky"
                ? todoCopy.deletedSticky(last.name, last.openCount)
                : last.openBelow
                  ? todoCopy.deletedTree(last.title, last.openBelow)
                  : todoCopy.deletedTask(last.title)}
              {undo.length > 1 ? (
                <>
                  {" "}
                  <span className={`${styles.more} t-meta`} data-testid="todo-undo-more">
                    {todoCopy.moreUndo(undo.length - 1)}
                  </span>
                </>
              ) : null}
            </p>
            {restored ? null : undoButton}
            <IconButton label={todoCopy.close} tooltip={false} data-testid="todo-undo-close" onClick={() => dockStore.remove(last)}>
              <IconX />
            </IconButton>
          </div>
        ) : null}
      </div>
    </>
  );
}
