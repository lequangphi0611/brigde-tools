import { Link } from "@tanstack/react-router";
import { useId, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { channelTitle } from "../../shared/format.ts";
import { channelReadProblem } from "../../shared/memo-labels.ts";
import { resultCopy } from "../../shared/memo-result.ts";
import type { Memo } from "../../shared/memo.ts";
import { Point } from "./MemoGroups.tsx";
import { coverageCopy, readerCopy } from "./memo-reader-copy.ts";
import { channelPlace, isUnread, type ChannelCoverageView, type Content, type CoverageKind, type MentionsView, type PointView } from "./memo-reader-logic.ts";
import { Origin } from "./Origin.tsx";
import { jumpTo } from "./page-parts.tsx";
import styles from "./MemoReader.module.css";

/* Các phần sau năm nhóm: ý chưa vào memo, tin nhắc tên, đã đọc những gì, mọi ý theo channel. */

export interface Disclosure {
  readonly isOpen: (key: string, byDefault?: boolean) => boolean;
  readonly toggle: (key: string) => void;
}

function Section({ id, testId, title, count, children }: { readonly id: string; readonly testId: string; readonly title: string; readonly count?: number; readonly children: ReactNode }) {
  return (
    <section className={styles.appendix} aria-labelledby={id} data-testid={testId}>
      <div className={styles.head}>
        <h2 id={id} tabIndex={-1} className={`${styles.plainHeading} t-title-section`}>
          {title}
          {count !== undefined ? <span className={styles.muted}>{` ${count}`}</span> : null}
        </h2>
        <span className={styles.headAction}>
          <Button variant="ghost" flush="end" onClick={() => jumpTo("memo-title")} data-testid="catchup-to-top">{readerCopy.toTop}</Button>
        </span>
      </div>
      {children}
    </section>
  );
}

export function DroppedSection({ points, memoTo }: { readonly points: readonly PointView[]; readonly memoTo: string }) {
  return (
    <Section id="memo-dropped" testId="catchup-dropped" title={readerCopy.droppedTitle} count={points.length}>
      <p className={`${styles.muted} t-meta`}>{readerCopy.droppedBody}</p>
      <ul className={styles.items}>
        {points.map((point) => (
          <li key={point.code} className={styles.point} data-testid="catchup-dropped-point" data-group={point.group}>
            <Point point={point} note={readerCopy.groups[point.group]} memoTo={memoTo} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

interface MentionsSectionProps {
  readonly mentions: MentionsView;
  readonly hasPoints: boolean;
  readonly memoTo: string;
  readonly disclosure: Disclosure;
}

export function MentionsSection({ mentions, hasPoints, memoTo, disclosure }: MentionsSectionProps) {
  const listId = useId();
  const open = disclosure.isOpen("mentions-covered");
  return (
    <Section id="memo-mentions" testId="catchup-mentions" title={readerCopy.mentionsTitle} count={mentions.total}>
      {mentions.total === 0 ? (
        <p className="t-ui" data-testid="catchup-mentions-none">{readerCopy.noMention}</p>
      ) : (
        <>
          {mentions.uncoveredCount > 0 ? (
            <>
              <p className="t-ui">
                <span className="t-body-strong">{hasPoints ? readerCopy.uncovered(mentions.uncoveredCount) : readerCopy.uncoveredNoPoints(mentions.uncoveredCount)}</span>
                {hasPoints ? ` ${readerCopy.uncoveredAdvice}` : ""}
              </p>
              <MentionGrid groups={mentions.uncovered} memoTo={memoTo} />
            </>
          ) : (
            <p className="t-ui">{readerCopy.allCovered}</p>
          )}
          {mentions.coveredCount > 0 ? (
            <>
              <div>
                <Button variant="ghost" flush="start" aria-expanded={open} aria-controls={listId} onClick={() => disclosure.toggle("mentions-covered")} data-testid="catchup-mentions-covered-toggle">
                  {readerCopy.coveredToggle(mentions.coveredCount)}
                </Button>
              </div>
              <div id={listId} hidden={!open}>{open ? <MentionGrid groups={mentions.covered} memoTo={memoTo} /> : null}</div>
            </>
          ) : null}
          <p className={`${styles.muted} t-meta`}>{readerCopy.excluded}</p>
        </>
      )}
    </Section>
  );
}

function MentionGrid({ groups, memoTo }: { readonly groups: MentionsView["uncovered"]; readonly memoTo: string }) {
  return (
    <div className={styles.columns}>
      {groups.map((group) => (
        <div key={group.place}>
          <h3 className={`${styles.plainHeading} ${styles.wrap} t-meta`}>{group.place}</h3>
          <ul className={styles.plainList}>
            {group.mentions.map((m, i) => (
              <li key={i} className={`${styles.line} t-meta`} data-testid="catchup-mention" data-covered={m.covered} data-kind={m.kind}>
                <span>{`${m.kind === "tag" ? readerCopy.tagged : readerCopy.named}${m.source?.inThread === true ? `, ${readerCopy.inThread}` : ""}`}</span>
                <Origin source={m.source} channel={m.name.title} memoTo={memoTo} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Channel không đọc được của memo không có nội dung: nêu lý do từng channel. */
export function UnreadChannels({ memo }: { readonly memo: Memo }) {
  const unread = memo.channels.filter(isUnread);
  if (unread.length === 0) return null;
  return (
    <ul className={styles.items}>
      {unread.map((c) => (
        <li key={`${c.workspaceId}:${c.channelId}`}>
          <p className={`${styles.wrap} t-body-strong`}>{channelPlace(c)}</p>
          <Problem problem={channelReadProblem(c.read ?? "", c.workspaceName)} />
        </li>
      ))}
    </ul>
  );
}

function Problem({ problem }: { readonly problem: { readonly message: string; readonly connect: boolean } }) {
  return (
    <p className={`${styles.wrap} t-meta`}>
      {problem.message}
      {problem.connect ? (
        <>
          {" "}
          <Link to="/slack-catchup/connections" className={styles.link}>{resultCopy.connect}</Link>
        </>
      ) : null}
    </p>
  );
}

interface CoverageSectionProps {
  readonly channels: readonly ChannelCoverageView[];
  readonly mergeDiscarded: number;
  readonly disclosure: Disclosure;
  /** Memo không có ý nào: chi tiết của channel có thread không có ý nào mở sẵn. */
  readonly openEmptyThreads: boolean;
  readonly memoTo: string;
}

export function CoverageSection({ channels, mergeDiscarded, disclosure, openEmptyThreads, memoTo }: CoverageSectionProps) {
  return (
    <Section id="memo-coverage" testId="catchup-coverage" title={coverageCopy.title}>
      <ul className={styles.items}>
        {channels.map((c) => (
          <li
            key={`${c.channel.workspaceId}:${c.channel.channelId}`}
            className={styles.item}
            data-testid="catchup-coverage-channel"
            data-workspace-id={c.channel.workspaceId}
            data-channel-id={c.channel.channelId}
            {...(c.channel.read !== null ? { "data-read": c.channel.read } : {})}
          >
            <CoverageChannel view={c} disclosure={disclosure} byDefault={openEmptyThreads && c.info.some((k) => k.kind === "threads_without_points")} memoTo={memoTo} />
          </li>
        ))}
      </ul>
      {mergeDiscarded > 0 ? <p className="t-ui" data-testid="catchup-coverage-merge">{coverageCopy.mergeDiscarded(mergeDiscarded)}</p> : null}
    </Section>
  );
}

function CoverageChannel({ view, disclosure, byDefault, memoTo }: { readonly view: ChannelCoverageView; readonly disclosure: Disclosure; readonly byDefault: boolean; readonly memoTo: string }) {
  const detailId = useId();
  const key = `coverage:${view.label}`;
  const open = disclosure.isOpen(key, byDefault);
  return (
    <>
      <div className={styles.head}>
        <p className={`${styles.wrap} t-body-strong`}>{view.place}</p>
        {view.problem !== null ? (
          <StatusBadge tone="failed">{coverageCopy.unread}</StatusBadge>
        ) : view.gapCount > 0 ? (
          <StatusBadge tone="warning" data-testid="catchup-coverage-gaps" data-count={view.gapCount}>{coverageCopy.gaps(view.gapCount)}</StatusBadge>
        ) : view.clean ? (
          <span className={`${styles.muted} t-meta`}>{coverageCopy.clean}</span>
        ) : null}
      </div>
      {view.problem !== null ? <Problem problem={view.problem} /> : null}
      {view.line !== null ? <p className="t-meta">{view.line}</p> : null}
      {view.gaps.length + view.info.length > 0 ? (
        <>
          <div>
            <Button variant="ghost" flush="start" aria-expanded={open} aria-controls={detailId} onClick={() => disclosure.toggle(key)} data-testid="catchup-coverage-toggle">
              {coverageCopy.details}
              <span className="sr-only">{coverageCopy.detailsOf(view.place)}</span>
            </Button>
          </div>
          <div id={detailId} className={styles.detail} data-testid="catchup-coverage-detail" hidden={!open}>
            {open ? (
              <>
                <Kinds title={coverageCopy.gapTitle} kinds={view.gaps} channel={channelTitle(view.channel)} memoTo={memoTo} />
                <Kinds title={coverageCopy.infoTitle} kinds={view.info} channel={channelTitle(view.channel)} memoTo={memoTo} />
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </>
  );
}

function Kinds({ title, kinds, channel, memoTo }: { readonly title: string; readonly kinds: readonly CoverageKind[]; readonly channel: string; readonly memoTo: string }) {
  if (kinds.length === 0) return null;
  return (
    <>
      <p className={`${styles.muted} t-meta`}>{title}</p>
      <ul className={styles.plainList}>
        {kinds.map((k) => (
          <li key={k.kind} className="t-meta" data-testid="catchup-coverage-kind" data-kind={k.kind}>
            <span>{k.text}</span>
            {k.threads.length > 0 ? (
              <span className={styles.line}>
                {k.threads.map((source, i) => (
                  <Origin key={i} source={source} channel={channel} memoTo={memoTo} />
                ))}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

export function ByChannelSection({ channels, memoTo, disclosure }: { readonly channels: Content["byChannel"]; readonly memoTo: string; readonly disclosure: Disclosure }) {
  const listId = useId();
  return (
    <Section id="memo-by-channel" testId="catchup-points-by-channel" title={readerCopy.byChannelTitle} count={channels.reduce((n, c) => n + c.points.length, 0)}>
      <p className={`${styles.muted} t-meta`}>{readerCopy.byChannelBody}</p>
      <ul className={styles.items}>
        {channels.map((c) => {
          const key = `channel:${c.label}`;
          const open = disclosure.isOpen(key);
          return (
            <li key={c.label}>
              <Button variant="ghost" flush="start" aria-expanded={open} aria-controls={`${listId}-${c.label}`} onClick={() => disclosure.toggle(key)} data-testid="catchup-points-toggle">
                <span className={styles.wrap}>{c.place}</span> <span className={styles.muted}>{readerCopy.pointCount(c.points.length)}</span>
              </Button>
              <ul id={`${listId}-${c.label}`} className={styles.detail} hidden={!open}>
                {open
                  ? c.points.map((point) => (
                      <li key={point.code} className={styles.point} data-testid="catchup-point" data-group={point.group}>
                        <Point point={point} note={readerCopy.groups[point.group]} memoTo={memoTo} />
                      </li>
                    ))
                  : null}
              </ul>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
