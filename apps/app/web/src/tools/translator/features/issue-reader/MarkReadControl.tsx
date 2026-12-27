import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCheck, IconUnreadDot } from "../../../../shared/ui/Icons.tsx";
import { Tooltip } from "../../../../shared/ui/Tooltip.tsx";
import styles from "./MarkReadControl.module.css";

interface MarkReadControlProps {
  /** Trạng thái theo server: `true` → nút "Đánh dấu đã đọc", `false` → nút "Đánh dấu chưa đọc". */
  readonly unread: boolean;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly onMarkRead: () => void;
  readonly onMarkUnread: () => void;
}

/**
 * Nút ở thanh trên trang issue: hình và chữ (191 A1); panel hẹp thì chữ ẩn khỏi mắt và chú thích hiện lại.
 * Cùng một `<button>` đổi nhãn và testid (focus không mất).
 */
export function MarkReadControl({ unread, pending, failed, onMarkRead, onMarkUnread }: MarkReadControlProps) {
  const label = unread ? "Đánh dấu đã đọc" : "Đánh dấu chưa đọc";
  return (
    <>
      {failed && !pending ? (
        <span className={`${styles.error} t-meta`} role="status" data-testid="issue-mark-error">Không đánh dấu được, hãy thử lại.</span>
      ) : null}
      <Tooltip text={label} compactOnly>
        <Button
          variant="ghost"
          data-testid={unread ? "issue-mark-read" : "issue-mark-unread"}
          disabled={pending}
          aria-busy={pending ? "true" : undefined}
          onClick={unread ? onMarkRead : onMarkUnread}
        >
          {unread ? <IconCheck size={16} /> : <IconUnreadDot size={16} />}
          <span className={styles.text}>{label}</span>
        </Button>
      </Tooltip>
    </>
  );
}
