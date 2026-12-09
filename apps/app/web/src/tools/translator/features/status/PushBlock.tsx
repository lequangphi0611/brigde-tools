import type { StatusDto } from "./api.ts";
import { formatRate } from "./push-label.ts";
import { StatusSection } from "./StatusSection.tsx";
import styles from "./QueueBlock.module.css";

interface PushBlockProps {
  readonly push: StatusDto["push"];
}

/** Khối Cập nhật đẩy (052): số kết nối đẩy đang mở và request/giây trung bình 60 giây của app. */
export function PushBlock({ push }: PushBlockProps) {
  return (
    <StatusSection id="status-push-title" title="Cập nhật đẩy" testId="status-push">
      <div className={styles.counts}>
        <div className={styles.cell}>
          <span className={`${styles.num} t-title-page`} data-testid="status-push-connections">{push.connections}</span>
          {" "}
          <span className="t-meta">kết nối đẩy</span>
        </div>
        <div className={styles.cell}>
          <span className={`${styles.num} t-title-page`} data-testid="status-push-rate">{formatRate(push.requestsPerSecond)}</span>
          {" "}
          <span className="t-meta">request/giây</span>
        </div>
      </div>
      <p className={`${styles.footer} t-meta`}>Request/giây là trung bình trong 60 giây gần nhất, tính trên mọi request /api của app.</p>
    </StatusSection>
  );
}
