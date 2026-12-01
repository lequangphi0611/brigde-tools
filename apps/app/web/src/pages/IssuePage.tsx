import { fetchIssuePage } from "../api/client.ts";
import { Shell, Trail } from "../components/Shell.tsx";
import { usePolled } from "../lib/use-polled.ts";

/** Trang issue: khung + các state toàn trang (nội dung ở bước sau). */
export function IssuePage({ issueId }: { readonly issueId: string }) {
  const { value, retry } = usePolled(issueId, () => fetchIssuePage(issueId));
  const mainProps = { "data-testid": "issue-page" };

  if (value.state === "loading") {
    return (
      <Shell inboxCurrent topbar={<Trail label="Issue" />} mainProps={mainProps}>
        <div data-testid="issue-loading" aria-busy="true">
          <div className="skel skel-line" style={{ width: "40%" }} />
          <div className="skel skel-line" style={{ width: "70%" }} />
          <p className="t-meta placeholder">Đang tải issue…</p>
        </div>
      </Shell>
    );
  }
  if (value.state === "error") {
    return (
      <Shell inboxCurrent topbar={<Trail label="Issue" />} mainProps={mainProps}>
        <div className="notice notice--error" role="alert" data-testid="issue-load-error">
          <p className="notice__title t-body-strong">Không tải được issue</p>
          <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
          <div className="notice__row">
            <button type="button" className="btn btn--primary" onClick={retry}>Thử lại</button>
          </div>
        </div>
      </Shell>
    );
  }
  if (value.state === "not_found") {
    return (
      <Shell inboxCurrent topbar={<Trail label="Issue" />} mainProps={mainProps}>
        <div className="notfound" data-testid="issue-not-found">
          <h1 className="t-title-page">Không tìm thấy issue</h1>
          <p>App chưa có issue này. Có thể link đã sai, hoặc issue chưa được tải từ board.</p>
          <a className="back-link" href="/">Về Inbox</a>
        </div>
      </Shell>
    );
  }
  const { issue } = value.data;
  if (!issue.contentsLoaded) {
    return (
      <Shell inboxCurrent topbar={<Trail label="Issue" />} mainProps={mainProps}>
        <div className="notfound" data-testid="issue-not-loaded">
          <h1 className="t-title-page">Issue chưa tải nội dung</h1>
          <p>App mới ghi nhận issue này trên board, chưa tải title, mô tả và comment.</p>
          <p className="notfound--muted">Nội dung sẽ được tải và dịch khi issue có thay đổi trên GitHub.</p>
        </div>
      </Shell>
    );
  }
  return (
    <Shell inboxCurrent topbar={<Trail label={`${issue.repo}#${issue.number}`} />} mainProps={mainProps}>
      <p>…</p>
    </Shell>
  );
}
