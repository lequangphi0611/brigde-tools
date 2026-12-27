import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { shareCopy } from "./rules-copy.ts";
import { outdatedText, shareBlockStateOf, shareButtonsOf, shareStatusText, type ShareBlockError } from "./share-logic.ts";
import { SharePreviewDialog } from "./SharePreviewDialog.tsx";
import { RuleSetShareGone, useRuleSetShare, useRuleSetShareOps } from "./use-rule-set-share.ts";
import styles from "./ShareBlock.module.css";

interface ShareBlockProps {
  /** Bộ đang xem (cha đặt `key = setId`). */
  readonly setId: number;
  /** Form có thay đổi chưa lưu: chỉ phiên bản đã lưu được share. */
  readonly dirty: boolean;
  /** Bộ đã có phiên bản đã lưu (`base.version !== null`). */
  readonly hasVersion: boolean;
  /** Form đang lưu. */
  readonly saving: boolean;
  readonly idBase: string;
}

const OPEN = '[data-testid="worklog-rules-share-open"]';
const UNSHARE = '[data-testid="worklog-rules-unshare"]';

/**
 * Khối "Share bộ rule" trên trang bộ rule (100 mục UI): trạng thái share của bộ đang xem, nút mở hộp xem trước / "Tắt share", ghi chú
 * cố định. Chỉ đọc khi dựng (`GET …/share`); mọi request ghi do người dùng bấm. Ngoài `form` của trang: không ảnh hưởng `dirty`.
 */
export function ShareBlock({ setId, dirty, hasVersion, saving, idBase }: ShareBlockProps) {
  const query = useRuleSetShare(setId);
  const ops = useRuleSetShareOps();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [unshareFailed, setUnshareFailed] = useState(false);
  const [gone, setGone] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const focusNext = useRef<string | null>(null);

  const notFound = gone || query.error instanceof RuleSetShareGone;
  const { state, loadError } = shareBlockStateOf({ data: query.data, isError: query.isError, notFound });
  const unsharing = ops.unshare.isPending;
  const buttons = shareButtonsOf({ state, hasVersion, dirty, saving, unsharing });
  const share = query.data?.share ?? null;
  const error: ShareBlockError | null = loadError ?? (unshareFailed && state !== "none" ? "unshare" : null);

  // Focus sau khi khối vẽ lại (nút đích chỉ có khi query share đã tải lại xong).
  useEffect(() => {
    const selector = focusNext.current;
    if (selector === null || dialogOpen) return;
    const el = rootRef.current?.querySelector<HTMLElement>(selector);
    if (el === null || el === undefined || el.matches(":disabled")) return;
    focusNext.current = null;
    el.focus();
  });

  const titleId = `${idBase}-share-block-title`;
  const noteId = `${idBase}-share-block-note`;
  const hintId = `${idBase}-share-block-hint`;

  const openPreview = (): void => {
    if (buttons.open === null || buttons.open.disabled) return;
    setUnshareFailed(false);
    setDialogOpen(true);
  };

  const unshare = (): void => {
    if (unsharing) return;
    setUnshareFailed(false);
    ops.unshare.mutate(setId, {
      onSuccess: (r) => {
        if (r === "unshared") focusNext.current = OPEN;
        else if (r === "not_found") setGone(true);
        else setUnshareFailed(true);
      },
      onError: () => setUnshareFailed(true),
    });
  };

  const reload = async (): Promise<boolean> => {
    const r = await query.refetch();
    if (r.error instanceof RuleSetShareGone) {
      setDialogOpen(false);
      return false;
    }
    return !r.isError;
  };

  return (
    <>
      <section
        ref={rootRef}
        className={styles.block}
        aria-labelledby={titleId}
        aria-describedby={noteId}
        aria-busy={state === "loading" ? "true" : undefined}
        data-testid="worklog-rules-share"
        data-state={state}
      >
        <div className={styles.head}>
          <h2 id={titleId} className={`${styles.title} t-title-section`}>
            {shareCopy.title}
          </h2>
          <div role="status" className={styles.status}>
            {state === "loading" ? (
              <p className={`${styles.muted} t-body`} data-testid="worklog-rules-share-loading">
                {shareCopy.status.loading}
              </p>
            ) : (
              <p className={`${state === "error" ? styles.muted : styles.text} ${styles.num} t-body`} data-testid="worklog-rules-share-status">
                {shareStatusText(state, share)}
              </p>
            )}
          </div>
          {buttons.open !== null || buttons.unshare !== null ? (
            <div className={styles.buttons}>
              {buttons.open !== null ? (
                <Button
                  variant="secondary"
                  data-testid="worklog-rules-share-open"
                  aria-haspopup="dialog"
                  disabled={buttons.open.disabled}
                  aria-describedby={buttons.open.hint !== null ? hintId : undefined}
                  onClick={openPreview}
                >
                  {buttons.open.label}
                </Button>
              ) : null}
              {buttons.unshare !== null ? (
                <Button variant="secondary" data-testid="worklog-rules-unshare" disabled={buttons.unshare.disabled} aria-busy={buttons.unshare.busy ? "true" : undefined} onClick={unshare}>
                  {buttons.unshare.busy ? shareCopy.button.unsharing : shareCopy.button.unshare}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        {state === "outdated" && share !== null ? (
          <p className={`${styles.warning} t-meta`} data-testid="worklog-rules-share-outdated">
            <IconWarn />
            <span>{outdatedText(share, query.data?.preview ?? null)}</span>
          </p>
        ) : null}
        {buttons.open?.hint != null ? (
          <p id={hintId} className={`${styles.hint} t-meta`} data-testid="worklog-rules-share-hint">
            <IconWarn />
            <span>{buttons.open.hint}</span>
          </p>
        ) : null}
        <div id={noteId} className={`${styles.note} t-meta`}>
          <p>{shareCopy.note.intro}</p>
          <p data-testid="worklog-rules-share-note">{shareCopy.note.fixed}</p>
        </div>
        <div role="alert">
          {error !== null ? (
            <div className={styles.errorLine}>
              <p className={`${styles.error} t-body`} data-testid="worklog-rules-share-error" data-error={error}>
                <IconWarn />
                <span>{shareCopy.error[error]}</span>
              </p>
              {error === "load" ? (
                <Button variant="ghost" data-testid="worklog-rules-share-retry" onClick={() => void query.refetch()}>
                  {shareCopy.button.retry}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
      {/* Hộp nằm ngoài section: chữ của khối (trạng thái, ghi chú, lỗi) không lẫn nội dung hộp. */}
      {dialogOpen && !notFound ? (
        <SharePreviewDialog
          data={query.data}
          reload={reload}
          pending={ops.share.isPending}
          onShare={(version) => ops.share.mutateAsync({ id: setId, version }).catch(() => ({ kind: "app_error" }) as const)}
          onCancel={() => {
            focusNext.current = OPEN;
            setDialogOpen(false);
          }}
          onShared={() => {
            focusNext.current = UNSHARE;
            setDialogOpen(false);
          }}
          onGone={() => {
            setGone(true);
            setDialogOpen(false);
          }}
          idBase={idBase}
        />
      ) : null}
    </>
  );
}
