import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import ops from "../Operations.module.css";
import { askedText } from "../told.ts";
import type { RepeatedErrorDto } from "./api.ts";
import { codeLabel } from "./code-labels.ts";
import { errorsCopy } from "./errors-copy.ts";
import { reasonOf } from "./errors-logic.ts";
import styles from "./Errors.module.css";
import { timeOf } from "./time-text.ts";
import { toolName } from "./tool-name.ts";

const copy = errorsCopy.repeated;
const SHOWN = 10;

/** Ai gặp đi gặp lại một lỗi trong hôm nay. */
export function RepeatedBlock({ rows, today }: { readonly rows: readonly RepeatedErrorDto[]; readonly today: string }) {
  const [all, setAll] = useState(false);
  return (
    <section className={ops.section} data-testid="errors-repeated" aria-labelledby="errors-repeated-heading">
      <h2 id="errors-repeated-heading" className="t-title-section">
        {copy.title}
      </h2>
      <p className={`${ops.sub} t-meta`}>{copy.lead}</p>
      {rows.length === 0 ? (
        <p className={`${ops.muted} t-body`} data-testid="errors-repeated-empty">
          {copy.empty}
        </p>
      ) : (
        <table className={`${ops.table} ${ops.stack}`}>
          <thead className="t-label">
            <tr>
              <th scope="col" className={ops.nameColumn}>
                {copy.columns.person}
              </th>
              <th scope="col" className={styles.toolColumn}>
                {copy.columns.tool}
              </th>
              <th scope="col">{copy.columns.error}</th>
              <th scope="col">{copy.columns.reason}</th>
              <th scope="col" className={styles.linkColumn}>
                <span className="sr-only">{copy.columns.detail}</span>
              </th>
            </tr>
          </thead>
          <tbody className="t-body">
            {(all ? rows : rows.slice(0, SHOWN)).map((row) => (
              <Row key={`${row.person.userId} ${row.tool} ${row.kind} ${row.code}`} row={row} today={today} />
            ))}
          </tbody>
        </table>
      )}
      {rows.length > SHOWN ? (
        <div>
          <Button aria-expanded={all} data-testid="errors-repeated-all" onClick={() => setAll(!all)}>
            {all ? copy.collapse : copy.showAll(rows.length)}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function Row({ row, today }: { readonly row: RepeatedErrorDto; readonly today: string }) {
  const { person, code } = row;
  const reason = reasonOf(row);
  const label = codeLabel(code, row.kind, row.tool);
  const asked = askedText(row.toldAt, row.lastAt, today);
  return (
    <tr data-testid="errors-repeated-row" data-user-id={person.userId} data-code={code}>
      <th scope="row" className={`${ops.name} t-body-strong`}>
        {person.username}
      </th>
      <td className={ops.cell}>
        <span className={`${ops.toolLabel} t-meta`}>{copy.columns.tool}</span>
        <span className={ops.value}>{toolName(row.tool)}</span>
      </td>
      <td className={ops.cell}>
        <span className={`${ops.toolLabel} t-meta`}>{copy.columns.error}</span>
        <span className={ops.value}>
          {label === null ? <span className="t-code">{code}</span> : label}
          <span className={`${ops.block} ${ops.muted} t-meta`}>{copy.times(row.count, timeOf(row.lastAt))}</span>
          {asked !== null ? (
            <span className={`${ops.block} t-meta`} data-testid="errors-repeated-told">
              {asked}
            </span>
          ) : null}
        </span>
      </td>
      <td className={ops.cell}>
        <span className={`${ops.toolLabel} t-meta`}>{copy.columns.reason}</span>
        <span className={ops.value} data-testid="errors-repeated-reason">
          {reason.main}
          <span className={`${ops.block} ${ops.muted} t-meta`}>{reason.sub}</span>
        </span>
      </td>
      <td className={styles.linkCell}>
        <Link to="/admin/errors/$userId" params={{ userId: String(person.userId) }} className="t-ui" data-testid="errors-person-open" data-user-id={person.userId} aria-label={copy.openLabel(person.username)}>
          {copy.open}
        </Link>
      </td>
    </tr>
  );
}
