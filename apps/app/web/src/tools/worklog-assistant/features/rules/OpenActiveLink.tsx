import { Link } from "@tanstack/react-router";
import { setCopy } from "./rules-copy.ts";
import styles from "./OpenActiveLink.module.css";

interface OpenActiveLinkProps {
  /** Dáng: `secondary` (Notice không tìm thấy / bộ đã bị xoá) hoặc `ghost` (cạnh dòng lỗi 404). */
  readonly variant: "secondary" | "ghost";
  readonly onClick: () => void;
}

/**
 * "Mở bộ đang dùng" (094 mục UI): luôn là link tới `/worklog-assistant/rules` không `set`, không hỏi xác nhận. `onClick` để trang tải lại
 * danh sách bộ và dựng lại form (cả khi đang ở đúng URL đó).
 */
export function OpenActiveLink({ variant, onClick }: OpenActiveLinkProps) {
  return (
    <Link to="/worklog-assistant/rules" search={{}} className={`${styles.link} ${styles[variant]}`} data-testid="worklog-rules-open-active" onClick={onClick}>
      {setCopy.openActive}
    </Link>
  );
}
