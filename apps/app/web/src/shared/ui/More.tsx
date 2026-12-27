import { useEffect, useState, type ReactNode } from "react";
import { IconChevron } from "./Icons.tsx";
import styles from "./More.module.css";

interface MoreProps {
  readonly summary: string;
  readonly children: ReactNode;
  readonly testId?: string;
  /** Thành `true` thì phần này tự mở (vd. ô bên trong có lỗi); về `false` không tự gập, người dùng gập bằng tay. */
  readonly open?: boolean;
}

/** Phần thu lại (192): việc ít dùng hoặc lời giải thích dài, đứng sau việc chính của khối. */
export function More({ summary, children, testId, open = false }: MoreProps) {
  const [expanded, setExpanded] = useState(open);
  useEffect(() => {
    if (open) setExpanded(true);
  }, [open]);
  return (
    <details className={styles.more} data-testid={testId} open={expanded} onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary className={`${styles.summary} t-ui`}>
        <IconChevron />
        {summary}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
