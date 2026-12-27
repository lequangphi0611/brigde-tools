import { Link } from "@tanstack/react-router";
import type { StatusDto } from "./api.ts";
import { RichText } from "./RichText.tsx";
import { ENGINE_TITLE, engineBadge, engineLeadFor, engineNoteFor, engineProviderLabel, engineState } from "./status-labels.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { StatusTime } from "./StatusTime.tsx";
import styles from "./EngineLast.module.css";

interface EngineLastProps {
  readonly run: StatusDto["lastEngineRun"];
  readonly now: Date;
}

/** " · qua <provider>" ở dòng `status-engine-outcome` (072); bản ghi trước 072 (provider null) không có. */
function ProviderSuffix({ run }: { readonly run: NonNullable<StatusDto["lastEngineRun"]> }) {
  if (run.provider === null) return null;
  return (
    <>
      {" · "}
      <span data-testid="status-engine-provider">{engineProviderLabel(run.provider)}</span>
    </>
  );
}

/**
 * "Lần gọi model cuối": tín hiệu thụ động từ chính các job dịch thật (lỗi hiện ngay, không chờ hết số lần thử); 072 ghi
 * provider của lần chạy (`data-provider`, " · qua …"), nhãn và gợi ý theo mã chọn theo provider đó.
 */
export function EngineLast({ run, now }: EngineLastProps) {
  const badge = engineBadge(run);
  const provider = run?.provider ?? null;
  return (
    <div
      className={styles.engine}
      role="group"
      aria-labelledby="status-engine-title"
      data-testid="status-engine-last"
      data-state={engineState(run)}
      data-provider={provider ?? undefined}
    >
      <div className={styles.head}>
        <h3 id="status-engine-title" className="t-body-strong">
          {ENGINE_TITLE}
        </h3>
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </div>
      {run === null ? <p className="t-meta">Chưa gọi lần nào</p> : null}
      {run !== null && run.outcome === "ok" ? (
        <p className="t-meta" data-testid="status-engine-outcome">
          Lúc <StatusTime iso={run.at} now={now} />
          <ProviderSuffix run={run} />
        </p>
      ) : null}
      {run !== null && (run.outcome === "input_too_large" || run.outcome === "output_too_large") ? (
        <p className="t-meta" data-testid="status-engine-outcome">
          Lúc <StatusTime iso={run.at} now={now} /> · mã <code>{run.outcome}</code>
          <ProviderSuffix run={run} />. <RichText text={engineNoteFor(provider, run.outcome)} />
        </p>
      ) : null}
      {run !== null && run.outcome !== "ok" && run.outcome !== "input_too_large" && run.outcome !== "output_too_large" ? (
        <>
          <p className="t-meta" data-testid="status-engine-outcome">
            <RichText text={engineLeadFor(provider, run.outcome)} /> · lúc <StatusTime iso={run.at} now={now} />
            <ProviderSuffix run={run} />
          </p>
          <p className="t-meta">
            <RichText text={engineNoteFor(provider, run.outcome)} />
          </p>
        </>
      ) : null}
      {run !== null && run.outcome !== "ok" ? (
        <Link to="/queue" className={`${styles.queueLink} t-ui`} data-testid="status-engine-queue-link">
          Mở Hàng đợi
        </Link>
      ) : null}
    </div>
  );
}
