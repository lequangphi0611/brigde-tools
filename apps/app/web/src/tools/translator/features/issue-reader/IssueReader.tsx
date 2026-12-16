import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconExternal, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageMessage, PageMessageMuted } from "../../../../shared/ui/PageMessage.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { ContentDto } from "./api.ts";
import { ContentBlock } from "./ContentBlock.tsx";
import { defaultJaOpen } from "./content-block.ts";
import { issueLabel } from "./issue-label.ts";
import { QueuePausedNote, RelistenDone, UnlistenedNotice } from "./ListeningNotices.tsx";
import { InterestAssignedNote, InterestControl } from "./InterestControl.tsx";
import { MarkReadControl } from "./MarkReadControl.tsx";
import { errorHint } from "../../shared/error-hint.ts";
import { HintText } from "../../shared/HintText.tsx";
import { translationHintCode } from "./translation-hint.ts";
import { useAutoMarkRead } from "./use-auto-mark-read.ts";
import { TranslateNowControl } from "./TranslateNowControl.tsx";
import { showTranslateNow, TRANSLATE_NOW_AI_KEY_LINK, TRANSLATE_NOW_CLOSED_NOTE, TRANSLATE_NOW_ERROR_TEXT, translateNowNotices } from "./translate-now.ts";
import { useIssuePage } from "./use-issue-page.ts";
import { useRelisten } from "./use-relisten.ts";
import { useTranslateNow } from "./use-translate-now.ts";
import { useMarkIssueRead, useMarkIssueUnread } from "../unread/index.ts";
import { loadViewMode, saveViewMode, type ViewMode } from "./view-mode.ts";
import { ViewModeSwitch } from "./ViewModeSwitch.tsx";
import styles from "./IssueReader.module.css";

/** Các phần ruột giao cho vỏ (trang đầy đủ hoặc panel) sắp xếp: nhãn cho thanh trên, nhóm điều khiển, thân trang. */
export interface IssueFrameParts {
  /** `repo#number`, hoặc "Issue" khi chưa có dữ liệu. */
  readonly label: string;
  /** Quan tâm (106, khi đã khớp) + đánh dấu đã đọc/chưa đọc + chế độ hiển thị; null khi chưa có dữ liệu (loading, lỗi, không tìm thấy, chưa tải). */
  readonly controls: ReactNode;
  readonly mode: ViewMode;
  /** Thân trang, đã bọc gốc ruột (`container-type: inline-size`). */
  readonly children: ReactNode;
}

interface IssueReaderProps {
  readonly issueId: string;
  /** Vỏ nhận các phần của ruột và dựng bố cục (PageLayout hoặc hộp thoại). */
  readonly frame: (parts: IssueFrameParts) => ReactNode;
  /** Nút trong `issue-not-found`: mặc định "Về Inbox". */
  readonly notFoundAction?: ReactNode;
}

/** Ruột trang issue (008): tiếng Việt và tiếng Nhật song song, tự cập nhật, các trạng thái. Không biết vỏ nào bao quanh. */
export function IssueReader({ issueId, frame, notFoundAction }: IssueReaderProps) {
  const isAdmin = useIsAdmin();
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
  const layout = (label: string, controls: ReactNode, children: ReactNode) =>
    frame({ label, controls, mode, children: <div className={styles.reader}>{children}</div> });

  if (value.state === "loading") {
    return layout(
      "Issue",
      null,
      <div data-testid="issue-loading" aria-busy="true">
        <div className={`${styles.skelLine} ${styles.skelShort}`} />
        <div className={`${styles.skelLine} ${styles.skelLong}`} />
        <p className={`${styles.mutedText} t-meta`}>Đang tải issue…</p>
      </div>,
    );
  }
  if (value.state === "error") {
    return layout(
      "Issue",
      null,
      <Notice variant="error" role="alert" testId="issue-load-error" title="Không tải được issue" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
        <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
      </Notice>,
    );
  }
  if (value.state === "not_found") {
    return layout(
      "Issue",
      null,
      <PageMessage title="Không tìm thấy issue" testId="issue-not-found" action={notFoundAction ?? <Link to="/">Về Inbox</Link>}>
        <p>App chưa có issue này. Có thể link đã sai, hoặc issue chưa được tải từ board.</p>
      </PageMessage>,
    );
  }
  const { issue, contents, read, queue, interest } = value.data;
  if (!issue.contentsLoaded) {
    return layout(
      "Issue",
      null,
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
  const controls = (
    <>
      {/* 106: nút Quan tâm đầu thanh (chỉ khi đã khớp GitHub login); lỗi và trạng thái gửi gắn theo issue (`key`). */}
      <InterestControl key={issueId} issueId={issueId} interest={interest} />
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
    </>
  );
  // 116 UI-1: mọi Notice về Dịch ngay / key ở một chỗ dưới đầu trang (member như admin; key-problem chỉ server trả cho người yêu cầu).
  const notices = translateNowNotices({
    count: translateNowCount,
    pending: translateNow.pending,
    failed: translateNow.failed,
    aiReason: translateNow.aiReason,
    keyProblem: value.data.translateNow.requesterKeyProblem ?? null,
  });
  const hintCode = translationHintCode(isAdmin, contents);
  const hintText = errorHint(hintCode);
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
    label,
    controls,
    <>
      <header className={styles.head}>
        <div className={styles.headMain}>
          {viTitle !== null ? (
            <>
              <h1 id="issue-panel-title" className="t-title-page" lang="vi" data-testid="issue-title-vi">{viTitle}</h1>
              <p className={`${styles.titleJa} t-body-ja`}>
                <JaTag />
                <span lang="ja" data-testid="issue-title-ja">{titleContent?.source}</span>
              </p>
            </>
          ) : (
            <h1 id="issue-panel-title" className="t-title-page" lang="ja" data-testid="issue-title-ja">{titleContent?.source ?? ""}</h1>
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
          <InterestAssignedNote interest={interest} />
        </div>
        <TranslateNowControl count={translateNowCount} pending={translateNow.pending} done={translateNow.done} onSend={translateNow.send} />
      </header>

      {notices.error ? (
        <Notice variant="error" role="alert" testId="translate-now-error">
          <p>{TRANSLATE_NOW_ERROR_TEXT}</p>
        </Notice>
      ) : null}

      {notices.ai !== null ? (
        <Notice
          variant="warning"
          role="alert"
          testId="translate-now-ai-notice"
          data-reason={notices.ai.reason}
          title={notices.ai.title}
          {...(notices.ai.keyLink
            ? {
                actions: (
                  <Link to="/account/ai-key" className={`${styles.keyLink} t-ui`} data-testid="translate-now-ai-key-link">
                    {TRANSLATE_NOW_AI_KEY_LINK}
                  </Link>
                ),
              }
            : {})}
        >
          <p>{notices.ai.body}</p>
        </Notice>
      ) : null}

      {notices.keyProblem !== null ? (
        <Notice
          variant="warning"
          role="note"
          testId="translate-now-key-problem"
          data-reason={notices.keyProblem.reason}
          title={notices.keyProblem.title}
          {...(notices.keyProblem.keyLink
            ? {
                actions: (
                  <Link to="/account/ai-key" className={`${styles.keyLink} t-ui`} data-testid="translate-now-key-problem-link">
                    {TRANSLATE_NOW_AI_KEY_LINK}
                  </Link>
                ),
              }
            : {})}
        >
          <p>{notices.keyProblem.body}</p>
        </Notice>
      ) : null}

      {hintCode !== null && hintText !== null ? (
        <Notice role="note" title="Cách khắc phục lỗi dịch" testId="translation-error-hint" data-error-code={hintCode}>
          <p>
            <HintText text={hintText} />
          </p>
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
