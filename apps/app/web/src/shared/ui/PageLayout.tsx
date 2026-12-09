import type { ComponentPropsWithoutRef, ReactNode } from "react";
import styles from "./PageLayout.module.css";

interface PageLayoutProps extends Omit<ComponentPropsWithoutRef<"main">, "className" | "style" | "children"> {
  /** Nội dung thanh trên (trail, tiêu đề, nhóm nút); trống thì thanh vẫn giữ chiều cao. */
  readonly topbar?: ReactNode;
  readonly children: ReactNode;
}

/** Vùng nội dung bên phải sidebar: `main` gồm thanh trên + trang. Nhận thuộc tính gốc (`data-testid`, `data-*`). */
export function PageLayout({ topbar, children, ...rest }: PageLayoutProps) {
  return (
    <main className={styles.main} {...rest}>
      <div className={styles.topbar}>{topbar}</div>
      <div className={styles.page}>{children}</div>
    </main>
  );
}

/** Tiêu đề trang đặt trong thanh trên (vd. "Inbox"). */
export function TopbarTitle({ children }: { readonly children: ReactNode }) {
  return <h1 className={`${styles.title} t-ui`} tabIndex={-1}>{children}</h1>;
}

/** Nhóm điều khiển dồn về mép phải thanh trên. */
export function TopbarActions({ children }: { readonly children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}
