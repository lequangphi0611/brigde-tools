import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { nameErrorText, type SetOpError } from "./rule-sets-logic.ts";
import { setCopy } from "./rules-copy.ts";
import { SetErrorLine } from "./RuleSetBar.tsx";
import styles from "./RuleSetDialog.module.css";

export type RuleSetDialogKind = "new" | "rename" | "delete" | "discard";

interface RuleSetDialogProps {
  readonly kind: RuleSetDialogKind;
  /** Tên bộ đang xem (cảnh báo, tiêu đề Xoá bộ, câu Bỏ thay đổi). */
  readonly viewingName: string;
  /** Bỏ thay đổi: tên bộ vừa chọn. */
  readonly pickedName: string;
  /** Bộ mới: tên gợi ý; Đổi tên: tên hiện tại. */
  readonly initialName: string;
  readonly dirty: boolean;
  readonly onlySet: boolean;
  readonly pending: boolean;
  /** Mã lỗi tên (`required`, `too_long`, `invalid_text`, `duplicate_name`, mã lạ). */
  readonly nameError: string | null;
  readonly error: SetOpError | null;
  readonly idBase: string;
  readonly onNameInput: () => void;
  readonly onConfirm: (name: string) => void;
  readonly onCancel: () => void;
  readonly onOpenActive: () => void;
}

/**
 * Bốn hộp thoại của thanh chọn bộ (094 mục UI), qua `shared/ui/Dialog` (`data-kind` cùng thẻ với testid). Bộ mới / Đổi tên: ô tên (chữ chọn
 * sẵn), lỗi tên dưới gợi ý (gõ lại thì mất). Xoá bộ / Bỏ thay đổi: focus "Huỷ". Đang chạy: nút xác nhận đổi chữ, ô và "Huỷ" vô hiệu, Escape
 * không đóng.
 */
export function RuleSetDialog(p: RuleSetDialogProps) {
  const [name, setName] = useState(p.initialName);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = `${p.idBase}-set-dialog`;
  const withName = p.kind === "new" || p.kind === "rename";

  useEffect(() => {
    // Sau khi `Dialog` mở (effect của con chạy trước): chọn sẵn chữ trong ô tên.
    inputRef.current?.select();
  }, []);

  const c =
    p.kind === "new"
      ? { title: setCopy.dialog.new.title, body: setCopy.dialog.new.body, confirm: setCopy.dialog.new.confirm, pending: setCopy.dialog.new.pending }
      : p.kind === "rename"
        ? { title: setCopy.dialog.rename.title, body: setCopy.dialog.rename.body, confirm: setCopy.dialog.rename.confirm, pending: setCopy.dialog.rename.pending }
        : p.kind === "delete"
          ? {
              title: setCopy.dialog.delete.title(p.viewingName),
              body: `${setCopy.dialog.delete.body}${p.onlySet ? setCopy.dialog.delete.onlySet : ""}`,
              confirm: setCopy.dialog.delete.confirm,
              pending: setCopy.dialog.delete.pending,
            }
          : {
              title: setCopy.dialog.discard.title,
              body: setCopy.dialog.discard.body(p.viewingName, p.pickedName),
              confirm: setCopy.dialog.discard.confirm,
              pending: setCopy.dialog.discard.confirm,
            };
  const warning = p.dirty ? (p.kind === "new" ? setCopy.dialog.new.dirtyWarning(p.viewingName) : p.kind === "delete" ? setCopy.dialog.delete.dirtyWarning : null) : null;

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (!p.pending) p.onConfirm(name);
  };

  const errorId = `${id}-name-error`;
  const actions = (
    <>
      <div role="alert" className={styles.alert}>
        {p.error !== null ? <SetErrorLine error={p.error} onOpenActive={p.onOpenActive} /> : null}
      </div>
      <div className={styles.actions}>
        <Button
          variant={p.kind === "delete" ? "danger" : "primary"}
          type={withName ? "submit" : "button"}
          data-testid="worklog-rules-set-dialog-confirm"
          disabled={p.pending}
          aria-busy={p.pending ? "true" : undefined}
          onClick={withName ? undefined : () => p.onConfirm(name)}
        >
          {p.pending ? c.pending : c.confirm}
        </Button>
        <Button variant="secondary" data-testid="worklog-rules-set-dialog-cancel" disabled={p.pending} onClick={p.onCancel}>
          {setCopy.dialog.cancel}
        </Button>
      </div>
    </>
  );

  return (
    <Dialog
      testId="worklog-rules-set-dialog"
      data-kind={p.kind}
      labelledBy={`${id}-title`}
      describedBy={`${id}-body`}
      initialFocus={withName ? ['[data-testid="worklog-rules-set-name-input"]'] : ['[data-testid="worklog-rules-set-dialog-cancel"]']}
      dismissible={!p.pending}
      onDismiss={p.onCancel}
    >
      <h2 id={`${id}-title`} className={`${styles.title} t-title-section`}>
        {c.title}
      </h2>
      <p id={`${id}-body`} className="t-body">
        {c.body}
      </p>
      {warning !== null ? (
        <p className={`${styles.warning} t-meta`}>
          <IconWarn />
          <span>{warning}</span>
        </p>
      ) : null}
      {withName ? (
        <form className={styles.form} noValidate onSubmit={submit}>
          <div className={styles.field}>
            <label htmlFor={`${id}-name`} className="t-label">
              {setCopy.dialog.nameLabel}
            </label>
            <input
              ref={inputRef}
              id={`${id}-name`}
              className={`${styles.input} t-body`}
              type="text"
              autoComplete="off"
              value={name}
              disabled={p.pending}
              aria-invalid={p.nameError !== null ? "true" : undefined}
              aria-describedby={p.nameError !== null ? `${id}-hint ${errorId}` : `${id}-hint`}
              data-testid="worklog-rules-set-name-input"
              onChange={(e) => {
                setName(e.target.value);
                p.onNameInput();
              }}
            />
            <p id={`${id}-hint`} className={`${styles.muted} t-meta`}>
              {setCopy.dialog.nameHint}
            </p>
            <div role="alert">
              {p.nameError !== null ? (
                <p id={errorId} className={`${styles.nameError} t-meta`} data-testid="worklog-rules-set-name-error" data-code={p.nameError}>
                  <IconWarn />
                  <span>{nameErrorText(p.nameError)}</span>
                </p>
              ) : null}
            </div>
          </div>
          {actions}
        </form>
      ) : (
        actions
      )}
    </Dialog>
  );
}
