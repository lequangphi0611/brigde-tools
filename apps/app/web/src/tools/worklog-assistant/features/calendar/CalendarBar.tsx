import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCheck, IconChevronLeft, IconChevronRight } from "../../../../shared/ui/Icons.tsx";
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
      {button.pressed ? <IconCheck /> : null}
      {label}
    </button>
  );
}

/** Thanh kỳ (091 mục UI): nhãn kỳ (h2), nhóm chế độ Tháng | Tuần, nhóm kỳ trước/sau/hiện tại, câu múi giờ. Luật bật/tắt: `calendarBar`. */
export function CalendarBar({ bar, labelId, onGo }: CalendarBarProps) {
  const { prev, next } = bar;
  return (
    <div className={styles.bar} data-testid="worklog-calendar-bar">
      <h2 className={`${styles.label} t-title-section`} id={labelId} data-testid="worklog-calendar-label">
        {bar.label}
      </h2>
      <div className={styles.controls}>
        <div className={styles.seg} role="group" aria-label={copy.viewGroup}>
          <ViewToggle button={bar.viewMonth} label={copy.viewMonth} testId="worklog-calendar-view-month" onGo={onGo} />
          <ViewToggle button={bar.viewWeek} label={copy.viewWeek} testId="worklog-calendar-view-week" onGo={onGo} />
        </div>
        <div className={styles.periods} role="group" aria-label={copy.periodGroup}>
          <Button
            variant="secondary"
            data-testid="worklog-calendar-prev"
            disabled={!prev.enabled}
            {...(prev.enabled ? { "aria-label": prev.ariaLabel, onClick: () => onGo(prev.search) } : {})}
          >
            <IconChevronLeft />
            {bar.text.prev}
          </Button>
          <Button
            variant="secondary"
            data-testid="worklog-calendar-next"
            disabled={!next.enabled}
            {...(next.enabled ? { "aria-label": next.ariaLabel, onClick: () => onGo(next.search) } : {})}
          >
            {bar.text.next}
            <IconChevronRight />
          </Button>
          <Button variant="secondary" data-testid="worklog-calendar-current" disabled={!bar.current.enabled} onClick={() => onGo(bar.current.search)}>
            {bar.text.current}
          </Button>
        </div>
      </div>
      <p className={`${styles.muted} t-meta`} data-testid="worklog-calendar-tz-note">
        {copy.tzNote}
      </p>
    </div>
  );
}
