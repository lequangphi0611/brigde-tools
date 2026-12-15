import { useId, useRef, useState } from "react";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { JiraLinkRow } from "./api.ts";
import { copy } from "./jira-settings-copy.ts";
import { linkNameView, linksState, linkTokenBadge, sortLinks } from "./jira-settings-logic.ts";
import { RemoveLinkConfirm } from "./RemoveLinkConfirm.tsx";
import { useJiraLinks } from "./use-jira-settings.ts";
import styles from "./JiraSettings.module.css";

/**
 * Khối "Liên kết Jira của thành viên" (089 UI-2, chỉ admin): tài khoản app, tên Jira, liên kết từ, trạng thái token; gỡ liên kết có hộp
 * xác nhận. Không có token, dạng che, khoá hay username Jira. Mở trang không gọi Jira.
 */
export function JiraLinksBlock() {
  const links = useJiraLinks();
  const [removing, setRemoving] = useState<JiraLinkRow | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const headingId = useId();
  const state = linksState(links.data, links.isError);
  const c = copy.links;

  const closeRemove = (removed: boolean): void => {
    const userId = removing?.userId;
    setRemoving(null);
    if (removed || userId === undefined) {
      headingRef.current?.focus();
      return;
    }
    tableRef.current?.querySelector<HTMLButtonElement>(`tr[data-user-id="${userId}"] button`)?.focus();
  };

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="worklog-jira-links" data-state={state}>
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{c.title}</h2>
      <p className={`${styles.intro} t-meta`}>{c.description}</p>
      {state === "loading" ? (
        <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-jira-links-loading">{c.loading}</p>
      ) : state === "error" ? (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="worklog-jira-links-error"
          title={c.errorTitle}
          actions={<Button variant="secondary" data-testid="worklog-jira-links-retry" onClick={() => void links.refetch()}>{c.retry}</Button>}
        >
          <p>{c.errorBody}</p>
        </Notice>
      ) : state === "empty" ? (
        <p className={`${styles.muted} t-body`} data-testid="worklog-jira-links-empty">{c.empty}</p>
      ) : (
        <div className={styles.tableScroll}>
          <table ref={tableRef} className={styles.table} aria-labelledby={headingId}>
            <colgroup>
              <col className={styles.cAccount} />
              <col className={styles.cJira} />
              <col className={styles.cLinkedAt} />
              <col className={styles.cToken} />
              <col className={styles.cActions} />
            </colgroup>
            <thead className={`${styles.thead} t-meta`}>
              <tr>
                <th scope="col">{c.columns.account}</th>
                <th scope="col">{c.columns.jira}</th>
                <th scope="col">{c.columns.linkedAt}</th>
                <th scope="col">{c.columns.token}</th>
                <th scope="col"><span className="sr-only">{c.columns.actions}</span></th>
              </tr>
            </thead>
            <tbody className="t-body">
              {sortLinks(links.data ?? []).map((row) => {
                const name = linkNameView(row.displayName);
                const badge = linkTokenBadge(row.token);
                return (
                  <tr key={row.userId} className={styles.row} data-testid="worklog-jira-link-row" data-user-id={String(row.userId)}>
                    <td className={styles.cell}>{row.username}</td>
                    <td className={`${styles.cell} ${name.empty ? styles.muted : ""}`} data-testid="worklog-jira-link-name" {...(name.empty ? { "data-empty": "true" } : {})}>
                      {name.text}
                    </td>
                    <td className={`${styles.cell} t-meta`}>{formatTime(row.linkedAt)}</td>
                    <td className={styles.cell}>
                      <StatusBadge tone={badge.tone} data-testid="worklog-jira-link-token" data-state={row.token}>{badge.text}</StatusBadge>
                    </td>
                    <td className={`${styles.cell} ${styles.cellActions}`}>
                      <Button variant="secondary" aria-label={c.removeLabel(row.username)} onClick={() => setRemoving(row)} data-testid="worklog-jira-link-remove">
                        {c.remove}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {removing !== null ? <RemoveLinkConfirm row={removing} onClose={closeRemove} /> : null}
    </section>
  );
}
