import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Tooltip } from "./Tooltip.tsx";
import styles from "./IconButton.module.css";

interface IconButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "className" | "style" | "type" | "aria-label" | "children"> {
  /** Tên truy cập và nội dung tooltip. */
  readonly label: string;
  /** Đang gửi: nút `disabled` + `aria-busy`. */
  readonly busy?: boolean;
  readonly children: ReactNode;
}

/** Nút vuông chỉ có icon (`--control-h`), có tooltip hiện khi hover và focus. */
export function IconButton({ label, busy = false, children, ...rest }: IconButtonProps) {
  return (
    <Tooltip text={label}>
      <button type="button" className={styles.btn} aria-label={label} aria-busy={busy ? "true" : undefined} {...rest} disabled={busy || rest.disabled}>
        {children}
      </button>
    </Tooltip>
  );
}
