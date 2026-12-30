import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { More } from "../../../../shared/ui/More.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { JiraFlavor } from "../../shared/jira-flavor.ts";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import type { JiraConnectionView, SaveInput } from "./api.ts";
import { copy } from "./connection-copy.ts";
import {
  badgeTone,
  blockLayout,
  blockState,
  canSave,
  canSaveCloud,
  checkResultView,
  formCopy,
  formMode,
  hasText,
  linkedNameView,
  reentryCopy,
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
 * Khối "Kết nối Jira của bạn" (089 UI-1; biến thể Jira Cloud 102) trên trang tool ở trạng thái đã đặt địa chỉ: trạng thái kết nối của
 * chính người dùng, form theo Loại Jira (`GET …/jira-flavor`), Kiểm tra kết nối, Xoá thông tin. Mở trang không gọi Jira. Khối ở `loading`
 * tới khi có cả kết nối và loại.
 * - Server: form dán PAT của 089 (ô `type="password"`, state cục bộ, xoá sau khi lưu thành công).
 * - Cloud: hai ô Email + API token **không điều khiển** (giá trị đọc qua ref lúc gửi; state chỉ giữ hai cờ "có chữ"), xoá sau khi lưu
 *   thành công. Email không bao giờ hiện lại (server không trả).
 * Bí mật chỉ nằm trong ô nhập và đúng một `PUT /connection`; không log, không URL, không storage, không cache của React Query.
 */
export function JiraConnectionBlock({ onUrlNotSet }: JiraConnectionBlockProps) {
  const conn = useJiraConnection();
  const flavorQuery = useJiraFlavor();
  const flavor: JiraFlavor | undefined = flavorQuery.data;

  const [token, setToken] = useState("");
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const emailRef = useRef<HTMLInputElement>(null);
  const apiTokenRef = useRef<HTMLInputElement>(null);
  const [hasEmail, setHasEmail] = useState(false);
  const [hasApiToken, setHasApiToken] = useState(false);
  /** Loại của form lúc bấm Lưu: quyết hình dạng thân `PUT` (đọc trong `mutationFn`). */
  const saveFlavorRef = useRef<JiraFlavor>("server");
  const readInput = (): SaveInput =>
    saveFlavorRef.current === "cloud"
      ? { email: emailRef.current?.value ?? "", apiToken: apiTokenRef.current?.value ?? "" }
      : { token: tokenRef.current };
  const save = useSaveJiraToken(readInput);
  const check = useCheckJiraConnection();
  const [error, setError] = useState<SaveError | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResultView | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const deleteSlot = useRef<HTMLSpanElement>(null);

  const headingId = useId();
  const inputId = useId();
  const emailId = useId();
  const emailHintId = useId();
  const hintId = useId();
  const commitmentId = useId();
  const errorId = useId();

  const data = conn.data;
  const urlNotSet = data?.kind === "url_not_set";
  const onUrlNotSetRef = useRef(onUrlNotSet);
  onUrlNotSetRef.current = onUrlNotSet;
  useEffect(() => {
    if (urlNotSet) onUrlNotSetRef.current();
  }, [urlNotSet]);

  // Form đổi loại (vd. sau `flavor_mismatch`): ô mới trống; câu lỗi (state của khối) vẫn giữ.
  useEffect(() => {
    setToken("");
    setHasEmail(false);
    setHasApiToken(false);
  }, [flavor]);

  const view: JiraConnectionView | null = data?.kind === "view" ? data.view : null;
  const busy = save.isPending || check.isPending;
  const canSubmit = flavor === "cloud" ? canSaveCloud(hasEmail, hasApiToken) : canSave(token);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (view === null || flavor === undefined || busy || !canSubmit) return;
    const stateAtSave = view.state;
    const flavorAtSave = flavor;
    saveFlavorRef.current = flavorAtSave;
    setError(null);
    setSavedNote(null);
    setResult(null);
    save.mutate(undefined, {
      onSuccess: (outcome) => {
        if (outcome.ok) {
          setToken("");
          if (emailRef.current !== null) emailRef.current.value = "";
          if (apiTokenRef.current !== null) apiTokenRef.current.value = "";
          setHasEmail(false);
          setHasApiToken(false);
          if (outcome.view.state === "connected") setSavedNote(savedNoteOf(stateAtSave, flavorAtSave));
        } else {
          setError({ error: outcome.error, stateAtSave, flavor: flavorAtSave, ...(outcome.check !== undefined ? { check: outcome.check } : {}) });
        }
      },
    });
  };

  const runCheck = (): void => {
    if (busy) return;
    const flavorAtCheck = flavor ?? "server";
    setResult(null);
    setSavedNote(null);
    check.mutate(undefined, { onSuccess: (outcome) => setResult(checkResultView(outcome, new Date(), flavorAtCheck)) });
  };

  const closeDelete = (deleted: boolean): void => {
    setConfirmDelete(false);
    if (deleted) {
      setResult(null);
      setSavedNote(null);
      setError(null);
      (flavor === "cloud" ? emailRef.current : inputRef.current)?.focus();
    } else {
      deleteSlot.current?.querySelector<HTMLButtonElement>("button")?.focus();
    }
  };

  const heading = (
    <h2 id={headingId} className={`${styles.heading} t-title-section`}>{copy.title}</h2>
  );

  if (view === null || flavor === undefined) {
    const failed = (flavor === undefined && flavorQuery.isError) || blockState(data, conn.isError) === "error";
    const retry = (): void => {
      if (conn.isError) void conn.refetch();
      if (flavorQuery.isError) void flavorQuery.refetch();
    };
    return (
      <section className={styles.block} aria-labelledby={headingId} data-testid="worklog-jira-connection" data-state={failed ? "error" : "loading"}>
        <div className={styles.head}>{heading}</div>
        {failed ? (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="worklog-jira-connection-error"
            title={copy.errorTitle}
            actions={<Button variant="secondary" data-testid="worklog-jira-connection-retry" onClick={retry}>{copy.retry}</Button>}
          >
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-jira-connection-loading">{copy.loading}</p>
        )}
      </section>
    );
  }

  const fc = formCopy(flavor);
  const mode = formMode(view.state);
  const layout = blockLayout(view);
  const reason = view.state === "needs_reentry" ? view.reason : undefined;
  const reentry = reason !== undefined ? reentryCopy(reason, flavor) : null;
  const errorView = error !== null ? saveErrorView(error) : null;
  const linkedName = view.link !== null ? linkedNameView(view.link.displayName) : null;
  const describedBy = [hintId, commitmentId, errorView !== null ? errorId : null].filter((x) => x !== null).join(" ");
  const emailDescribedBy = [emailHintId, commitmentId, errorView !== null ? errorId : null].filter((x) => x !== null).join(" ");

  const linkNote = (
    <p className={`${styles.muted} t-meta`} data-testid="worklog-jira-link-note" data-variant={layout.linkNote}>{fc.linkNote[layout.linkNote]}</p>
  );
  const guide = (
    <div className={styles.guide} data-testid="worklog-jira-token-guide">
      <p className={`${styles.muted} t-meta`}>{fc.shortTtl}</p>
      <details open={layout.guideOpen}>
        <summary className={`${styles.summary} t-ui`}>{fc.guideSummary}</summary>
        <ol className={`${styles.steps} t-meta`}>
          {fc.guideSteps.map((step) => (
            <li key={step.text}>
              {step.link !== undefined ? (
                <>
                  {step.link.before}
                  <a className={styles.link} href={step.link.href} target="_blank" rel="noopener noreferrer" data-testid="worklog-jira-api-token-link">
                    {step.link.text}
                  </a>
                  {step.link.after}
                </>
              ) : (
                step.text
              )}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
  const errorLine =
    errorView !== null ? (
      <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="worklog-jira-token-error" {...errorView.attrs}>
        {errorView.message}
      </p>
    ) : null;
  const commitment = (
    <>
      <p id={commitmentId} className={`${styles.muted} t-meta`} data-testid="worklog-jira-token-commitment">{fc.commitment}</p>
      <p className={`${styles.muted} t-meta`} data-testid="worklog-jira-token-auto-log-note">{copy.autoLogNote}</p>
    </>
  );

  const form = (
      <form className={styles.form} noValidate onSubmit={submit} data-testid="worklog-jira-token-form" data-mode={mode} data-flavor={flavor}>
        {mode === "replace" && view.state !== "connected" ? <h3 className={`${styles.subheading} t-label`}>{fc.replaceTitle}</h3> : null}
        {flavor === "cloud" && fc.email !== null ? (
          <div className={styles.fields}>
            <div className={styles.field}>
              <label htmlFor={emailId} className="t-label">{fc.email.label}</label>
              <input
                ref={emailRef}
                id={emailId}
                type="email"
                autoComplete="off"
                spellCheck={false}
                className={`${styles.input} ${styles.sans} ${errorView?.invalidEmail === true ? styles.inputInvalid : ""}`}
                onInput={(e) => setHasEmail(hasText(e.currentTarget.value))}
                aria-invalid={errorView?.invalidEmail === true ? "true" : undefined}
                aria-describedby={emailDescribedBy}
                data-testid="worklog-jira-email-input"
              />
              <p id={emailHintId} className={`${styles.muted} t-meta`}>{fc.email.hint}</p>
            </div>
            <div className={styles.field}>
              <label htmlFor={inputId} className="t-label">{fc.labels[mode]}</label>
              <input
                ref={apiTokenRef}
                id={inputId}
                type="password"
                autoComplete="off"
                spellCheck={false}
                className={`${styles.input} ${errorView?.invalidInput === true ? styles.inputInvalid : ""}`}
                onInput={(e) => setHasApiToken(hasText(e.currentTarget.value))}
                aria-invalid={errorView?.invalidInput === true ? "true" : undefined}
                aria-describedby={describedBy}
                data-testid="worklog-jira-api-token-input"
              />
              <p id={hintId} className={`${styles.muted} t-meta`}>{fc.hints[mode]}</p>
              {commitment}
              {errorLine}
            </div>
          </div>
        ) : (
          <div className={styles.field}>
            <label htmlFor={inputId} className="t-label">{fc.labels[mode]}</label>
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
            <p id={hintId} className={`${styles.muted} t-meta`}>{fc.hints[mode]}</p>
            {commitment}
            {errorLine}
          </div>
        )}
        <div className={styles.actions}>
          <Button type="submit" variant="primary" disabled={busy || !canSubmit} aria-busy={save.isPending ? "true" : undefined} data-testid="worklog-jira-token-save">
            {save.isPending ? copy.saving : fc.save[mode]}
          </Button>
          {save.isPending ? <span className={`${styles.muted} t-meta`}>{copy.maxWait}</span> : null}
        </div>
        <div role="status" className={styles.feedback}>
          {savedNote !== null ? <p className={`${styles.ok} t-meta`} data-testid="worklog-jira-token-saved-note">{savedNote}</p> : null}
        </div>
        {/* 190 B12: kết nối xong (không phải thay token) thì chỉ bước tiếp theo; nằm ngoài vùng live của câu đã lưu. */}
        {savedNote === copy.saved.first ? (
          <Link to="/worklog-assistant/day" className={`${styles.link} t-ui`} data-testid="worklog-jira-next-link">
            {copy.nextLink}
          </Link>
        ) : null}
      </form>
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
              {fc.delete}
            </Button>
          </span>
        ) : null}
      </div>

      {reason !== undefined && reentry !== null ? (
        <Notice variant="warning" role="note" flush testId="worklog-jira-token-reentry" data-reason={reason} title={reentry.title}>
          <p>{reentry.body}</p>
        </Notice>
      ) : null}

      {layout.description ? <p className={`${styles.muted} t-meta`}>{fc.description}</p> : null}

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
      {view.state === "connected" ? null : linkNote}
      {layout.guide === "after_note" ? guide : null}

      {view.state === "connected" ? (
        <div className={styles.checkGroup}>
          <div className={styles.actions}>
            <Button variant="secondary" onClick={runCheck} disabled={busy} aria-busy={check.isPending ? "true" : undefined} data-testid="worklog-jira-token-check">
              {check.isPending ? copy.checking : copy.check}
            </Button>
            {check.isPending ? <span className={`${styles.muted} t-meta`}>{copy.maxWait}</span> : null}
          </div>
          <p className={`${styles.muted} t-meta`}>{fc.checkDescription}</p>
          {result !== null ? (
            <Notice variant={result.tone} role={result.role} flush testId="worklog-jira-token-check-result" title={result.title} {...result.attrs}>
              {result.body.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </Notice>
          ) : null}
        </div>
      ) : null}

      {view.state === "connected" ? (
        // 192: đã kết nối thì việc thay thông tin thu lại; có lỗi hay câu vừa lưu thì tự mở.
        <More summary={fc.replaceTitle} testId="worklog-jira-replace" open={errorView !== null || savedNote !== null}>
          {linkNote}
          {form}
        </More>
      ) : (
        form
      )}

      {layout.guide === "after_form" ? guide : null}

      {confirmDelete ? <DeleteTokenConfirm onClose={closeDelete} texts={fc.deleteDialog} /> : null}
    </section>
  );
}
