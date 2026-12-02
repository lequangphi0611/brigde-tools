import type { StatusDto } from "./api.ts";
import { EngineLast } from "./EngineLast.tsx";
import { RichText } from "./RichText.tsx";
import { QUEUE_FAILED_FOOTER, queueReasonHint, queueReasonLabel, queueReasonRows } from "./status-labels.ts";
import { StatusSection } from "./StatusSection.tsx";
import styles from "./QueueBlock.module.css";

interface QueueBlockProps {
  readonly queue: StatusDto["queue"];
  readonly lastEngineRun: StatusDto["lastEngineRun"];
  readonly now: Date;
}

/** Khối Hàng đợi dịch: 3 ô số, job lỗi theo nguyên nhân, và "Lần gọi Claude cuối" ở cuối khối. */
export function QueueBlock({ queue, lastEngineRun, now }: QueueBlockProps) {
  const rows = queueReasonRows(queue.failedByReason);
  return (
    <StatusSection id="status-queue-title" title="Hàng đợi dịch" testId="status-queue">
      <div className={styles.counts}>
        <div className={styles.cell} data-testid="status-queue-failed" data-nonzero={queue.failed > 0 ? "true" : "false"}>
          <span className={`${styles.num} t-title-page`}>{queue.failed}</span>
          {" "}
          <span className="t-meta">job lỗi</span>
        </div>
        <div className={styles.cell} data-testid="status-queue-queued">
          <span className={`${styles.num} t-title-page`}>{queue.queued}</span>
          {" "}
          <span className="t-meta">đang chờ</span>
        </div>
        <div className={styles.cell} data-testid="status-queue-running">
          <span className={`${styles.num} t-title-page`}>{queue.running}</span>
          {" "}
          <span className="t-meta">đang dịch</span>
        </div>
      </div>
      {rows.length > 0 ? (
        <div className={styles.reasons}>
          <h4 className="t-meta">Job lỗi theo nguyên nhân</h4>
          <ul className={styles.list}>
            {rows.map((r) => (
              <li key={r.code} className={styles.row} data-testid="status-queue-reason" data-reason={r.code}>
                <span className="t-body-strong">{queueReasonLabel(r.code)}</span>
                <span className="t-meta"> · <code>{r.code}</code> · {r.count}</span>
                {queueReasonHint(r.code) !== "" ? (
                  <>
                    {" "}
                  <span className={`${styles.hint} t-meta`}>
                    <RichText text={queueReasonHint(r.code)} />
                  </span>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
          <p className={`${styles.footer} t-meta`}>{QUEUE_FAILED_FOOTER}</p>
        </div>
      ) : null}
      <EngineLast run={lastEngineRun} now={now} />
    </StatusSection>
  );
}
