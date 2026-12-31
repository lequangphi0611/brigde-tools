import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { copy } from "./day-copy.ts";
import { fetchPendingDrafts, pastPendingDate, pendingDraftsQueryKey, pendingDraftsView, type PendingDraftsDto } from "./pending-drafts.ts";
import styles from "./PendingDraftsBar.module.css";

interface PendingDraftsBarProps {
  /** Trang đang đứng: link ngày ở lại đúng trang đó. */
  readonly page: "/worklog-assistant/day" | "/worklog-assistant/chat";
  readonly currentDate: string | null;
  /** Mở hộp log cho mọi ngày còn nháp; vắng (chưa kết nối Jira) thì không có nút. */
  readonly onLog?: ((dates: readonly string[]) => void) | undefined;
  readonly disabled?: boolean;
  /** Gợi ý của tính năng khác (205 AC-14), nằm trong thanh; chưa đủ hai ngày có nháp thì đứng riêng. `alone` = ngày cần nói tên. */
  readonly extra?: ((alone: string | null) => ReactNode) | undefined;
}

/** Nháp còn chưa log (`GET /drafts/pending`, đọc DB). Lỗi thì không có dữ liệu. */
export function usePendingDrafts() {
  return useQuery<PendingDraftsDto>({
    queryKey: pendingDraftsQueryKey,
    queryFn: async ({ signal }) => {
      const r = await fetchPendingDrafts(signal);
      if (r.kind !== "ok" || r.data === null) throw new Error("load failed");
      return r.data;
    },
    gcTime: 0,
    retry: false,
  });
}

/** "Còn nháp ở N ngày" (192 AC-32): chỉ hiện từ hai ngày có nháp. Đọc lỗi thì im lặng: đây là lời nhắc, không phải dữ liệu của trang. */
export function PendingDraftsBar({ page, currentDate, onLog, disabled = false, extra }: PendingDraftsBarProps) {
  const query = usePendingDrafts();
  const view = pendingDraftsView(query.data, currentDate);
  if (view === null) {
    const past = pastPendingDate(query.data);
    return extra === undefined || past === null ? null : (
      <div className={styles.bar}>
        <div className={styles.extra}>{extra(past)}</div>
      </div>
    );
  }
  return (
    <section className={styles.bar} aria-label={copy.pending.region} data-testid="worklog-pending-drafts" data-days={String(view.dates.length)}>
      <div className={styles.text}>
        <p className="t-body-strong">{view.text}</p>
        <p className={`${styles.days} t-meta`}>
          {view.links.map((d) =>
            d.current ? (
              <span key={d.date} className={styles.current} aria-current="date" data-testid="worklog-pending-day" data-date={d.date}>
                {d.label}
              </span>
            ) : (
              <Link key={d.date} to={page} search={{ date: d.date }} className={styles.link} aria-label={d.ariaLabel} data-testid="worklog-pending-day" data-date={d.date}>
                {d.label}
              </Link>
            ),
          )}
          {view.more !== null ? <span>{view.more}</span> : null}
        </p>
      </div>
      {onLog !== undefined ? (
        <Button variant="secondary" data-testid="worklog-pending-log" disabled={disabled} onClick={() => onLog(view.dates)}>
          {view.logLabel}
        </Button>
      ) : null}
      {extra === undefined ? null : <div className={styles.extra}>{extra(null)}</div>}
    </section>
  );
}
