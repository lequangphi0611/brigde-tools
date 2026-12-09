import type { ReactNode } from "react";
import styles from "./AuthPage.module.css";

interface AuthPageProps {
  readonly testId: "setup-page" | "login-page" | "password-change-page" | "invite-page";
  readonly width: "setup" | "login";
  readonly title: string;
  readonly children: ReactNode;
  readonly below?: ReactNode;
}

/** Khung trang không sidebar cho /setup, /login và /change-password: thương hiệu + card giữa trang. */
export function AuthPage({ testId, width, title, children, below }: AuthPageProps) {
  return (
    <main className={styles.page} data-testid={testId}>
      <div className={styles.brand}>
        <span className={styles.mark} aria-hidden="true">B</span>
        <span className="t-ui">Bridge Tools</span>
      </div>
      <div className={styles.card} data-width={width}>
        <h1 className={`${styles.title} t-title-page`}>{title}</h1>
        {children}
      </div>
      {below}
    </main>
  );
}
