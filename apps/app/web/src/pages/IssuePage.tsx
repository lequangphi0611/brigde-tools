import { useState } from "react";
import { fetchIssuePage } from "../api/client.ts";
import type { IssuePageDto } from "../api/types.ts";
import { ContentBlock, defaultJaOpen } from "../components/ContentBlock.tsx";
import { IconCheck, IconExternal, IconWarn } from "../components/Icons.tsx";
import { Shell, Trail } from "../components/Shell.tsx";
import { formatTime } from "../lib/format-time.ts";
import { usePolled } from "../lib/use-polled.ts";
import { loadViewMode, saveViewMode, type ViewMode } from "../lib/view-mode.ts";

/** Trang issue: khung + các state toàn trang (nội dung ở bước sau). */
export function IssuePage({ issueId }: { readonly issueId: string }) {
  const { value, retry } = usePolled(issueId, (signal) => fetchIssuePage(issueId, signal));
  const [mode, setMode] = useState<ViewMode>(() => loadViewMode());
  // Lựa chọn mở/đóng bản gốc theo khối ở chế độ "vi"; không lưu, reset khi đổi chế độ.
  const [jaOverride, setJaOverride] = useState<ReadonlyMap<string, boolean>>(new Map());
  const mainProps = { "data-testid": "issue-page", "data-view-mode": mode };
  const changeMode = (next: ViewMode): void => {
    setMode(next);
    setJaOverride(new Map());
    saveViewMode(next);
  };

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
  const now = new Date();
  const { contents } = value.data;
  const titleContent = contents.find((c) => c.kind === "title");
  const viTitle = titleContent?.translation?.text ?? null;
  const comments = contents.filter((c) => c.kind === "comment");
  const label = issue.repo !== null && issue.number !== null ? `${issue.repo}#${issue.number}` : "Issue";
  const topbar = (
    <>
      <Trail label={label} />
      <div className="topbar__actions">
        <div className="viewbar">
          <span className="viewbar__label t-label" id="view-mode-label">Hiển thị</span>
          <div className="seg" role="group" aria-labelledby="view-mode-label" data-testid="view-mode">
            <button type="button" className="seg__btn" aria-pressed={mode === "parallel"} data-testid="view-mode-parallel" onClick={() => changeMode("parallel")}>
              <IconCheck />
              Song song
            </button>
            <button type="button" className="seg__btn" aria-pressed={mode === "vi"} data-testid="view-mode-vi" onClick={() => changeMode("vi")}>
              <IconCheck />
              Chỉ tiếng Việt
            </button>
          </div>
        </div>
      </div>
    </>
  );
  const renderBlock = (c: IssuePageDto["contents"][number]) => (
    <ContentBlock
      key={c.id}
      content={c}
      mode={mode}
      now={now}
      jaOpen={jaOverride.get(c.id) ?? defaultJaOpen(c)}
      onToggleJa={() => setJaOverride((prev) => new Map(prev).set(c.id, !(prev.get(c.id) ?? defaultJaOpen(c))))}
    />
  );

  return (
    <Shell inboxCurrent topbar={topbar} mainProps={mainProps}>
      <header className="issue-head">
        {viTitle !== null ? (
          <>
            <h1 className="t-title-page" lang="vi" data-testid="issue-title-vi">{viTitle}</h1>
            <p className="issue-title-ja t-body-ja">
              <span className="tag-ja" lang="vi">JA</span>
              <span lang="ja" data-testid="issue-title-ja">{titleContent?.source}</span>
            </p>
          </>
        ) : (
          <h1 className="t-title-page" lang="ja" data-testid="issue-title-ja">{titleContent?.source ?? ""}</h1>
        )}
        <p className="issue-meta t-meta">
          {issue.url ? (
            <a data-testid="issue-github-link" href={issue.url} target="_blank" rel="noopener noreferrer">
              {label}
              <IconExternal />
            </a>
          ) : (
            <span>{label}</span>
          )}
          <span aria-hidden="true">·</span>
          <span>
            Cập nhật trên GitHub lúc <time dateTime={issue.ghUpdatedAt}>{formatTime(issue.ghUpdatedAt, now)}</time>
          </span>
          {value.refreshError ? (
            <span className="status status--failed refresh-error" role="status" data-testid="issue-refresh-error">
              <IconWarn />
              Không cập nhật được, đang thử lại…
            </span>
          ) : null}
        </p>
      </header>

      {issue.closed ? (
        <div className="notice" role="note" data-testid="issue-closed">
          <span className="status status--neutral" style={{ alignSelf: "flex-start" }}>Đã đóng</span>
          <p>Issue này đã đóng. App không tự dịch và không báo nội dung mới của issue đã đóng.</p>
        </div>
      ) : null}

      {mode === "parallel" ? (
        <div className="col-head t-label" aria-hidden="true">
          <div>Tiếng Việt</div>
          <div><span className="tag-ja">JA</span> Bản gốc tiếng Nhật</div>
        </div>
      ) : null}

      {contents.filter((c) => c.kind !== "comment").map(renderBlock)}
      {comments.length > 0 ? <h2 className="section-title t-title-section">Bình luận ({comments.length})</h2> : null}
      {comments.map(renderBlock)}
    </Shell>
  );
}
