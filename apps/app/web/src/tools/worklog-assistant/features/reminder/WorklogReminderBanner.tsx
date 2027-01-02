import { Link } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconClock, IconX } from "../../../../shared/ui/Icons.tsx";
import { currentNotifyPermission, showReminderNotification } from "./browser-notification.ts";
import { BannerFrame } from "./BannerFrame.tsx";
import { copy } from "./reminder-copy.ts";
import { bannerViewOf, notificationOf, shortDayCountOf } from "./reminder-logic.ts";
import { loadNotified, saveNotified } from "./reminder-storage.ts";
import { useDismissedReminder } from "./use-dismissed-reminder.ts";
import { useTabTitle } from "./use-tab-title.ts";
import { useWorklogReminder } from "./use-worklog-reminder.ts";
import styles from "./WorklogReminderBanner.module.css";

interface WorklogReminderBannerProps {
  /** Banner khác thế chỗ (206); nhận `close` của mốc nhắc đang tới, `null` khi không có. Tiêu đề tab và thông báo vẫn chạy ở đây. */
  readonly takeover?: (reminder: { readonly close: () => void } | null) => ReactNode;
}

/**
 * Banner nhắc log work (092 D-10), mount qua `ToolDefinition.banner` ở mọi trang có sidebar khi người xem thấy tool. Chỗ duy nhất
 * poll query nhắc; chạy hiệu ứng tiêu đề tab và thông báo trình duyệt. Banner "Đến giờ log work" khi có mốc nhắc đã tới hôm nay mà chưa đóng;
 * không có gì để hiện → `null` (không thêm DOM, layout của shell không đổi).
 */
export function WorklogReminderBanner({ takeover }: WorklogReminderBannerProps) {
  const reminder = useWorklogReminder({ poll: true });
  const data = reminder.data;
  const { dismissed, dismiss } = useDismissedReminder();
  useTabTitle(shortDayCountOf(data?.shortDays));

  // Thông báo trình duyệt: ghi khoá trước khi tạo để tab khác (và lần tải lại) không bắn lần hai.
  useEffect(() => {
    const n = notificationOf(data, loadNotified());
    if (n === null || currentNotifyPermission() !== "granted") return;
    saveNotified(n.key);
    showReminderNotification(n);
  }, [data]);

  const view = bannerViewOf(data, dismissed);
  if (takeover !== undefined) return takeover(view === null ? null : { close: () => dismiss(view.key) });
  if (view === null) return null;

  const close = (): void => {
    dismiss(view.key);
    // Focus không rơi về body: về tiêu đề trang (`TopbarTitle` có tabIndex=-1).
    document.querySelector<HTMLElement>("main h1")?.focus();
  };

  return (
    <BannerFrame
      testId="worklog-reminder-banner"
      data-time={view.time}
      label={copy.bannerRegion}
      icon={<IconClock size={16} />}
      message={
        <>
          <strong className={styles.due}>{copy.bannerDue(view.time)}</strong>
          {view.shortDays !== null ? (
            <>
              {" "}
              <span data-testid="worklog-reminder-banner-short-days" data-count={view.shortDays}>
                {copy.bannerShort(view.shortDays)}
              </span>
            </>
          ) : null}
        </>
      }
    >
      <Link to="/worklog-assistant/day" className={`${styles.link} t-ui`} data-testid="worklog-reminder-banner-day-link">
        {copy.bannerDayLink}
      </Link>
      <Link to="/worklog-assistant/calendar" className={`${styles.link} t-ui`} data-testid="worklog-reminder-banner-calendar-link">
        {copy.bannerCalendarLink}
      </Link>
      <Button variant="secondary" data-testid="worklog-reminder-banner-close" aria-label={copy.bannerCloseLabel(view.time)} onClick={close}>
        <IconX />
        {copy.bannerClose}
      </Button>
    </BannerFrame>
  );
}
