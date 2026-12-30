import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { autoLogResultQueryKey, fetchAutoLogResult } from "./day-result-api.ts";
import { UndoDialog } from "./UndoDialog.tsx";
import { targetOf, type UndoTarget } from "./undo-logic.ts";
import { takeUndoRequest, useUndoRequest } from "./undo-request.ts";
import { onUndoFinished } from "./undo-run.ts";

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
  const { data, isError } = useQuery({
    queryKey: autoLogResultQueryKey(date ?? ""),
    queryFn: ({ signal }) => fetchAutoLogResult(date ?? "", signal),
    enabled: date !== null && requested === date,
    retry: false,
  });

  useEffect(() => {
    if (date === null || requested !== date || (data === undefined && !isError)) return;
    if (takeUndoRequest(date) && data?.undo?.available === true) setTarget(targetOf(data));
  }, [requested, date, data, isError]);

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
