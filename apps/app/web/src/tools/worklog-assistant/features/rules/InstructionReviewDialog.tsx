import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { instructionCount, instructionRows } from "./instruction.ts";
import { canUseProposal, reviewViewOf, type ReviewPhase, type ReviewView } from "./review-logic.ts";
import { reviewCopy } from "./rules-copy.ts";
import styles from "./InstructionReviewDialog.module.css";

interface InstructionReviewDialogProps {
  readonly phase: ReviewPhase;
  /** Số thứ tự lần gửi: khối "Đề xuất" khởi tạo lại theo mỗi kết quả mới. */
  readonly seq: number;
  /** Form trang đang có thay đổi chưa lưu (câu cảnh báo dưới Notice có link). */
  readonly dirty: boolean;
  readonly idBase: string;
  /** "Huỷ" lúc chờ (và Escape lúc chờ): huỷ request, đóng hộp, form không đổi. */
  readonly onCancel: () => void;
  /** "Bỏ" / "Đóng" (và Escape): đóng, form không đổi. */
  readonly onClose: () => void;
  readonly onRetry: () => void;
  /** "Dùng bản này": giá trị khối Đề xuất (bên gọi chuẩn hoá). */
  readonly onUse: (proposal: string) => void;
}

/**
 * Hộp thoại "Cải thiện instruction bằng AI" (098 mục UI): một hộp suốt luồng (`loading` → `result` | `error` | `ai-unavailable`), cỡ 960px.
 * Chỉ đề xuất: không nút nào ghi gì; "Dùng bản này" chỉ đưa đề xuất vào ô Instruction của form. Focus theo luật của mục UI.
 */
export function InstructionReviewDialog(p: InstructionReviewDialogProps) {
  const view = reviewViewOf(p.phase);
  const id = `${p.idBase}-review`;
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  const boxRef = useRef<HTMLDivElement>(null);

  // Đổi trạng thái → focus theo luật: loading (mở, Thử lại) → "Huỷ"; result → h2; error → "Thử lại" (không có thì "Đóng"); ai-unavailable → "Đóng".
  useEffect(() => {
    const root = boxRef.current?.closest("dialog");
    if (root === null || root === undefined) return;
    const pick = (testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const target =
      view.state === "loading"
        ? pick("worklog-rules-review-cancel")
        : view.state === "result"
        ? root.querySelector<HTMLElement>(`#${CSS.escape(titleId)}`)
        : view.state === "error"
          ? (pick("worklog-rules-review-retry") ?? pick("worklog-rules-review-discard"))
          : pick("worklog-rules-review-discard");
    target?.focus();
    // Chỉ khi trạng thái hoặc lần gửi đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.state, p.seq]);

  return (
    <Dialog
      testId="worklog-rules-review"
      data-state={view.state}
      busy={view.state === "loading"}
      labelledBy={titleId}
      describedBy={descId}
      size="xl"
      initialFocus={['[data-testid="worklog-rules-review-cancel"]']}
      onDismiss={view.state === "loading" ? p.onCancel : p.onClose}
    >
      <div ref={boxRef} className={styles.box}>
        <h2 id={titleId} tabIndex={-1} className={`${styles.title} t-title-section`}>
          {reviewCopy.title}
        </h2>
        <p id={descId} className={`${styles.muted} t-body`}>
          {view.description}
        </p>
        {/* Khoá theo lần gửi + trạng thái: thân "result" phải mount mới để ô đề xuất lấy bản viết lại (useState chỉ đọc giá trị đầu). */}
        <ReviewBody key={`${p.seq}-${view.state}`} view={view} dirty={p.dirty} idBase={id} onCancel={p.onCancel} onClose={p.onClose} onRetry={p.onRetry} onUse={p.onUse} />
      </div>
    </Dialog>
  );
}

interface ReviewBodyProps {
  readonly view: ReviewView;
  readonly dirty: boolean;
  readonly idBase: string;
  readonly onCancel: () => void;
  readonly onClose: () => void;
  readonly onRetry: () => void;
  readonly onUse: (proposal: string) => void;
}

function ReviewBody({ view, dirty, idBase, onCancel, onClose, onRetry, onUse }: ReviewBodyProps) {
  const [proposal, setProposal] = useState(view.state === "result" ? (view.proposal ?? "") : "");

  if (view.state === "loading") {
    return (
      <>
        <div role="status" className={styles.waiting}>
          <p className="t-body-strong">{reviewCopy.waiting}</p>
          <p className={`${styles.muted} t-meta`}>{reviewCopy.waitingHint}</p>
        </div>
        <div className={styles.actions}>
          <Button variant="secondary" data-testid="worklog-rules-review-cancel" onClick={onCancel}>
            {reviewCopy.cancel}
          </Button>
        </div>
      </>
    );
  }

  if (view.state === "error") {
    return (
      <>
        <div role="alert">
          <p className={`${styles.error} t-body`} data-testid="worklog-rules-review-error" data-reason={view.reason}>
            <IconWarn />
            <span>{view.text}</span>
          </p>
        </div>
        <div className={styles.actions}>
          {view.retry ? (
            <Button variant="primary" data-testid="worklog-rules-review-retry" onClick={onRetry}>
              {reviewCopy.retry}
            </Button>
          ) : null}
          <Button variant="secondary" data-testid="worklog-rules-review-discard" onClick={onClose}>
            {reviewCopy.close}
          </Button>
        </div>
      </>
    );
  }

  if (view.state === "ai-unavailable") {
    return (
      <>
        <Notice
          variant="warning"
          role="note"
          flush
          testId="worklog-rules-review-ai-notice"
          data-reason={view.reason}
          title={view.title}
          {...(view.keyLink
            ? {
                actions: (
                  <Link to="/account/ai-key" ignoreBlocker className={`${styles.link} t-ui`} data-testid="worklog-rules-review-ai-key-link">
                    {reviewCopy.keyLink}
                  </Link>
                ),
              }
            : {})}
        >
          <p>{view.body}</p>
        </Notice>
        {view.keyLink && dirty ? (
          <p className={`${styles.warning} t-meta`}>
            <IconWarn />
            <span>{reviewCopy.dirtyWarning}</span>
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button variant="secondary" data-testid="worklog-rules-review-discard" onClick={onClose}>
            {reviewCopy.close}
          </Button>
        </div>
      </>
    );
  }

  const findingsTitleId = `${idBase}-findings`;
  const currentId = `${idBase}-current`;
  const proposalId = `${idBase}-proposal`;
  const count = instructionCount(proposal);
  const hasProposal = view.proposal !== null;
  return (
    <>
      {view.noFindings ? (
        <p className="t-body" data-testid="worklog-rules-review-no-findings">
          {reviewCopy.noFindings}
        </p>
      ) : null}
      {view.findings.length > 0 ? (
        <section aria-labelledby={findingsTitleId} className={styles.findings}>
          <h3 id={findingsTitleId} className={`${styles.subtitle} t-body-strong`}>
            {reviewCopy.findingsTitle(view.findings.length)}
          </h3>
          <ul className={styles.list}>
            {view.findings.map((f, i) => (
              <li key={i} className={styles.finding} data-testid="worklog-rules-review-finding" data-kind={f.kind} {...(f.project !== null ? { "data-project": f.project } : {})}>
                <div className={styles.findingHead}>
                  <StatusBadge tone="neutral">{f.label}</StatusBadge>
                  {f.project !== null ? <span className={`${styles.muted} t-meta`}>{reviewCopy.project(f.project)}</span> : null}
                </div>
                <p className={`${styles.findingText} t-body`}>{f.text}</p>
              </li>
            ))}
          </ul>
          {view.tableHint ? (
            <p className={`${styles.muted} t-meta`} data-testid="worklog-rules-review-table-hint">
              {reviewCopy.tableHint}
            </p>
          ) : null}
        </section>
      ) : null}
      {view.findingsEmpty ? (
        <p className="t-body" data-testid="worklog-rules-review-findings-empty">
          {reviewCopy.findingsEmpty}
        </p>
      ) : null}
      {view.noRewrite ? (
        <p className="t-body" data-testid="worklog-rules-review-no-rewrite">
          {reviewCopy.noRewrite}
        </p>
      ) : null}
      {view.current !== null ? (
        <div className={hasProposal ? styles.compare : styles.single}>
          <div className={styles.field}>
            <label htmlFor={currentId} className="t-label">
              {reviewCopy.current}
            </label>
            <p id={`${currentId}-hint`} className={`${styles.muted} t-meta`}>
              {reviewCopy.currentHint}
            </p>
            <textarea
              id={currentId}
              className={`${styles.textarea} ${styles.readonly} t-body`}
              readOnly
              rows={instructionRows(view.current)}
              value={view.current}
              spellCheck={false}
              aria-describedby={`${currentId}-hint`}
              data-testid="worklog-rules-review-current"
            />
          </div>
          {hasProposal ? (
            <div className={styles.field}>
              <label htmlFor={proposalId} className="t-label">
                {reviewCopy.proposal}
              </label>
              <p id={`${proposalId}-hint`} className={`${styles.muted} t-meta`}>
                {reviewCopy.proposalHint}
              </p>
              <textarea
                id={proposalId}
                className={`${styles.textarea} t-body`}
                rows={instructionRows(proposal)}
                value={proposal}
                spellCheck={false}
                aria-describedby={`${proposalId}-hint ${proposalId}-count`}
                data-testid="worklog-rules-review-proposal"
                onChange={(e) => setProposal(e.target.value)}
              />
              <p id={`${proposalId}-count`} className={`${styles.count} t-meta`} data-testid="worklog-rules-review-proposal-count" data-count={count.count} data-over={String(count.over)}>
                {count.text}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className={styles.actions}>
        {hasProposal ? (
          <Button variant="primary" data-testid="worklog-rules-review-use" disabled={!canUseProposal(proposal)} onClick={() => onUse(proposal)}>
            {reviewCopy.use}
          </Button>
        ) : null}
        <Button variant="secondary" data-testid="worklog-rules-review-discard" onClick={onClose}>
          {view.discardLabel}
        </Button>
      </div>
    </>
  );
}
