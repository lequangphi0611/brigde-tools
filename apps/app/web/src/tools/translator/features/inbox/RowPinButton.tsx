import { IconPin } from "../../../../shared/ui/Icons.tsx";
import { Tooltip } from "../../../../shared/ui/Tooltip.tsx";
import { PIN_NAME, pinButtonView } from "../inbox-pin/index.ts";
import styles from "./IssueRow.module.css";

interface RowPinButtonProps {
  /** Trạng thái theo server (dòng của `GET /api/issues`). */
  readonly pinned: boolean;
  /** Đang gửi: `aria-busy` + `aria-disabled`, không `disabled` (giữ focus); bấm lặp bị bỏ qua ở hook. */
  readonly busy: boolean;
  readonly onToggle: (next: boolean) => void;
}

/**
 * Nút Ghim của dòng Inbox (111, mục UI): `button` riêng (không `IconButton`, vì nút đó đặt `disabled` khi bận và lấy tooltip từ tên),
 * tên truy cập cố định "Ghim" + `aria-pressed`, tooltip theo trạng thái. Ô cuối của vùng `.action`.
 */
export function RowPinButton({ pinned, busy, onToggle }: RowPinButtonProps) {
  const view = pinButtonView(pinned);
  return (
    <Tooltip text={view.tooltip}>
      <button
        type="button"
        className={styles.pin}
        aria-label={PIN_NAME}
        aria-pressed={view.pressed ? "true" : "false"}
        data-testid="issue-row-pin"
        data-state={view.pressed ? "on" : "off"}
        {...(busy ? { "aria-busy": "true", "aria-disabled": "true" } : {})}
        onClick={() => {
          if (!busy) onToggle(view.next);
        }}
      >
        <IconPin size={16} />
      </button>
    </Tooltip>
  );
}
