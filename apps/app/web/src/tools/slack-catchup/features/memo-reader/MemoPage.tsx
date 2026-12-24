import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useViewerName } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { PageLayout, TopbarActions } from "../../../../shared/ui/PageLayout.tsx";
import { memoQueryKey } from "./api.ts";
import { DeleteMemoDialog } from "./DeleteMemoDialog.tsx";
import { setDeletedFlash } from "./deleted-flash.ts";
import { readerCopy } from "./memo-reader-copy.ts";
import { rangeOf } from "./memo-reader-logic.ts";
import { MemoView } from "./MemoView.tsx";
import { FocusFallback, ignoreRepeatedKey } from "./page-parts.tsx";
import { useDeleteMemo } from "./use-delete-memo.ts";
import { useMemoRead } from "./use-memo-queries.ts";
import styles from "./MemoReader.module.css";

const route = getRouteApi("/slack-catchup/memos/$id");

/** Đổi memo là trang mới: mục đang mở, hộp xoá không mang sang. */
export function MemoPage() {
  const { id } = route.useParams();
  return <Page key={id} id={id} />;
}

function Page({ id }: { readonly id: string }) {
  const username = useViewerName();
  const { value, retry } = useMemoRead(username, id);
  const client = useQueryClient();
  const navigate = useNavigate();
  const remove = useDeleteMemo(username, (memo) => {
    setDeletedFlash(username, rangeOf(memo));
    // Thay mục lịch sử: Back không quay lại nội dung đã xoá.
    void navigate({ to: "/slack-catchup", replace: true }).then(() => client.removeQueries({ queryKey: [...memoQueryKey, String(memo.id)] }));
  });
  const notFoundRef = useRef<HTMLHeadingElement>(null);
  const hadContent = useRef(false);
  const backRef = useRef<HTMLAnchorElement>(null);

  // Memo biến mất khi đang đọc (xoá ở tab khác): hộp xoá đang mở thì coi như xoá xong, không thì đưa focus tới câu mới.
  useEffect(() => {
    if (value.state === "ok") hadContent.current = true;
    if (value.state !== "not_found") return;
    if (remove.state !== null) remove.finish();
    else if (hadContent.current) {
      hadContent.current = false;
      notFoundRef.current?.focus();
    }
  });

  const read = value.state === "ok" ? value.data : null;
  const merge = read?.detail?.merge?.status;
  return (
    <PageLayout
      {...(read !== null ? { "data-testid": "catchup-memo-page", "data-memo-id": read.memo.id, "data-status": read.memo.status } : {})}
      {...(merge !== undefined ? { "data-merge": merge } : {})}
      topbar={
        <>
          <Link ref={backRef} to="/slack-catchup" className={`${styles.link} t-ui`} data-testid="catchup-memo-back">{readerCopy.back}</Link>
          {read !== null && read.memo.status !== "running" ? (
            <TopbarActions>
              <span onKeyDown={ignoreRepeatedKey}>
                <Button onClick={(e) => remove.open(read.memo, e.currentTarget)} data-testid="catchup-memo-delete">{readerCopy.delete}</Button>
              </span>
            </TopbarActions>
          ) : null}
        </>
      }
    >
      {read !== null ? (
        <MemoView read={read} />
      ) : value.state === "loading" ? (
        <p className={`${styles.muted} t-ui`} aria-busy="true" data-testid="catchup-memo-page-loading">{readerCopy.loading}</p>
      ) : value.state === "not_found" ? (
        <div className={styles.block} data-testid="catchup-memo-not-found">
          <h1 ref={notFoundRef} tabIndex={-1} className={`${styles.plainHeading} t-title-page`}>{readerCopy.notFoundTitle}</h1>
          <p className="t-body">{readerCopy.notFoundBody}</p>
          <Link to="/slack-catchup" className={styles.link}>{readerCopy.notFoundLink}</Link>
        </div>
      ) : (
        // Khối lỗi mất khi tải lại: nút Thử lại đang giữ focus thì đưa về link luôn còn đó.
        <FocusFallback onLost={() => queueMicrotask(() => backRef.current?.focus())}>
          <LoadError onRetry={retry} />
        </FocusFallback>
      )}
      {remove.state !== null ? <DeleteMemoDialog state={remove.state} onConfirm={() => void remove.confirm()} onClose={remove.close} /> : null}
    </PageLayout>
  );
}

function LoadError({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <div className={styles.block} role="alert" data-testid="catchup-memo-page-error">
      <h1 className={`${styles.plainHeading} t-title-page`}>{readerCopy.errorTitle}</h1>
      <p className="t-body">{readerCopy.errorBody}</p>
      <Button onClick={onRetry} data-testid="catchup-memo-page-retry">{readerCopy.retry}</Button>
    </div>
  );
}
