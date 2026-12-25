import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCheck, IconRetry, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import type { VersionStamp } from "./api.ts";
import { OpenActiveLink } from "./OpenActiveLink.tsx";
import { copy, reviewCopy, setCopy, ticketCheckCopy } from "./rules-copy.ts";
import { conflictBody, type SaveErrorKind } from "./rules-logic.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "./RulesSaveBar.module.css";

interface RulesSaveBarProps {
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly reloading: boolean;
  readonly conflict: { readonly current: VersionStamp | null } | null;
  /** Lưu đã gặp `404 rule_set_not_found` (094): Notice set-gone ở chỗ của Notice xung đột, "Lưu" vô hiệu. */
  readonly gone: boolean;
  /** Câu sau `200`, `null` khi không hiện (chưa lưu, đang lưu, form có thay đổi trở lại). */
  readonly saved: { readonly version: number; readonly changed: boolean } | null;
  /** 192: số ticket cần xem lại của phiên bản vừa lưu (lần kiểm tự chạy sau lưu). */
  readonly ticketWarnings: number;
  readonly onShowTickets: () => void;
  /** Số lỗi kiểm còn lại (gồm path không ứng ô nào). */
  readonly errorCount: number;
  /** 098: lỗi đến từ lần "Cải thiện instruction bằng AI" bị chặn: câu "AI chưa xem được" thay câu "chưa lưu". */
  readonly reviewBlocked: boolean;
  readonly saveError: SaveErrorKind | null;
  /** `id` của nút Lưu (trang đưa focus về sau lưu 200). */
  readonly saveId: string;
  readonly onDiscard: () => void;
  readonly onReload: () => void;
  readonly onFirstError: () => void;
  readonly onOpenActive: () => void;
}

/**
 * Thanh lưu dính đáy (093 UI): Notice xung đột + "Tải bản mới nhất"; chỉ báo "Có thay đổi chưa lưu" (chữ, ngoài vùng live); vùng `status`
 * (câu đã lưu) và vùng `alert` (tóm tắt lỗi kiểm / dòng lỗi lưu) luôn có trong DOM; "Huỷ thay đổi" và "Lưu" (`type="submit"` của form).
 */
export function RulesSaveBar({ dirty, saving, reloading, conflict, gone, saved, ticketWarnings, onShowTickets, errorCount, reviewBlocked, saveError, saveId, onDiscard, onReload, onFirstError, onOpenActive }: RulesSaveBarProps) {
  return (
    <div className={styles.bar} data-testid="worklog-rules-savebar">
      {gone ? (
        <Notice variant="warning" role="alert" flush testId="worklog-rules-set-gone" title={setCopy.gone.title} actions={<OpenActiveLink variant="secondary" onClick={onOpenActive} />}>
          <p>{setCopy.gone.body}</p>
        </Notice>
      ) : conflict !== null ? (
        <Notice
          variant="warning"
          role="alert"
          flush
          testId="worklog-rules-conflict"
          title={copy.conflict.title}
          {...(conflict.current !== null ? { "data-current-version": String(conflict.current.version) } : {})}
          actions={
            <Button variant="secondary" data-testid="worklog-rules-reload" disabled={reloading} aria-busy={reloading ? "true" : undefined} onClick={onReload}>
              <IconRetry />
              {copy.conflict.reload}
            </Button>
          }
        >
          <p>{conflictBody(conflict.current)}</p>
        </Notice>
      ) : null}
      <div className={styles.line}>
        {dirty ? (
          <StatusBadge tone="warning" data-testid="worklog-rules-dirty">
            {copy.dirty}
          </StatusBadge>
        ) : null}
        <div role="status" className={styles.live}>
          {saved !== null ? (
            <p
              className={`${styles.note} ${saved.changed ? styles.ok : styles.muted} t-meta`}
              data-testid="worklog-rules-saved"
              data-version={saved.version}
              data-changed={String(saved.changed)}
            >
              <IconCheck />
              <span>{saved.changed ? copy.saved(saved.version) : copy.unchanged(saved.version)}</span>
            </p>
          ) : null}
          {saved !== null && ticketWarnings > 0 ? (
            <>
              <p className={`${styles.note} ${styles.warning} t-meta`} data-testid="worklog-rules-saved-tickets" data-count={ticketWarnings}>
                <IconWarn />
                <span>{ticketCheckCopy.warnCount(ticketWarnings)}</span>
              </p>
              <Button variant="ghost" data-testid="worklog-rules-saved-tickets-show" onClick={onShowTickets}>
                {ticketCheckCopy.showWarnings}
              </Button>
            </>
          ) : null}
        </div>
        <div role="alert" className={styles.live}>
          {errorCount > 0 ? (
            <>
              {reviewBlocked ? (
                <p className={`${styles.note} ${styles.failed} t-meta`} data-testid="worklog-rules-review-blocked" data-count={errorCount}>
                  <IconWarn />
                  <span>{reviewCopy.blocked(errorCount)}</span>
                </p>
              ) : (
                <p className={`${styles.note} ${styles.failed} t-meta`} data-testid="worklog-rules-issues" data-count={errorCount}>
                  <IconWarn />
                  <span>{copy.issues(errorCount)}</span>
                </p>
              )}
              <Button variant="ghost" data-testid="worklog-rules-first-error" onClick={onFirstError}>
                {copy.firstError}
              </Button>
            </>
          ) : null}
          {saveError !== null ? (
            <p className={`${styles.note} ${styles.failed} t-meta`} data-testid="worklog-rules-save-error" data-error={saveError}>
              <IconWarn />
              <span>{copy.saveError[saveError]}</span>
            </p>
          ) : null}
        </div>
        <div className={styles.buttons}>
          <Button variant="secondary" data-testid="worklog-rules-discard" disabled={!dirty || saving || reloading} onClick={onDiscard}>
            {copy.discard}
          </Button>
          <Button variant="primary" type="submit" id={saveId} data-testid="worklog-rules-save" disabled={saving || conflict !== null || gone} aria-busy={saving ? "true" : undefined}>
            {saving ? copy.saving : copy.save}
          </Button>
        </div>
      </div>
    </div>
  );
}
