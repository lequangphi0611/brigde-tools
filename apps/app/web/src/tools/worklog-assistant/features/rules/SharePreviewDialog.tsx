import { useEffect, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { SharedRuleSetView } from "../../shared/SharedRuleSetView.tsx";
import type { RuleSetShareViewDto, ShareOutcome } from "./api.ts";
import { shareCopy } from "./rules-copy.ts";
import { previewTitleOf } from "./share-logic.ts";
import styles from "./SharePreviewDialog.module.css";

interface SharePreviewDialogProps {
  /** Dữ liệu query share hiện tại (bản xem trước = `preview`). */
  readonly data: RuleSetShareViewDto | undefined;
  /** `refetch` query share: `true` = có bản mới, `false` = lỗi tải (404 do khối xử lý: hộp bị bỏ). */
  readonly reload: () => Promise<boolean>;
  readonly pending: boolean;
  readonly onShare: (version: number) => Promise<ShareOutcome>;
  /** Huỷ / Escape: không gửi gì. */
  readonly onCancel: () => void;
  /** `200`: đóng hộp, focus "Tắt share". */
  readonly onShared: () => void;
  /** `404`: đóng hộp, khối `not_found`. */
  readonly onGone: () => void;
  readonly idBase: string;
}

type PreviewError = "app_error" | "load" | null;

/**
 * Hộp xem trước bản share (100 mục UI): mở = tải lại `GET …/share` (bản xem trước luôn mới nhất), "Share" vô hiệu tới khi có bản mới.
 * "Share" gửi đúng `preview.version`; `409` → Notice conflict + tải lại bản xem trước; mạng/5xx → câu lỗi, hộp mở.
 */
export function SharePreviewDialog(p: SharePreviewDialogProps) {
  const [loaded, setLoaded] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<PreviewError>(null);
  const titleId = `${p.idBase}-share-title`;
  const descId = `${p.idBase}-share-desc`;

  const load = (): (() => void) => {
    let live = true;
    setLoaded(false);
    void p.reload().then((ok) => {
      if (!live) return;
      setLoaded(true);
      setError(ok ? null : "load");
    });
    return () => {
      live = false;
    };
  };

  // Mở hộp: luôn tải lại bản xem trước.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, []);

  const preview = loaded ? (p.data?.preview ?? null) : null;
  const canShare = preview !== null && !p.pending && error !== "load";

  const confirm = (): void => {
    if (!canShare) return;
    setConflict(false);
    setError(null);
    void p.onShare(preview.version).then((r) => {
      if (r.kind === "shared") p.onShared();
      else if (r.kind === "not_found") p.onGone();
      else if (r.kind === "conflict") {
        setConflict(true);
        load();
      } else setError("app_error");
    });
  };

  return (
    <Dialog
      testId="worklog-rules-share-dialog"
      labelledBy={titleId}
      describedBy={descId}
      size="xl"
      busy={p.pending}
      dismissible={!p.pending}
      initialFocus={['[data-testid="worklog-rules-share-cancel"]']}
      onDismiss={p.onCancel}
    >
      {/* 191 B8: tiêu đề đứng yên, một thân cuộn, nút đứng yên (bố cục của hộp log). */}
      <h2 id={titleId} className={`${styles.title} t-title-section`}>
        {previewTitleOf(p.data?.share ?? null)}
      </h2>
      <div className={styles.body}>
        <p id={descId} className={`${styles.muted} t-body`}>
          {shareCopy.dialog.desc}
        </p>
        {conflict ? (
          <Notice variant="warning" role="alert" title={shareCopy.dialog.conflictTitle} testId="worklog-rules-share-conflict" flush>
            <p>{shareCopy.dialog.conflictBody}</p>
          </Notice>
        ) : null}
        <div className={styles.region} role="region" aria-label={shareCopy.dialog.regionLabel} tabIndex={0} data-testid="worklog-share-preview">
          {preview === null ? (
            !loaded ? (
              <p className={`${styles.muted} t-body`} role="status" data-testid="worklog-share-preview-loading">
                {shareCopy.dialog.loading}
              </p>
            ) : null
          ) : (
            <SharedRuleSetView ruleSet={preview} testIdPrefix="worklog-share-preview" withHeader headingLevel={3} />
          )}
        </div>
        <div className={styles.excluded} data-testid="worklog-share-excluded">
          <p className={`${styles.excludedTitle} t-body-strong`}>{shareCopy.dialog.excludedTitle}</p>
          <ul className={`${styles.bullets} t-body`}>
            {shareCopy.dialog.excluded.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className={`${styles.muted} t-meta`}>{shareCopy.dialog.excludedNote}</p>
        </div>
      </div>
      <div className={styles.foot}>
        <div role="alert">
          {error !== null ? (
            <p className={`${styles.error} t-body`} data-testid="worklog-rules-share-error" data-error={error}>
              <IconWarn />
              <span>{error === "load" ? shareCopy.error.load : shareCopy.dialog.error}</span>
            </p>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Button variant="primary" data-testid="worklog-rules-share-confirm" disabled={!canShare} aria-busy={p.pending ? "true" : undefined} onClick={confirm}>
            {p.pending ? shareCopy.dialog.pending : shareCopy.dialog.confirm}
          </Button>
          <Button variant="secondary" data-testid="worklog-rules-share-cancel" disabled={p.pending} onClick={p.onCancel}>
            {shareCopy.dialog.cancel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
