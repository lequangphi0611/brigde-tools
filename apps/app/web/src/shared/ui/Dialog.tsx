import { useEffect, useRef, type ReactNode } from "react";
import styles from "./Dialog.module.css";

type DataAttributes = { readonly [K in `data-${string}`]?: string };

interface DialogProps extends DataAttributes {
  readonly testId: string;
  readonly labelledBy: string;
  readonly describedBy?: string;
  /** Selector (trong hộp) thử lần lượt để focus khi mở; không khớp thì để trình duyệt chọn. */
  readonly initialFocus?: readonly string[];
  /** Escape gọi `onDismiss`. `false` (hộp mật khẩu tạm): Escape không đóng, và hộp tự mở lại nếu trình duyệt vẫn đóng. */
  readonly dismissible?: boolean;
  readonly onDismiss?: () => void;
  readonly wide?: boolean;
  /** Cỡ lớn chỉ-thêm (098): `xl` = 960px (vd hộp so sánh hai khối); vắng → 480px, hoặc 560px khi `wide`. */
  readonly size?: "xl";
  /** `aria-busy="true"` khi hộp đang chờ (098 trạng thái `loading`). */
  readonly busy?: boolean;
  readonly children: ReactNode;
}

/**
 * Hộp thoại modal bằng `<dialog>` + `showModal()` (top layer, phần còn lại của trang inert). Có mặt trong DOM = đang mở; cha quyết định
 * mở/đóng bằng cách render hoặc bỏ. Khác `IssuePanel` (portal, không modal từ 112): hộp nằm ngay tại chỗ cha đặt nên locator theo hàng vẫn dùng được.
 * Bấm nền không đóng. Cha tự trả focus khi đóng. `role="dialog"` ghi rõ trên thẻ (vai trò ngầm của `<dialog>` không thành thuộc tính;
 * e2e 089 đọc thuộc tính này). Thuộc tính `data-*` khác (vd `data-kind` của hộp bộ rule, 094) gắn trên cùng thẻ với `data-testid`.
 */
export function Dialog({ testId, labelledBy, describedBy, initialFocus = [], dismissible = true, onDismiss, wide = false, size, busy = false, children, ...data }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const live = useRef({ dismissible, onDismiss });
  live.current = { dismissible, onDismiss };

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const show = (): void => {
      if (!el.open) el.showModal();
    };
    const focusInitial = (): void => {
      for (const selector of initialFocus) {
        const target = el.querySelector<HTMLElement>(selector);
        if (target !== null) {
          target.focus();
          break;
        }
      }
    };
    show();
    focusInitial();
    const onCancel = (e: Event): void => {
      e.preventDefault();
      if (live.current.dismissible) live.current.onDismiss?.();
    };
    // Chrome vẫn có thể đóng hộp ở Escape lần hai dù đã huỷ `cancel`: hộp không đóng được thì mở lại.
    const onClose = (): void => {
      if (!live.current.dismissible && el.isConnected) {
        show();
        focusInitial();
      }
    };
    el.addEventListener("cancel", onCancel);
    el.addEventListener("close", onClose);
    return () => {
      el.removeEventListener("cancel", onCancel);
      el.removeEventListener("close", onClose);
    };
    // Chỉ chạy lúc mở.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <dialog ref={ref} role="dialog" className={`${styles.dialog} ${wide ? styles.wide : ""} ${size === "xl" ? styles.xl : ""}`} aria-labelledby={labelledBy} aria-describedby={describedBy} aria-busy={busy ? "true" : undefined} data-testid={testId} {...data}>
      {children}
    </dialog>
  );
}
