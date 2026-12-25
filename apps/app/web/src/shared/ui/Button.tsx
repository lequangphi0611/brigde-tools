import type { ComponentPropsWithoutRef } from "react";
import styles from "./Button.module.css";

interface ButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "className" | "style" | "type"> {
  /** `danger` (191 N4): chỉ cho nút xác nhận trong hộp khi hành động xoá dữ liệu hoặc chặn người; nút mở hộp vẫn `secondary`/`ghost`. */
  readonly variant?: "primary" | "secondary" | "ghost" | "danger";
  readonly type?: "button" | "submit";
  /** Cao 24px, vùng bấm 32px: nút đứng trong một hàng tiêu đề (151a). Dùng với `ghost`. */
  readonly size?: "compact";
  /** Nút `ghost` đứng ở mép trái (`start`) hoặc phải (`end`) của khối: chữ thẳng lề với nội dung quanh nó, vùng bấm giữ nguyên (190 A7). */
  readonly flush?: "start" | "end";
}

/** Nút theo design system. Mặc định `type="button"` để không vô tình submit form. */
export function Button({ variant = "secondary", type = "button", size, flush, ...rest }: ButtonProps) {
  const classes = [styles.btn, styles[variant], size === "compact" && styles.compact, flush === "start" && styles.flushStart, flush === "end" && styles.flushEnd];
  return <button type={type} className={classes.filter(Boolean).join(" ")} {...rest} />;
}
