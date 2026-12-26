import type { ComponentPropsWithoutRef } from "react";
import styles from "./StatusBadge.module.css";

export type StatusTone = "translating" | "failed" | "neutral" | "ok" | "warning" | "accent";

interface StatusBadgeProps extends Omit<ComponentPropsWithoutRef<"span">, "className" | "style"> {
  readonly tone: StatusTone;
}

/** Nhãn trạng thái và nhãn đánh dấu (`accent`: "Bạn", "Từ AI", "Hôm nay", "Mới"; 191 N3): luôn có chữ, màu chỉ bổ trợ (design-tokens.md). Nhận thuộc tính gốc (`data-*`, `role`…), không nhận `className`. */
export function StatusBadge({ tone, ...rest }: StatusBadgeProps) {
  return <span className={`${styles.status} ${styles[tone]}`} {...rest} />;
}
