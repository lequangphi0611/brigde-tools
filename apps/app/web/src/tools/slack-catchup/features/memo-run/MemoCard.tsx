import { Link } from "@tanstack/react-router";
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { channelTitle, periodLine, vnDateTime } from "../../shared/format.ts";
import { memoStatusLabel } from "../../shared/memo-labels.ts";
import { memoCopy } from "./memo-run-copy.ts";
import { canRerun, channelRead, resultView, usageLines, type Memo, type MemoProgress, type ResultView } from "./memo-run-logic.ts";
import { readSeenMemo, writeSeenMemo } from "./seen-memo.ts";
import styles from "./MemoRun.module.css";

export type RerunBlock = keyof typeof memoCopy.rerunBlocked;

interface MemoCardProps {
  readonly memo: Memo;
  readonly headingRef: RefObject<HTMLHeadingElement>;
  /** `null`: chạy lại được. */
  readonly rerunBlock: RerunBlock | null;
  readonly onRerun: (opener: HTMLElement) => void;
  readonly onCancel: (opener: HTMLElement) => void;
  /** Nút "Huỷ memo" biến mất đúng lúc đang giữ focus. */
  readonly onFocusLost: () => void;
}

/** Khung "Memo gần nhất". Gắn `key={memo.id}`: dạng thu gọn chỉ quyết một lần cho mỗi memo trong một lần mở trang. */
export function MemoCard({ memo, headingRef, rerunBlock, onRerun, onCancel, onFocusLost }: MemoCardProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;
  const blockId = `${id}-block`;
  const running = memo.status === "running";
  const [compactChoice, setCompact] = useState(() => !running && readSeenMemo() === memo.id);
  const compact = !running && compactChoice;
  const status = memoStatusLabel(memo.status, memo.reason, memo.ai.calls);
  const started = vnDateTime(memo.createdAt);
  const result = resultView(memo);
  const usage = usageLines(memo);
  const rerunnable = canRerun(memo);
  const impossible = rerunnable && memo.channels.every((c) => c.workspaceRemoved);
  const detailed = !compact && memo.channels.some((c) => channelRead(c) !== null);
  // Chỉ khi có gì để đọc (177 AC-10): `done` có gọi AI, hoặc `partial`.
  const readable = (memo.status === "done" && memo.ai.calls > 0) || memo.status === "partial";

  // Kết quả đã hiện ra lúc trang đang được nhìn thì lần mở sau thu gọn.
  useEffect(() => {
    if (running) return;
    const record = (): void => {
      if (document.visibilityState === "visible") writeSeenMemo(memo.id);
    };
    record();
    document.addEventListener("visibilitychange", record);
    return () => document.removeEventListener("visibilitychange", record);
  }, [running, memo.id]);

  return (
    <section
      className={`${styles.card} ${compact ? styles.compact : ""}`}
      aria-labelledby={titleId}
      data-testid="catchup-memo"
      data-status={memo.status}
      data-compact={compact}
      {...(memo.reason !== null ? { "data-reason": memo.reason } : {})}
    >
      <div className={styles.cardHead}>
        <h2 id={titleId} ref={headingRef} tabIndex={-1} className={`${styles.heading} ${compact ? "t-body-strong" : "t-title-section"}`}>{memoCopy.title}</h2>
        <StatusBadge tone={status.tone} data-testid="catchup-memo-status">{status.label}</StatusBadge>
        {running ? null : (
          <span className={styles.headAction}>
            <Button variant="ghost" flush="end" aria-expanded={!compact} aria-controls={bodyId} onClick={() => setCompact(!compact)} data-testid="catchup-memo-toggle">
              {compact ? memoCopy.expand : memoCopy.collapse}
            </Button>
          </span>
        )}
      </div>
      <p className={`${styles.muted} t-meta`}>
        <span data-testid="catchup-memo-range">{periodLine(memo.from, memo.to)}</span>
        {started !== null ? (
          <>
            {" · "}
            <span data-testid="catchup-memo-started">{memoCopy.started(started.time, started.date)}</span>
          </>
        ) : null}
      </p>
      <div id={bodyId} className={styles.cardBody}>
        {running ? <Running memo={memo} progress={memo.progress} /> : null}
        <div role="status">
          {result === null ? null : compact ? (
            <p className="t-ui" data-testid="catchup-memo-summary">{result.summary}</p>
          ) : (
            <Result view={result} />
          )}
        </div>
        <ul className={detailed ? styles.plainList : styles.inlineList}>
          {memo.channels.map((c) => {
            const problem = channelRead(c);
            return (
              <li
                key={`${c.workspaceId}:${c.channelId}`}
                className={`${styles.wrap} t-meta`}
                data-testid="catchup-memo-channel"
                data-workspace-id={c.workspaceId}
                data-channel-id={c.channelId}
                {...(c.read !== null ? { "data-read": c.read } : {})}
              >
                {`${channelTitle(c)} · ${c.workspaceName}`}
                {detailed && c.read !== null ? (
                  problem === null ? (
                    <span className={styles.muted}>{` · ${memoCopy.readOk}`}</span>
                  ) : (
                    <>
                      <span className={styles.warnText}>{` · ${memoCopy.readFailed}`}</span>
                      <span className={styles.problem} data-testid="catchup-memo-channel-problem">
                        {problem.message}
                        {problem.connect ? (
                          <>
                            {" "}
                            <Link to="/slack-catchup/connections" className={styles.link} data-testid="catchup-memo-connect">{memoCopy.connect}</Link>
                          </>
                        ) : null}
                      </span>
                    </>
                  )
                ) : null}
              </li>
            );
          })}
        </ul>
        {!compact && usage.length > 0 ? <p className={`${styles.muted} t-meta`} data-testid="catchup-memo-usage">{usage.join(" ")}</p> : null}
      </div>
      {running ? (
        <div className={styles.actions}>
          <CancelButton onCancel={onCancel} onFocusLost={onFocusLost} />
        </div>
      ) : null}
      {impossible ? <p className="t-meta" data-testid="catchup-memo-rerun-impossible">{memoCopy.rerunImpossible}</p> : null}
      {readable || (rerunnable && !impossible) ? (
        <div className={styles.actions}>
          {readable ? (
            <Link to="/slack-catchup/memos/$id" params={{ id: String(memo.id) }} className={styles.readLink} data-testid="catchup-memo-read">
              {memoCopy.read}
            </Link>
          ) : null}
          {rerunnable && !impossible ? (
            <>
              <Button
                disabled={rerunBlock !== null}
                aria-describedby={rerunBlock !== null ? blockId : undefined}
                onClick={(e) => onRerun(e.currentTarget)}
                data-testid="catchup-memo-rerun"
              >
                {memoCopy.rerun}
              </Button>
              {rerunBlock !== null ? (
                <p id={blockId} className={`${styles.muted} t-meta`} data-testid="catchup-memo-rerun-blocked" data-reason={rerunBlock}>
                  {memoCopy.rerunBlocked[rerunBlock]}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function CancelButton({ onCancel, onFocusLost }: Pick<MemoCardProps, "onCancel" | "onFocusLost">) {
  const ref = useRef<HTMLSpanElement>(null);
  const lost = useRef(onFocusLost);
  lost.current = onFocusLost;
  // Cleanup của layout effect chạy trước khi nút bị gỡ khỏi DOM, nên còn biết nó có đang giữ focus không.
  useLayoutEffect(() => {
    const area = ref.current;
    return () => {
      if (area?.contains(document.activeElement) === true) lost.current();
    };
  }, []);
  return (
    <span ref={ref}>
      <Button onClick={(e) => onCancel(e.currentTarget)} data-testid="catchup-memo-cancel">{memoCopy.cancel}</Button>
    </span>
  );
}

/** Đúng một bước. Số đếm đổi liên tục nên không nằm trong `role="status"`; không phần trăm, không hứa thời gian. */
function Running({ memo, progress }: { readonly memo: Memo; readonly progress: MemoProgress | null }) {
  const channel = progress?.step === "reading" ? memo.channels[Math.min(progress.done, memo.channels.length - 1)] : undefined;
  return (
    <>
      {progress !== null ? (
        <>
          <div role="status">
            <p className="t-body-strong" data-testid="catchup-memo-step" data-step={progress.step}>{memoCopy.step[progress.step]}</p>
          </div>
          <p className={`${styles.wrap} t-ui`} data-testid="catchup-memo-progress">
            {progress.step === "summarizing"
              ? memoCopy.summarizing(progress.done, progress.total)
              : progress.step === "merging"
                ? memoCopy.merging
                : channel !== undefined
                  ? memoCopy.reading(channelTitle(channel), channel.workspaceName, Math.min(progress.done + 1, progress.total), progress.total)
                  : null}
          </p>
        </>
      ) : null}
      <div role="status">
        {progress !== null && progress.waiting !== null ? (
          <Notice variant="warning" flush testId="catchup-memo-waiting" data-waiting={progress.waiting}>
            <p className="t-meta">{memoCopy.waiting[progress.waiting]}</p>
          </Notice>
        ) : null}
      </div>
      <p className={`${styles.muted} t-meta`} data-testid="catchup-memo-keeps-running">{memoCopy.keepsRunning}</p>
    </>
  );
}

function Result({ view }: { readonly view: ResultView }) {
  const lines = view.lines.map((l) => (
    <p key={l.message} className="t-ui">
      {l.message}
      {l.keyLink ? (
        <>
          {" "}
          <Link to="/account/ai-key" className={styles.link} data-testid="catchup-memo-ai-link">{memoCopy.keyLink}</Link>
        </>
      ) : null}
    </p>
  ));
  return (
    <div className={styles.result} data-testid="catchup-memo-result">
      {view.variant === "plain" ? (
        lines
      ) : (
        <Notice variant={view.variant} flush {...(view.title !== null ? { title: view.title } : {})}>{lines}</Notice>
      )}
    </div>
  );
}
