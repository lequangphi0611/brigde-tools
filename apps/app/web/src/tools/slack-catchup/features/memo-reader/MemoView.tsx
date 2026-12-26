import { Link } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { dayCount, formatCount, vnDateTime } from "../../shared/format.ts";
import { memoStatusLabel } from "../../shared/memo-labels.ts";
import { resultCopy, resultView } from "../../shared/memo-result.ts";
import { ChannelLine } from "./ChannelLine.tsx";
import { ByChannelSection, CoverageSection, DroppedSection, MentionsSection, UnreadChannels, type Disclosure } from "./MemoAppendix.tsx";
import { GroupSection } from "./MemoGroups.tsx";
import { coverageCopy, readerCopy } from "./memo-reader-copy.ts";
import {
  contentView,
  coverageSentence,
  coverageView,
  mentionsView,
  messagesReadByAi,
  pageKind,
  rangeOf,
  type MemoDetail,
  type MemoRead,
} from "./memo-reader-logic.ts";
import { FocusFallback, jumpTo } from "./page-parts.tsx";
import type { Memo } from "../../shared/memo.ts";
import { useActiveSection } from "./use-active-section.ts";
import styles from "./MemoReader.module.css";

const TITLE_ID = "memo-title";

/** Đầu trang rồi nội dung. Gắn `key` theo id ở trang: mục đang mở sống qua mọi lần tải lại. */
export function MemoView({ read }: { readonly read: MemoRead }) {
  const { memo, detail } = read;
  const kind = pageKind(read);
  const status = memoStatusLabel(memo.status, memo.reason, memo.ai.calls);
  const created = vnDateTime(memo.createdAt);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const focusTitle = (): void => queueMicrotask(() => titleRef.current?.focus());
  // Đảo trạng thái mặc định của từng phần gập.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const disclosure: Disclosure = {
    isOpen: (key, byDefault = false) => toggled.has(key) !== byDefault,
    toggle: (key) =>
      setToggled((current) => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  };

  return (
    <div className={styles.reader}>
      <header className={styles.header}>
        <div className={styles.head}>
          <h1 id={TITLE_ID} ref={titleRef} tabIndex={-1} className={`${styles.plainHeading} t-title-page`}>{readerCopy.title(rangeOf(memo))}</h1>
          <span role="status">
            <StatusBadge tone={status.tone} data-testid="catchup-reader-status">{status.label}</StatusBadge>
          </span>
        </div>
        <ChannelLine memo={memo} testId="catchup-reader-channels" />
        {created !== null ? <p className={`${styles.muted} t-meta`}>{readerCopy.created(dayCount(memo.from, memo.to), created.time, created.date)}</p> : null}
      </header>
      {kind === "content" && detail !== null ? (
        <Content memo={memo} detail={detail} disclosure={disclosure} />
      ) : (
        // Đổi trạng thái là khối mới: khối cũ đang giữ focus thì đưa về tiêu đề.
        <FocusFallback key={memo.status} onLost={focusTitle}>
          <Empty memo={memo} detail={detail} disclosure={disclosure} />
        </FocusFallback>
      )}
    </div>
  );
}

const channelsLink = (
  <p className="t-ui">
    <Link to="/slack-catchup/channels" className={styles.link}>{readerCopy.openChannels}</Link>
  </p>
);

/** Câu kết quả của memo, cùng câu với khung memo (176). */
function ResultNotice({ memo, children }: { readonly memo: Memo; readonly children?: ReactNode }) {
  const view = resultView(memo, { canRerun: false });
  if (view === null) return null;
  return (
    <Notice
      variant={view.variant === "plain" ? "default" : view.variant}
      flush
      testId="catchup-reader-result"
      data-status={memo.status}
      {...(memo.reason !== null ? { "data-reason": memo.reason } : {})}
      {...(view.title !== null ? { title: view.title } : {})}
    >
      {view.lines.map((line) => (
        <p key={line.message} className="t-ui">
          {line.message}
          {line.keyLink ? (
            <>
              {" "}
              <Link to="/account/ai-key" className={styles.link}>{resultCopy.keyLink}</Link>
            </>
          ) : null}
        </p>
      ))}
      {children}
    </Notice>
  );
}

/** Memo không có nội dung: nói vì sao và đi tiếp thế nào (AC-17). */
function Empty({ memo, detail, disclosure }: { readonly memo: Memo; readonly detail: MemoDetail | null; readonly disclosure: Disclosure }) {
  if (memo.status === "running") {
    return (
      <div className={styles.stack}>
        <Notice flush testId="catchup-reader-result" data-status={memo.status} title={readerCopy.runningTitle}>
          <p className="t-ui">{readerCopy.runningBody}</p>
          {channelsLink}
        </Notice>
        <p className={`${styles.muted} t-meta`} data-testid="catchup-memo-delete-blocked">{readerCopy.stillRunning}</p>
      </div>
    );
  }
  // `done` không gọi AI mà vẫn có chỗ sót (tin không có chữ, thread chưa đọc): độ phủ là chỗ duy nhất thấy chúng (AC-22).
  const channels = memo.status === "done" && detail !== null ? coverageView(memo, detail) : [];
  const coverage = channels.some((c) => c.gapCount > 0) ? channels : null;
  return (
    <div className={styles.stack}>
      <ResultNotice memo={memo}>
        {memo.status === "failed" || memo.status === "interrupted" ? <p className="t-ui">{readerCopy.createAgain}</p> : null}
        {channelsLink}
      </ResultNotice>
      {memo.status === "done" ? null : <UnreadChannels memo={memo} />}
      {coverage !== null ? <CoverageSection channels={coverage} mergeDiscarded={0} disclosure={disclosure} openEmptyThreads={false} memoTo={memo.to} /> : null}
    </div>
  );
}

function Content({ memo, detail, disclosure }: { readonly memo: Memo; readonly detail: MemoDetail; readonly disclosure: Disclosure }) {
  const content = contentView(memo, detail);
  const mentions = mentionsView(memo, detail);
  const coverage = coverageView(memo, detail);
  const sentence = coverageSentence(memo, detail, coverage);
  const none = content.mode === "none";
  const unmerged = content.mode === "unmerged";
  const readByAi = messagesReadByAi(detail);
  const hasSomething = mentions.total > 0 || detail.coverage.some((c) => (c.summary?.threadsWithoutPoints.length ?? 0) + (c.summary?.threadsUnjudged.length ?? 0) > 0);
  const unmergedLine = unmerged ? <p className="t-ui" data-testid="catchup-reader-unmerged">{readerCopy.unmerged}</p> : null;

  const toc = [
    ...content.groups.map((g) => ({ id: `memo-group-${g.group}`, label: readerCopy.groups[g.group], count: g.items.length })),
    ...(content.dropped.length > 0 ? [{ id: "memo-dropped", label: readerCopy.droppedTitle, count: content.dropped.length }] : []),
    { id: "memo-mentions", label: readerCopy.mentionsTitle, count: mentions.total },
    { id: "memo-coverage", label: coverageCopy.title, count: coverage.length },
    ...(content.byChannel.length > 0 ? [{ id: "memo-by-channel", label: readerCopy.byChannelTitle, count: content.byChannel.reduce((n, c) => n + c.points.length, 0) }] : []),
  ];

  const active = useActiveSection(toc.map((entry) => entry.id));

  return (
    <div className={styles.grid}>
      <nav className={styles.toc} aria-label={readerCopy.toc} data-testid="catchup-toc">
        <p className={`${styles.muted} t-meta`}>{readerCopy.toc}</p>
        <ul className={styles.tocList}>
          {toc.map((entry) => (
            <li key={entry.id}>
              <button type="button" className={`${styles.tocItem} t-ui`} aria-current={active === entry.id ? "true" : undefined} onClick={() => jumpTo(entry.id)}>
                <span>{entry.label}</span> <span className={styles.tocCount}>{entry.count}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className={styles.column}>
        {memo.status === "partial" ? <ResultNotice memo={memo}>{unmergedLine}</ResultNotice> : unmergedLine}
        <div className={styles.coverage} data-gaps={sentence.gaps}>
          <div className={styles.coverageLine}>
            <p className="t-body-strong" data-testid="catchup-coverage-summary" data-gaps={sentence.gaps}>{sentence.text}</p>
            <Button variant="ghost" flush="start" onClick={() => jumpTo("memo-coverage")} data-testid="catchup-coverage-link">{readerCopy.coverageLink}</Button>
          </div>
          <p className={`${styles.muted} t-meta`} data-testid="catchup-ai-caveat">{readerCopy.caveat}</p>
        </div>

        {none && readByAi > 0 ? (
          <Notice flush testId="catchup-memo-no-points" title={readerCopy.noPointsTitle}>
            <p className="t-ui">{readerCopy.noPointsBody(formatCount(readByAi), hasSomething)}</p>
          </Notice>
        ) : null}
        {content.groups.map((g) => (
          <GroupSection
            key={g.group}
            group={g.group}
            items={g.items}
            unsorted={g.group === "waiting_on_me" ? content.unsorted : []}
            uncoveredMentions={g.group === "waiting_on_me" ? mentions.uncoveredCount : 0}
            memoTo={memo.to}
            disclosure={disclosure}
          />
        ))}

        {content.dropped.length > 0 ? <DroppedSection points={content.dropped} memoTo={memo.to} /> : null}
        <MentionsSection mentions={mentions} hasPoints={!none} memoTo={memo.to} disclosure={disclosure} />
        <CoverageSection channels={coverage} mergeDiscarded={detail.merge?.discardedItems ?? 0} disclosure={disclosure} openEmptyThreads={none} memoTo={memo.to} />
        {content.byChannel.length > 0 ? <ByChannelSection channels={content.byChannel} memoTo={memo.to} disclosure={disclosure} /> : null}
      </div>
    </div>
  );
}
