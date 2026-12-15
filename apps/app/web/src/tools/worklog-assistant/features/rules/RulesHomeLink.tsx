import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { IconChevronRight } from "../../../../shared/ui/Icons.tsx";
import { copy } from "./rules-copy.ts";
import styles from "./RulesHomeLink.module.css";

/**
 * Khối link "Bộ rule log work" trên trang Kết nối Jira (093 UI): trang đặt ở `unset` (sau Notice chưa đặt địa chỉ) và `ready` (sau khối Nhắc log
 * work), không ở `loading`/`error`. Không gọi API nào. Vùng tên "Bộ rule log work" (không trùng tên vùng nào khác của trang).
 */
export function RulesHomeLink() {
  const headingId = useId();
  return (
    <section className={styles.block} data-testid="worklog-home-rules" aria-labelledby={headingId}>
      <h2 id={headingId} className={`${styles.heading} t-title-section`}>
        <Link to="/worklog-assistant/rules" className={styles.link} data-testid="worklog-home-rules-link">
          {copy.home.link}
          <IconChevronRight size={14} />
        </Link>
      </h2>
      <p className={`${styles.muted} t-meta`}>{copy.home.desc}</p>
    </section>
  );
}
