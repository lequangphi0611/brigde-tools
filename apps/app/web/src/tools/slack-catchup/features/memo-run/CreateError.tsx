import { Link } from "@tanstack/react-router";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { createCopy } from "./memo-run-copy.ts";
import { slackCheckView, type SlackCheck } from "./memo-run-logic.ts";
import styles from "./MemoRun.module.css";

export type CreateFailure =
  | { readonly kind: "memo_running"; readonly own: boolean }
  | { readonly kind: "failed" }
  | { readonly kind: "slack_check_failed"; readonly workspaceName: string; readonly check: SlackCheck };

/** Server chưa cho tạo, phần không thuộc channel, ngày hay AI (AC-18). Nằm cuối thân khung lựa chọn. */
export function CreateError({ failure }: { readonly failure: CreateFailure }) {
  if (failure.kind !== "slack_check_failed") {
    return (
      <p role="alert" className={`${styles.errorText} t-meta`} data-result="" data-testid="catchup-create-error" data-error={failure.kind}>
        {failure.kind === "failed" ? createCopy.failed : failure.own ? createCopy.ownPending : createCopy.otherRunning}
      </p>
    );
  }
  const view = slackCheckView(failure.check);
  return (
    <div data-result="">
      <Notice variant="warning" role="alert" flush testId="catchup-create-error" data-error="slack_check_failed" data-kind={view.kind}>
        <p className={styles.head}>
          <span className={`${styles.wrap} t-body-strong`}>{failure.workspaceName}</span>
          <StatusBadge tone="warning">{createCopy.errorWorkspaceLabel}</StatusBadge>
        </p>
        <p className="t-meta">{view.message}</p>
        {view.kind === "connection" ? (
          <p className="t-meta">
            <Link to="/slack-catchup/connections" className={styles.link} data-testid="catchup-create-connect">
              {createCopy.connect}
            </Link>
          </p>
        ) : null}
      </Notice>
    </div>
  );
}
