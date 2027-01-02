import type { ComponentPropsWithoutRef, ReactNode, Ref } from "react";
import styles from "./PageLayout.module.css";

interface PageLayoutProps extends Omit<ComponentPropsWithoutRef<"main">, "className" | "style" | "children"> {
  /** Nội dung thanh trên (trail, tiêu đề, nhóm nút); trống thì thanh vẫn giữ chiều cao. */
  readonly topbar?: ReactNode;
  readonly children: ReactNode;
  /** Bề rộng ruột trang (191 N1): `full` (mặc định) hoặc `form` (trang cài đặt, tài khoản, danh sách gọn: ruột 880px, `Notice` trải hết). */
  readonly width?: "full" | "form";
}

/** Vùng nội dung bên phải sidebar: `main` gồm thanh trên + trang. Nhận thuộc tính gốc (`data-testid`, `data-*`). */
export function PageLayout({ topbar, children, width = "full", ...rest }: PageLayoutProps) {
  return (
    <main className={styles.main} {...rest}>
      <div className={styles.topbar}>{topbar}</div>
      <div className={width === "form" ? `${styles.page} ${styles.form}` : styles.page}>{children}</div>
    </main>
  );
}

/** Tiêu đề trang đặt trong thanh trên (vd. "Inbox"). */
export function TopbarTitle({ children, titleRef, heading = true }: { readonly children: ReactNode; readonly titleRef?: Ref<HTMLHeadingElement>; readonly heading?: boolean }) {
  // `heading={false}`: trang đã có `h1` trong ruột (228: câu chính), chữ ở thanh trên chỉ là nhãn.
  if (!heading) return <p className={`${styles.title} t-ui`}>{children}</p>;
  return <h1 ref={titleRef} className={`${styles.title} t-ui`} tabIndex={-1}>{children}</h1>;
}

/** Nhóm điều khiển dồn về mép phải thanh trên. */
export function TopbarActions({ children }: { readonly children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}
