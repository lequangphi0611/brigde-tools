import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCalendar, IconChevronLeft, IconChevronRight, IconPlus } from "../../../../shared/ui/Icons.tsx";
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
  /** Trang đã có nút chính khác ("Log lên Jira" ở khối nháp, "Chuyển ngày…" khi có chọn): "Soạn log" thành nút phụ. */
  readonly quietChat: boolean;
}

/**
 * Thanh ngày (090 UI-1; 192 một hàng): mũi tên ngày trước/sau, nhãn ngày (h2), ô chọn ngày, "Hôm nay" (chỉ khi đang ở ngày khác); bên phải
 * là "Xem lịch" (tháng của ngày đang xem) và việc chính "Soạn log" (trang soạn của ngày đang xem). Hai link luôn bật, kể cả lúc đang đọc.
 * Luật bật/tắt: `dayBar`.
 */
export function DayBar({ bar, labelId, onGo, quietChat }: DayBarProps) {
  const pickerId = useId();
  const { prev, next } = bar;
  return (
    <div className={styles.bar} data-testid="worklog-day-bar">
      <div className={styles.controls} role="group" aria-label={copy.barGroup}>
        <Button variant="ghost" data-testid="worklog-day-prev" aria-label={prev.enabled ? prev.ariaLabel : undefined} disabled={!prev.enabled} onClick={() => prev.enabled && onGo(prev.date)}>
          <IconChevronLeft size={16} />
          <span className="sr-only">{copy.prev}</span>
        </Button>
        <Button variant="ghost" data-testid="worklog-day-next" aria-label={next.enabled ? next.ariaLabel : undefined} disabled={!next.enabled} onClick={() => next.enabled && onGo(next.date)}>
          <IconChevronRight size={16} />
          <span className="sr-only">{copy.next}</span>
        </Button>
      </div>
      <h2 className={`${styles.label} t-title-section`} id={labelId} data-testid="worklog-day-label">
        <span>{bar.label}</span>
        {bar.isToday ? (
          <>
            {" "}
            <StatusBadge tone="accent" data-testid="worklog-day-today-mark">{copy.today}</StatusBadge>
          </>
        ) : null}
      </h2>
      <label className="sr-only" htmlFor={pickerId}>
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
      {bar.isToday ? null : (
        <Button variant="secondary" data-testid="worklog-day-today" disabled={!bar.today.enabled} onClick={() => onGo(null)}>
          {copy.today}
        </Button>
      )}
      <div className={styles.links}>
        <Link
          to="/worklog-assistant/calendar"
          search={bar.calendarMonth === undefined ? {} : { month: bar.calendarMonth }}
          className={`${styles.calendarLink} t-ui`}
          data-testid="worklog-day-calendar-link"
        >
          <IconCalendar />
          {copy.calendarLink}
        </Link>
        <Link
          to="/worklog-assistant/chat"
          search={bar.chatDate === undefined ? {} : { date: bar.chatDate }}
          className={`${styles.chatLink} ${quietChat ? styles.chatLinkQuiet : ""} t-ui`}
          data-testid="worklog-day-chat-link"
        >
          <IconPlus />
          {copy.chatLink}
        </Link>
      </div>
    </div>
  );
}
