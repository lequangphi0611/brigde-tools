import type { ReactNode } from "react";
import { IconPin } from "../../../../shared/ui/Icons.tsx";
import { inboxSectionLabel, PARTIAL_DAY_NOTE, type InboxSection } from "./inbox-sections.ts";
import styles from "./InboxGroup.module.css";

interface InboxGroupProps {
  readonly section: InboxSection;
  /** `id` của tiêu đề, cũng là tên truy cập của danh sách (`aria-labelledby`). */
  readonly headingId: string;
  /** Các `IssueRow` của mục. */
  readonly children: ReactNode;
}

/**
 * Một mục của Inbox (108): tiêu đề `h2` (nhãn nhóm), danh sách dòng mang tên nhóm, ghi chú khi nhóm ngày cuối còn thiếu.
 * Khối "Đã ghim" (111): tiêu đề có icon ghim trang trí (`aria-hidden`, không chữ) trước nhãn; tên truy cập vẫn đúng "Đã ghim".
 */
export function InboxGroup({ section, headingId, children }: InboxGroupProps) {
  return (
    <div
      className={styles.group}
      data-testid="inbox-group"
      data-kind={section.kind}
      {...(section.kind === "day" ? { "data-day": section.dayKey } : {})}
    >
      {section.kind === "pinned" ? (
        <h2 id={headingId} className={`${styles.label} ${styles.pinnedLabel} t-title-section`} data-testid="inbox-group-label">
          <IconPin size={16} />
          <span>{inboxSectionLabel(section)}</span>
        </h2>
      ) : (
        <h2 id={headingId} className={`${styles.label} t-title-section`} data-testid="inbox-group-label">{inboxSectionLabel(section)}</h2>
      )}
      <ul className={styles.rows} aria-labelledby={headingId}>{children}</ul>
      {section.kind === "day" && section.partial ? (
        <p className={`${styles.partial} t-meta`} role="note" data-testid="inbox-group-partial">{PARTIAL_DAY_NOTE}</p>
      ) : null}
    </div>
  );
}
