import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Tooltip } from "./Tooltip.tsx";
import styles from "./IconButton.module.css";

interface IconButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "className" | "style" | "type" | "aria-label" | "children"> {
  /** Tên truy cập và nội dung tooltip. */
  readonly label: string;
  /** Đang gửi: nút `disabled` + `aria-busy`. */
  readonly busy?: boolean;
  /** `false`: không vẽ tooltip (vd. nút mở menu, tooltip sẽ đè lên menu); tên truy cập vẫn là `label`. */
  readonly tooltip?: boolean;
  readonly children: ReactNode;
}

/** Nút vuông chỉ có icon (`--control-h`), có tooltip hiện khi hover và focus. */
export function IconButton({ label, busy = false, tooltip = true, children, ...rest }: IconButtonProps) {
  const button = (
    <button type="button" className={styles.btn} aria-label={label} aria-busy={busy ? "true" : undefined} {...rest} disabled={busy || rest.disabled}>
      {children}
    </button>
  );
  return tooltip ? <Tooltip text={label}>{button}</Tooltip> : button;
}
