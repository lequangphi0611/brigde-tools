import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { nameErrorText, setCopy } from "../rules/index.ts";
import { copySharedRuleSet } from "./api.ts";
import { sharedCopy } from "./shared-rules-copy.ts";
import { copyErrorOf, copyNameSuggestion, type CopyError } from "./shared-rules-logic.ts";
import styles from "./CopySharedDialog.module.css";

/** Bản share đang hiện (thẻ hoặc chi tiết) lúc mở hộp: "Copy" gửi đúng phiên bản này. */
export interface CopyTarget {
  readonly id: number;
  readonly name: string;
  readonly ownerName: string;
  readonly version: number;
}

interface CopySharedDialogProps {
  readonly target: CopyTarget;
  /** Bộ còn sống của mình (gợi ý tên); chưa tải xong → gợi ý theo danh sách rỗng, đổi theo khi có. */
  readonly ownSets: ReadonlyArray<{ readonly name: string }>;
  readonly idBase: string;
  readonly onCancel: () => void;
  /** `201`: id bộ mới. */
  readonly onCopied: (id: number) => Promise<void>;
  /** `404`: đóng hộp, trang báo "không còn được share". */
  readonly onGone: () => void;
  /** `409 share_changed`: tải lại danh sách + chi tiết (hộp vẫn mở). */
  readonly onShareChanged: () => void;
}

/**
 * Hộp "Copy về bộ của tôi" (100 mục UI): ô tên (gợi ý `copyNameSuggestion`, chữ chọn sẵn, focus đầu), lỗi tên dưới ô (094), lỗi chung
 * trong vùng `role="alert"`. Đang gửi: ô và hai nút vô hiệu, Escape không đóng. `share_changed`: "Copy" vô hiệu, "Huỷ" thành "Đóng".
 */
export function CopySharedDialog({ target, ownSets, idBase, onCancel, onCopied, onGone, onShareChanged }: CopySharedDialogProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<CopyError | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const live = useRef(true);
  const id = `${idBase}-copy`;
  const suggestion = copyNameSuggestion(target.name, ownSets);
  const value = typed ?? suggestion;
  const changed = error?.kind === "share_changed";

  useEffect(() => {
    live.current = true;
    // Sau khi `Dialog` mở (effect của con chạy trước): chọn sẵn chữ trong ô tên.
    inputRef.current?.select();
    return () => {
      live.current = false;
    };
  }, []);

  // Gợi ý đổi (bộ của mình tải xong sau khi mở hộp) khi người dùng chưa gõ và ô tên vẫn đang focus: chọn sẵn lại chữ gợi ý mới.
  useEffect(() => {
    const el = inputRef.current;
    if (typed !== null || el === null || document.activeElement !== el) return;
    el.select();
  }, [suggestion, typed]);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (pending || changed) return;
    setPending(true);
    setNameError(null);
    setError(null);
    void copySharedRuleSet(target.id, target.version, value).then(async (r) => {
      if (!live.current) return;
      if (r.kind === "copied") {
        await onCopied(r.ruleSet.id);
        return;
      }
      setPending(false);
      if (r.kind === "not_found") {
        onGone();
        return;
      }
      if (r.kind === "name_error") {
        setNameError(r.code);
        requestAnimationFrame(() => inputRef.current?.focus());
        return;
      }
      setError(copyErrorOf(r));
      if (r.kind === "share_changed") onShareChanged();
    });
  };

  const errorId = `${id}-name-error`;
  return (
    <Dialog
      testId="worklog-shared-copy-dialog"
      wide
      labelledBy={`${id}-title`}
      describedBy={`${id}-desc`}
      initialFocus={['[data-testid="worklog-shared-copy-name"]']}
      dismissible={!pending}
      busy={pending}
      onDismiss={onCancel}
    >
      <div className={styles.box}>
        <h2 id={`${id}-title`} className={`${styles.title} t-title-section`}>
          {sharedCopy.dialog.title(target.name)}
        </h2>
        <p id={`${id}-desc`} className="t-body">
          {sharedCopy.dialog.desc(target.version, target.ownerName)}
        </p>
        <p className={`${styles.muted} t-meta`}>{sharedCopy.dialog.activeNote}</p>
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
              value={value}
              disabled={pending}
              aria-invalid={nameError !== null ? "true" : undefined}
              aria-describedby={nameError !== null ? `${id}-hint ${errorId}` : `${id}-hint`}
              data-testid="worklog-shared-copy-name"
              onChange={(e) => {
                setTyped(e.target.value);
                setNameError(null);
              }}
            />
            <p id={`${id}-hint`} className={`${styles.muted} t-meta`}>
              {setCopy.dialog.nameHint}
            </p>
            <div role="alert">
              {nameError !== null ? (
                <p id={errorId} className={`${styles.error} t-meta`} data-testid="worklog-shared-copy-name-error" data-code={nameError}>
                  <IconWarn />
                  <span>{nameErrorText(nameError)}</span>
                </p>
              ) : null}
            </div>
          </div>
          <div role="alert">
            {error !== null ? (
              <p className={`${styles.error} t-body`} data-testid="worklog-shared-copy-error" data-error={error.kind}>
                <IconWarn />
                <span>{error.text}</span>
              </p>
            ) : null}
          </div>
          <div className={styles.actions}>
            <Button variant="primary" type="submit" data-testid="worklog-shared-copy-confirm" disabled={pending || changed} aria-busy={pending ? "true" : undefined}>
              {pending ? sharedCopy.dialog.pending : sharedCopy.dialog.confirm}
            </Button>
            <Button variant="secondary" data-testid="worklog-shared-copy-cancel" disabled={pending} onClick={onCancel}>
              {changed ? sharedCopy.dialog.close : sharedCopy.dialog.cancel}
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
