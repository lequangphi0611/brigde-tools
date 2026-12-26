import { useState } from "react";
import { IssueSearchBox } from "../../shared/IssueSearchBox.tsx";
import { OpenByLinkRow, useOpenIssue } from "../open-issue/index.ts";
import type { InboxState } from "./api.ts";
import { STATE_OPTIONS } from "./inbox-search.ts";
import styles from "./InboxFilters.module.css";

interface InboxFiltersProps {
  /** Người xem mở được issue bằng link (117): ô tìm nhận thêm link (192). */
  readonly byLink: boolean;
  readonly q: string;
  readonly state: InboxState;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly onQChange: (q: string) => void;
  readonly onStateChange: (state: InboxState) => void;
}

/**
 * Thanh lọc của Inbox (010), một hàng (192): Tìm issue → Trạng thái (`aria-pressed`). Dán link issue vào ô tìm thì hiện hàng "Mở issue"
 * ngay dưới. Project đang xem nằm ở sidebar (048).
 */
export function InboxFilters({ byLink, q, state, counts, onQChange, onStateChange }: InboxFiltersProps) {
  const countOf = (s: InboxState): number | null => (s === "open" ? counts.open : s === "closed" ? counts.closed : null);
  const [url, setUrl] = useState<string | null>(null);
  const openIssue = useOpenIssue();
  const changeUrl = (next: string | null): void => {
    setUrl(next);
    // Sửa link thì bỏ lỗi của lần gửi trước.
    if (next !== url) openIssue.reset();
  };
  const link = {
    onChange: changeUrl,
    onOpen: (next: string): void => {
      setUrl(next);
      openIssue.open(next);
    },
  };
  const bar = (
    <div className={styles.bar}>
      <IssueSearchBox testIdPrefix="inbox" value={q} onCommit={onQChange} {...(byLink ? { placeholder: "Tìm số, tiêu đề, hoặc dán link issue", link } : {})} />
      <div className={styles.group}>
        <span className="sr-only" id="inbox-state-label">Trạng thái</span>
        <div className={styles.seg} role="group" aria-labelledby="inbox-state-label" data-testid="inbox-state">
          {STATE_OPTIONS.map((o) => {
            const n = countOf(o.state);
            return (
              <button key={o.state} type="button" className={styles.segBtn} aria-pressed={state === o.state} data-testid={o.testId} onClick={() => onStateChange(o.state)}>
                {o.label}
                {n !== null ? <span className={styles.count} data-testid={`inbox-count-${o.state}`}>{n}</span> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
  return (
    <>
      {bar}
      {byLink && url !== null ? <OpenByLinkRow url={url} openIssue={openIssue} /> : null}
    </>
  );
}
