import { useMutation } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import type { BoardScanDto } from "../../shared/board-scan.ts";
import { putBoardScan } from "./api.ts";
import { scanCopy } from "./board-scan-copy.ts";
import { dialogView, type BoardScanAction, type BoardScanErrorCode } from "./board-scan-logic.ts";
import styles from "./BoardScanDialog.module.css";

interface BoardScanDialogProps {
  readonly action: BoardScanAction;
  readonly seq: number;
  /** Tên board như nơi mở hiện. */
  readonly name: string;
  /** Trạng thái quét của board lúc mở hộp. */
  readonly scan: BoardScanDto;
  /** Đóng không đổi (Huỷ, Escape). `refresh`: board đã không còn, nơi mở nên đọc lại. */
  readonly onClose: (refresh: boolean) => void;
  /** Đã đổi: nơi mở đọc lại rồi đóng hộp. Hộp giữ trạng thái đang gửi tới khi promise xong. */
  readonly onDone: (scan: BoardScanDto) => void | Promise<unknown>;
}

/** Hộp xác nhận "Tạm dừng quét" / "Quét lại" (018), chung trang Project và trang Dữ liệu. Focus đầu ở Huỷ; cha trả focus khi đóng. */
export function BoardScanDialog({ action, seq, name, scan, onClose, onDone }: BoardScanDialogProps) {
  const headingId = useId();
  const bodyId = useId();
  // Chữ theo trạng thái lúc mở: đọc lại nền không đổi câu trong hộp.
  const [view] = useState(() => dialogView(action, name, scan));
  const [error, setError] = useState<BoardScanErrorCode | null>(null);
  const inFlight = useRef(false);
  const mutation = useMutation({
    // Mất mạng thì báo lỗi ngay, không để TanStack treo hộp rồi tự gửi lại.
    networkMode: "always",
    mutationFn: async () => {
      const result = await putBoardScan(seq, action === "pause");
      if (result.kind === "ok") await onDone(result.scan);
      else setError(result.code);
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });
  const busy = mutation.isPending;
  const testId = `board-${action}`;
  const submit = (): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    mutation.mutate();
  };
  const close = (): void => {
    if (!inFlight.current) onClose(error === "project_not_found");
  };

  return (
    <Dialog
      testId={`${testId}-confirm`}
      labelledBy={headingId}
      describedBy={bodyId}
      initialFocus={[`[data-testid="${testId}-cancel"]`]}
      dismissible={!busy}
      onDismiss={close}
      busy={busy}
      data-seq={String(seq)}
    >
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{view.title}</h2>
      <div id={bodyId} className={styles.body}>
        <ul className={`${styles.lines} t-body`}>
          {view.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {view.footer !== null ? <p className="t-body">{view.footer}</p> : null}
      </div>
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid={`${testId}-error`}>{view.error(error)}</p>
      ) : null}
      <div className={styles.actions}>
        <Button variant="secondary" data-testid={`${testId}-cancel`} disabled={busy} onClick={close}>{scanCopy.cancel}</Button>
        <Button variant="primary" data-testid={`${testId}-submit`} disabled={busy} aria-busy={busy ? "true" : undefined} onClick={submit}>
          {busy ? view.submitting : view.submit}
        </Button>
      </div>
    </Dialog>
  );
}
