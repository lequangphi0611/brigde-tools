import type { StatusDto } from "./api.ts";
import { RichText } from "./RichText.tsx";
import { engineBadge, engineLead, engineNote, engineState } from "./status-labels.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { StatusTime } from "./StatusTime.tsx";
import styles from "./EngineLast.module.css";

interface EngineLastProps {
  readonly run: StatusDto["lastEngineRun"];
  readonly now: Date;
}

/** "Lần gọi Claude cuối": tín hiệu thụ động từ chính các job dịch thật (lỗi Claude hiện ngay, không chờ hết số lần thử). */
export function EngineLast({ run, now }: EngineLastProps) {
  const badge = engineBadge(run);
  return (
    <div className={styles.engine} role="group" aria-labelledby="status-engine-title" data-testid="status-engine-last" data-state={engineState(run)}>
      <div className={styles.head}>
        <h4 id="status-engine-title" className="t-body-strong">
          Lần gọi Claude cuối
        </h4>
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </div>
      {run === null ? <p className="t-meta">Chưa gọi lần nào</p> : null}
      {run !== null && run.outcome === "ok" ? (
        <p className="t-meta" data-testid="status-engine-outcome">
          Lúc <StatusTime iso={run.at} now={now} />
        </p>
      ) : null}
      {run !== null && run.outcome === "input_too_large" ? (
        <p className="t-meta" data-testid="status-engine-outcome">
          Lúc <StatusTime iso={run.at} now={now} /> · mã <code>input_too_large</code>. <RichText text={engineNote(run.outcome)} />
        </p>
      ) : null}
      {run !== null && run.outcome !== "ok" && run.outcome !== "input_too_large" ? (
        <>
          <p className="t-meta" data-testid="status-engine-outcome">
            <RichText text={engineLead(run.outcome)} /> · lúc <StatusTime iso={run.at} now={now} />
          </p>
          <p className="t-meta">
            <RichText text={engineNote(run.outcome)} />
          </p>
        </>
      ) : null}
    </div>
  );
}
