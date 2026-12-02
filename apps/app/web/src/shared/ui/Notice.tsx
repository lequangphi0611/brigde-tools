import type { ReactNode } from "react";
import styles from "./Notice.module.css";

interface NoticeProps {
  readonly variant?: "default" | "error";
  /** `alert` cho lỗi chặn màn hình, `note` cho thông tin. */
  readonly role?: "alert" | "note" | "status";
  readonly title?: string;
  readonly testId?: string;
  /** Hàng nút hành động dưới nội dung. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

/** Hộp thông báo trong trang: phân cấp bằng nền, không viền. */
export function Notice({ variant = "default", role, title, testId, actions, children }: NoticeProps) {
  return (
    <div className={`${styles.notice} ${variant === "error" ? styles.error : ""}`} role={role} data-testid={testId}>
      {title !== undefined ? <p className={`${styles.title} t-body-strong`}>{title}</p> : null}
      {children}
      {actions !== undefined ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}
