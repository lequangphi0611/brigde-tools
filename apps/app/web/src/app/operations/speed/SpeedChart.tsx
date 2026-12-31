import ops from "../Operations.module.css";
import type { Chart } from "./chart-logic.ts";
import { speedCopy } from "./speed-copy.ts";
import styles from "./Speed.module.css";

/** 7 cột của một chỗ, đường đứt là ngưỡng. Hình `aria-hidden`, trình đọc màn hình nghe danh sách từng ngày. */
export function SpeedChart({ chart }: { readonly chart: Chart | null }) {
  if (chart === null) return <p className={`${ops.muted} t-meta`}>{speedCopy.places.noChart}</p>;
  return (
    <div className={styles.chartBlock}>
      <div>
        {chart.captions.map((caption) => (
          <p key={caption} className={`${ops.muted} t-meta`}>
            {caption}
          </p>
        ))}
      </div>
      <div className={styles.chart} aria-hidden="true" data-testid="speed-chart">
        {chart.columns.map((c) => (
          <div key={c.day} className={styles.column}>
            <div className={styles.frame}>{c.height === null ? null : <span className={styles.bar} data-over={c.over} style={{ height: `${c.height * 100}%` }} />}</div>
            <span className={`${styles.value} t-meta`}>{c.value}</span>
            <span className={`${ops.muted} t-meta`}>{c.label}</span>
          </div>
        ))}
      </div>
      <ul className="sr-only" data-testid="speed-chart-text">
        {chart.columns.map((c) => (
          <li key={c.day}>{c.sr}</li>
        ))}
      </ul>
    </div>
  );
}
