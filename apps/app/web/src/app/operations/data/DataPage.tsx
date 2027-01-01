import { useEffect, useRef, useState } from "react";
import { ProjectRemoveDialog, type ProjectRemoved } from "../../../tools/translator/features/project-removal/index.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import ops from "../Operations.module.css";
import type { IdleBoardDto } from "./api.ts";
import styles from "./Data.module.css";
import { dataCopy as copy } from "./data-copy.ts";
import { boardName, growthText, noteText, summaryText } from "./data-logic.ts";
import { IdleBlock } from "./IdleBlock.tsx";
import { KindsBlock } from "./KindsBlock.tsx";
import { useBoardResult, useData } from "./use-data.ts";

/** `/admin/data` (228): app đang lưu gì, phình nhanh cỡ nào, và board nào không ai mở. */
export function DataPage() {
  const query = useData();
  const { data, refetch, isError } = query;
  const { result, say, clear } = useBoardResult(refetch);
  const [removing, setRemoving] = useState<IdleBoardDto | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [focusTitle, setFocusTitle] = useState(false);

  // Nút "Thử lại" biến mất khi tải được.
  const retry = (): void => void refetch().then((r) => (r.isSuccess ? setFocusTitle(true) : undefined));
  useEffect(() => {
    if (!focusTitle || title.current === null) return;
    title.current.focus();
    setFocusTitle(false);
  }, [focusTitle]);
  // Hộp đóng rồi nút đã mở nó mới nhận focus được (hộp modal làm phần còn lại inert).
  useEffect(() => {
    if (removing !== null) return;
    opener.current?.focus();
    opener.current = null;
  }, [removing]);

  const open = (board: IdleBoardDto, from: HTMLElement): void => {
    clear();
    opener.current = from;
    setRemoving(board);
  };
  const close = (refresh: boolean): void => {
    setRemoving(null);
    if (refresh) void refetch();
  };
  const removed = (board: IdleBoardDto, { purgedIssues, keptIssues }: ProjectRemoved): Promise<void> => {
    opener.current = null;
    setRemoving(null);
    return say(copy.idle.removed(boardName(board), purgedIssues, keptIssues));
  };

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
          <IdleBlock boards={data.boards} today={data.today} result={result} onRemove={open} />
          {removing !== null ? (
            <ProjectRemoveDialog seq={removing.seq} name={boardName(removing)} role="admin" memberNames={removing.members} onClose={close} onRemoved={(r) => removed(removing, r)} />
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
