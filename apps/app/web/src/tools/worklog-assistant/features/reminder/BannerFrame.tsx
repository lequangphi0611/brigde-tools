import type { ReactNode } from "react";
import styles from "./WorklogReminderBanner.module.css";

interface BannerFrameProps {
  /** `ok` = xanh, một dòng; `warn` = vàng, một dòng. Vắng = banner nhắc (nút xuống dòng khi hẹp). */
  readonly tone?: "ok" | "warn";
  readonly testId: string;
  readonly label: string;
  readonly icon: ReactNode;
  readonly message: ReactNode;
  /** Link và nút ở mép phải. */
  readonly children: ReactNode;
  readonly [data: `data-${string}`]: string | undefined;
}

/** Khung của banner Worklog Assistant trên thanh trên của trang. */
export function BannerFrame({ tone, testId, label, icon, message, children, ...data }: BannerFrameProps) {
  const variant = tone === undefined ? "" : `${styles.one} ${tone === "ok" ? styles.ok : ""}`;
  return (
    <section className={`${styles.banner} ${variant}`} data-testid={testId} aria-label={label} {...data}>
      <div className={styles.text}>
        <span className={styles.icon}>{icon}</span>
        <p className={`${styles.message} t-body`} role="status">
          {message}
        </p>
      </div>
      <div className={styles.actions}>{children}</div>
    </section>
  );
}
