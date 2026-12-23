import { useId, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { toggleName } from "./backlog-filter-logic.ts";
import { useSaveClaimableStatuses } from "./use-backlog.ts";
import styles from "./ClaimableStatusDialog.module.css";

interface ClaimableStatusDialogProps {
  readonly seq: number;
  readonly boardName: string;
  /** Tên Status để chọn (chip Status của board, gồm cả Status đã lưu không còn trên board). */
  readonly options: readonly string[];
  /** Tập đã lưu (tick sẵn). */
  readonly saved: readonly string[];
  readonly onClose: () => void;
  /** Lưu xong (đã làm mới Backlog). */
  readonly onSaved: (statuses: readonly string[]) => void;
}

/**
 * Hộp "Status có thể nhận" (134): tick các Status mà việc ở đó có thể nhận; lưu riêng cho người xem và board (`PUT
 * /api/backlog/claimable-statuses`). Thứ tự lưu = thứ tự tick.
 */
export function ClaimableStatusDialog({ seq, boardName, options, saved, onClose, onSaved }: ClaimableStatusDialogProps) {
  const save = useSaveClaimableStatuses();
  const [selected, setSelected] = useState<readonly string[]>(saved);
  const [failed, setFailed] = useState(false);
  const headingId = useId();
  const busy = save.isPending;

  const submit = (): void => {
    setFailed(false);
    save.mutate(
      { project: seq, statuses: selected },
      {
        onSuccess: (statuses) => onSaved(statuses),
        onError: () => setFailed(true),
      },
    );
  };

  return (
    <Dialog testId="claimable-dialog" labelledBy={headingId} initialFocus={['input[type="checkbox"]', '[data-testid="claimable-cancel"]']} onDismiss={onClose} busy={busy}>
      <h2 id={headingId} className={`${styles.title} t-title-section`}>Status có thể nhận</h2>
      <p className={`${styles.muted} t-meta`}>Lựa chọn lưu riêng cho bạn và cho board {boardName}.</p>
      {options.length === 0 ? (
        <p className={`${styles.muted} t-meta`} data-testid="claimable-no-status">Board này chưa có Status nào trong lần quét gần nhất.</p>
      ) : (
        <fieldset className={styles.options}>
          <legend className="sr-only">Status</legend>
          {options.map((name) => (
            <label key={name} className={styles.option} data-testid="claimable-status-option" data-status={name}>
              <input type="checkbox" checked={selected.includes(name)} disabled={busy} onChange={(e) => setSelected((s) => toggleName(s, name, e.target.checked))} />
              <span className="t-body">{name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {failed ? <p className={`${styles.error} t-meta`} role="alert" data-testid="claimable-error">Không lưu được, hãy thử lại.</p> : null}
      <div className={styles.actions}>
        <Button variant="primary" data-testid="claimable-save" disabled={busy} aria-busy={busy ? "true" : undefined} onClick={submit}>Lưu</Button>
        <Button variant="secondary" data-testid="claimable-cancel" onClick={onClose}>Huỷ</Button>
      </div>
    </Dialog>
  );
}
