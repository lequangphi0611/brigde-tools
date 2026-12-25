import { useEffect, useRef, type KeyboardEvent } from "react";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconRetry, IconStop, IconWarn, IconX } from "../../../../shared/ui/Icons.tsx";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { errorReasonLabel, issuePanelNav, PanelRowLink } from "../issue-reader/index.ts";
import { errorHint } from "../../shared/error-hint.ts";
import { HintText } from "../../shared/HintText.tsx";
import type { QueueRowDto } from "./api.ts";
import { attemptsText, confirmCopy, confirmKindOf, isRetryWaiting, keySourceLine, requesterLine, retryAtText, rowErrorText, rowLabel, rowMeta, type RowErrorKind } from "./queue-labels.ts";
import styles from "./QueueRow.module.css";

interface QueueRowProps {
  /** Dòng đang mở trong panel (027). */
  readonly panelCurrent: boolean;
  /** Panel đang mở (dòng nào cũng được): bấm title thì đổi issue bằng `replace` (112 D-3). */
  readonly panelOpen: boolean;
  readonly row: QueueRowDto;
  readonly now: Date;
  /** Số thứ tự trong nhóm chờ (từ 1); `null` ở nhóm khác. */
  readonly position: number | null;
  readonly confirming: boolean;
  readonly confirmPending: boolean;
  readonly retryPending: boolean;
  readonly error: RowErrorKind | null;
  readonly onAsk: () => void;
  readonly onKeep: () => void;
  readonly onConfirm: () => void;
  readonly onRetry: () => void;
}

function Status({ row, now }: { readonly row: QueueRowDto; readonly now: Date }) {
  if (row.state === "running") {
    if (row.cancelling) {
      return (
        <>
          <StatusBadge tone="neutral" role="status" data-testid="queue-row-cancelling">Đang dừng…</StatusBadge>
          <span className="t-meta">Đợi tiến trình Claude thoát</span>
        </>
      );
    }
    return (
      <>
        <StatusBadge tone="translating">Đang dịch</StatusBadge>
        {row.startedAt !== null ? <span className="t-meta">từ <time dateTime={row.startedAt}>{formatTime(row.startedAt, now)}</time></span> : null}
      </>
    );
  }
  if (row.state === "waiting" && !isRetryWaiting(row)) {
    return <span className="t-meta">Xếp hàng lúc <time dateTime={row.createdAt}>{formatTime(row.createdAt, now)}</time></span>;
  }
  // 192: còn tự thử lại thì là cảnh báo; chỉ job đã dừng hẳn mới là "Dịch lỗi".
  if (row.state === "waiting") {
    return (
      <>
        <StatusBadge tone="warning">
          <IconWarn />
          Sẽ thử lại ({errorReasonLabel(row.lastError)})
        </StatusBadge>
        <span className="t-meta" data-testid="queue-row-retry">
          {retryAtText(row, now)} · <code>{row.lastError}</code> · {attemptsText(row)}
        </span>
      </>
    );
  }
  return (
    <>
      <StatusBadge tone="failed">
        <IconWarn />
        Dịch lỗi ({errorReasonLabel(row.lastError)})
      </StatusBadge>
      <span className="t-meta">
        <code>{row.lastError ?? "unknown"}</code> · {attemptsText(row)}
      </span>
    </>
  );
}

/** Dòng thứ ba (116 UI-2): người yêu cầu (tên in đậm) · nguồn key của lần chạy gần nhất. */
function RequesterMeta({ row }: { readonly row: QueueRowDto }) {
  const who = requesterLine(row);
  const key = keySourceLine(row);
  return (
    <p className={`${styles.requester} t-meta`}>
      <span data-testid="queue-row-requester" data-key-rule={who.rule}>
        {who.prefix}
        {who.name !== null ? <strong className={styles.requesterName}>{who.name}</strong> : null}
      </span>
      {" · "}
      <span data-testid="queue-row-key-source" data-key-source={key.source}>
        {key.text}
      </span>
    </p>
  );
}

/** Một hàng của hàng đợi dịch: title (link), meta, trạng thái, nút icon và hộp xác nhận tại hàng (006b). */
export function QueueRow({ row, now, panelCurrent, panelOpen, position, confirming, confirmPending, retryPending, error, onAsk, onKeep, onConfirm, onRetry }: QueueRowProps) {
  const rootRef = useRef<HTMLLIElement>(null);
  
  // 121: câu hướng dẫn khoá cần tăng cho job đang chờ thử lại và job lỗi (không cho job đang chạy hay chờ tới lượt).
  const hint = row.state === "failed" || isRetryWaiting(row) ? errorHint(row.lastError) : null;
  const kind = confirmKindOf(row);
  const label = rowLabel(row);
  const copy = confirmCopy(kind, label);
  const triggerId = kind === "stop" ? "queue-stop" : "queue-cancel";
  const confirmId = `queue-confirm-${row.jobId}`;

  useEffect(() => {
    if (confirming) rootRef.current?.querySelector<HTMLButtonElement>('[data-testid="queue-confirm-no"]')?.focus();
  }, [confirming]);

  // Huỷ/dừng lỗi: hộp xác nhận đóng, trả focus về nút trigger của hàng.
  const hasError = error !== null && error !== "retry";
  useEffect(() => {
    if (hasError) rootRef.current?.querySelector<HTMLButtonElement>(`[data-testid="${triggerId}"]`)?.focus();
  }, [hasError, triggerId]);

  const keep = (): void => {
    onKeep();
    rootRef.current?.querySelector<HTMLButtonElement>(`[data-testid="${triggerId}"]`)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      keep();
    }
  };

  return (
    <li
      ref={rootRef}
      className={styles.row}
      data-testid="queue-row"
      data-issue-id={row.issueId}
      {...(panelCurrent ? { "data-panel-current": "true" } : {})}
      data-job-id={String(row.jobId)}
      data-state={row.state}
      data-numbered={position !== null ? "true" : "false"}
      data-cancelling={row.cancelling ? "true" : "false"}
    >
      {position !== null ? <span className={`${styles.pos} t-meta`} aria-hidden="true">{position}</span> : null}
      <div className={styles.main}>
        <p className={`${styles.title} t-body`}>
          {row.titleTranslation !== null ? (
            <PanelRowLink {...issuePanelNav("/queue", {}, row.issueId, { panelOpen })} panelCurrent={panelCurrent} lang="vi">{row.titleTranslation.text}</PanelRowLink>
          ) : (
            <>
              <JaTag />
              <PanelRowLink {...issuePanelNav("/queue", {}, row.issueId, { panelOpen })} panelCurrent={panelCurrent} lang="ja">{row.titleSource}</PanelRowLink>
            </>
          )}
        </p>
        <p className={`${styles.meta} t-meta`}>{rowMeta(row)}</p>
        <RequesterMeta row={row} />
      </div>
      <div className={styles.actions}>
        {row.state === "failed" ? (
          <IconButton label="Dịch lại" data-testid="queue-retry" busy={retryPending} onClick={onRetry}>
            <IconRetry size={16} />
          </IconButton>
        ) : null}
        {!row.cancelling ? (
          <IconButton label={kind === "stop" ? "Dừng" : "Huỷ"} data-testid={triggerId} aria-expanded={confirming} aria-controls={confirmId} onClick={onAsk}>
            {kind === "stop" ? <IconStop size={16} /> : <IconX size={16} />}
          </IconButton>
        ) : null}
      </div>
      <div className={styles.status}>
        <Status row={row} now={now} />
      </div>
      {hint !== null && row.lastError !== null ? (
        <p className={`${styles.hint} t-meta`} data-testid="queue-row-hint" data-error-code={row.lastError}>
          <HintText text={hint} />
        </p>
      ) : null}
      {confirming ? (
        <div className={styles.confirm} id={confirmId} role="group" aria-label={copy.title} data-testid="queue-confirm" onKeyDown={onKeyDown}>
          <p className="t-body-strong">{copy.title}</p>
          <p className="t-meta">{copy.body}</p>
          <div className={styles.confirmActions}>
            <Button variant="danger" data-testid="queue-confirm-yes" disabled={confirmPending} aria-busy={confirmPending ? "true" : undefined} onClick={onConfirm}>
              {copy.yes}
            </Button>
            <Button variant="ghost" data-testid="queue-confirm-no" onClick={keep}>
              Giữ lại
            </Button>
          </div>
        </div>
      ) : null}
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="status" data-testid="queue-row-error">{rowErrorText(error)}</p>
      ) : null}
    </li>
  );
}
