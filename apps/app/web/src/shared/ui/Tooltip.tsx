import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./Tooltip.module.css";

interface TooltipProps {
  readonly text: string;
  /** Phía hiện chú thích (098, chỉ-thêm): mặc định `left` như cũ; `right` cho điều khiển ở mép trái khối; `below` (192) khi hai bên đều có chữ, nút; `below-end` (201) cho nút ở mép phải khối, hiện dưới và neo mép phải. */
  readonly side?: "left" | "right" | "below" | "below-end";
  /** (191 A1) Chỉ hiện khi ruột panel issue hẹp, lúc nút trong đó thu về chỉ còn hình; rộng hơn thì nút đã có chữ. */
  readonly compactOnly?: boolean;
  readonly children: ReactNode;
}

/** Hàm tắt của chú thích đang hiện: mỗi lúc chỉ một (191 A1). */
let closeShown: (() => void) | null = null;

/**
 * Chú thích nổi cho điều khiển chỉ có icon: hiện khi hover và khi focus bàn phím (không dùng `title`, vì `title` không hiện khi focus).
 * Nội dung nằm ở thuộc tính `data-tooltip` (vẽ bằng CSS), nên điều khiển bên trong phải tự có tên truy cập (`aria-label`).
 * Tắt khi bấm nút, nhấn phím bất kỳ, chuột rời đi hay mất focus; chỉ hiện lại ở lần hover/focus kế.
 */
export function Tooltip({ text, side = "left", compactOnly = false, children }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const hideRef = useRef(() => setOpen(false));

  const show = (): void => {
    if (closeShown !== hideRef.current) closeShown?.();
    closeShown = hideRef.current;
    setOpen(true);
  };
  const hide = (): void => {
    if (closeShown === hideRef.current) closeShown = null;
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (): void => setOpen(false);
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);
  useEffect(() => {
    const own = hideRef.current;
    return () => {
      if (closeShown === own) closeShown = null;
    };
  }, []);

  const classes = [styles.wrap, side === "right" && styles.right, side === "below" && styles.below, side === "below-end" && styles.belowEnd, compactOnly && styles.compactOnly];
  return (
    <span
      className={classes.filter(Boolean).join(" ")}
      data-tooltip={text}
      {...(open ? { "data-tooltip-open": "" } : {})}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onClickCapture={hide}
    >
      {children}
    </span>
  );
}
