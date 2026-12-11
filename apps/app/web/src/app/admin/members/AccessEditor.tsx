import { useId, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { tools as registry } from "../../tool-registry.ts";
import { toolDisplayName, type Selection } from "../invites/invite-logic.ts";
import { useGrantableTools } from "../invites/use-invites.ts";
import { GrantPicker, ToolGrantOption } from "../shared/GrantPicker.tsx";
import type { MemberDto } from "./api.ts";
import { copy } from "./member-copy.ts";
import { accessBody, accessToSelection, pickerProjects } from "./member-logic.ts";
import { useSetAccess } from "./use-members.ts";
import styles from "./MemberPanels.module.css";

interface AccessEditorProps {
  readonly member: MemberDto;
  readonly onClose: () => void;
  readonly onError: (status: number, code: string) => void;
}

/** Hộp thoại "Sửa quyền": bộ chọn project dùng lại từ 058 (bỏ hết project = thu hồi translator) và ô chọn cho tool không theo project (088). */
export function AccessEditor({ member, onClose, onError }: AccessEditorProps) {
  const catalog = useGrantableTools();
  const save = useSetAccess();
  // Lựa chọn ban đầu cần danh mục (scope của tool); khi danh mục chưa về, form chưa hiện nên chưa có lựa chọn của người dùng.
  const [edited, setEdited] = useState<Selection | null>(null);
  const selected: Selection = edited ?? accessToSelection(member.access, catalog.data ?? []);
  const [failed, setFailed] = useState(false);
  const headingId = useId();

  const toggle = (tool: string, id: string, on: boolean): void => {
    const prev = selected[tool];
    const list = Array.isArray(prev) ? prev : [];
    setEdited({ ...selected, [tool]: on ? [...list, id] : list.filter((x) => x !== id) });
  };
  const toggleTool = (tool: string, on: boolean): void => {
    const { [tool]: _drop, ...rest } = selected;
    setEdited(on ? { ...rest, [tool]: true } : rest);
  };

  const submit = (): void => {
    setFailed(false);
    save.mutate(
      { id: member.id, body: accessBody(selected) },
      {
        onSuccess: onClose,
        onError: (e) => {
          setFailed(true);
          const err = e as { status?: number; code?: string };
          if (err.status === 404 || err.status === 409) {
            onError(err.status, err.code ?? "");
            onClose();
          }
        },
      },
    );
  };


  return (
    <Dialog testId="member-access-editor" labelledBy={headingId} wide initialFocus={['input[type="checkbox"]', '[data-testid="member-access-cancel"]']} onDismiss={onClose}>
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{copy.accessTitle(member.username)}</h2>
      <p className={`${styles.muted} t-meta`}>{copy.accessHint}</p>
      {catalog.isPending ? (
        <p className="t-meta" role="status" data-testid="member-access-loading">{copy.catalogLoading}</p>
      ) : catalog.isError ? (
        <Notice variant="error" role="alert" testId="member-access-catalog-error" title={copy.catalogErrorTitle} flush actions={<Button data-testid="member-access-catalog-retry" onClick={() => void catalog.refetch()}>{copy.retry}</Button>}>
          <p>{copy.catalogErrorBody}</p>
        </Notice>
      ) : (
        (catalog.data ?? []).map((t) => {
          const name = toolDisplayName(registry, t.tool);
          if (t.scope === "none") {
            return (
              <fieldset key={t.tool} className={styles.tool}>
                <legend className="t-label">{name}</legend>
                <ToolGrantOption testIdPrefix="member-access" tool={t.tool} label={copy.toolOption(name)} checked={selected[t.tool] === true} onToggle={(on) => toggleTool(t.tool, on)} disabled={save.isPending} />
              </fieldset>
            );
          }
          const projects = pickerProjects(t, member.access);
          const chosen = selected[t.tool];
          return (
            <fieldset key={t.tool} className={styles.tool}>
              <legend className="t-label">{name}</legend>
              {(t.projects ?? []).length === 0 ? <p className={`${styles.muted} t-meta`} data-testid="member-access-no-projects">{copy.catalogEmpty}</p> : null}
              {projects.length > 0 ? <GrantPicker testIdPrefix="member-access" projects={projects} selected={Array.isArray(chosen) ? chosen : []} onToggle={(id, on) => toggle(t.tool, id, on)} disabled={save.isPending} /> : null}
            </fieldset>
          );
        })
      )}
      <p className={`${styles.muted} t-meta`}>{copy.accessNoLogout}</p>
      {failed ? <p className={`${styles.error} t-meta`} role="alert" data-testid="member-access-error">{copy.accessFailed}</p> : null}
      <div className={styles.actions}>
        <Button variant="primary" data-testid="member-access-save" disabled={save.isPending || catalog.isPending || catalog.isError} aria-busy={save.isPending ? "true" : undefined} onClick={submit}>{copy.accessSave}</Button>
        <Button variant="secondary" data-testid="member-access-cancel" onClick={onClose}>{copy.cancel}</Button>
      </div>
    </Dialog>
  );
}
