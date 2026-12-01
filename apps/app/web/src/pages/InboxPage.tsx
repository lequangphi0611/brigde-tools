import { fetchIssueList } from "../api/client.ts";
import type { IssueRowDto } from "../api/types.ts";
import { IconInbox } from "../components/Icons.tsx";
import { Shell } from "../components/Shell.tsx";
import { formatTime } from "../lib/format-time.ts";
import { issuePath } from "../lib/route.ts";
import { usePolled } from "../lib/use-polled.ts";

function Row({ row, now }: { readonly row: IssueRowDto; readonly now: Date }) {
  const label = row.repo !== null && row.number !== null ? `${row.repo}#${row.number}` : null;
  return (
    <li className="row" data-testid="issue-row" data-issue-id={row.id}>
      <a href={issuePath(row.id)}>
        {row.titleTranslation ? (
          <span className="row__title t-body" lang="vi">{row.titleTranslation.text}</span>
        ) : (
          <span className="row__title t-body">
            <span className="tag-ja">JA</span>
            <span lang="ja">{row.titleSource}</span>
          </span>
        )}
        <span className="row__meta t-meta">
          {row.closed ? <span className="status status--neutral" data-testid="issue-row-closed">Đã đóng</span> : null}
          {label ? <span>{label}</span> : null}
          {label ? <span aria-hidden="true">·</span> : null}
          <time dateTime={row.ghUpdatedAt}>{formatTime(row.ghUpdatedAt, now)}</time>
        </span>
      </a>
    </li>
  );
}

/** Danh sách tối thiểu ở `/` (008): issue đã tải nội dung, mới cập nhật trước. 010 thay thế bằng Inbox đầy đủ. */
export function InboxPage() {
  const { value, retry } = usePolled("inbox", fetchIssueList);
  const topbar = <h1 className="topbar__title t-ui">Inbox</h1>;
  const rows = value.state === "ok" ? value.data : null;

  return (
    <Shell inboxCurrent topbar={topbar}>
      {value.state === "error" ? (
        <div className="notice notice--error" role="alert">
          <p className="notice__title t-body-strong">Không tải được danh sách</p>
          <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
          <div className="notice__row">
            <button type="button" className="btn btn--primary" onClick={retry}>Thử lại</button>
          </div>
        </div>
      ) : null}
      {rows !== null && rows.length === 0 ? (
        <div className="empty">
          <IconInbox strokeWidth={1.25} />
          <p className="t-body-strong" data-testid="inbox-empty">Chưa có issue nào.</p>
          <p className="t-meta placeholder">Issue sẽ hiện ở đây khi app tải nội dung của issue từ board.</p>
        </div>
      ) : null}
      {rows !== null && rows.length > 0 ? (
        <>
          <p className="inbox__sub t-meta">Issue đã tải nội dung, mới cập nhật trước.</p>
          <ul className="rows">
            {rows.map((r) => <Row key={r.id} row={r} now={new Date()} />)}
          </ul>
        </>
      ) : null}
    </Shell>
  );
}
