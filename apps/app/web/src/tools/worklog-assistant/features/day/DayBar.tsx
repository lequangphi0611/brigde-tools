import { useId } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconChevronLeft, IconChevronRight } from "../../../../shared/ui/Icons.tsx";
import { MIN_DAY } from "./day-logic.ts";
import { pickedDay, type DayBarView } from "./day-bar-logic.ts";
import { copy } from "./day-copy.ts";
import styles from "./WorklogDayPage.module.css";

interface DayBarProps {
  readonly bar: DayBarView;
  /** `id` của h2 nhãn ngày (bảng worklog trỏ tới). */
  readonly labelId: string;
  /** Đi tới ngày (`?date=`), hoặc `null` = hôm nay (bỏ `date`). */
  readonly onGo: (day: string | null) => void;
}

/** Thanh ngày (090 UI-1): nhãn ngày (h2) + "Hôm nay", nút ngày trước/sau/hôm nay, ô chọn ngày, câu múi giờ. Luật bật/tắt: `dayBar`. */
export function DayBar({ bar, labelId, onGo }: DayBarProps) {
  const pickerId = useId();
  const { prev, next } = bar;
  return (
    <div className={styles.bar} data-testid="worklog-day-bar">
      <h2 className={`${styles.label} t-title-section`} id={labelId} data-testid="worklog-day-label">
        <span>{bar.label}</span>
        {bar.isToday ? (
          <>
            {" "}
            <span className={styles.todayMark} data-testid="worklog-day-today-mark">
              {copy.today}
            </span>
          </>
        ) : null}
      </h2>
      <div className={styles.controls} role="group" aria-label={copy.barGroup}>
        <Button
          variant="secondary"
          data-testid="worklog-day-prev"
          disabled={!prev.enabled}
          {...(prev.enabled ? { "aria-label": prev.ariaLabel, onClick: () => onGo(prev.date) } : {})}
        >
          <IconChevronLeft />
          {copy.prev}
        </Button>
        <Button
          variant="secondary"
          data-testid="worklog-day-next"
          disabled={!next.enabled}
          {...(next.enabled ? { "aria-label": next.ariaLabel, onClick: () => onGo(next.date) } : {})}
        >
          {copy.next}
          <IconChevronRight />
        </Button>
        <Button variant="secondary" data-testid="worklog-day-today" disabled={!bar.today.enabled} onClick={() => onGo(null)}>
          {copy.today}
        </Button>
        <span className={styles.pickerField}>
          <label className="t-label" htmlFor={pickerId}>
            {copy.picker}
          </label>
          <input
            id={pickerId}
            className={styles.picker}
            type="date"
            data-testid="worklog-day-picker"
            min={MIN_DAY}
            {...(bar.picker.max === undefined ? {} : { max: bar.picker.max })}
            value={bar.picker.value}
            disabled={!bar.picker.enabled}
            onChange={(e) => {
              const day = pickedDay(e.target.value);
              if (day !== null && day !== bar.picker.value) onGo(day);
            }}
          />
        </span>
      </div>
      <p className={`${styles.muted} t-meta`} data-testid="worklog-day-tz-note">
        {copy.tzNote}
      </p>
    </div>
  );
}
