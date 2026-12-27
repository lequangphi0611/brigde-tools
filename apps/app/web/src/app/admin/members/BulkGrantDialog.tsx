import { useId, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { tools as registry } from "../../tool-registry.ts";
import { toolDisplayName } from "../invites/invite-logic.ts";
import { useGrantableTools } from "../invites/use-invites.ts";
import { GrantPicker } from "../shared/GrantPicker.tsx";
import type { BulkGrantResultDto, MemberDto } from "./api.ts";
import { alreadyHas, bulkCandidates, bulkGrantBody, canBulkGrant, chooseTool, EMPTY_BULK, selectAll, toggleIn, type BulkSelection } from "./bulk-grant-logic.ts";
import { copy } from "./member-copy.ts";
import { useBulkGrant } from "./use-members.ts";
import styles from "./MemberPanels.module.css";

interface BulkGrantDialogProps {
  readonly members: readonly MemberDto[];
  readonly onClose: () => void;
  readonly onDone: (toolName: string, results: readonly BulkGrantResultDto[]) => void;
}

/**
 * Hộp thoại "Cấp thêm quyền cho nhiều người" (131): chọn một tool (không chọn sẵn), board nếu tool theo board (≥ 1, chỉ board đang theo dõi),
 * người nhận là member chưa khoá (không tick sẵn). Chỉ cộng thêm: server giữ quyền đang có của từng người.
 */
export function BulkGrantDialog({ members, onClose, onDone }: BulkGrantDialogProps) {
  const catalog = useGrantableTools();
  const grant = useBulkGrant();
  const [sel, setSel] = useState<BulkSelection>(EMPTY_BULK);
  const [failed, setFailed] = useState(false);
  const headingId = useId();
  const tools = catalog.data ?? [];
  const candidates = bulkCandidates(members);
  const chosen = tools.find((t) => t.tool === sel.tool);
  const allOn = candidates.length > 0 && candidates.every((m) => sel.userIds.includes(m.id));
  const busy = grant.isPending;

  const submit = (): void => {
    if (!canBulkGrant(sel, tools) || chosen === undefined) return;
    setFailed(false);
    const name = toolDisplayName(registry, chosen.tool);
    grant.mutate(bulkGrantBody(sel, tools), {
      onSuccess: (data) => onDone(name, data.results),
      onError: () => setFailed(true),
    });
  };

  return (
    <Dialog testId="member-bulk-dialog" labelledBy={headingId} wide initialFocus={['input[type="radio"]', '[data-testid="member-bulk-cancel"]']} onDismiss={onClose} busy={busy}>
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{copy.bulkTitle}</h2>
      <p className={`${styles.muted} t-meta`}>{copy.bulkHint}</p>
      {catalog.isPending ? (
        <p className="t-meta" role="status" data-testid="member-bulk-loading">{copy.catalogLoading}</p>
      ) : catalog.isError ? (
        <Notice variant="error" role="alert" testId="member-bulk-catalog-error" title={copy.catalogErrorTitle} flush actions={<Button data-testid="member-bulk-catalog-retry" onClick={() => void catalog.refetch()}>{copy.retry}</Button>}>
          <p>{copy.catalogErrorBody}</p>
        </Notice>
      ) : (
        <>
          <fieldset className={styles.tool}>
            <legend className="t-label">{copy.bulkTool}</legend>
            <div className={styles.options}>
              {tools.map((t) => (
                <label key={t.tool} className={styles.option} data-testid="member-bulk-tool-option" data-tool={t.tool}>
                  <input type="radio" name={`${headingId}-tool`} checked={sel.tool === t.tool} disabled={busy} onChange={() => setSel((s) => chooseTool(s, t.tool))} />
                  <span className="t-body">{toolDisplayName(registry, t.tool)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {chosen?.scope === "project" ? (
            <fieldset className={styles.tool}>
              <legend className="t-label">{copy.bulkProjects}</legend>
              {(chosen.projects ?? []).length === 0 ? (
                <p className={`${styles.muted} t-meta`} data-testid="member-bulk-no-projects">{copy.bulkNoProjects}</p>
              ) : (
                <>
                  <p className={`${styles.muted} t-meta`}>{copy.bulkProjectsHint}</p>
                  <GrantPicker
                    testIdPrefix="member-bulk"
                    projects={(chosen.projects ?? []).map((p) => ({ id: p.id, label: p.title ?? p.ref, ref: p.ref }))}
                    selected={sel.projects}
                    onToggle={(id, on) => setSel((s) => ({ ...s, projects: toggleIn(s.projects, id, on) }))}
                    disabled={busy}
                  />
                </>
              )}
            </fieldset>
          ) : null}
          <fieldset className={styles.tool}>
            <legend className="t-label">{copy.bulkMembers}</legend>
            <div className={styles.options}>
              <label className={styles.option} data-testid="member-bulk-select-all">
                <input type="checkbox" checked={allOn} disabled={busy} onChange={(e) => setSel((s) => selectAll(s, candidates, e.target.checked))} />
                <span className="t-body">{copy.bulkSelectAll}</span>
              </label>
              {candidates.map((m) => (
                <label key={m.id} className={styles.option} data-testid="member-bulk-member-option" data-member-id={String(m.id)}>
                  <input type="checkbox" checked={sel.userIds.includes(m.id)} disabled={busy} onChange={(e) => setSel((s) => ({ ...s, userIds: toggleIn(s.userIds, m.id, e.target.checked) }))} />
                  <span className="t-body">{m.username}</span>
                  {alreadyHas(m, sel, tools) ? <span className={`${styles.muted} t-meta`} data-testid="member-bulk-member-has">{copy.bulkHas}</span> : null}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
      {failed ? <p className={`${styles.error} t-meta`} role="alert" data-testid="member-bulk-error">{copy.bulkFailed}</p> : null}
      <div className={`${styles.actions} ${styles.stickyActions}`}>
        <Button variant="primary" data-testid="member-bulk-save" disabled={busy || !canBulkGrant(sel, tools)} aria-busy={busy ? "true" : undefined} onClick={submit}>{copy.bulkSave}</Button>
        <Button variant="secondary" data-testid="member-bulk-cancel" onClick={onClose}>{copy.cancel}</Button>
      </div>
    </Dialog>
  );
}
