import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { CatchupCallError, type SettingsDto, type WorkspaceDto } from "./api.ts";
import { blockRepeatEnter, RemoveWorkspaceConfirm } from "./RemoveWorkspaceConfirm.tsx";
import { copy } from "./source-settings-copy.ts";
import { hostHint, hostPlaceholder, isOrgHost, removalImpact, removedNote, visibleWorkspaceError, workspaceErrorView, workspaceStateLabel, workspaceStateOf, type RemovalImpact, type WorkspaceFailure } from "./source-settings-logic.ts";
import { useFocusRequest } from "../../shared/use-focus-request.ts";
import { useAddWorkspace, useReadSettings } from "./use-source-settings.ts";
import styles from "./SourceSettings.module.css";

interface WorkspaceBlockProps {
  readonly view: SettingsDto;
}

/** Câu báo về lần thao tác gần nhất trên danh sách. */
type Note =
  | { readonly kind: "added" | "gone"; readonly name: string }
  | { readonly kind: "removed"; readonly name: string; readonly impact: RemovalImpact }
  | null;

/** Khối "Workspace được phép": danh sách, form thêm (khi đã có domain) và hộp xác nhận xoá. */
export function WorkspaceBlock({ view }: WorkspaceBlockProps) {
  const add = useAddWorkspace();
  const [name, setName] = useState("");
  const [host, setHost] = useState("");
  const [failure, setFailure] = useState<WorkspaceFailure | null>(null);
  const readSettings = useReadSettings();
  const [note, setNote] = useState<Note>(null);
  /** `round` > 0: hộp được hỏi lại sau 409; dùng làm `key` để hộp gắn lại và focus về "Huỷ". */
  const [removing, setRemoving] = useState<{ readonly workspace: WorkspaceDto; readonly round: number } | null>(null);
  const sending = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const hostRef = useRef<HTMLInputElement>(null);
  const removeRef = useRef<HTMLButtonElement | null>(null);
  const requestFocus = useFocusRequest();
  const headingId = useId();
  const formHeadingId = useId();
  const nameId = useId();
  const nameHintId = useId();
  const hostId = useId();
  const hostHintId = useId();
  const errorId = useId();
  const w = copy.workspace;
  const state = workspaceStateOf(view);
  const error = visibleWorkspaceError(failure, view.domain);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setFailure(null);
    setNote(null);
    add.mutate(
      { name, host },
      {
        onSuccess: (saved) => {
          setName("");
          setHost("");
          // Tên như server đã lưu (đã bỏ khoảng trắng thừa); workspace mới đứng cuối.
          setNote({ kind: "added", name: saved.workspaces.at(-1)?.name ?? name });
          requestFocus(nameRef);
        },
        onError: (err) => {
          const code = err instanceof CatchupCallError ? err.code : "network";
          const domain = readSettings()?.domain ?? null;
          setFailure({ code, domain });
          const next = workspaceErrorView(code, domain);
          if (next.field === "name") requestFocus(nameRef);
          else if (next.field === "host") requestFocus(hostRef);
        },
        onSettled: () => {
          sending.current = false;
        },
      },
    );
  };

  const errorLine =
    error !== null ? (
      <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="catchup-workspace-error" data-error={error.code}>
        {error.message}
      </p>
    ) : null;

  const field = (of: "name" | "host", hintId: string) => ({
    className: `${styles.input} ${of === "name" ? styles.inputText : ""} ${error?.field === of ? styles.inputInvalid : ""}`,
    readOnly: add.isPending,
    autoComplete: "off",
    spellCheck: false,
    "aria-invalid": error?.field === of ? ("true" as const) : undefined,
    "aria-describedby": error?.field === of ? `${hintId} ${errorId}` : hintId,
  });

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="catchup-workspace-block" data-state={state}>
      <div className={styles.head}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{w.title}</h2>
        <StatusBadge tone={state === "list" ? "ok" : "neutral"} data-testid="catchup-workspace-state" data-state={state}>
          {workspaceStateLabel(view.workspaces.length)}
        </StatusBadge>
      </div>
      <p className={`${styles.muted} t-meta`}>{w.description}</p>
      <div role="status">
        {note?.kind === "removed" ? <p className={`${styles.ok} t-meta`} data-testid="catchup-workspace-removed-note">{removedNote(note.name, note.impact)}</p> : null}
        {note?.kind === "gone" ? <p className={`${styles.warn} t-meta`} data-testid="catchup-workspace-gone">{w.gone(note.name)}</p> : null}
      </div>
      {state === "needs_domain" ? (
        <p className="t-body" data-testid="catchup-workspace-needs-domain">{w.needsDomain}</p>
      ) : state === "empty" ? (
        <p className="t-body" data-testid="catchup-workspace-empty">{w.empty}</p>
      ) : (
        <ul className={styles.list} data-testid="catchup-workspace-list">
          {view.workspaces.map((ws) => (
            <li key={ws.id} className={styles.row} data-testid="catchup-workspace-row" data-workspace-id={ws.id}>
              <span className={styles.rowText}>
                <span className="t-body-strong" data-testid="catchup-workspace-name">{ws.name}</span>
                <span className={`${styles.host} t-meta`} data-testid="catchup-workspace-host">{ws.host}</span>
                {isOrgHost(ws.host, view.domain) ? (
                  <span className={`${styles.warn} t-meta`} data-testid="catchup-workspace-org-host">{w.orgHost}</span>
                ) : null}
              </span>
              <Button
                variant="ghost"
                aria-label={w.removeLabel(ws.name)}
                data-testid="catchup-workspace-remove"
                onClick={(e) => {
                  removeRef.current = e.currentTarget;
                  setNote(null);
                  setRemoving({ workspace: ws, round: 0 });
                }}
                onKeyDown={blockRepeatEnter}
              >
                {w.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {view.domain !== null ? (
        <form className={`${styles.form} ${styles.formWide}`} noValidate onSubmit={submit} aria-labelledby={formHeadingId} data-testid="catchup-workspace-form">
          <h3 id={formHeadingId} className={`${styles.heading} t-body-strong`}>{w.formTitle}</h3>
          <div className={styles.pair}>
            <div className={styles.field}>
              <label htmlFor={nameId} className="t-label">{w.nameLabel}</label>
              <input
                id={nameId}
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={w.namePlaceholder}
                data-testid="catchup-workspace-name-input"
                {...field("name", nameHintId)}
              />
              <p id={nameHintId} className={`${styles.muted} t-meta`}>{w.nameHint}</p>
              {error?.field === "name" ? errorLine : null}
            </div>
            <div className={styles.field}>
              <label htmlFor={hostId} className="t-label">{w.hostLabel}</label>
              <input
                id={hostId}
                ref={hostRef}
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder={hostPlaceholder(view.domain)}
                data-testid="catchup-workspace-host-input"
                {...field("host", hostHintId)}
              />
              <p id={hostHintId} className={`${styles.muted} t-meta`} data-testid="catchup-workspace-host-hint">{hostHint(view.domain)}</p>
              {error?.field === "host" ? errorLine : null}
            </div>
          </div>
          {error?.field === "form" ? errorLine : null}
          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={add.isPending} aria-busy={add.isPending ? "true" : undefined} data-testid="catchup-workspace-add">
              {add.isPending ? w.adding : w.add}
            </Button>
          </div>
        </form>
      ) : error?.code === "domain_not_set" ? (
        errorLine
      ) : null}
      <div role="status">
        {note?.kind === "added" ? <p className={`${styles.ok} t-meta`} data-testid="catchup-workspace-added-note">{w.addedNote(note.name)}</p> : null}
      </div>
      {removing !== null ? (
        <RemoveWorkspaceConfirm
          key={removing.round}
          workspace={removing.workspace}
          changed={removing.round > 0}
          onAskAgain={(workspace) => setRemoving({ workspace, round: removing.round + 1 })}
          onCancel={() => {
            setRemoving(null);
            requestFocus(removeRef);
          }}
          onDone={(outcome) => {
            setFailure(null);
            const { name } = removing.workspace;
            setNote(outcome === "removed" ? { kind: "removed", name, impact: removalImpact(removing.workspace) } : { kind: "gone", name });
            setRemoving(null);
            requestFocus(headingRef);
          }}
        />
      ) : null}
    </section>
  );
}
