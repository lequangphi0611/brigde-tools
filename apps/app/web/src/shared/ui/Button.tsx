import type { ComponentPropsWithoutRef } from "react";
import styles from "./Button.module.css";

interface ButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "className" | "style" | "type"> {
  readonly variant?: "primary" | "secondary" | "ghost";
  readonly type?: "button" | "submit";
}

/** Nút theo design system. Mặc định `type="button"` để không vô tình submit form. */
export function Button({ variant = "secondary", type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={`${styles.btn} ${styles[variant]}`} {...rest} />;
}
