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

export function Facts({ children, testId }: { readonly children: ReactNode; readonly testId?: string }) {
  return (
    <dl className={styles.facts} data-testid={testId}>
      {children}
    </dl>
  );
}
