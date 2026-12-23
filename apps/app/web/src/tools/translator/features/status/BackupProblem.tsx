import type { StatusDto } from "./api.ts";
import { ProblemBox } from "./ProblemBox.tsx";
import { BACKUP_LAST_PREFIX, backupLastMissing, backupProblem } from "./status-labels.ts";
import { StatusTime } from "./StatusTime.tsx";

interface BackupProblemProps {
  readonly backup: NonNullable<StatusDto["backup"]>;
  readonly now: Date;
}

/** Hộp lỗi sao lưu định kỳ (156): chỉ hiện khi lần thử gần nhất lỗi. */
export function BackupProblem({ backup, now }: BackupProblemProps) {
  const { reason, lastGoodAt, folder } = backup;
  return (
    <ProblemBox
      problem={backupProblem(reason, folder)}
      tone="failed"
      messageTestId="status-backup-problem"
      messageData={{ "data-reason": reason }}
      hintTestId="status-backup-hint"
    >
      <p className="t-meta" data-testid="status-backup-last">
        {lastGoodAt !== null ? (
          <>
            {BACKUP_LAST_PREFIX} <StatusTime iso={lastGoodAt} now={now} />
          </>
        ) : (
          backupLastMissing(reason)
        )}
      </p>
    </ProblemBox>
  );
}
