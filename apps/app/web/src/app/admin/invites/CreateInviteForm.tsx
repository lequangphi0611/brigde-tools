import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { InviteCallError, type InviteDto } from "./api.ts";
import { copy } from "./invite-copy.ts";
import { canCreate, createInviteBody, DEFAULT_EXPIRY, expiryLabel, expiryOptions, expiryValue, parseExpiry, toolDisplayName, type Expiry, type Selection } from "./invite-logic.ts";
import { tools as registry } from "../../tool-registry.ts";
import { GrantPicker, ToolGrantOption } from "../shared/GrantPicker.tsx";
import { useCopy } from "../../../shared/lib/use-copy.ts";
import { useCreateInvite, useGrantableTools, useInviteNetwork } from "./use-invites.ts";
import styles from "./CreateInviteForm.module.css";

/** Khối "Tạo link mời": bộ chọn project (từ danh mục cấp được), hạn dùng, nút tạo, link vừa tạo. */
export function CreateInviteForm() {
  const tools = useGrantableTools();
  const create = useCreateInvite();
  const network = useInviteNetwork();
  const [selected, setSelected] = useState<Selection>({});
  const [expiry, setExpiry] = useState<Expiry>(DEFAULT_EXPIRY);
  const [created, setCreated] = useState<InviteDto | null>(null);
  const hintId = useId();

  const catalog = tools.data ?? [];
  const ready = canCreate(selected, catalog);
  const pending = create.isPending;
  // 190 A10: đang hiện link vừa tạo thì không nhắc "Chọn ít nhất một tool…" nữa.
  const showDisabledHint = !ready && !pending && !created?.url;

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
      const prev = cur[tool];
      const list = Array.isArray(prev) ? prev : [];
      return { ...cur, [tool]: on ? [...list, id] : list.filter((x) => x !== id) };
    });
  const toggleTool = (tool: string, on: boolean): void =>
    setSelected((cur) => {
      const { [tool]: _drop, ...rest } = cur;
      return on ? { ...rest, [tool]: true } : rest;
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
          {catalog.map((t) => {
            const name = toolDisplayName(registry, t.tool);
            if (t.scope === "none") {
              return (
                <fieldset key={t.tool} className={styles.tool} data-testid="invite-tool" data-tool={t.tool}>
                  <legend className="t-body-strong">{name}</legend>
                  <p className={`${styles.meta} t-meta`}>{copy.noneScopeHint}</p>
                  <ToolGrantOption testIdPrefix="invite" tool={t.tool} label={copy.toolOption(name)} checked={selected[t.tool] === true} onToggle={(on) => toggleTool(t.tool, on)} />
                </fieldset>
              );
            }
            const projects = t.projects ?? [];
            const chosen = selected[t.tool];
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
                    <GrantPicker
                      testIdPrefix="invite"
                      projects={projects.map((p) => ({ id: p.id, label: p.title ?? p.ref, ref: p.ref }))}
                      selected={Array.isArray(chosen) ? chosen : []}
                      onToggle={(id, on) => toggle(t.tool, id, on)}
                    />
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
            <Button variant="primary" type="submit" data-testid="invite-create" disabled={!ready || pending} aria-busy={pending} {...(showDisabledHint ? { "aria-describedby": hintId } : {})}>
              {pending ? copy.creating : copy.create}
            </Button>
            {showDisabledHint ? <span id={hintId} className="t-meta">{copy.createDisabled}</span> : null}
          </div>
          <p className={`${styles.meta} t-meta`}>{copy.rule}</p>
          {create.isError ? (
            <Notice variant="error" role="alert" testId="invite-create-error" flush>
              <p>{errorText}</p>
            </Notice>
          ) : null}
        </form>
      )}
      {/* 192: vùng báo có sẵn từ trước để trình đọc màn hình đọc được khi kết quả hiện. */}
      <p className="sr-only" role="status" data-testid="invite-created-announce">{created?.url ? copy.createdTitle : ""}</p>
      {created?.url ? <CreatedBlock key={created.id} url={created.url} loopback={network === "loopback"} /> : null}
    </section>
  );
}

function CreatedBlock({ url, loopback }: { readonly url: string; readonly loopback: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { state, copy: doCopy } = useCopy(() => inputRef.current);
  const inputId = useId();
  const blockRef = useRef<HTMLDivElement>(null);
  // 192: form dài nên kết quả hiện ở mép dưới màn hình: đưa vào tầm nhìn, focus nút sao chép.
  useEffect(() => {
    const block = blockRef.current;
    block?.scrollIntoView({ block: "nearest" });
    block?.querySelector<HTMLElement>('[data-testid="invite-created-copy"]')?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={blockRef} className={styles.created} data-testid="invite-created">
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
      {loopback ? (
        <Notice testId="invite-created-lan-note" variant="warning" flush>
          <p>{copy.createdLanNote}</p>
        </Notice>
      ) : null}
      <div role="status" className={styles.feedback}>
        {state === "copied" ? <span className={`${styles.ok} t-meta`} data-testid="invite-copied">{copy.copied}</span> : null}
        {state === "fallback" ? <span className="t-meta" data-testid="invite-copy-hint">{copy.copyFallback}</span> : null}
      </div>
      <p className={`${styles.meta} t-meta`}>{copy.createdNote}</p>
    </div>
  );
}
