import { tools as registry } from "../../tool-registry.ts";
import { toolDisplayName } from "../../admin/invites/invite-logic.ts";
import type { UsageOverviewDto } from "./api.ts";
import { usageCopy } from "./usage-copy.ts";
import ops from "../Operations.module.css";
import styles from "./UsagePage.module.css";

const copy = usageCopy.tools;

/** "Số người theo tool": được cấp, đang dùng, dùng đều. */
export function ToolTotalsTable({ overview }: { readonly overview: UsageOverviewDto }) {
  return (
    <section className={ops.section} aria-labelledby="usage-tools-heading">
      <h2 id="usage-tools-heading" className="t-title-section">
        {copy.title}
      </h2>
      <p className={`${ops.sub} t-meta`}>{copy.lead(overview.thresholds.idleDays, overview.regularDays)}</p>
      <table className={`${ops.table} ${styles.totals}`} data-testid="usage-tools">
        <thead className="t-label">
          <tr>
            <th scope="col">{copy.columns.tool}</th>
            <th scope="col">{copy.columns.granted}</th>
            <th scope="col">{copy.columns.active}</th>
            <th scope="col">{copy.columns.regular}</th>
          </tr>
        </thead>
        <tbody className="t-body">
          {overview.tools.map((t) => (
            <tr key={t.tool} data-testid="usage-tool" data-tool={t.tool}>
              <th scope="row">
                {toolDisplayName(registry, t.tool)}
                {t.adminOnly ? <span className={`${ops.block} ${ops.muted} t-meta`}>{copy.adminOnly}</span> : null}
              </th>
              <td data-testid="usage-tool-granted">{t.granted}</td>
              <td data-testid="usage-tool-active">{t.active}</td>
              <td data-testid="usage-tool-regular">{t.regular}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
