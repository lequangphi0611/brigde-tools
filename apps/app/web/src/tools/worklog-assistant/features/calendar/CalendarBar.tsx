import { Button } from "../../../../shared/ui/Button.tsx";
import { IconChevronLeft, IconChevronRight } from "../../../../shared/ui/Icons.tsx";
import type { CalendarBarView, CalendarSearch, ViewButton } from "./calendar-logic.ts";
import { copy } from "./calendar-copy.ts";
import styles from "./WorklogCalendarPage.module.css";

interface CalendarBarProps {
  readonly bar: CalendarBarView;
  /** `id` của h2 nhãn kỳ (bảng lịch trỏ tới). */
  readonly labelId: string;
  readonly onGo: (search: CalendarSearch) => void;
}

function ViewToggle({ button, label, testId, onGo }: { readonly button: ViewButton; readonly label: string; readonly testId: string; readonly onGo: (s: CalendarSearch) => void }) {
  const { search } = button;
  return (
    <button
      type="button"
      className={styles.segBtn}
      aria-pressed={button.pressed}
      disabled={!button.enabled}
      data-testid={testId}
      onClick={search === null ? undefined : () => onGo(search)}
    >
      {label}
    </button>
  );
}

/**
 * Thanh kỳ (091 mục UI; 192 một hàng như trang ngày): mũi tên kỳ trước/sau, nhãn kỳ (h2), "Tháng này"/"Tuần này" (chỉ khi đang ở kỳ khác),
 * nhóm Tháng | Tuần bên phải. Luật bật/tắt: `calendarBar`.
 */
export function CalendarBar({ bar, labelId, onGo }: CalendarBarProps) {
  const { prev, next } = bar;
  return (
    <div className={styles.bar} data-testid="worklog-calendar-bar">
      <div className={styles.periods} role="group" aria-label={copy.periodGroup}>
        <Button
          variant="ghost"
          data-testid="worklog-calendar-prev"
          aria-label={prev.enabled ? prev.ariaLabel : undefined}
          disabled={!prev.enabled}
          onClick={() => prev.enabled && onGo(prev.search)}
        >
          <IconChevronLeft size={16} />
          <span className="sr-only">{bar.text.prev}</span>
        </Button>
        <Button
          variant="ghost"
          data-testid="worklog-calendar-next"
          aria-label={next.enabled ? next.ariaLabel : undefined}
          disabled={!next.enabled}
          onClick={() => next.enabled && onGo(next.search)}
        >
          <IconChevronRight size={16} />
          <span className="sr-only">{bar.text.next}</span>
        </Button>
      </div>
      <h2 className={`${styles.label} t-title-section`} id={labelId} data-testid="worklog-calendar-label">
        {bar.label}
      </h2>
      {bar.current.enabled ? (
        <Button variant="secondary" data-testid="worklog-calendar-current" onClick={() => onGo(bar.current.search)}>
          {bar.text.current}
        </Button>
      ) : null}
      <div className={styles.seg} role="group" aria-label={copy.viewGroup}>
        <ViewToggle button={bar.viewMonth} label={copy.viewMonth} testId="worklog-calendar-view-month" onGo={onGo} />
        <ViewToggle button={bar.viewWeek} label={copy.viewWeek} testId="worklog-calendar-view-week" onGo={onGo} />
      </div>
    </div>
  );
}
