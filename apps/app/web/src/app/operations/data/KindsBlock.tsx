import ops from "../Operations.module.css";
import type { DataOverviewDto } from "./api.ts";
import styles from "./Data.module.css";
import { dataCopy as copy } from "./data-copy.ts";
import { kindRows } from "./data-logic.ts";

/** Dữ liệu nào chiếm chỗ: một hàng mỗi loại, thanh ngang một màu. */
export function KindsBlock({ kinds, totalBytes }: { readonly kinds: DataOverviewDto["kinds"]; readonly totalBytes: number }) {
  return (
    <section className={ops.section} aria-labelledby="data-kinds-heading">
      <h2 id="data-kinds-heading" className="t-title-section">
        {copy.kinds.title}
      </h2>
      {kinds === null ? (
        <p className={`${ops.sub} t-body`} data-testid="data-kinds-empty">
          {copy.kinds.unmeasured}
        </p>
      ) : (
        <ul className={styles.kinds} data-testid="data-kinds">
          {kindRows(kinds, totalBytes).map((row) => (
            <li key={row.kind} className={styles.kind} data-testid="data-kind" data-kind={row.kind}>
              <div>
                <span className="t-body">{row.name}</span>
                <span className={`${ops.muted} ${ops.block} t-meta`}>{row.description}</span>
              </div>
              <span className={styles.bar} aria-hidden="true">
                <i style={{ width: `${row.width}%` }} />
              </span>
              <span className={`${styles.num} t-body`}>{row.size}</span>
              <span className={`${styles.num} ${ops.muted} t-meta`}>{row.percent}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
