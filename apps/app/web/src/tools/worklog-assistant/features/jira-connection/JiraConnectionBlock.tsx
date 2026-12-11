import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { JiraConnectionView } from "./api.ts";
import { copy } from "./connection-copy.ts";
import {
  badgeTone,
  blockLayout,
  blockState,
  canSave,
  checkResultView,
  formMode,
  linkedNameView,
  savedNoteOf,
  saveErrorView,
  type CheckResultView,
  type SaveError,
} from "./connection-logic.ts";
import { DeleteTokenConfirm } from "./DeleteTokenConfirm.tsx";
import { useCheckJiraConnection, useJiraConnection, useSaveJiraToken } from "./use-jira-connection.ts";
import styles from "./JiraConnectionBlock.module.css";

interface JiraConnectionBlockProps {
  /** `GET …/connection` trả 409 `jira_url_not_set` (đua với admin): trang tải lại trạng thái tool để về trạng thái chưa đặt của 088. */
  readonly onUrlNotSet: () => void;
}

/**
 * Khối "Kết nối Jira của bạn" (089 UI-1) trên trang tool ở trạng thái đã đặt địa chỉ: trạng thái kết nối của chính người dùng, form dán
 * token (luôn trống, `type="password"`, không điền sẵn, xoá sau khi lưu thành công), Kiểm tra kết nối, Xoá token. Mở trang không gọi Jira.
 * Token chỉ nằm trong state của ô nhập và thân `PUT`; không log, không lưu ở đâu khác.
 */
export function JiraConnectionBlock({ onUrlNotSet }: JiraConnectionBlockProps) {
  const conn = useJiraConnection();
  const [token, setToken] = useState("");
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const save = useSaveJiraToken(() => tokenRef.current);
  const check = useCheckJiraConnection();
  const [error, setError] = useState<SaveError | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResultView | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const deleteSlot = useRef<HTMLSpanElement>(null);

  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const commitmentId = useId();
  const errorId = useId();

  const data = conn.data;
  const state = blockState(data, conn.isError);
  const urlNotSet = data?.kind === "url_not_set";
  const onUrlNotSetRef = useRef(onUrlNotSet);
  onUrlNotSetRef.current = onUrlNotSet;
  useEffect(() => {
    if (urlNotSet) onUrlNotSetRef.current();
  }, [urlNotSet]);

  const view: JiraConnectionView | null = data?.kind === "view" ? data.view : null;
  const busy = save.isPending || check.isPending;

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (view === null || busy || !canSave(token)) return;
    const stateAtSave = view.state;
    setError(null);
    setSavedNote(null);
    setResult(null);
    save.mutate(undefined, {
      onSuccess: (outcome) => {
        if (outcome.ok) {
          setToken("");
          if (outcome.view.state === "connected") setSavedNote(savedNoteOf(stateAtSave));
        } else {
          setError({ error: outcome.error, stateAtSave, ...(outcome.check !== undefined ? { check: outcome.check } : {}) });
        }
      },
    });
  };

  const runCheck = (): void => {
    if (busy) return;
    setResult(null);
    setSavedNote(null);
    check.mutate(undefined, { onSuccess: (outcome) => setResult(checkResultView(outcome, new Date())) });
  };

  const closeDelete = (deleted: boolean): void => {
    setConfirmDelete(false);
    if (deleted) {
      setResult(null);
      setSavedNote(null);
      setError(null);
      inputRef.current?.focus();
    } else {
      deleteSlot.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  };

  const heading = (
    <h2 id={headingId} className={`${styles.heading} t-title-section`}>{copy.title}</h2>
  );

  if (view === null) {
    return (
      <section className={styles.block} aria-labelledby={headingId} data-testid="worklog-jira-connection" data-state={state}>
        <div className={styles.head}>{heading}</div>
        {state === "error" ? (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="worklog-jira-connection-error"
            title={copy.errorTitle}
            actions={<Button variant="secondary" data-testid="worklog-jira-connection-retry" onClick={() => void conn.refetch()}>{copy.retry}</Button>}
          >
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-jira-connection-loading">{copy.loading}</p>
        )}
      </section>
    );
  }

  const mode = formMode(view.state);
  const layout = blockLayout(view);
  const reason = view.state === "needs_reentry" ? view.reason : undefined;
  const errorView = error !== null ? saveErrorView(error) : null;
  const linkedName = view.link !== null ? linkedNameView(view.link.displayName) : null;
  const describedBy = [hintId, commitmentId, errorView !== null ? errorId : null].filter((x) => x !== null).join(" ");

  const linkNote = (
    <p className={`${styles.muted} t-meta`} data-testid="worklog-jira-link-note">{copy.linkNote[layout.linkNote]}</p>
  );
  const guide = (
    <div className={styles.guide} data-testid="worklog-jira-token-guide">
      <p className={`${styles.muted} t-meta`}>{copy.shortTtl}</p>
      <details open={layout.guideOpen}>
        <summary className={`${styles.summary} t-ui`}>{copy.guide.summary}</summary>
        <ol className={`${styles.steps} t-meta`}>
          {copy.guide.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>
    </div>
  );

  return (
    <section
      className={styles.block}
      aria-labelledby={headingId}
      data-testid="worklog-jira-connection"
      data-state={view.state}
      {...(reason !== undefined ? { "data-reason": reason } : {})}
    >
      <div className={styles.head}>
        {heading}
        <StatusBadge tone={badgeTone(view.state)} data-testid="worklog-jira-connection-state" data-state={view.state}>
          {copy.states[view.state]}
        </StatusBadge>
        {view.state !== "not_connected" ? (
          <span ref={deleteSlot} className={styles.headAction}>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmDelete(true)} data-testid="worklog-jira-token-delete">
              {copy.delete}
            </Button>
          </span>
        ) : null}
      </div>

      {reason !== undefined ? (
        <Notice variant="warning" role="note" flush testId="worklog-jira-token-reentry" data-reason={reason} title={copy.reentry[reason].title}>
          <p>{copy.reentry[reason].body}</p>
        </Notice>
      ) : null}

      {layout.description ? <p className={`${styles.muted} t-meta`}>{copy.description}</p> : null}

      {linkedName !== null || layout.tokenFacts ? (
        <dl className={`${styles.facts} t-body`}>
          {linkedName !== null ? (
            <>
              <dt className="t-meta">{copy.facts.account}</dt>
              <dd data-testid="worklog-jira-linked-name" {...(linkedName.empty ? { "data-empty": "true" } : {})}>{linkedName.text}</dd>
            </>
          ) : null}
          {layout.tokenFacts ? (
            <>
              <dt className="t-meta">{copy.facts.token}</dt>
              <dd>
                <span className={styles.mono} data-testid="worklog-jira-token-masked">{view.masked}</span>
                {view.state === "needs_reentry" ? <span className={styles.warn}> {copy.facts.tokenUnusable}</span> : null}
              </dd>
              {view.updatedAt !== undefined ? (
                <>
                  <dt className="t-meta">{copy.facts.updated}</dt>
                  <dd data-testid="worklog-jira-token-updated">{formatTime(view.updatedAt)}</dd>
                </>
              ) : null}
            </>
          ) : null}
          {view.link !== null ? (
            <>
              <dt className="t-meta">{copy.facts.linkedAt}</dt>
              <dd data-testid="worklog-jira-linked-at">{formatTime(view.link.linkedAt)}</dd>
            </>
          ) : null}
        </dl>
      ) : null}

      {layout.guide === "before_note" ? guide : null}
      {linkNote}
      {layout.guide === "after_note" ? guide : null}

      {view.state === "connected" ? (
        <div className={styles.checkGroup}>
          <div className={styles.actions}>
            <Button variant="secondary" onClick={runCheck} disabled={busy} aria-busy={check.isPending ? "true" : undefined} data-testid="worklog-jira-token-check">
              {check.isPending ? copy.checking : copy.check}
            </Button>
            {check.isPending ? <span className={`${styles.muted} t-meta`}>{copy.maxWait}</span> : null}
          </div>
          <p className={`${styles.muted} t-meta`}>{copy.checkDescription}</p>
          {result !== null ? (
            <Notice variant={result.tone} role={result.role} flush testId="worklog-jira-token-check-result" title={result.title} {...result.attrs}>
              {result.body.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </Notice>
          ) : null}
        </div>
      ) : null}

      <form className={styles.form} noValidate onSubmit={submit} data-testid="worklog-jira-token-form" data-mode={mode}>
        {mode === "replace" ? <h3 className={`${styles.subheading} t-label`}>{copy.replaceTitle}</h3> : null}
        <div className={styles.field}>
          <label htmlFor={inputId} className="t-label">{copy.labels[mode]}</label>
          <input
            ref={inputRef}
            id={inputId}
            type="password"
            autoComplete="off"
            spellCheck={false}
            className={`${styles.input} ${errorView?.invalidInput === true ? styles.inputInvalid : ""}`}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            aria-invalid={errorView?.invalidInput === true ? "true" : undefined}
            aria-describedby={describedBy}
            data-testid="worklog-jira-token-input"
          />
          <p id={hintId} className={`${styles.muted} t-meta`}>{copy.hints[mode]}</p>
          <p id={commitmentId} className={`${styles.muted} t-meta`} data-testid="worklog-jira-token-commitment">{copy.commitment}</p>
          {errorView !== null ? (
            <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="worklog-jira-token-error" {...errorView.attrs}>
              {errorView.message}
            </p>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Button type="submit" variant="primary" disabled={busy || !canSave(token)} aria-busy={save.isPending ? "true" : undefined} data-testid="worklog-jira-token-save">
            {save.isPending ? copy.saving : copy.save[mode]}
          </Button>
          {save.isPending ? <span className={`${styles.muted} t-meta`}>{copy.maxWait}</span> : null}
        </div>
        <div role="status" className={styles.feedback}>
          {savedNote !== null ? <p className={`${styles.ok} t-meta`} data-testid="worklog-jira-token-saved-note">{savedNote}</p> : null}
        </div>
      </form>

      {layout.guide === "after_form" ? guide : null}

      {confirmDelete ? <DeleteTokenConfirm onClose={closeDelete} /> : null}
    </section>
  );
}
