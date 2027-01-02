import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { copy } from "./chat-copy.ts";
import styles from "./LogBatchDialog.module.css";
import { boardRefusal, moveFailureView, type MoveNoticeView } from "./move-day-logic.ts";
import { MoveDayPanel, type MoveLineView } from "./MoveDayPanel.tsx";
import { useMoveDraft } from "./use-move-draft.ts";

export interface BoardMoveResult {
  readonly count: number;
  readonly to: string;
  /** Cả ngày đã chuyển: bảng mở ngày đích. */
  readonly whole: boolean;
  readonly changedDates: readonly string[];
}

interface BoardMoveDialogProps {
  readonly from: string;
  readonly today: string;
  /** Các dòng đã lưu người dùng thấy lúc mở: "cả ngày" là đúng các dòng này, dòng thêm sau ở tab khác ở lại. */
  readonly lines: readonly MoveLineView[];
  readonly initialIds: readonly number[];
  /** Đọc lại nháp ngày nguồn; `null` = đọc lỗi. */
  readonly reread: () => Promise<readonly MoveLineView[] | null>;
  readonly onMoved: (result: BoardMoveResult) => void;
  /** "Tải lại nháp" sau khi mất trả lời: đọc lại các ngày rồi đóng. */
  readonly onReload: (dates: readonly string[]) => void;
  readonly onClose: () => void;
}

/** Hộp "Chuyển sang ngày khác" của bảng nháp (203). */
export function BoardMoveDialog({ from, today, lines: opened, initialIds, reread, onMoved, onReload, onClose }: BoardMoveDialogProps) {
  const titleId = useId();
  const move = useMoveDraft();
  const [lines, setLines] = useState(opened);
  const [notice, setNotice] = useState<MoveNoticeView | null>(null);
  // Ngày đích của lần mất trả lời: còn đó thì khoá nút chuyển tới khi tải lại.
  const [lostTo, setLostTo] = useState<string | null>(null);
  // Bị từ chối thì nút vừa bấm đã khoá: focus về tiêu đề.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (refusals > 0) titleRef.current?.focus();
  }, [refusals]);
  const reload = () => {
    if (lostTo !== null) onReload([from, lostTo]);
  };
  // Đóng khi còn chưa rõ đã chuyển chưa: vẫn phải đọc lại nháp.
  const close = () => (lostTo !== null ? reload() : onClose());

  const run = async (to: string, entryIds: readonly number[]) => {
    setNotice(null);
    const outcome = await move.run({ fromDate: from, toDate: to, entryIds });
    if (outcome === null) return;
    if (outcome.ok) {
      onMoved({ count: entryIds.length, to, whole: lines.every((l) => entryIds.includes(l.entryId)), changedDates: outcome.changedDates });
      return;
    }
    const fresh = outcome.failure.error === "draft_changed" ? await reread() : null;
    if (fresh !== null) setLines(fresh);
    const failure = boardRefusal(outcome.failure, fresh === null);
    if (failure.error === "app_error") setLostTo(to);
    setNotice(moveFailureView(failure, "board", to, today));
    move.finish();
    setRefusals((n) => n + 1);
  };

  return (
    <Dialog testId="worklog-move-dialog" wide labelledBy={titleId} initialFocus={['[data-testid="worklog-move-title"]']} dismissible={!move.pending} onDismiss={close}>
      <div className={styles.head}>
        <h2 ref={titleRef} className={`${styles.title} t-title-section`} id={titleId} tabIndex={-1} data-testid="worklog-move-title">
          {copy.move.title}
        </h2>
      </div>
      <MoveDayPanel
        from={from}
        today={today}
        lines={lines}
        initialIds={initialIds}
        pending={move.pending}
        locked={lostTo !== null}
        notice={notice}
        backLabel={copy.move.cancel}
        onMove={(to, ids) => void run(to, ids)}
        onBack={close}
        onReload={reload}
      />
    </Dialog>
  );
}
