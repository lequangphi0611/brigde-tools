import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Tooltip } from "./Tooltip.tsx";
import styles from "./IconLink.module.css";

interface IconLinkProps extends Omit<ComponentPropsWithoutRef<"a">, "className" | "style" | "aria-label" | "children"> {
  /** Tên truy cập và nội dung tooltip. */
  readonly label: string;
  readonly href: string;
  readonly children: ReactNode;
}

/** Link vuông chỉ có icon (`--control-h`), cùng dáng `IconButton`, có tooltip hiện khi hover và focus. Dùng cho điều hướng (có `href`). */
export function IconLink({ label, children, ...rest }: IconLinkProps) {
  return (
    <Tooltip text={label}>
      <a className={styles.link} aria-label={label} {...rest}>
        {children}
      </a>
    </Tooltip>
  );
}
