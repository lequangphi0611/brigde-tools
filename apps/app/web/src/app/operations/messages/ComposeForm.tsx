import { Link } from "@tanstack/react-router";
import { useId, type FormEvent } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { tools as registry } from "../../tool-registry.ts";
import { toolDisplayName } from "../../admin/invites/invite-logic.ts";
import { CopyButton } from "../CopyButton.tsx";
import { toolName } from "../errors/tool-name.ts";
import type { AudiencesDto, MessageLevel } from "./api.ts";
import { aboutHint, aboutLabel, bodyCount, editBody, MAX_BODY_CHARS, MAX_BODY_LABEL, matchPeople, skippedSentence, toOptions, type ToMode } from "./compose-logic.ts";
import { composeCopy as copy } from "./message-copy.ts";
import type { Compose } from "./use-compose.ts";
import styles from "./AdminMessagesPage.module.css";

const LEVELS: readonly MessageLevel[] = ["info", "important"];

/** Mục "Soạn tin" (223 AC-13). Không tải được người nhận hay không có ai để nhắn thì thông báo thay cho form. */
export function ComposeForm({ compose, onCheckSent }: { readonly compose: Compose; readonly onCheckSent: () => void }) {
  const { audiences } = compose;
  return (
    <section className={styles.compose} aria-labelledby="compose-heading">
      <h2 id="compose-heading" className="t-title-section">
        {copy.heading}
      </h2>
      {audiences.data === undefined ? (
        audiences.isError ? (
          <Notice variant="error" role="alert" flush testId="message-form-error" title={copy.errorTitle} actions={<Button data-testid="message-form-retry" onClick={() => void audiences.refetch()}>{copy.retry}</Button>}>
            <p>{copy.errorBody}</p>
          </Notice>
        ) : (
          <div aria-busy="true" />
        )
      ) : audiences.data.people.length === 0 ? (
        <Notice flush testId="message-no-people" title={copy.noPeopleTitle} actions={<Link to="/admin/invites" className="t-ui" data-testid="message-no-people-link">{copy.noPeopleLink}</Link>}>
          <p>{copy.noPeopleBody}</p>
        </Notice>
      ) : (
        <Fields compose={compose} audiences={audiences.data} onCheckSent={onCheckSent} />
      )}
    </section>
  );
}

function Fields({ compose, audiences, onCheckSent }: { readonly compose: Compose; readonly audiences: AudiencesDto; readonly onCheckSent: () => void }) {
  const { draft, errors, outcome, pending, refs, change } = compose;
  const id = useId();
  const count = bodyCount(draft.body);
  const trimmed = draft.body.trim();
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    void compose.submit();
  };
  return (
    <form className={styles.form} data-testid="message-form" noValidate onSubmit={submit}>
      <p className={`${styles.muted} t-body`}>{copy.lead}</p>
      <fieldset className={styles.fields} disabled={pending}>
        <div className={styles.field}>
          <label className="t-label" htmlFor={`${id}-to`}>
            {copy.to}
          </label>
          <select
            id={`${id}-to`}
            ref={refs.to}
            className={styles.select}
            data-testid="message-to"
            value={draft.mode}
            aria-invalid={errors.to !== undefined}
            aria-describedby={errors.to !== undefined ? `${id}-to-error` : undefined}
            onChange={(e) => change({ mode: e.target.value as ToMode })}
          >
            {toOptions(audiences, (tool) => toolDisplayName(registry, tool)).map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
          </select>
          {draft.mode.startsWith("tool:") ? (
            <p className={`${styles.muted} t-meta`} data-testid="message-tool-hint">
              {copy.toolHint}
            </p>
          ) : null}
          {draft.mode === "people" ? <People compose={compose} audiences={audiences} /> : null}
          {compose.notice !== null ? (
            <p className="t-meta" role="status" data-testid="message-dropped">
              {compose.notice}
            </p>
          ) : null}
          <FieldError id={`${id}-to-error`} testId="message-to-error" text={errors.to} />
        </div>

        <fieldset className={styles.group} data-testid="message-levels" aria-describedby={errors.level !== undefined ? `${id}-level-error` : undefined}>
          <legend className="t-label">{copy.level}</legend>
          {LEVELS.map((level, i) => (
            <label key={level} className={styles.level} data-testid="message-level" data-level={level}>
              <input ref={i === 0 ? refs.level : undefined} type="radio" name={`${id}-level`} checked={draft.level === level} aria-invalid={errors.level !== undefined} onChange={() => change({ level })} />
              <span className="t-body-strong">{copy.levels[level].label}</span>
              <span className={`${styles.levelHint} ${styles.muted} t-meta`}>{copy.levels[level].hint}</span>
            </label>
          ))}
          <FieldError id={`${id}-level-error`} testId="message-level-error" text={errors.level} />
        </fieldset>

        <div className={styles.field}>
          <div className={styles.fieldHead}>
            <label className="t-label" htmlFor={`${id}-body`}>
              {copy.body}
            </label>
            <p id={`${id}-counter`} className={`${styles.counter} t-meta`} data-testid="message-counter" data-over={count > MAX_BODY_CHARS}>
              {copy.counter(count, MAX_BODY_LABEL)}
            </p>
          </div>
          <textarea
            id={`${id}-body`}
            ref={refs.body}
            className={styles.area}
            data-testid="message-body"
            rows={5}
            value={draft.body}
            aria-invalid={errors.body !== undefined}
            aria-describedby={errors.body !== undefined ? `${id}-counter ${id}-body-error` : `${id}-counter`}
            onChange={(e) => change(editBody(draft, e.target.value))}
          />
          <FieldError id={`${id}-body-error`} testId="message-body-error" text={errors.body} />
        </div>

        {draft.about !== null ? (
          <div className={styles.field} data-testid="message-about">
            <label className={styles.level}>
              <input
                type="checkbox"
                checked={draft.about.on}
                aria-labelledby={`${id}-about-label`}
                aria-describedby={`${id}-about-hint`}
                onChange={(e) => change({ about: { ...draft.about!, on: e.target.checked } })}
              />
              <span id={`${id}-about-label`} className="t-body-strong">
                {aboutLabel(draft.about.value, toolName, draft.about.errorKind)}
              </span>
              <span id={`${id}-about-hint`} className={`${styles.levelHint} ${styles.muted} t-meta`}>
                {aboutHint(draft.about.value)}
              </span>
            </label>
          </div>
        ) : null}

        <div className={styles.actions}>
          <Button variant="primary" type="submit" data-testid="message-send" aria-busy={pending}>
            {pending ? copy.sending : copy.send}
          </Button>
          <CopyButton label={copy.copy} testId="message-copy" text={trimmed} disabled={trimmed === ""} getTarget={() => refs.body.current} />
        </div>
      </fieldset>

      {outcome?.kind === "sent" ? (
        <Notice variant="success" role="status" flush testId="message-sent" title={copy.sentTitle(outcome.count)} actions={<CopyButton label={copy.copy} testId="message-sent-copy" text={outcome.body} />}>
          {outcome.skipped.length > 0 ? <p>{skippedSentence(outcome.skipped)}</p> : null}
          <p>{copy.sentBody}</p>
        </Notice>
      ) : null}
      {outcome?.kind === "rejected" ? (
        <Notice variant="error" role="alert" flush testId="message-send-rejected" title={copy.rejectedTitle}>
          <p>{copy.rejectedBody}</p>
        </Notice>
      ) : null}
      {/* Ẩn trong lúc gửi lại: hỏng lần nữa thì khối mới được trình đọc màn hình đọc lại. */}
      {compose.unsure && !pending ? (
        <Notice variant="warning" role="alert" flush testId="message-send-unknown" title={copy.unknownTitle} actions={<Button data-testid="message-check-sent" onClick={onCheckSent}>{copy.checkSent}</Button>}>
          <p>{copy.unknownBody}</p>
        </Notice>
      ) : null}
    </form>
  );
}

/** "Chọn từng người…": lọc không làm mất người đã chọn. */
function People({ compose, audiences }: { readonly compose: Compose; readonly audiences: AudiencesDto }) {
  const { draft, search, setSearch, change, refs } = compose;
  const id = useId();
  return (
    <div className={styles.people} data-testid="message-people">
      <label className="t-label" htmlFor={id}>
        {copy.search}
      </label>
      <input
        id={id}
        ref={refs.search}
        type="search"
        className={styles.select}
        data-testid="message-people-search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => (e.key === "Enter" ? e.preventDefault() : undefined)}
      />
      <p className={`${styles.muted} t-meta`} role="status" data-testid="message-people-count">
        {copy.picked(draft.selected.length)}
      </p>
      <div className={styles.grid}>
        {matchPeople(audiences.people, search).map((p) => (
          <label key={p.userId} className={styles.option} data-testid="message-person" data-user-id={p.userId}>
            <input
              type="checkbox"
              checked={draft.selected.includes(p.userId)}
              onChange={(e) => change({ selected: e.target.checked ? [...draft.selected, p.userId] : draft.selected.filter((x) => x !== p.userId) })}
            />
            <span className="t-body">{p.username}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function FieldError({ id, testId, text }: { readonly id: string; readonly testId: string; readonly text: string | undefined }) {
  return text === undefined ? null : (
    <p id={id} className={`${styles.error} t-meta`} role="alert" data-testid={testId}>
      {text}
    </p>
  );
}
