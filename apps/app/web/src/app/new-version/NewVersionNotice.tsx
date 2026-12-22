import { Button } from "../../shared/ui/Button.tsx";
import { NEW_VERSION_COPY } from "./new-version-copy.ts";
import styles from "./NewVersionNotice.module.css";

export type NewVersionLayout = "sidebar" | "plain";

/**
 * Thẻ "Có bản mới" (129, D-6, mục UI của spec): không modal, vùng `role="status"` (không giật focus), một nút "Tải lại".
 * Không nút đóng, không tự tải lại. `layout` theo nhánh của shell (có/không sidebar) chỉ để chọn chỗ đặt.
 */
export function NewVersionNotice({ layout, onReload }: { readonly layout: NewVersionLayout; readonly onReload: () => void }) {
  return (
    <div role="status" className={styles.notice} data-testid="new-version-notice" data-layout={layout}>
      <span className={styles.dot} aria-hidden="true" />
      <p className={`t-ui ${styles.text}`}>{NEW_VERSION_COPY.text}</p>
      <Button variant="primary" type="button" data-testid="new-version-reload" onClick={onReload}>
        {NEW_VERSION_COPY.reload}
      </Button>
    </div>
  );
}
