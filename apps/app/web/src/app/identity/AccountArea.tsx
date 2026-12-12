import type { ReactNode } from "react";
import { AccountNav } from "./AccountNav.tsx";
import styles from "./AccountArea.module.css";

/** Phần trang chung của khu Tài khoản (073): thanh con `AccountNav` rồi nội dung của trang con. */
export function AccountArea({ children }: { readonly children: ReactNode }) {
  return (
    <div className={styles.area}>
      <AccountNav />
      {children}
    </div>
  );
}
