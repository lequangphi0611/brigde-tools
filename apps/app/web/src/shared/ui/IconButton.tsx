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
  /** Phía hiện tooltip (098, chỉ-thêm); mặc định như `Tooltip` (bên trái). */
  readonly tooltipSide?: "left" | "right" | "below" | "below-end";
  readonly children: ReactNode;
}

/** Nút vuông chỉ có icon (`--control-h`), có tooltip hiện khi hover và focus. */
export function IconButton({ label, busy = false, tooltip = true, tooltipSide, children, ...rest }: IconButtonProps) {
  const button = (
    <button type="button" className={styles.btn} aria-label={label} aria-busy={busy ? "true" : undefined} {...rest} disabled={busy || rest.disabled}>
      {children}
    </button>
  );
  return tooltip ? (
    <Tooltip text={label} {...(tooltipSide !== undefined ? { side: tooltipSide } : {})}>
      {button}
    </Tooltip>
  ) : (
    button
  );
}
