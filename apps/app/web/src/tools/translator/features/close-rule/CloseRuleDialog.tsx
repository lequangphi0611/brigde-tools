import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { RulesPicker } from "../add-project/index.ts";
import { Fact, Facts, RichText } from "../status/index.ts";
import type { CopyRole } from "../../shared/github-hint.ts";
import { closeRuleCopy } from "./close-rule-copy.ts";
import { closeRuleDialogView, closeRuleErrorIsFinal, refreshOnClose } from "./close-rule-logic.ts";
import { useCloseRule } from "./use-close-rule.ts";
import styles from "./CloseRuleDialog.module.css";

interface CloseRuleDialogProps {
  readonly seq: number;
  /** Tên board như nơi mở hiện (`projectName`): tiêu đề không đổi theo `title` của phản hồi. */
  readonly name: string;
  readonly role: CopyRole;
  /** Đóng (Huỷ/Đóng/Escape). `refresh`: board đã không còn (inspect 404 hoặc lưu trả `project_not_found`), nơi mở nên làm mới. */
  readonly onClose: (refresh: boolean) => void;
}

type FocusTarget = "cancel" | "save";

/**
 * Hộp sửa quy tắc đóng (120b UI-3), chung admin (`/admin/projects`) và member là người thêm (đầu Backlog). Mỗi lần mở kiểm mới; form ban
 * đầu là quy tắc đang lưu; lưu xong thay form bằng tóm tắt. Focus đầu ở nút Huỷ; cha trả focus khi đóng. Đang lưu thì không đóng được.
 */
export function CloseRuleDialog({ seq, name, role, onClose }: CloseRuleDialogProps) {
  const rule = useCloseRule(seq);
  const headingId = useId();
  const bodyId = useId();
  const currentId = useId();
  const radioName = useId();
  const actionsRef = useRef<HTMLDivElement>(null);
  const [focusTo, setFocusTo] = useState<FocusTarget | null>(null);
  const view = closeRuleDialogView({ name, role, inspect: rule.inspect, stale: rule.stale, saveError: rule.saveError, saved: rule.saved });

  // Focus sau khi DOM của state mới đã dựng (nút Thử lại / Lưu rời DOM, Huỷ đổi chữ).
  useEffect(() => {
    if (focusTo === null) return;
    actionsRef.current?.querySelector<HTMLElement>(`[data-testid="close-rule-${focusTo}"]`)?.focus();
    setFocusTo(null);
  }, [focusTo]);

  const close = (): void => {
    if (!rule.saving) onClose(refreshOnClose(rule.inspect, rule.saveError));
  };
  const save = (): void => {
    void rule.save().then((result) => {
      if (result === null) return;
      setFocusTo(result.kind === "saved" || closeRuleErrorIsFinal(result.code) ? "cancel" : "save");
    });
  };

  return (
    <Dialog
      testId="close-rule-dialog"
      labelledBy={headingId}
      describedBy={bodyId}
      initialFocus={['[data-testid="close-rule-cancel"]']}
      dismissible={!rule.saving}
      onDismiss={close}
      wide
      busy={rule.saving}
      data-seq={String(seq)}
      data-state={view.state}
      {...(view.reason !== null ? { "data-reason": view.reason } : {})}
    >
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{view.title}</h2>
      {view.state === "loading" ? (
        <p id={bodyId} className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="close-rule-loading">{closeRuleCopy.loading}</p>
      ) : null}
      {view.loadError !== null ? (
        <Notice
          variant="error"
          role="alert"
          flush
          id={bodyId}
          testId="close-rule-load-error"
          title={view.loadError.title}
          data-error-code={view.loadError.code}
          {...(view.loadError.reason !== null ? { "data-reason": view.loadError.reason } : {})}
          actions={
            <Button
              data-testid="close-rule-retry"
              onClick={() => {
                rule.retry();
                setFocusTo("cancel");
              }}
            >
              {closeRuleCopy.retry}
            </Button>
          }
        >
          <p><RichText text={view.loadError.body} /></p>
        </Notice>
      ) : null}
      {view.body !== null ? <p id={bodyId} className="t-body">{view.body}</p> : null}
      {view.current !== null ? (
        <div className={styles.current}>
          <p id={currentId} className={`${styles.muted} t-label`}>{closeRuleCopy.currentLabel}</p>
          <Facts testId="close-rule-current" labelledBy={currentId}>
            <Fact label={closeRuleCopy.fieldLabel} testId="close-rule-current-field">{view.current.field}</Fact>
            <Fact label={closeRuleCopy.closedLabel} testId="close-rule-current-closed">{view.current.closed}</Fact>
          </Facts>
        </div>
      ) : null}
      {view.stale !== null ? (
        <Notice variant="warning" role="note" flush testId="close-rule-stale" data-kind={view.stale.kind} title={view.stale.title}>
          <p>{view.stale.text}</p>
        </Notice>
      ) : null}
      {view.state === "ready" && rule.data !== null && rule.form !== null ? (
        <RulesPicker
          testIdPrefix="close-rule"
          radioName={radioName}
          fields={rule.data.fields}
          suggestion={rule.data.suggestion}
          form={rule.form}
          disabled={view.formDisabled || rule.saving}
          showSuggestedNote={false}
          onSelectField={rule.selectField}
          onToggle={rule.toggle}
        />
      ) : null}
      {view.state === "ready" ? <p className={`${styles.muted} t-meta`} data-testid="close-rule-apply-note">{closeRuleCopy.applyNote}</p> : null}
      {view.saved !== null ? (
        <div id={bodyId} className={styles.saved} role="status" data-testid="close-rule-saved" data-changed={String(view.saved.changed)}>
          <p className="t-body">{view.saved.text}</p>
          <Facts>
            <Fact label={closeRuleCopy.fieldLabel} testId="close-rule-saved-field">{view.saved.field}</Fact>
            <Fact label={closeRuleCopy.closedLabel} testId="close-rule-saved-closed">{view.saved.closed}</Fact>
          </Facts>
          {view.saved.apply !== null ? <p className={`${styles.muted} t-meta`}>{view.saved.apply}</p> : null}
        </div>
      ) : null}
      {view.error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="close-rule-error" data-error-code={view.error.code}>{view.error.text}</p>
      ) : null}
      <div ref={actionsRef} className={styles.actions}>
        {view.canSave ? (
          <Button variant="primary" data-testid="close-rule-save" disabled={rule.saving} aria-busy={rule.saving ? "true" : undefined} onClick={save}>
            {rule.saving ? closeRuleCopy.saving : closeRuleCopy.save}
          </Button>
        ) : null}
        <Button variant="secondary" data-testid="close-rule-cancel" disabled={rule.saving} onClick={close}>{view.cancelLabel}</Button>
      </div>
    </Dialog>
  );
}
