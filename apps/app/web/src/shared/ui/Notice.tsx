import type { ReactNode } from "react";
import { IconCheck } from "./Icons.tsx";
import styles from "./Notice.module.css";

type DataAttributes = { readonly [K in `data-${string}`]?: string };

interface NoticeProps extends DataAttributes {
  readonly variant?: "default" | "error" | "warning" | "success";
  /** `alert` cho lỗi chặn màn hình, `note` cho thông tin. */
  readonly role?: "alert" | "note" | "status";
  readonly title?: string;
  readonly testId?: string;
  /** `id` để `aria-describedby` của ô nhập trỏ tới. */
  readonly id?: string;
  /** Bỏ khoảng cách dưới: dùng khi khối cha đã có `gap` (vd. bước wizard). */
  readonly flush?: boolean;
  /** Hàng nút hành động dưới nội dung. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

/** Hộp thông báo trong trang: phân cấp bằng nền, không viền. */
export function Notice({ variant = "default", role, title, testId, id, flush = false, actions, children, ...data }: NoticeProps) {
  const variantClass = variant === "error" ? styles.error : variant === "warning" ? styles.warning : variant === "success" ? styles.success : "";
  const body = (
    <>
      {title !== undefined ? <p className={`${styles.title} t-body-strong`}>{title}</p> : null}
      {children}
      {actions !== undefined ? <div className={styles.actions}>{actions}</div> : null}
    </>
  );
  return (
    <div className={`${styles.notice} ${variantClass} ${flush ? styles.flush : ""}`} role={role} id={id} data-testid={testId} {...data}>
      {variant === "success" ? (
        <div className={styles.withIcon}>
          <IconCheck />
          <div className={styles.body}>{body}</div>
        </div>
      ) : (
        body
      )}
    </div>
  );
}
