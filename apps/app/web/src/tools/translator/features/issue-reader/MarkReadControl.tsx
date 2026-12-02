import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconCheck, IconUnreadDot } from "../../../../shared/ui/Icons.tsx";
import styles from "./MarkReadControl.module.css";

interface MarkReadControlProps {
  /** Trạng thái theo server: `true` → nút "Đánh dấu đã đọc", `false` → nút "Đánh dấu chưa đọc". */
  readonly unread: boolean;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly onMarkRead: () => void;
  readonly onMarkUnread: () => void;
}

/** Nút icon + tooltip ở thanh trên trang issue. Cùng một `<button>` đổi nhãn và testid (focus không mất). */
export function MarkReadControl({ unread, pending, failed, onMarkRead, onMarkUnread }: MarkReadControlProps) {
  return (
    <>
      {failed && !pending ? (
        <span className={`${styles.error} t-meta`} role="status" data-testid="issue-mark-error">Không đánh dấu được, hãy thử lại.</span>
      ) : null}
      {unread ? (
        <IconButton key="read" label="Đánh dấu đã đọc" data-testid="issue-mark-read" busy={pending} onClick={onMarkRead}>
          <IconCheck size={16} />
        </IconButton>
      ) : (
        <IconButton key="unread" label="Đánh dấu chưa đọc" data-testid="issue-mark-unread" busy={pending} onClick={onMarkUnread}>
          <IconUnreadDot size={16} />
        </IconButton>
      )}
    </>
  );
}
