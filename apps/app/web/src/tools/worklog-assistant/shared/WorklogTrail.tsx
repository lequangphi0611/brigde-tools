import { Link, type LinkProps } from "@tanstack/react-router";
import { TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import styles from "./WorklogTrail.module.css";

interface WorklogTrailProps {
  /** Trang cha: phần đầu của đường dẫn, là link (190 B11). */
  readonly parent: string;
  readonly to: NonNullable<LinkProps["to"]>;
  readonly search?: Record<string, string>;
  /** Tên trang đang xem (heading cấp 1 của trang). */
  readonly title: string;
}

export function WorklogTrail({ parent, to, search = {}, title }: WorklogTrailProps) {
  return (
    <div className={styles.trail}>
      <Link to={to} search={search} className={`${styles.parent} t-ui`} data-testid="worklog-trail-parent">
        {parent}
      </Link>
      <span className={styles.sep} aria-hidden="true">
        /
      </span>
      <TopbarTitle>{title}</TopbarTitle>
    </div>
  );
}
