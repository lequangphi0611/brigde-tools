import type { Ref } from "react";
import { IconMore } from "../../../../shared/ui/Icons.tsx";
import styles from "./MoreButton.module.css";

interface MoreButtonProps {
  readonly buttonRef: Ref<HTMLButtonElement>;
  readonly label: string;
  readonly testId: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  /** Cỡ 28×28 ở dải tên; dòng việc dùng 28×24 để không làm dòng cao thêm. */
  readonly size: "bar" | "row";
}

/** Nút ⋯ mở hàng nút. Không tooltip: tên đã có ở `aria-label`, và tooltip sẽ che hàng nút. */
export function MoreButton({ buttonRef, label, testId, expanded, onToggle, size }: MoreButtonProps) {
  return (
    <button ref={buttonRef} type="button" className={`${styles.more} ${styles[size]}`} aria-label={label} aria-expanded={expanded} data-testid={testId} onClick={onToggle}>
      <IconMore />
    </button>
  );
}
