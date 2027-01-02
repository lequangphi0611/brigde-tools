import { useId, useRef, type RefObject } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCheck, IconRetry, IconUndo, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { copy } from "./chat-copy.ts";
import styles from "./DraftBoard.module.css";
import type { BoardLogView } from "./log-batch-logic.ts";
import type { SaveStatusView } from "./save-status.ts";

interface DraftSaveBarProps {
  readonly status: SaveStatusView;
  readonly log: BoardLogView;
  /** Nút log đang đợi nháp lưu xong. */
  readonly logWaiting: boolean;
  readonly logButtonRef: RefObject<HTMLSpanElement>;
  readonly onLog: () => void;
  readonly onGoRow: () => void;
  readonly onRetry: () => void;
  readonly onUndo: () => void;
}

/** Thanh dưới của khối Nháp (201): hàng 1 tình trạng tự lưu, hàng 2 việc bấm được, bên phải nút Log. Luôn chừa đủ hai hàng. */
export function DraftSaveBar({ status, log, logWaiting, logButtonRef, onLog, onGoRow, onRetry, onUndo }: DraftSaveBarProps) {
  const hintId = useId();
  const s = copy.board.save;
  const statusRef = useRef<HTMLParagraphElement>(null);
  const bad = status.state === "failed" || status.state === "conflict";
  return (
    <div className={styles.saveBar}>
      <div className={styles.slot}>
        <p ref={statusRef} tabIndex={-1} className={`${styles.status} ${bad ? styles.failed : styles.muted} t-meta`} data-testid="worklog-board-save-state" data-state={status.state}>
          {bad ? <IconWarn /> : status.state === "saved" && !status.chatHint ? <IconCheck /> : null}
          <span {...(status.chatHint ? { id: hintId, "data-testid": "worklog-board-log-hint", "data-reason": "chat_pending" } : {})}>{status.text}</span>
        </p>
        <div className={styles.statusActs}>
          {status.goRow !== null ? (
            <Button variant="ghost" size="compact" data-testid="worklog-board-first-error" onClick={onGoRow}>
              {s.goRow(status.goRow)}
            </Button>
          ) : null}
          {/* Bấm "Thử lại" thì nút biến mất: focus sang dòng tình trạng để không rơi về body. */}
          {status.retry ? (
            <Button variant="ghost" size="compact" data-testid="worklog-board-save-retry" onClick={() => (statusRef.current?.focus(), onRetry())}>
              <IconRetry />
              {s.retry}
            </Button>
          ) : null}
          {status.undo !== null ? (
            <Button variant="ghost" size="compact" aria-label={`${s.undo} ${status.undo}`} data-testid="worklog-board-undo" onClick={onUndo}>
              <IconUndo />
              <span>
                {s.undo}
                <span className={styles.undoWhat}> {status.undo}</span>
              </span>
            </Button>
          ) : null}
        </div>
      </div>
      <span ref={logButtonRef} className={styles.logSlot}>
        <Button
          variant={log.enabled ? "primary" : "secondary"}
          data-testid="worklog-board-log"
          disabled={!log.enabled}
          {...(logWaiting ? { "aria-busy": true } : {})}
          {...(status.chatHint ? { "aria-describedby": hintId } : {})}
          onClick={() => {
            if (log.enabled) onLog();
          }}
        >
          {logWaiting ? copy.board.logSaving : copy.board.log}
        </Button>
      </span>
    </div>
  );
}
