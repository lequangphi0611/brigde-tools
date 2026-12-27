import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useViewerName } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconPlus, IconTrash } from "../../../../shared/ui/Icons.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { dayCount, vnDateTime } from "../../shared/format.ts";
import { memoStatusLabel } from "../../shared/memo-labels.ts";
import { resultView } from "../../shared/memo-result.ts";
import type { Memo } from "../../shared/memo.ts";
import { useFocusRequest } from "../../shared/use-focus-request.ts";
import { ChannelLine } from "./ChannelLine.tsx";
import { DeleteMemoDialog } from "./DeleteMemoDialog.tsx";
import { clearDeletedFlash, peekDeletedFlash } from "./deleted-flash.ts";
import { listCopy, readerCopy } from "./memo-reader-copy.ts";
import { rangeOf } from "./memo-reader-logic.ts";
import { FocusFallback, ignoreRepeatedKey } from "./page-parts.tsx";
import { useDeleteMemo } from "./use-delete-memo.ts";
import { useMemoList } from "./use-memo-queries.ts";
import styles from "./MemoReader.module.css";

export function MemoListPage() {
  const username = useViewerName();
  const { value, retry } = useMemoList(username);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const focus = useFocusRequest();
  const [deleted, setDeleted] = useState(() => peekDeletedFlash(username));
  const remove = useDeleteMemo(username, (memo) => {
    setDeleted(rangeOf(memo));
    focus(titleRef);
  });

  useEffect(() => {
    if (peekDeletedFlash(username) === null) return;
    clearDeletedFlash();
    titleRef.current?.focus();
  }, [username]);

  // Memo của hộp đang mở đã mất (xoá ở tab khác): coi như xoá xong.
  useEffect(() => {
    const target = remove.state?.memo.id;
    if (target !== undefined && value.state === "ok" && !value.data.some((m) => m.id === target)) remove.finish();
  });

  // Trống thì lời mời tạo memo đầu tiên nằm giữa trang, không lặp ở đầu.
  const hasMemos = value.state === "ok" && value.data.length > 0;
  const focusTitle = (): void => queueMicrotask(() => titleRef.current?.focus());

  return (
    <PageLayout
      data-testid="catchup-memos-page"
      topbar={
        <>
          <TopbarTitle titleRef={titleRef}>{listCopy.title}</TopbarTitle>
          {hasMemos ? (
            <TopbarActions>
              <Link to="/slack-catchup/channels" className={`${styles.buttonLink} t-ui`} data-testid="catchup-memos-create">
                <IconPlus />
                {listCopy.create}
              </Link>
            </TopbarActions>
          ) : null}
        </>
      }
    >
      <div className={styles.listPage}>
        <div role="status">
          {deleted !== null ? <p className="t-ui" data-testid="catchup-memos-deleted">{listCopy.deleted(deleted)}</p> : null}
        </div>
        {value.state === "loading" ? (
          <p className={`${styles.muted} t-ui`} aria-busy="true" data-testid="catchup-memos-loading">{listCopy.loading}</p>
        ) : value.state !== "ok" ? (
          <FocusFallback onLost={focusTitle}>
            <div className={styles.block} role="alert" data-testid="catchup-memos-error">
              <h2 className={`${styles.plainHeading} t-title-section`}>{listCopy.errorTitle}</h2>
              <p className="t-body">{readerCopy.errorBody}</p>
              <Button onClick={retry} data-testid="catchup-memos-retry">{readerCopy.retry}</Button>
            </div>
          </FocusFallback>
        ) : value.data.length === 0 ? (
          <div className={styles.block} data-testid="catchup-memos-empty">
            <h2 className={`${styles.plainHeading} t-title-section`} tabIndex={-1}>{listCopy.emptyTitle}</h2>
            <p className="t-body">{listCopy.emptyBody}</p>
            <Link to="/slack-catchup/channels" className={styles.buttonLink} data-testid="catchup-memos-choose">{listCopy.choose}</Link>
          </div>
        ) : (
          <>
            <p className={`${styles.muted} t-ui`}>{listCopy.intro}</p>
            <ul className={styles.rows} data-testid="catchup-memos-list">
              {value.data.map((memo) => (
                <li key={memo.id} className={styles.row} data-testid="catchup-memos-row" data-memo-id={memo.id} data-status={memo.status}>
                  <FocusFallback onLost={focusTitle}>
                    <Row memo={memo} onDelete={(from) => remove.open(memo, from)} />
                  </FocusFallback>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {remove.state !== null ? <DeleteMemoDialog state={remove.state} onConfirm={() => void remove.confirm()} onClose={remove.close} /> : null}
    </PageLayout>
  );
}

function Row({ memo, onDelete }: { readonly memo: Memo; readonly onDelete: (from: HTMLElement) => void }) {
  const status = memoStatusLabel(memo.status, memo.reason, memo.ai.calls);
  const created = vnDateTime(memo.createdAt);
  const summary = memo.status === "done" && memo.ai.calls > 0 ? null : resultView(memo)?.summary;
  const range = rangeOf(memo);
  return (
    <div className={styles.rowBody}>
      <div className={styles.rowWhen}>
        <Link to="/slack-catchup/memos/$id" params={{ id: String(memo.id) }} className={`${styles.rowLink} t-body-strong`} data-testid="catchup-memos-open">
          {range}
        </Link>
        {created !== null ? <p className={`${styles.muted} t-meta`}>{readerCopy.created(dayCount(memo.from, memo.to), created.time, created.date)}</p> : null}
      </div>
      <div className={styles.rowMain}>
        <ChannelLine memo={memo} testId="catchup-memos-channels" />
        {summary != null ? <p className={`${styles.muted} t-ui`} data-testid="catchup-memos-summary">{summary}</p> : null}
        {memo.status === "running" ? <p className={`${styles.muted} t-meta`} data-testid="catchup-memos-delete-blocked">{listCopy.running}</p> : null}
      </div>
      <span className={styles.rowStatus}>
        <StatusBadge tone={status.tone} data-testid="catchup-memos-status">{status.label}</StatusBadge>
      </span>
      <div className={styles.rowAction} onKeyDown={ignoreRepeatedKey}>
        {memo.status !== "running" ? (
          <IconButton label={listCopy.deleteName(range)} onClick={(e) => onDelete(e.currentTarget)} data-testid="catchup-memos-delete">
            <IconTrash />
          </IconButton>
        ) : null}
      </div>
    </div>
  );
}
