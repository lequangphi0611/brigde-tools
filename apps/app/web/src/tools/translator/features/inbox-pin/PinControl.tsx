import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { IconPin } from "../../../../shared/ui/Icons.tsx";
import { Tooltip } from "../../../../shared/ui/Tooltip.tsx";
import { fetchPinRows, pinRowsQueryKey } from "./api.ts";
import { PIN_NAME, pinButtonView, pinErrorText, pinStateOf } from "./inbox-pin.ts";
import { useInboxPin } from "./use-inbox-pin.ts";
import styles from "./PinControl.module.css";

interface PinControlProps {
  readonly issueId: string;
  readonly issueNumber: number;
  /** Gọi lúc bấm, kèm trạng thái trước khi bấm. */
  readonly onToggle?: (issueId: string, wasPinned: boolean) => void;
}

/**
 * Ghim ngay ở nơi đang đọc (192 AC-9): panel và trang đầy đủ, mở từ đâu cũng được. Trạng thái đọc từ dòng của issue trong Inbox của project
 * đang xem. Chưa biết trạng thái (đang tải, hoặc issue thuộc project khác) thì không hiện nút.
 */
export function PinControl({ issueId, issueNumber, onToggle }: PinControlProps) {
  const { value } = usePolledQuery(pinRowsQueryKey(issueNumber), (signal) => fetchPinRows(issueNumber, signal));
  const pin = useInboxPin(issueId);
  const pinned = value.state === "ok" ? pinStateOf(value.data, issueId) : null;
  if (pinned === null) return null;
  const view = pinButtonView(pinned);
  return (
    <>
      {pin.failed !== null ? <span className={`${styles.error} t-meta`} role="status">{pinErrorText(pin.failed.next)}</span> : null}
      <Tooltip text={view.tooltip}>
        <button
          type="button"
          className={styles.btn}
          aria-label={PIN_NAME}
          aria-pressed={view.pressed}
          data-testid="issue-pin"
          {...(pin.pending ? { "aria-busy": "true", "aria-disabled": "true" } : {})}
          onClick={() => {
            if (pin.pending) return;
            onToggle?.(issueId, pinned);
            pin.toggle(view.next);
          }}
        >
          <IconPin size={16} />
        </button>
      </Tooltip>
    </>
  );
}
