import { useEffect, useRef, useState } from "react";
import { UndoDialog } from "./UndoDialog.tsx";
import type { UndoTarget } from "./undo-logic.ts";
import { takeUndoRequest, useUndoRequest } from "./undo-request.ts";
import { onUndoFinished, readUndoTarget } from "./undo-run.ts";

interface UndoHostProps {
  /** Ngày của trang; `null` = chưa biết. */
  readonly date: string | null;
  readonly onSettled: () => void;
}

/** Hộp đóng: focus về nút ở dòng kết quả, hết nút thì về chính dòng đó. */
const focusAfterClose = (gone: boolean): void => {
  setTimeout(() => {
    const button = gone ? null : document.querySelector<HTMLElement>('[data-testid="worklog-day-auto-log-undo"]');
    (button ?? document.querySelector<HTMLElement>('[data-testid="worklog-day-auto-log"]'))?.focus();
  }, 0);
};

/** Mở hộp hoàn tác theo yêu cầu của nút hay banner, và giữ nó ở mức trang (207). */
export function UndoHost({ date, onSettled }: UndoHostProps) {
  const requested = useUndoRequest();
  const [target, setTarget] = useState<UndoTarget | null>(null);
  // Hộp là của một ngày: đổi ngày (Back khi hộp đang mở) thì đóng ở mọi bước. Lời gọi đang chạy tự xong và vẫn làm mới.
  if (target !== null && target.date !== date) setTarget(null);

  useEffect(() => {
    if (date === null || requested !== date) return;
    const abort = new AbortController();
    void readUndoTarget(date, abort.signal).then((found) => {
      if (found !== null) setTarget(found);
    });
    return () => abort.abort();
  }, [requested, date]);

  // Đổi ngày hay rời trang trước khi kịp mở thì bỏ yêu cầu. Đợi một nhịp: StrictMode gỡ rồi gắn lại ngay.
  const live = useRef<string | null>(null);
  useEffect(() => {
    live.current = date;
    return () => {
      live.current = null;
      if (date !== null) queueMicrotask(() => void (live.current !== date && takeUndoRequest(date)));
    };
  }, [date]);

  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => onUndoFinished(() => settled.current()), []);

  return target === null ? null : (
    <UndoDialog
      target={target}
      onClose={(gone, left) => {
        setTarget(null);
        if (!left) focusAfterClose(gone);
      }}
    />
  );
}
