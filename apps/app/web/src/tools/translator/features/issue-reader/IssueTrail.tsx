import { Link, useRouterState } from "@tanstack/react-router";
import { readNavFrom } from "../../../../shared/router/nav-from.ts";
import styles from "./IssueTrail.module.css";

/** Trail của trang issue: link về danh sách đã mở nó (Inbox, hoặc Backlog khi mở từ Backlog, 192) / `repo#number` hoặc "Issue". */
export function IssueTrail({ label }: { readonly label: string }) {
  const fromBacklog = useRouterState({ select: (s) => readNavFrom(s.location.state) === "/backlog" });
  return (
    <p className={`${styles.trail} t-ui`}>
      {fromBacklog ? (
        <Link to="/backlog" search={{}} className={styles.muted}>Backlog</Link>
      ) : (
        <Link to="/" search={{}} className={styles.muted}>Inbox</Link>
      )}
      <span className={styles.muted} aria-hidden="true">/</span>
      <span>{label}</span>
    </p>
  );
}
