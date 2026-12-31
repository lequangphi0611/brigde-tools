import { Notice } from "../../../shared/ui/Notice.tsx";
import ops from "../Operations.module.css";
import type { SpeedOverviewDto } from "./api.ts";
import { machineView, type ColumnHead, type MachineCell, type MachineRow } from "./machine-logic.ts";
import { speedCopy } from "./speed-copy.ts";
import styles from "./Speed.module.css";

const copy = speedCopy.machine;

/** Máy chủ khi có thêm người dùng: tuần này cạnh tuần của 30 ngày trước. */
export function MachineBlock({ overview }: { readonly overview: SpeedOverviewDto }) {
  const { beforeHead, recentHead, rows, notEnough, notes } = machineView(overview.machine, overview.today);
  return (
    <section className={ops.section} data-testid="speed-machine" aria-labelledby="speed-machine-heading">
      <h2 id="speed-machine-heading" className="t-title-section">
        {copy.title}
      </h2>
      <p className={`${ops.sub} t-meta`}>{copy.lead}</p>
      {notEnough !== null ? (
        <Notice flush testId="speed-machine-not-enough" title={notEnough.title}>
          <p>{notEnough.body}</p>
        </Notice>
      ) : null}
      <table className={`${ops.table} ${ops.stack}`}>
        <thead className="t-label">
          <tr>
            <th scope="col" className={ops.nameColumn}>
              {copy.columns.metric}
            </th>
            {beforeHead !== null ? <Head head={beforeHead} /> : null}
            <Head head={recentHead} />
            <th scope="col">{copy.columns.limit}</th>
          </tr>
        </thead>
        <tbody className="t-body">
          {rows.map((row) => (
            // Màn hẹp ẩn hàng tiêu đề: dòng "chỉ N ngày có số đo" theo nhãn của hàng CPU (số của máy, không phải số người).
            <Row key={row.metric} row={row} beforeSub={row.metric === "cpu" ? (beforeHead?.sub ?? null) : null} recentSub={row.metric === "cpu" ? recentHead.sub : null} />
          ))}
        </tbody>
      </table>
      <div data-testid="speed-machine-note">
        {notes.map((note) => (
          <p key={note} className={`${ops.muted} t-meta`}>
            {note}
          </p>
        ))}
      </div>
    </section>
  );
}

function Head({ head }: { readonly head: ColumnHead }) {
  return (
    <th scope="col">
      {head.text}
      {head.sub !== null ? <span className={`${ops.block} t-meta`}>{head.sub}</span> : null}
    </th>
  );
}

function Row({ row, beforeSub, recentSub }: { readonly row: MachineRow; readonly beforeSub: string | null; readonly recentSub: string | null }) {
  return (
    <tr data-testid="speed-machine-row" data-metric={row.metric}>
      <th scope="row" className={`${ops.name} t-body-strong`}>
        {row.label}
      </th>
      {row.before !== null ? <Cell label={copy.labels.before} sub={beforeSub} testId="speed-machine-before" cell={row.before} /> : null}
      <Cell label={copy.labels.recent} sub={recentSub} testId="speed-machine-recent" cell={row.recent} />
      {row.limit === null ? (
        <td className={styles.noLimit} />
      ) : (
        <Cell label={copy.labels.limit} sub={null} testId="speed-machine-limit" cell={{ value: row.limit, detail: row.limitBefore }} />
      )}
    </tr>
  );
}

function Cell({ label, sub, testId, cell }: { readonly label: string; readonly sub: string | null; readonly testId: string; readonly cell: MachineCell }) {
  return (
    <td className={ops.cell}>
      <span className={`${ops.toolLabel} t-meta`}>
        {label}
        {sub !== null ? <span className={ops.block}>{sub}</span> : null}
      </span>
      <span className={ops.value} data-testid={testId}>
        {cell.value}
        {cell.detail !== null ? <span className={`${ops.block} ${ops.muted} t-meta`}>{cell.detail}</span> : null}
      </span>
    </td>
  );
}
