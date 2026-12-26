import type { ReactNode } from "react";
import { StatusBadge, type StatusTone } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "./StatusSection.module.css";

type DataAttributes = { readonly [K in `data-${string}`]?: string };

interface StatusSectionProps extends DataAttributes {
  readonly id: string;
  readonly title: string;
  readonly testId: string;
  readonly badge?: { readonly tone: StatusTone; readonly label: string };
  readonly children: ReactNode;
}

/** Khung một khối của trang tình trạng: `section` + `aria-labelledby`, tiêu đề, huy hiệu trạng thái ở đầu khối. */
export function StatusSection({ id, title, testId, badge, children, ...data }: StatusSectionProps) {
  return (
    <section className={styles.section} aria-labelledby={id} data-testid={testId} {...data}>
      <div className={styles.head}>
        <h2 id={id} className={`${styles.title} t-title-section`}>
          {title}
        </h2>
        {badge ? <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge> : null}
      </div>
      {children}
    </section>
  );
}
