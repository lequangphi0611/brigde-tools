import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconExternal, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageMessage, PageMessageMuted } from "../../../../shared/ui/PageMessage.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { ContentDto } from "./api.ts";
import { CleanedNote } from "./CleanedNote.tsx";
import { PinControl } from "../inbox-pin/index.ts";
import { ContentBlock } from "./ContentBlock.tsx";
import { defaultJaOpen, repeatsHeader } from "./content-block.ts";
import { issueLabel } from "./issue-label.ts";
import type { IssueLinkComponent } from "./issue-links.tsx";
import { showSubIssues } from "./issue-relations.ts";
import { IssueParentLine, RelationsError, SubIssueBlock } from "./IssueRelations.tsx";
import { QueuePausedNote, RelistenDone, UnlistenedNotice } from "./ListeningNotices.tsx";
import { InterestAssignedNote, InterestControl } from "./InterestControl.tsx";
import { MarkReadControl } from "./MarkReadControl.tsx";
import { NotScannedNote } from "./NotScannedNote.tsx";
import { errorHint } from "../../shared/error-hint.ts";
import { HintText } from "../../shared/HintText.tsx";
import { translationHintCode } from "./translation-hint.ts";
import { useAutoMarkRead } from "./use-auto-mark-read.ts";
import { TranslateNowControl } from "./TranslateNowControl.tsx";
import { showTranslateNow, TRANSLATE_NOW_AI_KEY_LINK, TRANSLATE_NOW_CLOSED_NOTE, TRANSLATE_NOW_ERROR_TEXT, translateNowNotices } from "./translate-now.ts";
import { useIssuePage } from "./use-issue-page.ts";
import { useIssueRelations } from "./use-issue-relations.ts";
import { useRelisten } from "./use-relisten.ts";
import { useTranslateNow } from "./use-translate-now.ts";
import { registerLeaveState } from "../../../../shared/router/nav-memory.ts";
import { keptUnreadState } from "./reading-handoff.ts";
import { noteReadingUnread } from "./reading-return.ts";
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
  /** Người xem vừa bấm "Đánh dấu chưa đọc" trong lượt này: vỏ chuyển tiếp sang trang đầy đủ (192). */
  readonly keptUnread: boolean;
  /** Thân trang, đã bọc gốc ruột (`container-type: inline-size`). */
  readonly children: ReactNode;
}

interface IssueReaderProps {
  readonly issueId: string;
  /** Vỏ nhận các phần của ruột và dựng bố cục (PageLayout hoặc hộp thoại). */
  readonly frame: (parts: IssueFrameParts) => ReactNode;
  /** Nút trong `issue-not-found`: mặc định "Về Inbox". */
  readonly notFoundAction?: ReactNode;
  /** Link tới issue khác trong khối quan hệ (054b D-3): trang đầy đủ `Link` tới `/issues/$id`, panel `issuePanelNav(..., { push: true })`. */
  readonly issueLink: IssueLinkComponent;
  /** Mở ra trong lúc issue đang được giữ là chưa đọc (192): không tự đánh dấu đã đọc. */
  readonly initialKeptUnread?: boolean;
  /** Vừa bấm Ghim / Bỏ ghim trong ruột, kèm trạng thái trước lúc bấm (panel: danh sách phía sau giữ chỗ cho dòng). */
  readonly onPinToggle?: (issueId: string, wasPinned: boolean) => void;
}

/** Ruột trang issue (008): tiếng Việt và tiếng Nhật song song, tự cập nhật, các trạng thái. Không biết vỏ nào bao quanh. */
export function IssueReader({ issueId, frame, notFoundAction, issueLink, initialKeptUnread = false, onPinToggle }: IssueReaderProps) {
  const isAdmin = useIsAdmin();
  const { value, retry } = useIssuePage(issueId);
  // 054b: quan hệ cha/con tải song song với trang (query riêng); chỉ hiện ở `ok` và "chưa tải nội dung".
  const rootRef = useRef<HTMLDivElement>(null);
  const relations = useIssueRelations(issueId, rootRef);
  const translateNowCount = value.state === "ok" ? value.data.translateNow.count : 0;
  const translateNow = useTranslateNow(issueId, translateNowCount);
  const relisten = useRelisten(issueId);
  // "Đánh dấu chưa đọc" trong lượt xem này: không tự đánh dấu lại cho tới khi rời trang / tải lại (reset theo `key` của route).
  // Nhớ theo issue: j/k trong panel không đem cờ sang issue khác (issue đó vẫn tự đánh dấu đã đọc).
  const [unreadIds, setUnreadIds] = useState<ReadonlySet<string>>(() => new Set(initialKeptUnread ? [issueId] : []));
  const manualUnread = unreadIds.has(issueId);
  // Sang mục menu khác rồi quay lại thì vẫn giữ.
  const heldIds = useRef(unreadIds);
  const keepUnread = (keep: boolean): void => {
    const next = new Set(heldIds.current);
    if (keep) next.add(issueId);
    else next.delete(issueId);
    heldIds.current = next;
    setUnreadIds(next);
  };
  useEffect(() => registerLeaveState(() => keptUnreadState(heldIds.current.has(issueId))), [issueId]);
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
    frame({
      label,
      controls,
      mode,
      keptUnread: manualUnread,
      children: (
        <div ref={rootRef} className={styles.reader}>
          {children}
        </div>
      ),
    });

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
      <Notice variant="error" role="alert" testId="issue-load-error" title="Không tải được issue" actions={
          <Button
            variant="primary"
            onClick={() => {
              retry();
              // 054b UI-6: lỗi chặn cả trang lẫn quan hệ (vd. mất kết nối) thì thử lại cả hai, không kẹt dòng lỗi của khối.
              relations.retryIfFailed();
            }}
          >
            Thử lại
          </Button>
        }
      >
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
  // 054b UI-1, UI-2, UI-6: dòng cha, khối sub-issue, hoặc dòng lỗi của query quan hệ (không gì khi đang tải / 404 / không quan hệ).
  const rel = relations.view;
  const parentLine = (beforeMessage: boolean) =>
    rel !== null && rel.parent !== null ? (
      <IssueParentLine parent={rel.parent} viewedRepo={issue.repo} IssueLink={issueLink} linkRef={relations.parentLinkRef} beforeMessage={beforeMessage} />
    ) : null;
  const subIssueBlock = (afterMessage: boolean) =>
    rel !== null && rel.subIssues !== null && showSubIssues(rel) ? (
      <SubIssueBlock subIssues={rel.subIssues} viewedRepo={issue.repo} IssueLink={issueLink} headingRef={relations.headingRef} afterMessage={afterMessage} />
    ) : relations.showError ? (
      <RelationsError retrying={relations.retrying} onRetry={relations.onRetry} afterMessage={afterMessage} />
    ) : null;
  // 230: issue đã dọn vẫn có `contentsLoaded: true`, nên xét `contentsCleanedAt` trước.
  const cleanedAt = issue.contentsCleanedAt ?? null;
  if (cleanedAt === null && !issue.contentsLoaded) {
    return layout(
      "Issue",
      null,
      <>
        {parentLine(true)}
        <PageMessage title="Issue chưa tải nội dung" testId="issue-not-loaded">
          <p>App mới ghi nhận issue này trên board, chưa tải title, mô tả và comment.</p>
          <PageMessageMuted>Nội dung sẽ được tải và dịch khi issue có thay đổi trên GitHub.</PageMessageMuted>
        </PageMessage>
        {subIssueBlock(true)}
      </>,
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
      {issue.number !== null ? <PinControl key={`pin-${issueId}`} issueId={issueId} issueNumber={issue.number} {...(onPinToggle ? { onToggle: onPinToggle } : {})} /> : null}
      <MarkReadControl
        unread={read.unread}
        pending={markRead.isPending || markUnread.isPending}
        failed={markRead.isError || markUnread.isError}
        onMarkRead={() => {
          keepUnread(false);
          noteReadingUnread(issueId, false);
          markUnread.reset();
          markRead.mutate({ issueId, upTo: read.lastTranslatedAt });
        }}
        onMarkUnread={() => {
          keepUnread(true);
          noteReadingUnread(issueId, true);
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
      <div className={styles.head}>
        <div className={styles.headMain}>
          {parentLine(false)}
          {viTitle !== null ? (
            <>
              <h1 id="issue-panel-title" tabIndex={-1} className="t-title-page" lang="vi" data-testid="issue-title-vi">{viTitle}</h1>
              <p className={`${styles.titleJa} t-body-ja`}>
                <JaTag />
                <span lang="ja" data-testid="issue-title-ja">{titleContent?.source}</span>
              </p>
            </>
          ) : (
            <h1 id="issue-panel-title" tabIndex={-1} className="t-title-page" lang="ja" data-testid="issue-title-ja">{titleContent?.source ?? ""}</h1>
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
        {cleanedAt === null ? <TranslateNowControl count={translateNowCount} pending={translateNow.pending} done={translateNow.done} onSend={translateNow.send} /> : null}
      </div>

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

      <CleanedNote key={issueId} issueId={issueId} cleanedAt={cleanedAt} closed={issue.closed} url={issue.url} translateCount={translateNowCount} />

      {issue.closed && cleanedAt === null ? (
        <Notice role="note" testId="issue-closed">
          <div>
            <StatusBadge tone="neutral">Đã đóng</StatusBadge>
          </div>
          <p>Issue này đã đóng. App không tự dịch và không báo nội dung mới của issue đã đóng.</p>
          {showTranslateNow(translateNowCount) ? <p className="t-meta">{TRANSLATE_NOW_CLOSED_NOTE}</p> : null}
        </Notice>
      ) : null}

      {cleanedAt === null && typeof issue.notScannedSince === "string" ? <NotScannedNote key={issueId} issueId={issueId} since={issue.notScannedSince} ghUpdatedAt={issue.ghUpdatedAt} /> : null}

      {!issue.listening ? (
        <UnlistenedNotice canTranslateNow={cleanedAt === null && showTranslateNow(translateNowCount)} pending={relisten.pending} failed={relisten.failed} onRelisten={relisten.send} />
      ) : relisten.done ? (
        <RelistenDone />
      ) : null}

      {queue.paused && queue.waiting ? <QueuePausedNote /> : null}

      {mode === "parallel" && cleanedAt === null ? (
        <div className={`${styles.colHead} t-label`} aria-hidden="true">
          <div>Tiếng Việt</div>
          <div>
            <JaTag /> Bản gốc tiếng Nhật
          </div>
        </div>
      ) : null}

      {contents.filter((c) => c.kind !== "comment" && !repeatsHeader(c)).map(renderBlock)}
      {subIssueBlock(false)}
      {comments.length > 0 ? <h2 className={`${styles.sectionTitle} t-title-section`}>Bình luận ({comments.length})</h2> : null}
      {comments.map(renderBlock)}
    </>,
  );
}
