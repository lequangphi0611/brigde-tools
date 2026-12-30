import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useState, type ComponentType } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { dayBar, dayParamOf } from "./day-bar-logic.ts";
import { copy } from "./day-copy.ts";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import { useWorklogReminder, worklogReminderQueryKey } from "../reminder/index.ts";
import { DayDrafts } from "./DayDrafts.tsx";
import { draftBlockView, draftDateOf } from "./day-drafts-logic.ts";
import { useDayDrafts } from "./use-day-drafts.ts";
import { connectionNoticeOf, dayPageDate, dayView, errorCopyOf, errorDataOf, formatWorklogDuration } from "./day-logic.ts";
import { DayBar } from "./DayBar.tsx";
import { PendingDraftsBar } from "./PendingDraftsBar.tsx";
import { pendingDraftsQueryKey } from "./pending-drafts.ts";
import { DaySummary } from "./DaySummary.tsx";
import { useMoveDialog } from "./use-move-dialog.ts";
import { useWorklogDay } from "./use-worklog-day.ts";
import styles from "./WorklogDayPage.module.css";

const route = getRouteApi("/worklog-assistant/day");

/** `id` của h2 nhãn ngày (đặt tên bảng). Mỗi trang chỉ có một thanh ngày. */
const LABEL_ID = "worklog-day-label";

interface WorklogDayPageProps {
  /** Hộp log lên Jira (của feature `chat`), route đưa vào. */
  readonly LogDialog: ComponentType<{
    readonly dates: readonly string[];
    readonly onClose: () => void;
    readonly onRefresh: () => void;
    /** 203: dòng "không rõ đã ghi chưa" (id → các ngày đã log), trang giữ qua các lần mở hộp. */
    readonly uncertain: ReadonlyMap<number, readonly string[]>;
    readonly onUncertain: (update: (previous: ReadonlyMap<number, readonly string[]>) => ReadonlyMap<number, readonly string[]>) => void;
  }>;
  /** Kết quả lần tự log của ngày (của feature `auto-log`), route đưa vào. */
  readonly AutoLogResult: ComponentType<{ readonly date: string; readonly onRun: (change: "run" | "undo") => void; readonly draftEmpty: boolean; readonly noWorklogs?: boolean | undefined }>;
  /** Hộp hoàn tác lần tự log (207), ở mức trang để trang đọc lại không làm mất hộp. `onSettled`: Jira có thể vừa đổi. */
  readonly AutoLogUndo: ComponentType<{ readonly date: string | null; readonly onSettled: () => void }>;
}

/**
 * `/worklog-assistant/day` (090 UI-1): thanh ngày + tổng giờ + danh sách worklog của chính người dùng cho một ngày VN. Ngày, giờ và
 * "hôm nay" do server quyết; trang không dùng đồng hồ hay múi giờ của trình duyệt. Mỗi lần mở trang, đổi ngày, Làm mới, Thử lại đọc Jira
 * đúng một lần (`useWorklogDay`). Log xong một lô thì đọc lại một lần.
 */
export function WorklogDayPage({ LogDialog, AutoLogResult, AutoLogUndo }: WorklogDayPageProps) {
  const date = dayParamOf(route.useSearch().date);
  const navigate = useNavigate();
  const { read, fetching, reread, rereadJoin } = useWorklogDay(date);
  const flavor = useJiraFlavor();
  const view = dayView(read, fetching);
  const pageDate = dayPageDate(view, date);
  // 130: khối "Nháp chưa log" (đọc DB, không gọi Jira; hiện cả khi Jira lỗi hay chưa kết nối). Query nhắc đã mount ở shell: không thêm request.
  const reminder = useWorklogReminder();
  const draftDate = draftDateOf({ urlDate: date, readDate: read?.kind === "ok" ? read.day.date : null, reminderToday: reminder.data?.today ?? null });
  const drafts = useDayDrafts(draftDate);
  const draftView = draftBlockView(view.state, drafts.read);
  const connected = view.state !== "unset" && view.state !== "not_connected" && view.state !== "needs_reentry";
  // Hộp ở mức trang, không trong khối nháp: log xong khối nháp mất mà kết quả vẫn phải còn.
  const [logDates, setLogDates] = useState<readonly string[] | null>(null);
  const queryClient = useQueryClient();
  const [uncertain, setUncertain] = useState<ReadonlyMap<number, readonly string[]>>(() => new Map());
  // 204: chọn dòng và hộp chuyển ngày.
  const move = useMoveDialog({
    urlDate: date,
    day: view.day,
    reread,
    onMoved: () => void queryClient.invalidateQueries({ queryKey: worklogReminderQueryKey }),
  });
  // 206: app vừa tự log khi trang đang mở → đọc lại worklog, nháp và thanh nhiều ngày.
  const rereadDrafts = drafts.reread;
  // 207: vừa hoàn tác xong thường đã có một lần đọc đang chạy: nhập vào đó.
  const onAutoRun = useCallback((change: "run" | "undo") => {
    if (change === "undo") rereadJoin();
    else reread();
    rereadDrafts();
    void queryClient.invalidateQueries({ queryKey: pendingDraftsQueryKey });
  }, [reread, rereadJoin, rereadDrafts, queryClient]);
  const autoLog = draftDate === null || view.state === "invalid_date" ? null : <AutoLogResult key={draftDate} date={draftDate} onRun={onAutoRun} draftEmpty={drafts.read?.kind === "ok" && drafts.read.drafts.entries.length === 0} noWorklogs={view.day === null || view.day === undefined ? undefined : view.day.worklogs.length === 0} />;
  const pendingBar = <PendingDraftsBar page="/worklog-assistant/day" currentDate={draftDate} onLog={connected ? setLogDates : undefined} />;
  const draftBlock =
    draftView.kind === "hidden" || draftDate === null ? null : (
      <DayDrafts
        view={draftView}
        date={draftView.kind === "list" ? draftView.date : draftDate}
        onRetry={drafts.reread}
        quiet={move.selecting}
        {...(connected && draftView.kind === "list" ? { onLog: () => setLogDates([draftView.date]) } : {})}
      />
    );
  const closeLog = (): void => {
    const many = (logDates?.length ?? 0) > 1;
    setLogDates(null);
    // Về nút đã mở hộp; log hết thì nút không còn: trả focus về "Soạn log".
    setTimeout(() => {
      const back = (many ? document.querySelector<HTMLElement>('[data-testid="worklog-pending-log"]') : null) ?? document.querySelector<HTMLElement>('[data-testid="worklog-day-drafts-log"]') ?? document.querySelector<HTMLElement>('[data-testid="worklog-day-chat-link"]');
      back?.focus();
    }, 0);
  };

  const goTo = (day: string | null) =>
    void navigate({ to: "/worklog-assistant/day", search: day === null ? {} : { date: day } });

  let body;
  if (view.state === "unset" || view.state === "not_connected" || view.state === "needs_reentry") {
    const notice = connectionNoticeOf(view.state, flavor.data);
    const connectionNotice = (
      <Notice
        variant={view.state === "needs_reentry" ? "warning" : "default"}
        role="note"
        flush
        testId="worklog-day-notice"
        data-reason={view.state}
        title={notice.title}
        actions={
          <Link to="/worklog-assistant" className={`${styles.link} t-ui`} data-testid="worklog-day-connect-link">
            {copy.connectLink}
          </Link>
        }
      >
        <p>{notice.body}</p>
      </Notice>
    );
    body = (
      <>
        {connectionNotice}
        {autoLog}
        {pendingBar}
        {draftBlock}
      </>
    );
  } else if (view.state === "invalid_date") {
    body = (
      <Notice
        variant="warning"
        role="note"
        flush
        testId="worklog-day-invalid"
        title={copy.invalid.title}
        actions={
          <Link to="/worklog-assistant/day" search={{}} className={`${styles.link} t-ui`} data-testid="worklog-day-back-today">
            {copy.invalid.backToday}
          </Link>
        }
      >
        <p>{copy.invalid.body}</p>
      </Notice>
    );
  } else {
    const known = view.day === null ? null : { date: view.day.date, today: view.day.today };
    const bar = dayBar({ urlDate: date, known, reading: fetching || view.state === "loading" });
    let content;
    if (view.state === "error" && view.failure !== null) {
      const text = errorCopyOf(view.failure);
      content = (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="worklog-day-error"
          {...errorDataOf(view.failure)}
          title={text.title}
          actions={
            <Button variant="secondary" data-testid="worklog-day-retry" onClick={reread}>
              {copy.retry}
            </Button>
          }
        >
          <p>{text.body}</p>
          <p className={`${styles.muted} t-meta`}>{copy.noTotal}</p>
        </Notice>
      );
    } else if (view.day !== null) {
      // 190 B5: ngày trống và chưa có nháp thì chỉ chỗ bấm. Ngày tương lai: đọc nháp trả `invalid_date`, không hiện.
      const noDrafts = drafts.read?.kind === "ok" && drafts.read.drafts.entries.length === 0;
      content = (
        <DaySummary
          day={view.day}
          labelId={LABEL_ID}
          refreshing={view.refreshing}
          onRefresh={reread}
          showEmptyHint={noDrafts}
          selection={move.selection}
          onSelection={move.select}
          onMove={move.open}
          note={autoLog}
        />
      );
    } else {
      content = (
        <div className={styles.block}>
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-day-loading">
            {copy.loading}
          </p>
        </div>
      );
    }
    body = (
      <>
        <DayBar bar={bar} labelId={LABEL_ID} onGo={goTo} quietChat={draftView.kind === "list" || move.selecting} />
        {move.note !== null ? (
          <Notice variant="success" role="status" flush testId="worklog-day-moved" data-count={String(move.note.ids.length)}>
            <p>
              {copy.move.moved(move.note.ids.length, formatWorklogDuration(move.note.seconds))}
              <Link
                to="/worklog-assistant/day"
                search={{ date: move.note.to }}
                className={styles.movedLink}
                data-testid="worklog-day-moved-link"
              >
                {move.note.label}
              </Link>
              .{move.left === null ? null : ` ${move.left}`}
            </p>
          </Notice>
        ) : null}
        {pendingBar}
        {view.state === "error" ? autoLog : null}
        {content}
        {draftBlock}
        <p className={`${styles.muted} t-meta`} data-testid="worklog-day-tz-note">
          {copy.tzNote}
        </p>
      </>
    );
  }

  return (
    <PageLayout
      topbar={<TopbarTitle>{copy.title}</TopbarTitle>}
      data-testid="worklog-day"
      data-state={view.state}
      {...(pageDate === undefined ? {} : { "data-date": pageDate })}
    >
      <div className={styles.body}>{body}</div>
      {move.dialog}
      <AutoLogUndo date={view.state === "invalid_date" ? null : draftDate} onSettled={reread} />
      {logDates !== null ? <LogDialog dates={logDates} onClose={closeLog} onRefresh={() => { reread(); drafts.reread(); }} uncertain={uncertain} onUncertain={setUncertain} /> : null}
    </PageLayout>
  );
}
