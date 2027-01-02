import { scanStatusText } from "../../shared/board-scan.ts";
import type { PollProjectDto } from "./api.ts";
import { RichText } from "./RichText.tsx";
import { PROJECT_NEVER_POLLED, POLL_PROJECTS_LABEL, pollReasonLine, pollResultLabel, projectDisplayName, projectRef, projectSeqLabel } from "./status-labels.ts";
import { StatusTime } from "./StatusTime.tsx";
import styles from "./PollProjects.module.css";

interface PollProjectsProps {
  readonly projects: readonly PollProjectDto[];
  readonly now: Date;
}

/** Danh sách project đang theo dõi + kết quả chu kỳ cuối của từng project (013a); số hiệu `#n` để tra dòng `[poll] … project=n` trong log. */
export function PollProjects({ projects, now }: PollProjectsProps) {
  return (
    <ul className={styles.list} aria-label={POLL_PROJECTS_LABEL} data-testid="status-poll-projects">
      {projects.map((p) => {
        // 018: board không được quét thì nói trạng thái thay cho kết quả quét cũ, để không tưởng board bị kẹt.
        const scanText = scanStatusText(p.scan, now);
        return (
          <li key={p.seq} className={styles.item} data-testid="status-poll-project" data-seq={p.seq} data-scan={p.scan?.state}>
            <div className={styles.head}>
              <span className={`${styles.seq} t-meta`}>{projectSeqLabel(p.seq)}</span>
              <span className={`${styles.name} t-body-strong`}>{projectDisplayName(p)}</span>
              <span className={`${styles.ref} t-meta`}>{projectRef(p)}</span>
            </div>
            {scanText !== null ? (
              <span className="t-meta">{scanText}</span>
            ) : p.last === null ? (
              <span className="t-meta" data-testid="status-poll-project-never">
                {PROJECT_NEVER_POLLED}
              </span>
            ) : (
              <>
                <span className={`${styles.row} t-meta`}>
                  <span data-testid="status-poll-project-result" data-result={p.last.status} className={styles.result} data-fail={p.last.status === "FAIL"}>
                    {pollResultLabel(p.last.status)}
                  </span>
                  <StatusTime iso={p.last.finishedAt} now={now} />
                </span>
                {p.last.status === "FAIL" && p.last.reason !== undefined ? (
                  <p className={`${styles.reason} t-meta`} data-testid="status-poll-project-reason">
                    <RichText text={pollReasonLine(p.last.reason)} />
                  </p>
                ) : null}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
