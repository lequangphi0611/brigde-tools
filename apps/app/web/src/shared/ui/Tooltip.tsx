import type { ReactNode } from "react";
import styles from "./Tooltip.module.css";

interface TooltipProps {
  readonly text: string;
  /** Phía hiện chú thích (098, chỉ-thêm): mặc định `left` như cũ; `right` cho điều khiển ở mép trái khối. */
  readonly side?: "left" | "right";
  readonly children: ReactNode;
}

/**
 * Chú thích nổi cho điều khiển chỉ có icon: hiện khi hover và khi focus bàn phím (không dùng `title`, vì `title` không hiện khi focus).
 * Nội dung nằm ở thuộc tính `data-tooltip` (vẽ bằng CSS), nên điều khiển bên trong phải tự có tên truy cập (`aria-label`).
 */
export function Tooltip({ text, side = "left", children }: TooltipProps) {
  return (
    <span className={`${styles.wrap} ${side === "right" ? styles.right : ""}`} data-tooltip={text}>
      {children}
    </span>
  );
}
