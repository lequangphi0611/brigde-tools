import { getRouteApi } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconPause, IconPlay, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { QueueDto, QueueJobState, QueueRowDto } from "./api.ts";
import { confirmKindOf, groupEmptyText, groupHeading, heldLine, isQueueEmpty, type RowErrorKind } from "./queue-labels.ts";
import { IssuePanel, queueSequence } from "../issue-reader/index.ts";
import { QueueRow } from "./QueueRow.tsx";
import { useQueue, useQueueActions } from "./use-queue.ts";
import styles from "./QueuePage.module.css";

const GROUP_NOTE: Readonly<Partial<Record<QueueJobState, string>>> = {
  waiting: "Theo thứ tự app sẽ dịch.",
  failed: "App sẽ dịch lại khi nội dung trên GitHub thay đổi, hoặc khi bạn bấm “Dịch lại”.",
};

/** Trang `/queue` (006b): ba nhóm job, huỷ/dừng/dịch lại, tạm dừng hàng đợi. Tự làm mới 3s. */
const route = getRouteApi("/queue");

export function QueuePage() {
  const { issue: panelIssue } = route.useSearch();
  const { value, retry } = useQueue();
  const actions = useQueueActions();
  const [confirmJobId, setConfirmJobId] = useState<number | null>(null);
  const [rowError, setRowError] = useState<{ readonly jobId: number; readonly kind: RowErrorKind } | null>(null);
  const headings = useRef<Partial<Record<QueueJobState, HTMLHeadingElement | null>>>({});
  const data = value.state === "ok" ? value.data : null;
  const now = new Date();

  const confirm = (row: QueueRowDto): void => {
    const kind = confirmKindOf(row);
    setRowError(null);
    actions.cancel.mutate(row.issueId, {
      onSuccess: () => {
        setConfirmJobId(null);
        headings.current[row.state]?.focus();
      },
      onError: () => {
        setConfirmJobId(null);
        setRowError({ jobId: row.jobId, kind });
      },
    });
  };
  const retryJob = (row: QueueRowDto): void => {
    setRowError(null);
    actions.retry.mutate(row.jobId, { onError: () => setRowError({ jobId: row.jobId, kind: "retry" }) });
  };

  const renderGroup = (group: QueueJobState, rows: readonly QueueRowDto[], footer: ReactNode = null): ReactNode => {
    const headingId = `queue-heading-${group}`;
    const List = group === "waiting" ? "ol" : "ul";
    return (
      <section aria-labelledby={headingId} className={styles.group} data-testid={`queue-${group}`}>
        <h2
          id={headingId}
          tabIndex={-1}
          className="t-title-section"
          ref={(el) => {
            headings.current[group] = el;
          }}
        >
          {groupHeading(group, rows.length)}
        </h2>
        {GROUP_NOTE[group] !== undefined ? <p className={`${styles.note} t-meta`}>{GROUP_NOTE[group]}</p> : null}
        {rows.length === 0 ? (
          <p className={`${styles.note} t-meta`}>{groupEmptyText(group)}</p>
        ) : (
          <List className={styles.rows}>
            {rows.map((row, i) => (
              <QueueRow
                key={row.jobId}
                row={row}
                now={now}
                panelCurrent={panelIssue === row.issueId}
                panelOpen={panelIssue !== undefined}
                position={group === "waiting" ? i + 1 : null}
                confirming={confirmJobId === row.jobId}
                confirmPending={actions.cancel.isPending && actions.cancel.variables === row.issueId}
                retryPending={actions.retry.isPending && actions.retry.variables === row.jobId}
                error={rowError !== null && rowError.jobId === row.jobId ? rowError.kind : null}
                onAsk={() => setConfirmJobId(confirmJobId === row.jobId ? null : row.jobId)}
                onKeep={() => setConfirmJobId(null)}
                onConfirm={() => confirm(row)}
                onRetry={() => retryJob(row)}
              />
            ))}
          </List>
        )}
        {footer}
      </section>
    );
  };

  const toggling = actions.pause.isPending || actions.resume.isPending;
  const topbar = (
    <>
      <TopbarTitle>Hàng đợi dịch</TopbarTitle>
      {data !== null ? (
        <TopbarActions>
          {data.paused ? (
            <Button variant="primary" data-testid="queue-resume" disabled={toggling} aria-busy={toggling ? "true" : undefined} onClick={() => actions.resume.mutate()}>
              <IconPlay />
              Bật lại
            </Button>
          ) : (
            <Button variant="secondary" data-testid="queue-pause" disabled={toggling} aria-busy={toggling ? "true" : undefined} onClick={() => actions.pause.mutate()}>
              <IconPause />
              Tạm dừng hàng đợi
            </Button>
          )}
        </TopbarActions>
      ) : null}
    </>
  );

  return (
    <PageLayout topbar={topbar} data-testid="queue-page">
      {value.state === "loading" ? (
        <p className={`${styles.note} t-meta`} data-testid="queue-loading" aria-busy="true">Đang tải hàng đợi…</p>
      ) : null}
      {value.state === "error" || value.state === "not_found" ? (
        <Notice variant="error" role="alert" title="Không tải được hàng đợi" testId="queue-load-error" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
          <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
        </Notice>
      ) : null}
      {data !== null ? <QueueBody data={data} refreshError={value.state === "ok" && value.refreshError} pauseFailed={(actions.pause.isError || actions.resume.isError) && !toggling} renderGroup={renderGroup} /> : null}
      {panelIssue !== undefined ? <IssuePanel issueId={panelIssue} list="/queue" sequence={data !== null ? queueSequence(data) : []} /> : null}
    </PageLayout>
  );
}

interface QueueBodyProps {
  readonly data: QueueDto;
  readonly refreshError: boolean;
  readonly pauseFailed: boolean;
  readonly renderGroup: (group: QueueJobState, rows: readonly QueueRowDto[], footer?: ReactNode) => ReactNode;
}

function QueueBody({ data, refreshError, pauseFailed, renderGroup }: QueueBodyProps) {
  const held = heldLine(data.held);
  const heldNote = (className: string | undefined) => (held !== null ? <p className={`${className} t-meta`} data-testid="queue-held">{held}</p> : null);
  return (
    <>
      {refreshError ? (
        <p>
          <StatusBadge tone="failed" role="status" data-testid="queue-refresh-error">
            <IconWarn />
            Không cập nhật được, đang thử lại…
          </StatusBadge>
        </p>
      ) : null}
      {pauseFailed ? (
        <p className={`${styles.error} t-meta`} role="status" data-testid="queue-pause-error">Không đổi được trạng thái hàng đợi, hãy thử lại.</p>
      ) : null}
      {data.paused ? (
        <Notice role="status" testId="queue-paused">
          <div>
            <StatusBadge tone="neutral">Tạm dừng</StatusBadge>
          </div>
          <p className="t-body-strong">Hàng đợi dịch đang tạm dừng. Việc dịch đã xếp hàng vẫn được giữ.</p>
          <p className="t-meta">Việc đang dịch vẫn chạy nốt. Issue mới và “Dịch ngay” vẫn được xếp hàng, chỉ chưa dịch cho tới khi bạn bấm “Bật lại”.</p>
        </Notice>
      ) : null}
      {isQueueEmpty(data) ? (
        <>
          <div className={styles.empty} data-testid="queue-empty">
            <p className="t-body-strong">Hàng đợi trống.</p>
            <p className={`${styles.note} t-meta`}>Nội dung mới hoặc đã sửa trên board sẽ được xếp vào đây để dịch.</p>
          </div>
          {heldNote(styles.note)}
        </>
      ) : (
        <>
          {renderGroup("running", data.running)}
          {renderGroup("waiting", data.waiting, heldNote(styles.held))}
          {renderGroup("failed", data.failed)}
        </>
      )}
    </>
  );
}
