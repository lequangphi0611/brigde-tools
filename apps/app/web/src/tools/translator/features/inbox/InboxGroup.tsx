import type { ReactNode } from "react";
import { inboxSectionLabel, PARTIAL_DAY_NOTE, type InboxSection } from "./inbox-sections.ts";
import styles from "./InboxGroup.module.css";

interface InboxGroupProps {
  readonly section: InboxSection;
  /** `id` của tiêu đề, cũng là tên truy cập của danh sách (`aria-labelledby`). */
  readonly headingId: string;
  /** Các `IssueRow` của mục. */
  readonly children: ReactNode;
}

/** Một mục của Inbox (108): tiêu đề `h2` (nhãn nhóm), danh sách dòng mang tên nhóm, ghi chú khi nhóm ngày cuối còn thiếu. */
export function InboxGroup({ section, headingId, children }: InboxGroupProps) {
  return (
    <div
      className={styles.group}
      data-testid="inbox-group"
      data-kind={section.kind}
      {...(section.kind === "day" ? { "data-day": section.dayKey } : {})}
    >
      <h2 id={headingId} className={`${styles.label} t-title-section`} data-testid="inbox-group-label">{inboxSectionLabel(section)}</h2>
      <ul className={styles.rows} aria-labelledby={headingId}>{children}</ul>
      {section.kind === "day" && section.partial ? (
        <p className={`${styles.partial} t-meta`} role="note" data-testid="inbox-group-partial">{PARTIAL_DAY_NOTE}</p>
      ) : null}
    </div>
  );
}
