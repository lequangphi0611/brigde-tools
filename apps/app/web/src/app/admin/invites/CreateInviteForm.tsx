import { Link } from "@tanstack/react-router";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { InviteCallError, type InviteDto } from "./api.ts";
import { copy } from "./invite-copy.ts";
import { canCreate, createInviteBody, DEFAULT_EXPIRY, expiryLabel, expiryOptions, expiryValue, parseExpiry, toolDisplayName, type Expiry, type Selection } from "./invite-logic.ts";
import { tools as registry } from "../../tool-registry.ts";
import { useCopy } from "./use-copy.ts";
import { useCreateInvite, useGrantableTools } from "./use-invites.ts";
import styles from "./CreateInviteForm.module.css";

/** Khối "Tạo link mời": bộ chọn project (từ danh mục cấp được), hạn dùng, nút tạo, link vừa tạo. */
export function CreateInviteForm() {
  const tools = useGrantableTools();
  const create = useCreateInvite();
  const [selected, setSelected] = useState<Selection>({});
  const [expiry, setExpiry] = useState<Expiry>(DEFAULT_EXPIRY);
  const [created, setCreated] = useState<InviteDto | null>(null);
  const hintId = useId();

  const scoped = (tools.data ?? []).filter((t) => t.scope === "project");
  const ready = canCreate(selected, scoped);
  const pending = create.isPending;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!ready || pending) return;
    setCreated(null);
    create.mutate(createInviteBody(selected, expiry), {
      onSuccess: (invite) => {
        setCreated(invite);
        setSelected({});
      },
      onError: (e) => {
        if (e instanceof InviteCallError && e.code === "project_not_found") setSelected({});
      },
    });
  };

  const toggle = (tool: string, id: string, on: boolean): void =>
    setSelected((cur) => {
      const list = cur[tool] ?? [];
      return { ...cur, [tool]: on ? [...list, id] : list.filter((x) => x !== id) };
    });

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
          {scoped.map((t) => {
            const name = toolDisplayName(registry, t.tool);
            const projects = t.projects ?? [];
            return (
              <fieldset key={t.tool} className={styles.tool} data-testid="invite-tool" data-tool={t.tool}>
                <legend className="t-body-strong">{name}</legend>
                {projects.length === 0 ? (
                  <Notice testId="invite-no-projects" title={copy.noProjectsTitle} flush actions={<Link to="/" className="t-ui" data-testid="invite-no-projects-link">{copy.noProjectsLink(name)}</Link>}>
                    <p>{copy.noProjectsBody(name)}</p>
                  </Notice>
                ) : (
                  <>
                    <p className={`${styles.meta} t-meta`}>{copy.projectsHint}</p>
                    <div className={styles.options}>
                      {projects.map((p) => (
                        <label key={p.id} className={styles.option} data-testid="invite-project-option" data-project-id={p.id}>
                          <input type="checkbox" checked={(selected[t.tool] ?? []).includes(p.id)} onChange={(e) => toggle(t.tool, p.id, e.target.checked)} />
                          <span className="t-body">{p.title ?? p.ref}</span>
                          <span className={`${styles.ref} t-meta`}>{p.ref}</span>
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </fieldset>
            );
          })}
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
