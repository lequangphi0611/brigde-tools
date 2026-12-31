import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import ops from "./Operations.module.css";
import type { SavedThresholds } from "./use-save-thresholds.ts";

interface ThresholdsFrameProps<T> {
  /** `usage-thresholds` hoặc `speed-thresholds`: tiền tố testid. */
  readonly testId: string;
  /** Ngưỡng của dữ liệu đang hiện. */
  readonly thresholds: T;
  /** Giờ của lần tải được gần nhất. */
  readonly updatedAt: number;
  readonly copy: { readonly line: (thresholds: T) => string; readonly edit: string; readonly editLabel: string; readonly saved: string; readonly savedStale: string };
  readonly renderForm: (thresholds: T, onSaved: (result: SavedThresholds<T>) => void, onCancel: () => void) => ReactNode;
}

/** Dòng nêu ngưỡng; bấm nút đổi thì form thay đúng chỗ đó, xong thì focus về nút (224, 226). */
export function ThresholdsFrame<T>({ testId, thresholds, updatedAt, copy, renderForm }: ThresholdsFrameProps<T>) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<SavedThresholds<T> | null>(null);
  // Câu đã lưu mất khi mở form lại.
  const [announced, setAnnounced] = useState(false);
  const editButton = useRef<HTMLSpanElement>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    editButton.current?.querySelector("button")?.focus();
  }, [open]);
  const close = (): void => {
    returnFocus.current = true;
    setOpen(false);
  };
  // Lưu được mà chưa tải lại được: dữ liệu còn mang ngưỡng cũ, nên nêu ngưỡng vừa lưu tới khi tải được bản mới.
  const stale = saved !== null && saved.staleSince === updatedAt;
  const current = stale ? saved.thresholds : thresholds;
  return (
    <div className={ops.thresholds} data-testid={testId}>
      {open ? (
        renderForm(
          current,
          (result) => {
            setSaved(result);
            setAnnounced(true);
            close();
          },
          close,
        )
      ) : (
        <div className={ops.line}>
          <p className={`${ops.muted} t-body`}>{copy.line(current)}</p>
          <span ref={editButton}>
            <Button
              variant="ghost"
              flush="start"
              aria-label={copy.editLabel}
              aria-expanded={false}
              data-testid={`${testId}-edit`}
              onClick={() => {
                setAnnounced(false);
                setOpen(true);
              }}
            >
              {copy.edit}
            </Button>
          </span>
        </div>
      )}
      {announced && saved?.applied ? (
        <p className="t-meta" role="status" data-testid={`${testId}-saved`}>
          {copy.saved}
        </p>
      ) : null}
      {announced && stale ? (
        <p className="t-meta" role="status" data-testid={`${testId}-saved-stale`}>
          {copy.savedStale}
        </p>
      ) : null}
    </div>
  );
}

interface ThresholdsFormProps {
  readonly testId: string;
  readonly copy: { readonly note: string; readonly failed: string; readonly save: string; readonly saving: string; readonly cancel: string };
  readonly saving: boolean;
  readonly failed: boolean;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
  /** Các ô ngưỡng. */
  readonly children: ReactNode;
}

/** Khung form đổi ngưỡng: các ô, chú thích, lỗi lưu, nút. */
export function ThresholdsForm({ testId, copy, saving, failed, onSubmit, onCancel, children }: ThresholdsFormProps) {
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form className={ops.form} data-testid={`${testId}-form`} noValidate onSubmit={submit}>
      <fieldset className={ops.fields} disabled={saving}>
        {children}
        <p className={`${ops.muted} t-meta`}>{copy.note}</p>
        {failed ? (
          <p className={`${ops.error} t-meta`} role="alert" data-testid={`${testId}-error`}>
            {copy.failed}
          </p>
        ) : null}
        <div className={ops.actions}>
          <Button variant="primary" type="submit" data-testid={`${testId}-save`}>
            {saving ? copy.saving : copy.save}
          </Button>
          <Button data-testid={`${testId}-cancel`} onClick={onCancel}>
            {copy.cancel}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
