import type { ReactNode } from "react";
import styles from "./Facts.module.css";

interface FactProps {
  readonly label: string;
  readonly testId?: string;
  readonly children: ReactNode;
}

/** Một cặp nhãn / giá trị trong `dl` của khối. `testId` đặt trên phần giá trị (`dd`). */
export function Fact({ label, testId, children }: FactProps) {
  return (
    <div className={styles.fact}>
      <dt className={`${styles.label} t-meta`}>{label}</dt>
      <dd className={`${styles.value} t-meta`} data-testid={testId}>
        {children}
      </dd>
    </div>
  );
}

/** `labelledBy` (120b): id của nhãn đứng ngoài `dl` (vd "Quy tắc đang lưu" của hộp sửa quy tắc đóng). */
export function Facts({ children, testId, labelledBy }: { readonly children: ReactNode; readonly testId?: string; readonly labelledBy?: string }) {
  return (
    <dl className={styles.facts} data-testid={testId} aria-labelledby={labelledBy}>
      {children}
    </dl>
  );
}
