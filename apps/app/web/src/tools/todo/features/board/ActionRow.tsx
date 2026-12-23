import { useLayoutEffect, useRef, type ReactNode } from "react";
import styles from "./ActionRow.module.css";

/** Hàng nút mở tại chỗ dưới dòng việc hay dải tên (không menu nổi: sticky cắt phần tràn). Mở ở cuối vùng cuộn thì cuộn cho hiện trọn. */
export function ActionRow({ label, testId, children }: { readonly label: string; readonly testId: string; readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Thân có ngoặc: trình duyệt mới cho `scrollIntoView` trả Promise, React sẽ tưởng là hàm dọn.
  useLayoutEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div ref={ref} className={styles.row} role="group" aria-label={label} data-testid={testId}>
      {children}
    </div>
  );
}
