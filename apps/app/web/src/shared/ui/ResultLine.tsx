import type { ReactNode } from "react";
import { IconCheck } from "./Icons.tsx";
import styles from "./ResultLine.module.css";

/** Câu kết quả của một thao tác vừa xong, đứng trong khối (228, 018): dấu tích + chữ, `role="status"`. */
export function ResultLine({ testId, children }: { readonly testId: string; readonly children: ReactNode }) {
  return (
    <p className={`${styles.result} t-body`} role="status" data-testid={testId}>
      <IconCheck />
      <span>{children}</span>
    </p>
  );
}
