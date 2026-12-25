import { Link } from "@tanstack/react-router";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { copy } from "./channel-selection-copy.ts";
import { sourceView, type UnavailableSource } from "./channel-selection-logic.ts";
import styles from "./ChannelSelection.module.css";

interface SourceBlockProps {
  readonly workspaceId: number;
  readonly name: string;
  readonly source: UnavailableSource;
}

/** Một workspace chưa đọc được: dùng ở cột channel và trên nút kiểm. Không có nút riêng; lối "Tải lại" là nút ở đầu cột. */
export function SourceBlock({ workspaceId, name, source }: SourceBlockProps) {
  const view = sourceView(source);
  return (
    <div
      className={`${styles.source} ${source.state === "not_connected" ? "" : styles.sourceWarn} t-meta`}
      data-testid="catchup-source"
      data-workspace-id={workspaceId}
      data-state={source.state}
      {...(source.state === "failed" ? { "data-reason": source.reason } : {})}
    >
      <p className={styles.sourceHead}>
        <span className={`${styles.wrap} t-body-strong`} data-testid="catchup-source-name">{name}</span>
        <StatusBadge tone={source.state === "not_connected" ? "neutral" : "warning"}>{view.label}</StatusBadge>
      </p>
      <p>{view.message}</p>
      {view.exit === "connect" ? (
        <p>
          <Link to="/slack-catchup/connections" className={styles.link} data-testid="catchup-source-connect">{copy.connect}</Link>
        </p>
      ) : null}
    </div>
  );
}
