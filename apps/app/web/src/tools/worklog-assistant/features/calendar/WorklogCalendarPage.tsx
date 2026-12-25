import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout } from "../../../../shared/ui/PageLayout.tsx";
import { WorklogTrail } from "../../shared/WorklogTrail.tsx";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import { dayCopy, errorDataOf } from "../day/index.ts";
import { urlViewOf } from "./api.ts";
import { copy } from "./calendar-copy.ts";
import {
  barPeriodOf,
  calendarBar,
  calendarConnectionNoticeOf,
  calendarErrorCopyOf,
  calendarPageView,
  calendarQueryOf,
  dayOffErrorText,
  ddmmyyyy,
  weekFallbackOf,
  type CalendarSearch,
} from "./calendar-logic.ts";
import { CalendarBar } from "./CalendarBar.tsx";
import { CalendarSummary } from "./CalendarSummary.tsx";
import { useDayOffToggle, useWorklogCalendar } from "./use-worklog-calendar.ts";
import styles from "./WorklogCalendarPage.module.css";

const route = getRouteApi("/worklog-assistant/calendar");

/** `id` của h2 nhãn kỳ (đặt tên bảng). Mỗi trang chỉ có một thanh kỳ. */
const LABEL_ID = "worklog-calendar-label";

/**
 * `/worklog-assistant/calendar` (091 mục UI): thanh kỳ + khối lịch tháng/tuần của chính người dùng. Kỳ, "hôm nay", `maxDate` và trạng thái
 * ngày do server quyết; trang không dùng đồng hồ hay múi giờ của trình duyệt. Mỗi lần mở trang, đổi kỳ/chế độ, Làm mới, Thử lại đọc lịch
 * đúng một lần (`useWorklogCalendar`); bấm Nghỉ không đọc lại (`useDayOffToggle`). URL không bao giờ bị viết lại.
 */
export function WorklogCalendarPage() {
  const query = calendarQueryOf(route.useSearch());
  const navigate = useNavigate();
  const { read, fetching, reread, queryKey, keyId } = useWorklogCalendar(query);
  const flavor = useJiraFlavor();
  const dayOff = useDayOffToggle(queryKey, keyId);
  const page = calendarPageView(read, fetching);
  const urlView = urlViewOf(query);

  const goTo = (search: CalendarSearch) => void navigate({ to: "/worklog-assistant/calendar", search });
  const rereadAll = () => {
    dayOff.clearError();
    reread();
  };

  let body;
  if (page.state === "unset" || page.state === "not_connected" || page.state === "needs_reentry") {
    const notice = calendarConnectionNoticeOf(page.state, flavor.data);
    body = (
      <Notice
        variant={page.state === "needs_reentry" ? "warning" : "default"}
        role="note"
        flush
        testId="worklog-calendar-notice"
        data-reason={page.state}
        title={notice.title}
        actions={
          <Link to="/worklog-assistant" className={`${styles.link} t-ui`} data-testid="worklog-calendar-connect-link">
            {copy.connectLink}
          </Link>
        }
      >
        <p>{notice.body}</p>
      </Notice>
    );
  } else if (page.state === "invalid_period") {
    body = (
      <Notice
        variant="warning"
        role="note"
        flush
        testId="worklog-calendar-invalid"
        title={copy.invalid.title}
        actions={
          <Link to="/worklog-assistant/calendar" search={{}} className={`${styles.link} t-ui`} data-testid="worklog-calendar-back-current">
            {copy.invalid.backCurrent}
          </Link>
        }
      >
        <p>{copy.invalid.body(ddmmyyyy(page.maxDate ?? ""))}</p>
      </Notice>
    );
  } else {
    const period = barPeriodOf(query, page);
    const bar = calendarBar({ query, period, today: page.today, maxDate: page.maxDate, reading: fetching || page.state === "loading" });
    let content;
    if (page.state === "error" && page.failure !== null) {
      const text = calendarErrorCopyOf(page.failure);
      const fallback = weekFallbackOf(query, page.failure, period, page.today);
      content = (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="worklog-calendar-error"
          {...errorDataOf(page.failure)}
          title={text.title}
          actions={
            <>
              <Button variant="secondary" data-testid="worklog-calendar-retry" onClick={rereadAll}>
                {copy.retry}
              </Button>
              {fallback === null ? null : (
                <Link to="/worklog-assistant/calendar" search={fallback} className={`${styles.link} t-ui`} data-testid="worklog-calendar-week-fallback">
                  {copy.weekFallback}
                </Link>
              )}
            </>
          }
        >
          <p>{text.body}</p>
          <p className={`${styles.muted} t-meta`}>{copy.noCalendar}</p>
        </Notice>
      );
    } else if (page.calendar !== null) {
      content = (
        <CalendarSummary
          calendar={page.calendar}
          labelId={LABEL_ID}
          refreshing={page.refreshing}
          saving={dayOff.saving}
          saveError={dayOff.error === null ? null : dayOffErrorText(dayOff.error.date, dayOff.error.dayOff)}
          onRefresh={rereadAll}
          onToggle={dayOff.toggle}
        />
      );
    } else {
      content = (
        <div className={styles.block}>
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-calendar-loading">
            {copy.loading}
          </p>
        </div>
      );
    }
    body = (
      <>
        <CalendarBar bar={bar} labelId={LABEL_ID} onGo={goTo} />
        {content}
      </>
    );
  }

  const ready = page.state === "ready" && page.calendar !== null ? page.calendar : null;
  return (
    <PageLayout
      topbar={<WorklogTrail parent={dayCopy.title} to="/worklog-assistant/day" title={copy.title} />}
      data-testid="worklog-calendar"
      data-state={page.state}
      data-view={urlView}
      {...(ready === null ? {} : { "data-from": ready.from, "data-to": ready.to })}
    >
      <div className={styles.body}>{body}</div>
    </PageLayout>
  );
}
