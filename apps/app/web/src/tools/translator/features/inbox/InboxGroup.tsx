import type { ReactNode } from "react";
import { IconPin } from "../../../../shared/ui/Icons.tsx";
import { inboxSectionLabel, PARTIAL_DAY_NOTE, type InboxSection } from "./inbox-sections.ts";
import styles from "./InboxGroup.module.css";

const PINNED_NOTE = "Ghim một issue cũng bật Quan tâm. Issue đã ghim luôn ở đây, kể cả khi bạn tắt Quan tâm.";

interface InboxGroupProps {
  readonly section: InboxSection;
  /** `id` của tiêu đề, cũng là tên truy cập của danh sách (`aria-labelledby`). */
  readonly headingId: string;
  /** Người xem đã khớp GitHub login: khối "Đã ghim" nói Ghim cũng bật Quan tâm (191 A12). */
  readonly matched: boolean;
  /** Các `IssueRow` của mục. */
  readonly children: ReactNode;
}

/**
 * Một mục của Inbox (108): tiêu đề `h2` (nhãn nhóm), danh sách dòng mang tên nhóm, ghi chú khi nhóm ngày cuối còn thiếu.
 * Khối "Đã ghim" (111): tiêu đề có icon ghim trang trí (`aria-hidden`, không chữ) trước nhãn; tên truy cập vẫn đúng "Đã ghim".
 */
export function InboxGroup({ section, headingId, matched, children }: InboxGroupProps) {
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
      {section.kind === "pinned" && matched ? (
        <p className={`${styles.note} t-meta`} data-testid="inbox-pinned-note">{PINNED_NOTE}</p>
      ) : null}
      <ul className={styles.rows} aria-labelledby={headingId}>{children}</ul>
      {section.kind === "day" && section.partial ? (
        <p className={`${styles.partial} t-meta`} role="note" data-testid="inbox-group-partial">{PARTIAL_DAY_NOTE}</p>
      ) : null}
    </div>
  );
}
