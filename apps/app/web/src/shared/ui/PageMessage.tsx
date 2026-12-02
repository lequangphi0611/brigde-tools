import type { ReactNode } from "react";
import styles from "./PageMessage.module.css";

interface PageMessageProps {
  readonly title: string;
  readonly testId?: string;
  /** Liên kết/nút dưới nội dung (vd. "Về Inbox"). */
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}

/** Thông báo chiếm cả trang (không tìm thấy, chưa có dữ liệu): `h1` + đoạn giải thích. Dòng phụ dùng `PageMessageMuted`. */
export function PageMessage({ title, testId, action, children }: PageMessageProps) {
  return (
    <div className={styles.message} data-testid={testId}>
      <h1 className="t-title-page">{title}</h1>
      {children}
      {action !== undefined ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}

export function PageMessageMuted({ children }: { readonly children: ReactNode }) {
  return <p className={styles.muted}>{children}</p>;
}
