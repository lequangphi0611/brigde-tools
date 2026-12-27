import { Link } from "@tanstack/react-router";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCheck, IconChevronRight, IconLock, IconPause, IconRetry, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { ticketCheckCopy } from "./rules-copy.ts";
import type { TicketCheckItemView, TicketCheckView } from "./ticket-check-logic.ts";
import styles from "./TicketCheckBlock.module.css";

interface TicketCheckBlockProps {
  /** Mô hình của khối (`ticketCheckView`, thuần). */
  readonly view: TicketCheckView;
  readonly idBase: string;
  /** Nút "Kiểm ticket trên Jira" / "Kiểm lại": kiểm phiên bản đã lưu của bộ đang xem. */
  readonly onRun: () => void;
}

const countTone = { "ok-count": styles.ok, "warn-count": styles.warning, "unchecked-count": styles.text } as const;

function ItemIcon({ status }: { readonly status: TicketCheckItemView["status"] }) {
  if (status === "forbidden") return <IconLock size={14} />;
  if (status === "not_found") return <IconWarn />;
  return <IconPause />;
}

/**
 * Khối "Kiểm ticket trên Jira" (093b mục UI). Chỉ vẽ: state ở `useTicketCheck`, chữ và trạng thái nút ở `ticketCheckView`. Một vùng
 * `role="status"` luôn có trong DOM, chỉ đổi nội dung ở `done` / `not_checked` / `error`; không có `role="alert"` nào (thanh lưu giữ
 * hai vùng của nó). Câu idle / đang kiểm, link và danh sách nằm ngoài vùng live.
 */
export function TicketCheckBlock({ view, idBase, onRun }: TicketCheckBlockProps) {
  const titleId = `${idBase}-ticket-check-title`;
  const noteId = `${idBase}-ticket-check-note`;
  const hintId = `${idBase}-ticket-check-hint`;
  const reasonTone = view.state === "not_checked" || view.reason !== null ? styles.warning : styles.text;

  return (
    <section
      className={styles.block}
      aria-labelledby={titleId}
      aria-describedby={noteId}
      aria-busy={view.button.busy ? "true" : undefined}
      data-testid="worklog-rules-ticket-check"
      data-state={view.state}
      data-version={view.version}
    >
      <div className={styles.head}>
        <h2 id={titleId} className={`${styles.title} t-title-section`} tabIndex={-1}>
          {ticketCheckCopy.title}
        </h2>
        <span className={styles.run}>
          <Button
            variant="secondary"
            data-testid="worklog-rules-ticket-check-run"
            disabled={view.button.disabled}
            aria-busy={view.button.busy ? "true" : undefined}
            aria-describedby={view.hint !== null ? hintId : undefined}
            onClick={onRun}
          >
            {view.button.retryIcon ? <IconRetry /> : null}
            {view.button.label}
          </Button>
        </span>
      </div>
      {view.stale !== null ? (
        <p className={`${styles.muted} t-meta`} data-testid="worklog-rules-ticket-check-stale">
          {view.stale}
        </p>
      ) : null}
      {view.idle !== null ? (
        <p className={`${styles.muted} t-body`} data-testid="worklog-rules-ticket-check-idle">
          {view.idle}
        </p>
      ) : null}
      {view.checking !== null ? <p className={`${styles.muted} t-body`}>{view.checking}</p> : null}
      <div role="status" className={styles.status}>
        {view.counts.map((line) => (
          <p key={line.id} className={`${styles.line} ${countTone[line.id]} t-body`} data-testid={`worklog-rules-ticket-check-${line.id}`} data-count={line.count}>
            {line.id === "ok-count" ? <IconCheck /> : line.id === "warn-count" ? <IconWarn /> : <IconPause />}
            <span>{line.text}</span>
          </p>
        ))}
        {view.reason !== null ? (
          <p className={`${styles.line} ${reasonTone} t-body`} data-testid="worklog-rules-ticket-check-reason" data-reason={view.reason.code}>
            <IconWarn />
            <span>{view.reason.text}</span>
          </p>
        ) : null}
        {view.empty !== null ? (
          <p className={`${styles.line} ${styles.text} t-body`} data-testid="worklog-rules-ticket-check-empty">
            {view.empty}
          </p>
        ) : null}
        {view.error !== null ? (
          <p className={`${styles.line} ${styles.failed} t-body`} data-testid="worklog-rules-ticket-check-error" data-error={view.error.code}>
            <IconWarn />
            <span>{view.error.text}</span>
          </p>
        ) : null}
      </div>
      {view.connectLink || view.settingsLink ? (
        <div className={styles.links}>
          {view.connectLink ? (
            <Link to="/worklog-assistant" className={`${styles.link} t-ui`} data-testid="worklog-rules-ticket-check-connect-link">
              {ticketCheckCopy.connectLink}
              <IconChevronRight size={14} />
            </Link>
          ) : null}
          {view.settingsLink ? (
            <Link to="/worklog-assistant/admin" className={`${styles.link} t-ui`} data-testid="worklog-rules-ticket-check-settings-link">
              {ticketCheckCopy.settingsLink}
              <IconChevronRight size={14} />
            </Link>
          ) : null}
        </div>
      ) : null}
      {view.items.length > 0 ? (
        <ul className={styles.items} aria-label={ticketCheckCopy.itemsLabel}>
          {view.items.map((item) => (
            <li key={item.key} className={styles.item} data-testid="worklog-rules-ticket-check-item" data-key={item.key} data-status={item.status}>
              <p className={styles.key}>{item.key}</p>
              <div className={styles.itemBody}>
                <p className={`${styles.line} ${item.status === "unchecked" || item.status === "skipped" ? styles.text : styles.warning} t-body`}>
                  <ItemIcon status={item.status} />
                  <span>{item.text}</span>
                </p>
                {item.where !== null ? (
                  <p className={`${styles.muted} t-meta`} data-testid="worklog-rules-ticket-check-where">
                    {item.where}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {view.hint !== null ? (
        <p id={hintId} className={`${styles.hint} t-meta`} data-testid="worklog-rules-ticket-check-hint">
          {view.hint}
        </p>
      ) : null}
      <div id={noteId} className={`${styles.note} t-meta`}>
        <p>{ticketCheckCopy.note.intro}</p>
        <p data-testid="worklog-rules-ticket-check-note">{ticketCheckCopy.note.fixed}</p>
      </div>
    </section>
  );
}
