import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconClock, IconExternal } from "../../../../shared/ui/Icons.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "../../shared/LineDialog.module.css";
import { undoCopy as t } from "./undo-copy.ts";
import { allUndone, confirmView, errorView, lineView, resultView, type UndoLine, type UndoOutcome, type UndoTarget } from "./undo-logic.ts";
import { refreshAfterUndo, runningUndo, runUndo } from "./undo-run.ts";

interface UndoDialogProps {
  readonly target: UndoTarget;
  /** `gone`: không còn gì để hoàn tác. `left`: đang sang trang khác, đừng trả focus. */
  readonly onClose: (gone: boolean, left: boolean) => void;
}

type Step = "confirm" | "running" | UndoOutcome;

/** Một hộp bốn trạng thái: hỏi lại, đang chạy, kết quả theo dòng, lỗi (207 mục UI). */
export function UndoDialog({ target, onClose }: UndoDialogProps) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const client = useQueryClient();
  const navigate = useNavigate();
  // Mở lại khi lần trước còn đang chạy: không hỏi lại, đợi đúng lời gọi lấy lúc mở (kể cả khi nó xong ngay sau đó).
  const [attached] = useState(() => runningUndo(target.resultId));
  const [step, setStep] = useState<Step>(() => (target.failed ? { kind: "refused", error: "" } : attached === undefined ? "confirm" : "running"));
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const state = typeof step === "string" ? step : step.kind === "done" ? "result" : "error";
  useEffect(() => {
    titleRef.current?.focus();
  }, [state]);

  const result = typeof step !== "string" && step.kind === "done" ? resultView(step.response, target) : null;
  const error = typeof step !== "string" && step.kind !== "done" ? errorView(step) : null;
  const confirm = confirmView(target);
  const gone = typeof step !== "string" && step.kind === "done" && step.response.result?.undo?.available === false;

  const settle = (outcome: UndoOutcome): void => {
    if (!alive.current) return;
    if (outcome.kind === "done" && allUndone(outcome.response)) onClose(true, false);
    else setStep(outcome);
  };
  const run = (): void => {
    setStep("running");
    void runUndo(client, target.resultId).then(settle);
  };
  useEffect(() => {
    void attached?.then(settle);
    // Chỉ lúc mở.
  }, []);
  const close = (): void => onClose(gone, false);
  const connect = (): void => {
    onClose(false, true);
    void navigate({ to: "/worklog-assistant" });
  };
  const look = (): void => {
    refreshAfterUndo(client, true);
    onClose(true, false);
  };

  const title = result?.title ?? error?.title ?? (step === "running" ? t.running : confirm.title);
  const action = result?.action ?? error?.action ?? null;

  return (
    <Dialog testId="worklog-undo-dialog" labelledBy={titleId} dismissible={step !== "running"} onDismiss={close} busy={step === "running"} wide={result !== null} data-state={state}>
      <div className={styles.content}>
        <div className={styles.head}>
          <h2 className={`${styles.title} t-title-section`} id={titleId} ref={titleRef} tabIndex={-1} data-testid="worklog-undo-title">
            {title}
          </h2>
          {step === "confirm" ? (
            <p className="t-body" data-testid="worklog-undo-text">
              {t.confirmText}
            </p>
          ) : null}
          {result?.texts.map((text) => (
            <p key={text} className="t-body" data-testid="worklog-undo-text">
              {text}
            </p>
          ))}
          {error !== null ? (
            <p className="t-body" role="alert" data-testid="worklog-undo-text">
              {error.text}
            </p>
          ) : null}
          {result !== null && result.lines.length > 0 ? <UndoLines lines={result.lines} /> : null}
          {step === "running" ? (
            <p className={`${styles.waiting} t-meta`} role="status" data-testid="worklog-undo-progress">
              <IconClock />
              <span>{t.progress}</span>
            </p>
          ) : null}
        </div>
        {step === "running" ? null : (
          <div className={styles.buttons}>
            {step === "confirm" ? (
              <>
                <Button variant="danger" data-testid="worklog-undo-confirm" onClick={run}>
                  {confirm.action}
                </Button>
                <Button variant="secondary" data-testid="worklog-undo-cancel" onClick={close}>
                  {t.cancel}
                </Button>
              </>
            ) : (
              <>
                {action === "again" ? (
                  <Button variant="danger" data-testid="worklog-undo-again" onClick={run}>
                    {t.again}
                  </Button>
                ) : null}
                {action === "retry" ? (
                  <Button variant="primary" data-testid="worklog-undo-retry" onClick={run}>
                    {t.retry}
                  </Button>
                ) : null}
                {action === "connect" ? (
                  <Button variant="primary" data-testid="worklog-undo-connect" onClick={connect}>
                    {t.connect}
                  </Button>
                ) : null}
                {action === "look" ? (
                  <Button variant="primary" onClick={look}>
                    {t.look}
                  </Button>
                ) : (
                  <Button variant="secondary" onClick={close}>
                    {t.close}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}

function UndoLines({ lines }: { readonly lines: readonly UndoLine[] }) {
  return (
    <ul className={`${styles.lines} ${styles.tall}`} tabIndex={0} aria-label={t.listLabel}>
      {lines.map((line, i) => {
        const view = lineView(line);
        return (
          <li key={i} className={styles.line} data-testid="worklog-undo-line" data-status={line.status} data-reason={view.reason}>
            <a className={`${styles.key} ${styles.link}`} href={line.issueUrl} target="_blank" rel="noopener noreferrer" aria-label={t.jiraLink(line.issueKey)} data-testid="worklog-undo-jira">
              {line.issueKey}
              <IconExternal />
            </a>
            <span className={styles.num}>{view.time}</span>
            <span className={styles.text} data-testid="worklog-undo-description">
              {line.description}
            </span>
            <span className={styles.status}>
              <StatusBadge tone={view.tone}>{view.label}</StatusBadge>
            </span>
            {view.why === "" ? null : (
              <span className={styles.more} data-testid="worklog-undo-reason">
                {view.why}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
