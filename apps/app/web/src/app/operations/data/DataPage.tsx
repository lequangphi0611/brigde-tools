import { useEffect, useRef, useState } from "react";
import { BoardScanDialog, catchingSeqs, useCatchUpWatch } from "../../../tools/translator/features/board-scan/index.ts";
import { ProjectRemoveDialog } from "../../../tools/translator/features/project-removal/index.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import ops from "../Operations.module.css";
import styles from "./Data.module.css";
import { dataCopy as copy } from "./data-copy.ts";
import { boardName, growthText, noteText, resultFor, summaryText } from "./data-logic.ts";
import { CleanupBlock } from "./CleanupBlock.tsx";
import { IdleBlock } from "./IdleBlock.tsx";
import { KindsBlock } from "./KindsBlock.tsx";
import { PausedBlock } from "./PausedBlock.tsx";
import { useBoardActions } from "./use-board-actions.ts";
import { useData } from "./use-data.ts";

/** `/admin/data` (228, 018): app đang lưu gì, phình nhanh cỡ nào, board nào không ai mở, board nào đang tạm dừng quét, và khối tự dọn dữ liệu cũ (230). */
export function DataPage() {
  const query = useData();
  const { data, refetch, isError, dataUpdatedAt } = query;
  const actions = useBoardActions(refetch, dataUpdatedAt);
  const { dialog } = actions;
  const paused = data?.boards.paused ?? [];
  useCatchUpWatch(catchingSeqs(paused), (changes) => actions.caughtUp(changes, paused));
  const title = useRef<HTMLHeadingElement>(null);
  const [focusTitle, setFocusTitle] = useState(false);

  // Nút "Thử lại" biến mất khi tải được.
  const retry = (): void => void refetch().then((r) => (r.isSuccess ? setFocusTitle(true) : undefined));
  useEffect(() => {
    if (!focusTitle || title.current === null) return;
    title.current.focus();
    setFocusTitle(false);
  }, [focusTitle]);

  return (
    // Có số liệu thì `h1` là câu chính (spec, GATE 3).
    <PageLayout topbar={<TopbarTitle heading={data === undefined}>{copy.title}</TopbarTitle>} data-testid="data-page">
      {data !== undefined ? (
        <div className={ops.page}>
          <div className={ops.head}>
            {isError ? (
              <span className={styles.stale} role="status" data-testid="data-refresh-error">
                <StatusBadge tone="failed">{copy.refreshError}</StatusBadge>
                <Button variant="ghost" onClick={retry}>
                  {copy.retry}
                </Button>
              </span>
            ) : null}
            <h1 ref={title} tabIndex={-1} className={`${styles.summary} t-title-page`} data-testid="data-summary">
              {summaryText(data)}
            </h1>
            <p className="t-body" data-testid="data-growth">
              {growthText(data)}
            </p>
            <p className={`${ops.muted} ${ops.sub} t-meta`} data-testid="data-note">
              {noteText(data)}
            </p>
          </div>
          <KindsBlock kinds={data.kinds} totalBytes={data.totalBytes} />
          <IdleBlock
            boards={data.boards}
            today={data.today}
            headingRef={actions.idleHeading}
            result={resultFor(actions.result, "idle", paused.length)}
            onPause={(board, from) => actions.open({ kind: "scan", action: "pause", board, area: "idle", scan: { state: "on", pausedAt: null } }, from)}
            onRemove={(board, from) => actions.open({ kind: "remove", board, area: "idle" }, from)}
          />
          {paused.length > 0 ? (
            <PausedBlock
              boards={paused}
              headingRef={actions.pausedHeading}
              result={resultFor(actions.result, "paused", paused.length)}
              onScan={(action, board, from) => actions.open({ kind: "scan", action, board, area: "paused", scan: board.scan }, from)}
              onRemove={(board, from) => actions.open({ kind: "remove", board, area: "paused" }, from)}
            />
          ) : null}
          <CleanupBlock />
          {dialog?.kind === "remove" ? (
            <ProjectRemoveDialog
              seq={dialog.board.seq}
              name={boardName(dialog.board)}
              role="admin"
              memberNames={dialog.board.members}
              scanState={"scan" in dialog.board ? dialog.board.scan.state : "on"}
              onClose={(refresh) => actions.close(dialog, refresh)}
              onRemoved={(removed) => actions.removed(dialog, removed)}
            />
          ) : null}
          {dialog?.kind === "scan" ? (
            <BoardScanDialog
              action={dialog.action}
              seq={dialog.board.seq}
              name={boardName(dialog.board)}
              scan={dialog.scan}
              onClose={(refresh) => actions.close(dialog, refresh)}
              onDone={(scan) => actions.scanned(dialog, scan)}
            />
          ) : null}
        </div>
      ) : isError ? (
        <Notice variant="error" role="alert" flush testId="data-error" title={copy.errorTitle} actions={<Button data-testid="data-retry" onClick={retry}>{copy.retry}</Button>}>
          <p>{copy.errorBody}</p>
        </Notice>
      ) : (
        <p className="t-meta" role="status" aria-busy="true" data-testid="data-loading">
          {copy.loading}
        </p>
      )}
    </PageLayout>
  );
}
