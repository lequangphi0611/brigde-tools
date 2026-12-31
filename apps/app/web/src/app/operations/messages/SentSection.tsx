import { useEffect, useRef, useState, type Ref } from "react";
import { formatTime } from "../../../shared/lib/format-time.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { IconWarn } from "../../../shared/ui/Icons.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { tools as registry } from "../../tool-registry.ts";
import { toolDisplayName } from "../../admin/invites/invite-logic.ts";
import type { About, PersonDto, SentMessageDto } from "./api.ts";
import { composeCopy, sentCopy as copy } from "./message-copy.ts";
import { ReadersDialog } from "./ReadersDialog.tsx";
import { RecallDialog, RecallDoneDialog } from "./RecallDialogs.tsx";
import { correctionAbout, recalledLabel, sentByLine, summaryLine, targetLabel } from "./sent-logic.ts";
import { useApplyRecalled, useSent } from "./use-sent.ts";
import styles from "./AdminMessagesPage.module.css";

const toolName = (id: string): string => toolDisplayName(registry, id);

type OpenDialog = { readonly kind: "readers" | "recall" | "done"; readonly message: SentMessageDto };

interface SentSectionProps {
  readonly headingRef: Ref<HTMLHeadingElement>;
  /** Người gửi được lúc này (để gợi ý tin đính chính). */
  readonly sendable: readonly PersonDto[];
  readonly onCorrect: (people: readonly PersonDto[], about: About | null) => void;
}

/** Mục "Đã gửi" (223 AC-14, 233): tin của mọi admin, ai đã đọc, thu hồi. */
export function SentSection({ headingRef, sendable, onCorrect }: SentSectionProps) {
  const sent = useSent();
  const applyRecalled = useApplyRecalled();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const ref = useRef<HTMLElement>(null);
  const messages = sent.data?.pages.flatMap((p) => p.messages);

  /** Đóng hộp rồi trả focus về nút của hàng (nút "Thu hồi" mất sau khi thu hồi nên khi đó về "Ai đã đọc"). */
  const close = (id: number, button: "sent-readers" | "sent-recall"): void => {
    setOpen(null);
    setTimeout(() => {
      const row = ref.current?.querySelector(`[data-message-id="${id}"]`);
      (row?.querySelector<HTMLElement>(`[data-testid="${button}"]`) ?? row?.querySelector<HTMLElement>('[data-testid="sent-readers"]'))?.focus();
    }, 0);
  };
  /** Chỉ hộp của tin đã thu hồi mới gợi ý đính chính. */
  const correct = (people: readonly PersonDto[]): void => {
    const about = current === null ? null : correctionAbout(current);
    setOpen(null);
    onCorrect(people, about);
  };
  const recalled = (message: SentMessageDto): void => {
    applyRecalled(message);
    if (message.read > 0) setOpen({ kind: "done", message });
    else close(message.id, "sent-readers");
  };
  const current = open === null ? null : (messages?.find((m) => m.id === open.message.id) ?? open.message);

  return (
    <section ref={ref} className={styles.sent} data-testid="sent-section" aria-labelledby="sent-heading">
      <h2 ref={headingRef} id="sent-heading" tabIndex={-1} className="t-title-section">
        {copy.title}
      </h2>
      {sent.isRefetchError ? (
        <p>
          <StatusBadge tone="failed" role="status" data-testid="sent-refresh-error">
            <IconWarn />
            {copy.errorTitle}
          </StatusBadge>
        </p>
      ) : null}
      {messages === undefined ? (
        sent.isError ? (
          <Notice variant="error" role="alert" flush testId="sent-error" title={copy.errorTitle} actions={<Button data-testid="sent-retry" onClick={() => void sent.refetch()}>{copy.retry}</Button>}>
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <p className="t-meta" role="status" aria-busy="true" data-testid="sent-loading">
            {copy.loading}
          </p>
        )
      ) : messages.length === 0 ? (
        <Notice flush testId="sent-empty" title={copy.emptyTitle}>
          <p>{copy.emptyBody}</p>
        </Notice>
      ) : (
        <>
          <table className={`${styles.table} t-body`} data-testid="sent-list">
            <thead>
              <tr className="t-label">
                <th className={styles.colBody}>{copy.columns.body}</th>
                <th className={styles.colTo}>{copy.columns.to}</th>
                <th className={styles.colLevel}>{copy.columns.level}</th>
                <th className={styles.colRead}>{copy.columns.read}</th>
                <th>
                  <span className="sr-only">{copy.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {messages.map((m) => (
                <SentRow key={m.id} message={m} onReaders={() => setOpen({ kind: "readers", message: m })} onRecall={() => setOpen({ kind: "recall", message: m })} />
              ))}
            </tbody>
          </table>
          {sent.isFetchNextPageError ? (
            <p className={`${styles.error} t-meta`} role="alert" data-testid="sent-more-error">
              {copy.moreError}
            </p>
          ) : null}
          {sent.hasNextPage ? (
            <div>
              <Button data-testid="sent-more" disabled={sent.isFetchingNextPage} onClick={() => void sent.fetchNextPage()}>
                {copy.more}
              </Button>
            </div>
          ) : null}
        </>
      )}
      {current === null ? null : open!.kind === "readers" ? (
        <ReadersDialog message={current} sendable={sendable} onCorrect={correct} onClose={() => close(current.id, "sent-readers")} />
      ) : open!.kind === "recall" ? (
        <RecallDialog message={current} onDone={recalled} onClose={() => close(current.id, "sent-recall")} />
      ) : (
        <RecallDoneDialog message={open!.message} sendable={sendable} onCorrect={correct} onClose={() => close(current.id, "sent-readers")} />
      )}
    </section>
  );
}

function SentRow({ message, onReaders, onRecall }: { readonly message: SentMessageDto; readonly onReaders: () => void; readonly onRecall: () => void }) {
  const { recalled } = message;
  const level = composeCopy.levels[message.level].label;
  return (
    <tr data-testid="sent-row" data-message-id={message.id} data-recalled={recalled !== null}>
      <td>
        <SentBody body={message.body} />
        <p className={`${styles.muted} t-meta`} data-testid="sent-meta">
          {sentByLine(message, formatTime)}
        </p>
        {recalled !== null ? (
          <p>
            <StatusBadge tone="neutral" data-testid="sent-recalled">
              {recalledLabel(recalled, formatTime)}
            </StatusBadge>
          </p>
        ) : null}
        <p className={`${styles.summary} t-meta`}>{summaryLine(message, toolName)}</p>
      </td>
      <td className={styles.wide}>{targetLabel(message, toolName)}</td>
      <td className={styles.wide}>{message.level === "important" ? <StatusBadge tone="warning">{level}</StatusBadge> : level}</td>
      <td className={styles.wide} data-testid="sent-read">
        {copy.readOf(message.read, message.recipients)}
      </td>
      <td>
        <div className={styles.rowActions}>
          <Button data-testid="sent-readers" onClick={onReaders}>
            {recalled === null ? copy.unreadButton : copy.readButton}
          </Button>
          {recalled === null ? (
            <Button variant="ghost" data-testid="sent-recall" onClick={onRecall}>
              {copy.recall}
            </Button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

/** Nội dung cắt 2 dòng; "Xem hết" chỉ có khi thật sự bị cắt. */
function SentBody({ body }: { readonly body: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const observer = new ResizeObserver(() => setTruncated(el.scrollHeight > el.clientHeight + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded]);
  return (
    <>
      <p ref={ref} className={styles.body} data-testid="sent-body" data-expanded={expanded}>
        {body}
      </p>
      {truncated || expanded ? (
        <Button variant="ghost" size="compact" flush="start" data-testid="sent-body-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? copy.collapse : copy.expand}
        </Button>
      ) : null}
    </>
  );
}
