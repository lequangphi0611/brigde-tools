import type { ReactNode } from "react";
import styles from "./AuthPage.module.css";

interface AuthPageProps {
  readonly testId: "setup-page" | "login-page" | "password-change-page" | "invite-page";
  readonly width: "setup" | "login";
  readonly title: string;
  readonly children: ReactNode;
  readonly below?: ReactNode;
}

/** Khung trang không sidebar (/setup, /login, /change-password, /invite/*): cột chàm mang thương hiệu + tờ giấy chứa form. */
export function AuthPage({ testId, width, title, children, below }: AuthPageProps) {
  return (
    <main className={styles.page} data-testid={testId}>
      <div className={styles.brand}>
        <span className={styles.mark} aria-hidden="true">B</span>
        <span>Bridge Tools</span>
      </div>
      <div className={styles.sheet}>
        <div className={styles.card} data-width={width}>
          <h1 className={`${styles.title} t-title-page`}>{title}</h1>
          {children}
        </div>
        {below}
      </div>
    </main>
  );
}
