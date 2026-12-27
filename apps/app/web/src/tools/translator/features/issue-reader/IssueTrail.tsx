import { Link, useRouterState } from "@tanstack/react-router";
import { readNavFrom } from "../../../../shared/router/nav-from.ts";
import { readingSpotOf, restoreListSpot } from "./reading-return.ts";
import styles from "./IssueTrail.module.css";

/**
 * Trail của trang issue: link về danh sách đã mở nó (Inbox, hoặc Backlog khi mở từ Backlog, 192) / `repo#number` hoặc "Issue".
 * Vừa đi từ panel của đúng danh sách đó thì link giữ bộ lọc và dòng đang đọc, không mở lại panel (bấm tên danh sách là rời issue).
 */
export function IssueTrail({ label }: { readonly label: string }) {
  const fromBacklog = useRouterState({ select: (s) => readNavFrom(s.location.state) === "/backlog" });
  const spot = useRouterState({ select: (s) => readingSpotOf(s.location.state) });
  const to = fromBacklog ? "/backlog" : "/";
  const back = spot !== null && spot.list === to ? spot : null;
  return (
    <p className={`${styles.trail} t-ui`}>
      <Link
        to={to}
        search={(back?.search ?? {}) as never}
        className={styles.muted}
        {...(back !== null ? { resetScroll: false, onClick: () => restoreListSpot(back) } : {})}
      >
        {fromBacklog ? "Backlog" : "Inbox"}
      </Link>
      <span className={styles.muted} aria-hidden="true">/</span>
      <span>{label}</span>
    </p>
  );
}
