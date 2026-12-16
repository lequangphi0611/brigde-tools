import { useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { copy } from "./member-owners-copy.ts";
import { draftOf, editDraft, ownersBlockState, savedText, saveErrorText, syncDraft, type OwnersDraft, type OwnersSaveError } from "./member-owners-logic.ts";
import { useMemberOwnersAdmin } from "./use-member-owners-admin.ts";
import styles from "./MemberOwnersBlock.module.css";

const HEADING_ID = "member-owners-title";
const INPUT_ID = "member-owners-input";
const HINT_ID = "member-owners-hint";
const ERROR_ID = "member-owners-error";

/**
 * Khối "Owner member được thêm board" (118 UI-7): danh sách owner admin cho phép member tự thêm board. Tải / lỗi tải chỉ trong khối;
 * `data-state` theo danh sách đã lưu (`empty` = tính năng tắt).
 */
export function MemberOwnersBlock() {
  const owners = useMemberOwnersAdmin();
  const state = ownersBlockState(owners.load, owners.owners);
  return (
    <section className={styles.block} data-testid="member-owners" data-state={state} aria-labelledby={HEADING_ID}>
      <h2 id={HEADING_ID} className={`${styles.heading} t-title-section`}>{copy.heading}</h2>
      <p className={`${styles.muted} t-meta`}>{copy.blockIntro}</p>
      {state === "loading" ? (
        <p className="t-meta" role="status" aria-busy="true" data-testid="member-owners-loading">{copy.loading}</p>
      ) : null}
      {state === "error" ? (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="member-owners-load-error"
          title={copy.loadErrorTitle}
          actions={<Button data-testid="member-owners-retry" onClick={owners.retry}>{copy.retry}</Button>}
        >
          <p>{copy.loadErrorBody}</p>
        </Notice>
      ) : null}
      {owners.owners !== null && (state === "empty" || state === "set") ? (
        <>
          <Notice variant="warning" role="note" flush testId="member-owners-risk" title={copy.riskTitle}>
            <p>{copy.riskBody}</p>
          </Notice>
          {state === "empty" ? <p className="t-meta" data-testid="member-owners-empty">{copy.empty}</p> : null}
          <OwnersForm saved={owners.owners} saving={owners.saving} onSave={owners.save} />
        </>
      ) : null}
    </section>
  );
}

interface OwnersFormProps {
  readonly saved: readonly string[];
  readonly saving: boolean;
  readonly onSave: ReturnType<typeof useMemberOwnersAdmin>["save"];
}

/** Form một ô (mỗi dòng một owner) + nút lưu; gửi mọi dòng như đã gõ, lỗi theo dòng giữ tới lần lưu kế tiếp hoặc tới khi sửa ô. */
function OwnersForm({ saved, saving, onSave }: OwnersFormProps) {
  const [draft, setDraft] = useState<OwnersDraft | null>(null);
  const [error, setError] = useState<OwnersSaveError | null>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const shown = syncDraft(draft ?? draftOf(saved), saved);
  const invalid = error !== null && error.code !== "unknown";

  const submit = (): void => {
    if (saving) return;
    setError(null);
    setSavedCount(null);
    onSave(shown.text, (result) => {
      if (result.kind === "ok") {
        setDraft(draftOf(result.owners));
        setSavedCount(result.owners.length);
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={INPUT_ID} className="t-label">{copy.label}</label>
      <textarea
        id={INPUT_ID}
        className={styles.textarea}
        data-testid="member-owners-input"
        rows={6}
        spellCheck={false}
        autoComplete="off"
        value={shown.text}
        disabled={saving}
        aria-invalid={invalid ? "true" : undefined}
        aria-describedby={error !== null ? `${HINT_ID} ${ERROR_ID}` : HINT_ID}
        onChange={(e) => {
          setDraft(editDraft(shown, e.target.value));
          setError(null);
          setSavedCount(null);
        }}
      />
      <p id={HINT_ID} className={`${styles.muted} t-meta`}>{copy.hint}</p>
      {error !== null ? (
        <p
          id={ERROR_ID}
          className={`${styles.error} t-meta`}
          role="alert"
          data-testid="member-owners-error"
          data-error-code={error.code}
          {...(error.code === "invalid_owner" ? { "data-index": String(error.index) } : {})}
        >
          {saveErrorText(error)}
        </p>
      ) : null}
      <div className={styles.actions}>
        <Button variant="primary" type="submit" data-testid="member-owners-save" disabled={saving} aria-busy={saving ? "true" : undefined}>
          {saving ? copy.saving : copy.save}
        </Button>
        {savedCount !== null ? (
          <p className={`${styles.saved} t-meta`} role="status" data-testid="member-owners-saved">{savedText(savedCount)}</p>
        ) : null}
      </div>
    </form>
  );
}
