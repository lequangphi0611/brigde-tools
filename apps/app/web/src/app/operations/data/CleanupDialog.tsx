import { useId, useRef, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import styles from "./Cleanup.module.css";
import type { CleanupChange, CleanupPreviewDto, CleanupSaved } from "./cleanup-api.ts";
import { cleanupCopy } from "./cleanup-copy.ts";
import { askGitHubText, dialogTitle, keptRows, noIssuesText, summaryLine, type DialogKind } from "./cleanup-logic.ts";
import { CleanupList } from "./CleanupList.tsx";
import { useCleanupPreview } from "./use-cleanup.ts";

const copy = cleanupCopy.box;

interface CleanupDialogProps {
  readonly kind: DialogKind;
  readonly days: number;
  /** Số ngày đang bật lúc mở hộp; `null` khi đang tắt. */
  readonly from: number | null;
  readonly save: (change: CleanupChange) => Promise<CleanupSaved>;
  /** Đóng không đổi (Huỷ, Escape). */
  readonly onClose: () => void;
  readonly onSaved: () => void;
}

/** Hộp vừa xem trước vừa xác nhận (230). Focus đầu ở Huỷ; cha trả focus khi đóng. */
export function CleanupDialog({ kind, days, from, save, onClose, onSaved }: CleanupDialogProps) {
  const headingId = useId();
  const { data, isError, isFetching, refetch } = useCleanupPreview(days);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [changed, setChanged] = useState(false);
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const submitButton = useRef<HTMLSpanElement>(null);

  const toTop = (): void => {
    heading.current?.focus();
    heading.current?.closest("dialog")?.scrollTo({ top: 0 });
  };
  // Lỗi tải lại sau 409: không cho xác nhận trên danh sách cũ.
  const preview = isError ? undefined : data;

  const submit = async (): Promise<void> => {
    if (inFlight.current || preview === undefined || isFetching) return;
    inFlight.current = true;
    setSending(true);
    setFailed(false);
    setChanged(false);
    try {
      const saved = await save({ enabled: true, afterDays: days, previewId: preview.previewId });
      if (saved.kind === "saved") return onSaved();
      // Không tự bật: hiện danh sách mới rồi để người dùng bấm lại.
      setSending(false);
      await refetch();
      setChanged(true);
      toTop();
    } catch {
      setFailed(true);
      submitButton.current?.querySelector("button")?.focus();
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return (
    <Dialog
      testId="cleanup-preview"
      labelledBy={headingId}
      initialFocus={['[data-testid="cleanup-preview-cancel"]']}
      dismissible={!sending}
      onDismiss={onClose}
      busy={sending || isFetching}
      size="xl"
      data-kind={kind}
    >
      <h2 id={headingId} ref={heading} tabIndex={-1} className={`${styles.boxTitle} t-title-section`}>
        {dialogTitle(kind, days, from)}
      </h2>
      {changed && preview !== undefined ? (
        <Notice variant="warning" role="status" flush testId="cleanup-preview-changed" title={copy.changedTitle}>
          <p>{copy.changedBody}</p>
        </Notice>
      ) : null}
      {preview !== undefined ? (
        <PreviewBody preview={preview} />
      ) : isError && !isFetching ? (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="cleanup-preview-error"
          title={copy.errorTitle}
          actions={
            <Button
              data-testid="cleanup-preview-retry"
              onClick={() => {
                toTop();
                void refetch();
              }}
            >
              {cleanupCopy.retry}
            </Button>
          }
        >
          <p>{copy.errorBody}</p>
        </Notice>
      ) : (
        <p className="t-body" role="status" data-testid="cleanup-preview-loading">
          {copy.loading}
        </p>
      )}
      <div className={styles.footer}>
        {failed ? (
          <p className={`${styles.error} t-meta`} role="alert" data-testid="cleanup-preview-submit-error">
            {cleanupCopy.saveError}
          </p>
        ) : null}
        <div className={styles.footerActions}>
          <Button data-testid="cleanup-preview-cancel" disabled={sending} onClick={onClose}>
            {copy.cancel}
          </Button>
          {preview !== undefined ? (
            <span ref={submitButton}>
              <Button variant="danger" data-testid="cleanup-preview-submit" aria-disabled={sending || isFetching ? "true" : undefined} onClick={() => void submit()}>
                {sending ? cleanupCopy.saving : copy.submit[kind]}
              </Button>
            </span>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

function PreviewBody({ preview }: { readonly preview: CleanupPreviewDto }) {
  const ask = askGitHubText(preview);
  const noIssues = noIssuesText(preview);
  const kept = keptRows(preview);
  return (
    <>
      <p className="t-body" role="status" data-testid="cleanup-preview-summary">
        {/* Chỉ đậm hai con số: "1.284 issue", "4.180 đoạn". */}
        {summaryLine(preview).split(/([\d.]+ (?:issue|đoạn))/).map((text, i) => (i % 2 === 1 ? <strong key={i} className="t-body-strong">{text}</strong> : text))}
      </p>
      {ask !== null ? (
        <p className={`${styles.muted} t-body`} data-testid="cleanup-preview-ask-github">
          {ask}
        </p>
      ) : null}
      {noIssues !== null ? (
        <p className={`${styles.muted} t-body`} data-testid="cleanup-preview-no-issues">
          {noIssues}
        </p>
      ) : null}
      <div className={styles.grid}>
        <Lines title={copy.deletesTitle} lines={copy.deletes(preview.afterDays)} testId="cleanup-preview-deletes" />
        <Lines title={copy.keepsTitle} lines={copy.keeps} testId="cleanup-preview-keeps" />
        <div className={kept.rows.length === 0 ? styles.wide : undefined}>
          <Lines title={copy.afterTitle} lines={copy.after} testId="cleanup-preview-after" />
        </div>
        {kept.rows.length > 0 ? (
          <section data-testid="cleanup-preview-kept">
            <h3 className={`${styles.groupTitle} t-body-strong`}>{kept.title}</h3>
            <ul className={`${styles.kept} t-body`}>
              {kept.rows.map((row) => (
                <li key={row.reason} data-testid="cleanup-preview-kept-row" data-reason={row.reason}>
                  <span>
                    {row.label}
                    {row.note !== null ? <span className={`${styles.note} t-meta`}>{row.note}</span> : null}
                  </span>
                  <span className={styles.num}>{row.count}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      {preview.issues.length > 0 ? <CleanupList issues={preview.issues} /> : null}
    </>
  );
}

function Lines({ title, lines, testId }: { readonly title: string; readonly lines: readonly string[]; readonly testId: string }) {
  return (
    <section data-testid={testId}>
      <h3 className={`${styles.groupTitle} t-body-strong`}>{title}</h3>
      <ul className={`${styles.lines} t-body`}>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
