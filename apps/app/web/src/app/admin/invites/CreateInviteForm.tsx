import { Link } from "@tanstack/react-router";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { InviteCallError, type InviteDto } from "./api.ts";
import { copy } from "./invite-copy.ts";
import { canCreate, createInviteBody, DEFAULT_EXPIRY, expiryLabel, expiryOptions, expiryValue, parseExpiry, type Expiry } from "./invite-logic.ts";
import { useCopy } from "./use-copy.ts";
import { useCreateInvite, useGrantableTools } from "./use-invites.ts";
import styles from "./CreateInviteForm.module.css";

const TOOL_ID = "translator";

/** Khối "Tạo link mời": bộ chọn project (từ danh mục cấp được), hạn dùng, nút tạo, link vừa tạo. */
export function CreateInviteForm() {
  const tools = useGrantableTools();
  const create = useCreateInvite();
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [expiry, setExpiry] = useState<Expiry>(DEFAULT_EXPIRY);
  const [created, setCreated] = useState<InviteDto | null>(null);
  const hintId = useId();

  const projects = tools.data?.find((t) => t.tool === TOOL_ID)?.projects ?? [];
  const ids = projects.map((p) => p.id);
  const ready = canCreate(selected, ids);
  const pending = create.isPending;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!ready || pending) return;
    setCreated(null);
    create.mutate(createInviteBody(TOOL_ID, selected, expiry), {
      onSuccess: (invite) => {
        setCreated(invite);
        setSelected([]);
      },
      onError: (e) => {
        if (e instanceof InviteCallError && e.code === "project_not_found") setSelected([]);
      },
    });
  };

  const toggle = (id: string, on: boolean): void => setSelected((cur) => (on ? [...cur, id] : cur.filter((x) => x !== id)));

  const error = create.error;
  const errorText = error instanceof InviteCallError && error.code === "project_not_found" ? copy.createProjectGone : copy.createFailed;

  return (
    <section aria-labelledby="invite-create-h" className={styles.section}>
      <h2 id="invite-create-h" className="t-title-section">{copy.createH}</h2>
      {tools.isPending ? (
        <p className="t-meta" data-testid="invite-form-loading" role="status">{copy.loadingForm}</p>
      ) : tools.isError ? (
        <Notice variant="error" role="alert" testId="invite-form-error" title={copy.formErrorTitle} actions={<Button data-testid="invite-form-retry" onClick={() => void tools.refetch()}>{copy.retry}</Button>}>
          <p>{copy.formErrorBody}</p>
        </Notice>
      ) : (
        <form className={styles.form} data-testid="invite-form" onSubmit={submit}>
          <fieldset className={styles.tool} data-testid="invite-tool" data-tool={TOOL_ID}>
            <legend className="t-body-strong">{copy.toolName}</legend>
            {projects.length === 0 ? (
              <Notice testId="invite-no-projects" title={copy.noProjectsTitle} flush actions={<Link to="/" className="t-ui" data-testid="invite-no-projects-link">{copy.noProjectsLink}</Link>}>
                <p>{copy.noProjectsBody}</p>
              </Notice>
            ) : (
              <>
                <p className={`${styles.meta} t-meta`}>{copy.projectsHint}</p>
                <div className={styles.options}>
                  {projects.map((p) => (
                    <label key={p.id} className={styles.option} data-testid="invite-project-option" data-project-id={p.id}>
                      <input type="checkbox" checked={selected.includes(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
                      <span className="t-body">{p.title ?? p.ref}</span>
                      <span className={`${styles.ref} t-meta`}>{p.ref}</span>
                    </label>
                  ))}
                </div>
              </>
            )}
          </fieldset>
          <label className={styles.field}>
            <span className="t-label">{copy.expiryLabel}</span>
            <select className={styles.select} data-testid="invite-expiry" value={expiryValue(expiry)} onChange={(e) => setExpiry(parseExpiry(e.target.value))}>
              {expiryOptions.map((o) => (
                <option key={expiryValue(o)} value={expiryValue(o)}>{expiryLabel(o)}</option>
              ))}
            </select>
          </label>
          <div className={styles.actions}>
            <Button variant="primary" type="submit" data-testid="invite-create" disabled={!ready || pending} aria-busy={pending} {...(!ready ? { "aria-describedby": hintId } : {})}>
              {pending ? copy.creating : copy.create}
            </Button>
            {!ready && !pending ? <span id={hintId} className="t-meta">{copy.createDisabled}</span> : null}
          </div>
          <p className={`${styles.meta} t-meta`}>{copy.rule}</p>
          {create.isError ? (
            <Notice variant="error" role="alert" testId="invite-create-error" flush>
              <p>{errorText}</p>
            </Notice>
          ) : null}
        </form>
      )}
      {created?.url ? <CreatedBlock key={created.id} url={created.url} /> : null}
    </section>
  );
}

function CreatedBlock({ url }: { readonly url: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { state, copy: doCopy } = useCopy(() => inputRef.current);
  const inputId = useId();
  return (
    <div className={styles.created} data-testid="invite-created">
      <p className="t-body-strong">{copy.createdTitle}</p>
      <label htmlFor={inputId} className="sr-only">{copy.createdUrlLabel}</label>
      <div className={styles.urlRow}>
        <input
          id={inputId}
          ref={inputRef}
          readOnly
          value={url}
          className={`${styles.url} ${state === "fallback" ? styles.urlSelected : ""}`}
          data-testid="invite-created-url"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button data-testid="invite-created-copy" onClick={() => void doCopy(url)}>{copy.copyButton}</Button>
      </div>
      <div role="status" className={styles.feedback}>
        {state === "copied" ? <span className={`${styles.ok} t-meta`} data-testid="invite-copied">{copy.copied}</span> : null}
        {state === "fallback" ? <span className="t-meta" data-testid="invite-copy-hint">{copy.copyFallback}</span> : null}
      </div>
      <p className={`${styles.meta} t-meta`}>{copy.createdNote}</p>
    </div>
  );
}
