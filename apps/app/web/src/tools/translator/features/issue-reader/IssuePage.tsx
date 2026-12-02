import { getRouteApi, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconExternal, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarActions } from "../../../../shared/ui/PageLayout.tsx";
import { PageMessage, PageMessageMuted } from "../../../../shared/ui/PageMessage.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { ContentDto } from "./api.ts";
import { ContentBlock } from "./ContentBlock.tsx";
import { defaultJaOpen } from "./content-block.ts";
import { issueLabel } from "./issue-label.ts";
import { QueuePausedNote, RelistenDone, UnlistenedNotice } from "./ListeningNotices.tsx";
import { IssueTrail } from "./IssueTrail.tsx";
import { MarkReadControl } from "./MarkReadControl.tsx";
import { useAutoMarkRead } from "./use-auto-mark-read.ts";
import { TranslateNowControl } from "./TranslateNowControl.tsx";
import { showTranslateNow, TRANSLATE_NOW_CLOSED_NOTE, TRANSLATE_NOW_ERROR_TEXT } from "./translate-now.ts";
import { useIssuePage } from "./use-issue-page.ts";
import { useRelisten } from "./use-relisten.ts";
import { useTranslateNow } from "./use-translate-now.ts";
import { useMarkIssueRead, useMarkIssueUnread } from "../unread/index.ts";
import { loadViewMode, saveViewMode, type ViewMode } from "./view-mode.ts";
import { ViewModeSwitch } from "./ViewModeSwitch.tsx";
import styles from "./IssuePage.module.css";

const route = getRouteApi("/issues/$id");

/** Component của route `/issues/$id`: `key` theo id để đổi issue thì state (chế độ mở/đóng từng khối) làm lại từ đầu. */
export function IssueRoute() {
  const { id } = route.useParams();
  return <IssuePage key={id} issueId={id} />;
}

/** Trang issue (008): tiếng Việt và tiếng Nhật song song, tự cập nhật, các trạng thái toàn trang. */
function IssuePage({ issueId }: { readonly issueId: string }) {
  const { value, retry } = useIssuePage(issueId);
  const translateNowCount = value.state === "ok" ? value.data.translateNow.count : 0;
  const translateNow = useTranslateNow(issueId, translateNowCount);
  const relisten = useRelisten(issueId);
  // "Đánh dấu chưa đọc" trong lượt xem này: không tự đánh dấu lại cho tới khi rời trang / tải lại (reset theo `key` của route).
  const [manualUnread, setManualUnread] = useState(false);
  const markRead = useMarkIssueRead();
  const markUnread = useMarkIssueUnread();
  useAutoMarkRead(issueId, value.state === "ok" ? value.data.read : null, value.state === "ok" && value.data.issue.contentsLoaded, manualUnread);
  const [mode, setMode] = useState<ViewMode>(() => loadViewMode());
  // Lựa chọn mở/đóng bản gốc theo khối ở chế độ "vi"; không lưu, reset khi đổi chế độ.
  const [jaOverride, setJaOverride] = useState<ReadonlyMap<string, boolean>>(new Map());
  const changeMode = (next: ViewMode): void => {
    setMode(next);
    setJaOverride(new Map());
    saveViewMode(next);
  };
  const layout = (topbar: ReactNode, children: ReactNode) => (
    <PageLayout topbar={topbar} data-testid="issue-page" data-view-mode={mode}>
      {children}
    </PageLayout>
  );
  const plainTrail = <IssueTrail label="Issue" />;

  if (value.state === "loading") {
    return layout(
      plainTrail,
      <div data-testid="issue-loading" aria-busy="true">
        <div className={`${styles.skelLine} ${styles.skelShort}`} />
        <div className={`${styles.skelLine} ${styles.skelLong}`} />
        <p className={`${styles.mutedText} t-meta`}>Đang tải issue…</p>
      </div>,
    );
  }
  if (value.state === "error") {
    return layout(
      plainTrail,
      <Notice variant="error" role="alert" testId="issue-load-error" title="Không tải được issue" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
        <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
      </Notice>,
    );
  }
  if (value.state === "not_found") {
    return layout(
      plainTrail,
      <PageMessage title="Không tìm thấy issue" testId="issue-not-found" action={<Link to="/">Về Inbox</Link>}>
        <p>App chưa có issue này. Có thể link đã sai, hoặc issue chưa được tải từ board.</p>
      </PageMessage>,
    );
  }
  const { issue, contents, read, queue } = value.data;
  if (!issue.contentsLoaded) {
    return layout(
      plainTrail,
      <PageMessage title="Issue chưa tải nội dung" testId="issue-not-loaded">
        <p>App mới ghi nhận issue này trên board, chưa tải title, mô tả và comment.</p>
        <PageMessageMuted>Nội dung sẽ được tải và dịch khi issue có thay đổi trên GitHub.</PageMessageMuted>
      </PageMessage>,
    );
  }

  const now = new Date();
  const titleContent = contents.find((c) => c.kind === "title");
  const viTitle = titleContent?.translation?.text ?? null;
  const comments = contents.filter((c) => c.kind === "comment");
  const label = issueLabel(issue);
  const topbar = (
    <>
      <IssueTrail label={label} />
      <TopbarActions>
        <MarkReadControl
          unread={read.unread}
          pending={markRead.isPending || markUnread.isPending}
          failed={markRead.isError || markUnread.isError}
          onMarkRead={() => {
            setManualUnread(false);
            markUnread.reset();
            markRead.mutate({ issueId, upTo: read.lastTranslatedAt });
          }}
          onMarkUnread={() => {
            setManualUnread(true);
            markRead.reset();
            markUnread.mutate({ issueId });
          }}
        />
        <ViewModeSwitch mode={mode} onChange={changeMode} />
      </TopbarActions>
    </>
  );
  const renderBlock = (c: ContentDto) => (
    <ContentBlock
      key={c.id}
      content={c}
      mode={mode}
      now={now}
      jaOpen={jaOverride.get(c.id) ?? defaultJaOpen(c)}
      onToggleJa={() => setJaOverride((prev) => new Map(prev).set(c.id, !(prev.get(c.id) ?? defaultJaOpen(c))))}
    />
  );

  return layout(
    topbar,
    <>
      <header className={styles.head}>
        <div className={styles.headMain}>
          {viTitle !== null ? (
            <>
              <h1 className="t-title-page" lang="vi" data-testid="issue-title-vi">{viTitle}</h1>
              <p className={`${styles.titleJa} t-body-ja`}>
                <JaTag />
                <span lang="ja" data-testid="issue-title-ja">{titleContent?.source}</span>
              </p>
            </>
          ) : (
            <h1 className="t-title-page" lang="ja" data-testid="issue-title-ja">{titleContent?.source ?? ""}</h1>
          )}
          <p className={`${styles.meta} t-meta`}>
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
              <StatusBadge tone="failed" role="status" data-testid="issue-refresh-error">
                <IconWarn />
                Không cập nhật được, đang thử lại…
              </StatusBadge>
            ) : null}
          </p>
        </div>
        <TranslateNowControl count={translateNowCount} pending={translateNow.pending} done={translateNow.done} onSend={translateNow.send} />
      </header>

      {translateNow.failed && !translateNow.pending ? (
        <Notice variant="error" role="alert" testId="translate-now-error">
          <p>{TRANSLATE_NOW_ERROR_TEXT}</p>
        </Notice>
      ) : null}

      {issue.closed ? (
        <Notice role="note" testId="issue-closed">
          <div>
            <StatusBadge tone="neutral">Đã đóng</StatusBadge>
          </div>
          <p>Issue này đã đóng. App không tự dịch và không báo nội dung mới của issue đã đóng.</p>
          {showTranslateNow(translateNowCount) ? <p className="t-meta">{TRANSLATE_NOW_CLOSED_NOTE}</p> : null}
        </Notice>
      ) : null}

      {!issue.listening ? (
        <UnlistenedNotice canTranslateNow={showTranslateNow(translateNowCount)} pending={relisten.pending} failed={relisten.failed} onRelisten={relisten.send} />
      ) : relisten.done ? (
        <RelistenDone />
      ) : null}

      {queue.paused && queue.waiting ? <QueuePausedNote /> : null}

      {mode === "parallel" ? (
        <div className={`${styles.colHead} t-label`} aria-hidden="true">
          <div>Tiếng Việt</div>
          <div>
            <JaTag /> Bản gốc tiếng Nhật
          </div>
        </div>
      ) : null}

      {contents.filter((c) => c.kind !== "comment").map(renderBlock)}
      {comments.length > 0 ? <h2 className={`${styles.sectionTitle} t-title-section`}>Bình luận ({comments.length})</h2> : null}
      {comments.map(renderBlock)}
    </>,
  );
}
