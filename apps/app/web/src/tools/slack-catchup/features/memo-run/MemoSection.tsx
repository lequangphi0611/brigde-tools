import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { postCancel } from "./api.ts";
import { CancelDialog } from "./CancelDialog.tsx";
import { MemoCard, type RerunBlock } from "./MemoCard.tsx";
import { memoCopy } from "./memo-run-copy.ts";
import type { Memo } from "./memo-run-logic.ts";
import { latestKeyOf, reloadLatest, useApplyMemo } from "./use-memo-latest.ts";

interface MemoSectionProps {
  readonly username: string | null;
  readonly memo: Memo | null;
  readonly loadFailed: boolean;
  readonly onRetry: () => void;
  readonly rerunBlock: RerunBlock | null;
  readonly onRerun: (memo: Memo, opener: HTMLElement) => void;
  /** Tăng khi vừa tạo được memo: cuộn tới khung và focus tiêu đề. */
  readonly focusStamp: number;
}

interface Cancelling {
  readonly id: number;
  readonly pending: boolean;
  readonly failed: boolean;
}

/** Khung memo cùng hộp huỷ, hoặc câu báo không đọc được (AC-13, AC-21). Tín hiệu đẩy không tự chuyển focus. */
export function MemoSection({ username, memo, loadFailed, onRetry, rerunBlock, onRerun, focusStamp }: MemoSectionProps) {
  const client = useQueryClient();
  const apply = useApplyMemo(username);
  const [cancelling, setCancelling] = useState<Cancelling | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [focus, setFocus] = useState<{ readonly target: "heading" | "opener" } | null>(null);
  const seenStamp = useRef(0);

  const open = cancelling !== null && memo?.id === cancelling.id && memo.status === "running";

  useEffect(() => {
    if (focus === null) return;
    (focus.target === "opener" ? opener.current : headingRef.current)?.focus();
    setFocus(null);
  }, [focus]);

  // Memo kết thúc khi hộp đang mở: hộp tự đóng.
  useEffect(() => {
    if (cancelling !== null && !open) {
      setCancelling(null);
      setFocus({ target: "heading" });
    }
  }, [cancelling, open]);

  useEffect(() => {
    if (focusStamp === seenStamp.current || memo === null) return;
    seenStamp.current = focusStamp;
    headingRef.current?.scrollIntoView({ block: "nearest" });
    headingRef.current?.focus();
  }, [focusStamp, memo]);

  const focusHeading = useCallback(() => queueMicrotask(() => headingRef.current?.focus()), []);

  const confirm = async (id: number): Promise<void> => {
    setCancelling({ id, pending: true, failed: false });
    const outcome = await postCancel(id);
    if (outcome.kind === "cancelled") {
      await apply(outcome.memo);
      return;
    }
    await reloadLatest(client, latestKeyOf(username));
    // Hộp đã tự đóng vì memo kết thúc thì không báo lỗi nữa.
    setCancelling((current) => (current?.id !== id ? current : outcome.kind === "gone" ? null : { id, pending: false, failed: true }));
  };

  if (memo === null) {
    return loadFailed ? (
      <Notice
        variant="error"
        role="alert"
        flush
        testId="catchup-memo-error"
        title={memoCopy.errorTitle}
        actions={<Button onClick={onRetry} data-testid="catchup-memo-retry">{memoCopy.retry}</Button>}
      >
        <p>{memoCopy.errorBody}</p>
      </Notice>
    ) : null;
  }

  return (
    <>
      <MemoCard
        key={memo.id}
        memo={memo}
        headingRef={headingRef}
        rerunBlock={rerunBlock}
        onRerun={(from) => onRerun(memo, from)}
        onCancel={(from) => {
          opener.current = from;
          setCancelling({ id: memo.id, pending: false, failed: false });
        }}
        onFocusLost={focusHeading}
      />
      {cancelling !== null && open ? (
        <CancelDialog
          pending={cancelling.pending}
          failed={cancelling.failed}
          onConfirm={() => void confirm(cancelling.id)}
          onClose={() => {
            setCancelling(null);
            setFocus({ target: "opener" });
          }}
        />
      ) : null}
    </>
  );
}
