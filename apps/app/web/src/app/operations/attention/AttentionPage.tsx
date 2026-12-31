import { Link, useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { useViewerName } from "../../../shared/api/viewer-role.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { LoadState } from "../errors/LoadState.tsx";
import { outageMessage } from "../errors/message-body.ts";
import { toolName } from "../errors/tool-name.ts";
import { messagePrefillState } from "../messages/prefill.ts";
import ops from "../Operations.module.css";
import { reportAria, reportLabel } from "../told.ts";
import type { AttentionDto } from "./api.ts";
import { attentionCopy as copy } from "./attention-copy.ts";
import { adviceText, groupsOf, headlineText, noteText, type Report, type Row, type RowLink } from "./attention-logic.ts";
import styles from "./Attention.module.css";
import { useAttention } from "./use-attention.ts";

/** `/admin/attention` (227): hôm nay có việc gì cần mình quyết, việc nào làm ngay. */
export function AttentionPage() {
  const attention = useAttention();
  const title = useRef<HTMLHeadingElement>(null);
  // Nút "Thử lại" biến mất khi tải được.
  const retry = (): void => void attention.refetch().then((r) => (r.isSuccess ? title.current?.focus() : undefined));
  return (
    <PageLayout topbar={<TopbarTitle titleRef={title}>{copy.title}</TopbarTitle>} data-testid="attention-page">
      {attention.data !== undefined ? (
        <Overview attention={attention.data} refreshError={attention.isError} />
      ) : (
        <LoadState testId="attention" failed={attention.isError} onRetry={retry} />
      )}
    </PageLayout>
  );
}

function Overview({ attention, refreshError }: { readonly attention: AttentionDto; readonly refreshError: boolean }) {
  const viewer = useViewerName();
  const navigate = useNavigate();
  const advice = adviceText(attention);
  /** Sang Nhắn tin với đúng những người bị ảnh hưởng, chưa gửi. */
  const report = ({ service, people }: Report): void => {
    const item = attention.items.find((i) => i.kind === "service" && i.service === service);
    if (item?.kind !== "service" || item.outage === null) return;
    const suggested = outageMessage(service, [item.outage], attention.today, []);
    void navigate({ to: "/admin/messages", state: messagePrefillState({ people, ...suggested, level: "important" }) as never });
  };
  return (
    <div className={ops.page}>
      <div className={ops.head}>
        {refreshError ? (
          <StatusBadge tone="warning" role="status" data-testid="attention-refresh-error">
            {copy.refreshError}
          </StatusBadge>
        ) : null}
        <p className="t-title-page" data-testid="attention-summary">
          {headlineText(attention)}
        </p>
        {advice !== null ? (
          <p className="t-body" data-testid="attention-advice">
            {advice}
          </p>
        ) : null}
        <p className={`${ops.muted} t-meta`} data-testid="attention-note">
          {noteText(attention)}
        </p>
      </div>
      {groupsOf(attention, { today: attention.today, viewer, toolName }).map(({ level, name, rows }) => (
        <section
          key={level}
          className={level === "now" ? `${ops.section} ${styles.now}` : ops.section}
          data-testid="attention-group"
          data-level={level}
          aria-labelledby={`attention-${level}-heading`}
        >
          <h2 id={`attention-${level}-heading`} className="t-title-section">
            {name}
          </h2>
          {level === "info" ? <p className={`${ops.muted} t-meta`}>{copy.infoLine}</p> : null}
          <ul className={styles.items}>
            {rows.map((row) => (
              <AttentionRow key={row.id} row={row} onReport={report} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function AttentionRow({ row, onReport }: { readonly row: Row; readonly onReport: (report: Report) => void }) {
  const { report } = row;
  return (
    <li className={styles.att} data-testid="attention-item" data-kind={row.kind} data-level={row.level} data-id={row.id}>
      <div className={styles.text}>
        <h3 className="t-body-strong" data-testid="attention-item-title">
          {row.title}
        </h3>
        <p className="t-body" data-testid="attention-item-todo">
          {row.todo}
        </p>
        {row.why !== "" ? (
          <p className={`${ops.muted} t-meta`} data-testid="attention-item-why">
            {row.why}
          </p>
        ) : null}
      </div>
      <div className={styles.actions}>
        {row.told ? (
          <p className={`${ops.told} t-meta`} data-testid="attention-told">
            {row.told}
          </p>
        ) : null}
        {report !== null ? (
          <Button data-testid="attention-message" data-service={report.service} aria-label={reportAria(report.people.length, report.name, report.partial)} onClick={() => onReport(report)}>
            {reportLabel(report.people.length, report.partial)}
          </Button>
        ) : null}
        {row.links.map((link) => (
          <Destination key={link.label} link={link} />
        ))}
      </div>
    </li>
  );
}

function Destination({ link }: { readonly link: RowLink }) {
  return link.to === "/admin/errors/$userId" ? (
    <Link to={link.to} params={{ userId: String(link.userId) }} className="t-ui" data-testid="attention-link">
      {link.label}
    </Link>
  ) : (
    <Link to={link.to} className="t-ui" data-testid="attention-link" aria-label={link.ariaLabel}>
      {link.label}
    </Link>
  );
}
