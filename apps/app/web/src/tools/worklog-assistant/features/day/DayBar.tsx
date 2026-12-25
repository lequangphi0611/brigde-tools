import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCalendar, IconChat, IconChevronLeft, IconChevronRight } from "../../../../shared/ui/Icons.tsx";
import { MIN_DAY } from "./day-logic.ts";
import { pickedDay, type DayBarView } from "./day-bar-logic.ts";
import { copy } from "./day-copy.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "./WorklogDayPage.module.css";

interface DayBarProps {
  readonly bar: DayBarView;
  /** `id` của h2 nhãn ngày (bảng worklog trỏ tới). */
  readonly labelId: string;
  /** Đi tới ngày (`?date=`), hoặc `null` = hôm nay (bỏ `date`). */
  readonly onGo: (day: string | null) => void;
}

/**
 * Thanh ngày (090 UI-1): nhãn ngày (h2) + "Hôm nay", nút ngày trước/sau/hôm nay, ô chọn ngày, câu múi giờ. Luật bật/tắt: `dayBar`.
 * 091 UI-2: link "Xem lịch" cùng hàng, ngoài h2 (luôn bật, kể cả lúc đang đọc), tới tháng của ngày đang xem.
 * 095 UI-4: link "Soạn bằng chat" trước "Xem lịch", tới trang chat của ngày đang xem; hai link cùng nằm bên phải.
 */
export function DayBar({ bar, labelId, onGo }: DayBarProps) {
  const pickerId = useId();
  const { prev, next } = bar;
  return (
    <div className={styles.bar} data-testid="worklog-day-bar">
      <div className={styles.head}>
        <h2 className={`${styles.label} t-title-section`} id={labelId} data-testid="worklog-day-label">
          <span>{bar.label}</span>
          {bar.isToday ? (
            <>
              {" "}
              <StatusBadge tone="accent" data-testid="worklog-day-today-mark">{copy.today}</StatusBadge>
            </>
          ) : null}
        </h2>
        <Link
          to="/worklog-assistant/chat"
          search={bar.chatDate === undefined ? {} : { date: bar.chatDate }}
          className={`${styles.chatLink} t-ui`}
          data-testid="worklog-day-chat-link"
        >
          <IconChat />
          {copy.chatLink}
        </Link>
        <Link
          to="/worklog-assistant/calendar"
          search={bar.calendarMonth === undefined ? {} : { month: bar.calendarMonth }}
          className={`${styles.calendarLink} t-ui`}
          data-testid="worklog-day-calendar-link"
        >
          <IconCalendar />
          {copy.calendarLink}
        </Link>
      </div>
      <div className={styles.controls} role="group" aria-label={copy.barGroup}>
        <Button
          variant="secondary"
          data-testid="worklog-day-prev"
          disabled={!prev.enabled}
          {...(prev.enabled ? { "aria-label": prev.ariaLabel, onClick: () => onGo(prev.date) } : {})}
        >
          <IconChevronLeft />
          <span className={styles.stepText}>{copy.prev}</span>
        </Button>
        <Button
          variant="secondary"
          data-testid="worklog-day-next"
          disabled={!next.enabled}
          {...(next.enabled ? { "aria-label": next.ariaLabel, onClick: () => onGo(next.date) } : {})}
        >
          <span className={styles.stepText}>{copy.next}</span>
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
