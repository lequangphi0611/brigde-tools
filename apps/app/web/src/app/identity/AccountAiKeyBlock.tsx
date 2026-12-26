import { useEffect, useId, useRef, useState } from "react";
import { formatTime } from "../../shared/lib/format-time.ts";
import { Button } from "../../shared/ui/Button.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../shared/ui/StatusBadge.tsx";
import { keySignature, stateTone } from "../ai-connection/ai-connection-logic.ts";
import { aiKeyCopy } from "./account-ai-key-copy.ts";
import { baseUrlNote, checkSignature, fetchModelsBlocked } from "./account-ai-key-logic.ts";
import { AccountAiKeyCheck } from "./AccountAiKeyCheck.tsx";
import { AccountAiKeyDeleteConfirm } from "./AccountAiKeyDeleteConfirm.tsx";
import { AccountAiKeyForm } from "./AccountAiKeyForm.tsx";
import { AccountAiKeyInUse } from "./AccountAiKeyInUse.tsx";
import { useAccountAiKey } from "./use-account-ai-key.ts";
import styles from "./AccountAiKeyBlock.module.css";

/**
 * Khối "Key AI của bạn" (073) trên `/account/ai-key`: trạng thái key của chính người dùng (dạng che, model, kiểu header), câu phân biệt
 * với key của app, key đang dùng của các tool AI (114, query riêng), Notice cần nhập lại / base URL của app, form lưu/thay, xoá có xác nhận, Kiểm thử key đã lưu, cuối cùng là giới hạn bảo mật (191 A5).
 * Query riêng; đang tải và lỗi tải chỉ ở khối này (thanh con vẫn dùng được). Không bao giờ hiện URL, host hay dấu vân của base URL.
 */
export function AccountAiKeyBlock() {
  const query = useAccountAiKey();
  const view = query.data;
  const k = aiKeyCopy.key;
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Giữ ở khối cha: lưu xong form dựng lại theo `keySignature`.
  const [saved, setSaved] = useState(false);
  const focusAfterClose = useRef<"heading" | "delete" | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const deleteRef = useRef<HTMLSpanElement>(null);
  const headingId = useId();
  const noteId = useId();

  // Hộp xoá đóng (sau khi `<dialog>` đã rời DOM): xoá xong → tiêu đề khối (nút đã mất); Huỷ/Escape → nút "Xoá key".
  useEffect(() => {
    if (confirmDelete || focusAfterClose.current === null) return;
    const target = focusAfterClose.current;
    focusAfterClose.current = null;
    if (target === "heading") headingRef.current?.focus();
    else deleteRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [confirmDelete]);

  const closeDelete = (deleted: boolean): void => {
    focusAfterClose.current = deleted ? "heading" : "delete";
    if (deleted) setSaved(false);
    setConfirmDelete(false);
  };

  const aiKey = view?.key;
  const note = view !== undefined ? baseUrlNote(view) : null;

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="account-ai-key-block" {...(aiKey !== undefined ? { "data-state": aiKey.state } : {})}>
      <div className={styles.head}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{aiKeyCopy.title}</h2>
        {aiKey !== undefined ? (
          <StatusBadge tone={stateTone(aiKey.state)} data-testid="account-ai-key-state" data-state={aiKey.state}>
            {k.states[aiKey.state]}
          </StatusBadge>
        ) : null}
        {aiKey !== undefined && aiKey.state !== "not_set" ? (
          <span ref={deleteRef} className={styles.headAction}>
            <Button variant="secondary" onClick={() => setConfirmDelete(true)} data-testid="account-ai-key-delete">{k.delete}</Button>
          </span>
        ) : null}
      </div>
      <div className={styles.intro} data-testid="account-ai-key-intro">
        <p className={`${styles.muted} t-meta`}>{aiKeyCopy.introOwn}</p>
        <p className={`${styles.muted} t-meta`}>{aiKeyCopy.introUse}</p>
        <p className={`${styles.muted} t-meta`} data-testid="account-ai-key-help">
          {aiKeyCopy.help}
          {aiKey?.state === "not_set" ? ` ${aiKeyCopy.helpNoKey}` : ""}
        </p>
      </div>
      <AccountAiKeyInUse />
      {view === undefined || aiKey === undefined ? (
        query.isError ? (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="account-ai-key-load-error"
            title={aiKeyCopy.loadErrorTitle}
            actions={<Button data-testid="account-ai-key-retry" onClick={() => void query.refetch()}>{aiKeyCopy.retry}</Button>}
          >
            <p>{aiKeyCopy.loadErrorBody}</p>
          </Notice>
        ) : (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="account-ai-key-loading">{aiKeyCopy.loading}</p>
        )
      ) : (
        <>
          {aiKey.state === "needs_reentry" ? (
            <Notice variant="warning" role="note" flush testId="account-ai-key-reentry" title={aiKeyCopy.reentryTitle}>
              <p>{aiKeyCopy.reentryBody}</p>
            </Notice>
          ) : null}
          {note !== null ? (
            <Notice variant="warning" role="note" flush id={noteId} testId="account-ai-key-base-url-note" data-state={note}>
              <p>{aiKeyCopy.baseUrlNote[note]}</p>
            </Notice>
          ) : null}
          {aiKey.state !== "not_set" ? (
            <dl className={styles.facts}>
              <dt className="t-label">{k.key}</dt>
              <dd>
                <span className={styles.mono} data-testid="account-ai-key-masked">{aiKey.masked}</span>
                {aiKey.state === "needs_reentry" ? <span className={styles.warn}>{k.keyUnreadable}</span> : null}
              </dd>
              <dt className="t-label">{k.model}</dt>
              <dd>
                <span className={styles.mono} data-testid="account-ai-key-model">{aiKey.model}</span>
              </dd>
              <dt className="t-label">{k.authHeader}</dt>
              <dd data-testid="account-ai-key-auth-header" data-value={aiKey.authHeader}>{k.authHeaderValues[aiKey.authHeader]}</dd>
              <dt className="t-label">{k.updated}</dt>
              <dd>{formatTime(aiKey.updatedAt)}</dd>
            </dl>
          ) : null}
          <AccountAiKeyForm key={keySignature(aiKey)} aiKey={aiKey} fetchBlocked={fetchModelsBlocked(view)} noteId={noteId} saved={saved} onSavedChange={setSaved} />
          <AccountAiKeyCheck key={checkSignature(view)} view={view} noteId={noteId} />
          <Notice role="note" flush testId="account-ai-key-limitation" title={aiKeyCopy.limitationTitle}>
            <p>{aiKeyCopy.limitationBody}</p>
          </Notice>
        </>
      )}
      {confirmDelete ? <AccountAiKeyDeleteConfirm onClose={closeDelete} /> : null}
    </section>
  );
}
